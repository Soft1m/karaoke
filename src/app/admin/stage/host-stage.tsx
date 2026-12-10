"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteParticipant, type RemoteTrack } from "livekit-client";
import { Button, Card, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { LyricLine } from "@/lib/domain/lyrics";
import { LyricsView } from "@/components/karaoke/lyrics-view";
import { getHostLiveToken, getStageLyrics } from "@/app/live-actions";

type Live = { identity: string; name: string; song: string; performers: string; performanceId: string | null };

function parseMeta(p: RemoteParticipant): Live {
  let meta: { performanceId?: string; song?: string; performers?: string } = {};
  try {
    meta = JSON.parse(p.metadata || "{}");
  } catch {
    /* ignore */
  }
  return { identity: p.identity, name: p.name || p.identity, song: meta.song ?? "", performers: meta.performers ?? p.name ?? "", performanceId: meta.performanceId ?? null };
}

/**
 * Host side: hears the performer's mixed audio (voice + track, already in sync) and shows the lyrics.
 * Share THIS tab with sound to Discord (Go Live) to broadcast the performance.
 */
export function HostStage({ t, k }: { t: Dictionary["live"]; k: Dictionary["karaoke"] }) {
  const [status, setStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<Live[]>([]);
  const [volume, setVolume] = useState(100);
  const [lyricsDelay, setLyricsDelay] = useState(150);
  const [lines, setLines] = useState<LyricLine[] | null>(null);
  const roomRef = useRef<Room | null>(null);
  const audioBox = useRef<HTMLDivElement>(null);
  const meterBar = useRef<HTMLDivElement>(null);
  const analyser = useRef<{ ctx: AudioContext; node: AnalyserNode } | null>(null);
  const pos = useRef<{ performanceId: string; ms: number; at: number; playing: boolean } | null>(null);
  const lyricsFor = useRef<string | null>(null);
  const delayRef = useRef(lyricsDelay);
  delayRef.current = lyricsDelay;

  const refreshLive = (room: Room) =>
    setLive(
      [...room.remoteParticipants.values()]
        .filter((p) => p.identity.startsWith("performer:") && [...p.trackPublications.values()].some((pub) => pub.kind === Track.Kind.Audio))
        .map(parseMeta),
    );

  const connect = async () => {
    setError(null);
    setStatus("connecting");
    try {
      const tok = await getHostLiveToken();
      if (!tok.ok) throw new Error(tok.error === "notConfigured" ? t.notConfigured : tok.error === "noEvent" ? t.noEvent : t.forbidden);
      const room = new Room({ adaptiveStream: false });
      room
        .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio) return;
          const el = track.attach();
          el.volume = Math.min(1, volume / 100);
          audioBox.current?.appendChild(el);
          // level meter
          try {
            const ctx = analyser.current?.ctx ?? new AudioContext();
            const node = analyser.current?.node ?? ctx.createAnalyser();
            ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack])).connect(node);
            analyser.current = { ctx, node };
          } catch {
            /* meter is optional */
          }
          refreshLive(room);
        })
        .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          track.detach().forEach((el) => el.remove());
          refreshLive(room);
        })
        .on(RoomEvent.ParticipantConnected, () => refreshLive(room))
        .on(RoomEvent.ParticipantDisconnected, () => refreshLive(room))
        .on(RoomEvent.TrackPublished, () => refreshLive(room))
        .on(RoomEvent.Disconnected, () => setStatus("idle"))
        .on(RoomEvent.DataReceived, (payload, _p, _kind, topic) => {
          if (topic !== "pos") return;
          try {
            const m = JSON.parse(new TextDecoder().decode(payload));
            if (m.type === "pos") pos.current = { performanceId: m.performanceId, ms: m.ms, at: performance.now(), playing: m.playing };
          } catch {
            /* ignore */
          }
        });
      await room.connect(tok.url, tok.token);
      await room.startAudio();
      roomRef.current = room;
      refreshLive(room);
      setStatus("connected");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  };

  const disconnect = async () => {
    await roomRef.current?.disconnect();
    roomRef.current = null;
    setLive([]);
    setLines(null);
    lyricsFor.current = null;
    setStatus("idle");
  };

  useEffect(() => () => void roomRef.current?.disconnect(), []);

  useEffect(() => {
    audioBox.current?.querySelectorAll("audio").forEach((a) => (a.volume = Math.min(1, volume / 100)));
  }, [volume]);

  // Load lyrics for whoever is sending positions + meter animation
  useEffect(() => {
    if (status !== "connected") return;
    const buf = new Float32Array(1024);
    let raf = 0;
    const tick = () => {
      const a = analyser.current;
      if (a && meterBar.current) {
        a.node.getFloatTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
        meterBar.current.style.width = `${Math.min(1, peak) * 100}%`;
      }
      const id = pos.current?.performanceId;
      if (id && lyricsFor.current !== id) {
        lyricsFor.current = id;
        setLines(null);
        getStageLyrics(id).then((l) => {
          if (lyricsFor.current === id) setLines(l);
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [status]);

  // Lyric clock: last reported position, extrapolated, minus the audio buffering delay
  const getMs = useCallback(() => {
    const p = pos.current;
    if (!p) return -1;
    const elapsed = p.playing ? performance.now() - p.at : 0;
    return p.ms + elapsed - delayRef.current;
  }, []);

  const current = live[0];

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {status === "connected" ? (
            <Button variant="secondary" onClick={() => void disconnect()}>
              {t.disconnect}
            </Button>
          ) : (
            <Button onClick={() => void connect()} disabled={status === "connecting"}>
              🎧 {status === "connecting" ? t.starting : t.listen}
            </Button>
          )}
          {status === "connected" && (
            <>
              <label className="flex items-center gap-2 text-sm">
                🔊
                <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-28 accent-[var(--color-accent)]" />
              </label>
              <div className="h-2 w-32 overflow-hidden rounded-full bg-border">
                <div ref={meterBar} className="h-full bg-success" style={{ width: "0%" }} />
              </div>
            </>
          )}
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <p className="text-sm text-muted">{t.hostHint}</p>
      </Card>

      {status === "connected" && (
        <div className="space-y-3">
          {current ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-danger">
                <span className="size-2 animate-pulse rounded-full bg-danger" /> {t.onAir}
              </span>
              <span className="font-semibold">{current.performers}</span>
              <span className="text-muted">{current.song}</span>
              {live.length > 1 && <span className="text-xs text-warning">{t.multipleLive.replace("{n}", String(live.length))}</span>}
            </div>
          ) : (
            <Card className="text-center text-muted">{t.waiting}</Card>
          )}
          <div className={cn("rounded-lg border border-accent/30 bg-[radial-gradient(ellipse_at_center,rgb(109_108_247/0.12),transparent_70%)]")}>
            {lines?.length ? (
              <LyricsView lines={lines} getMs={getMs} labels={{ getReady: k.getReady, end: k.end }} className="h-[60vh]" />
            ) : (
              <div className="flex h-40 items-center justify-center text-sm text-muted">{current ? t.noLyrics : ""}</div>
            )}
          </div>
          <label className="block max-w-sm text-xs text-muted">
            <span className="mb-1 flex justify-between">
              {t.lyricsDelay}
              <span className="font-mono">{lyricsDelay} ms</span>
            </span>
            <input type="range" min={-500} max={1500} step={25} value={lyricsDelay} onChange={(e) => setLyricsDelay(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
          </label>
        </div>
      )}
      <div ref={audioBox} className="hidden" />
    </div>
  );
}
