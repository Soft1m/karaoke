"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteParticipant, type RemoteTrack } from "livekit-client";
import { Badge, Button, Card, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { LyricLine } from "@/lib/domain/lyrics";
import { LyricsView } from "@/components/karaoke/lyrics-view";
import { getHostLiveToken, getStageLyrics } from "@/app/live-actions";
import type { MixSettings } from "@/components/live/go-live";

type Pos = {
  performanceId: string;
  identity: string;
  ms: number;
  at: number;
  playing: boolean;
  mode: "singer" | "minus";
  videoHasLyrics: boolean;
  trackMs: number;
  durationMs: number;
  settings: MixSettings | null;
};
const STALE_MS = 1500;
const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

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
  const pos = useRef<Pos | null>(null);
  const [info, setInfo] = useState<Pos | null>(null);
  const [mix, setMix] = useState<MixSettings | null>(null);
  const lastTouch = useRef(0);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        .on(RoomEvent.ParticipantDisconnected, (p) => {
          if (pos.current?.identity === p.identity) pos.current = null;
          refreshLive(room);
        })
        .on(RoomEvent.TrackPublished, () => refreshLive(room))
        .on(RoomEvent.Disconnected, () => setStatus("idle"))
        .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
          if (topic !== "pos" || !participant) return;
          try {
            const m = JSON.parse(new TextDecoder().decode(payload));
            if (m.type === "pos")
              pos.current = {
                performanceId: m.performanceId,
                identity: participant.identity,
                ms: m.ms,
                at: performance.now(),
                playing: !!m.playing,
                mode: m.mode === "singer" ? "singer" : "minus",
                videoHasLyrics: !!m.videoHasLyrics,
                trackMs: Number(m.trackMs) || 0,
                durationMs: Number(m.durationMs) || 0,
                settings: m.settings ?? null,
              };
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
    let lastInfo = 0;
    const tick = () => {
      const a = analyser.current;
      if (a && meterBar.current) {
        a.node.getFloatTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v));
        meterBar.current.style.width = `${Math.min(1, peak) * 100}%`;
      }
      const now = performance.now();
      if (now - lastInfo >= 250) {
        lastInfo = now;
        const p = pos.current;
        setInfo(p ? { ...p, playing: p.playing && now - p.at < STALE_MS } : null);
        if (p?.settings && now - lastTouch.current > 2000) setMix((cur) => (cur && sameMix(cur, p.settings!) ? cur : p.settings));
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
    const since = performance.now() - p.at;
    // Only run the clock forward while the performer says it's playing AND reports keep arriving;
    // never extrapolate more than one report interval (prevents lyrics running on after a stop).
    const elapsed = p.playing && since < STALE_MS ? Math.min(since, 400) : 0;
    return p.ms + elapsed - delayRef.current;
  }, []);

  const changeMix = (patch: Partial<MixSettings>) => {
    if (!mix || !info) return;
    const next = { ...mix, ...patch };
    lastTouch.current = performance.now();
    setMix(next);
    if (sendTimer.current) clearTimeout(sendTimer.current);
    const target = info.identity;
    const performanceId = info.performanceId;
    sendTimer.current = setTimeout(() => {
      const data = new TextEncoder().encode(JSON.stringify({ type: "set", performanceId, ...next }));
      roomRef.current?.localParticipant.publishData(data, { reliable: true, topic: "ctl", destinationIdentities: [target] }).catch(() => {});
    }, 120);
  };

  const current = live.find((l) => l.identity === info?.identity) ?? live[0];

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
              {info && (
                <>
                  <Badge tone={info.mode === "singer" ? "success" : "accent"}>
                    {info.mode === "singer" ? t.modeSinger : info.videoHasLyrics ? t.modeMinusVideo : t.modeMinus}
                  </Badge>
                  <Badge>{info.playing ? `▶ ${t.playing}` : `⏸ ${t.paused}`}</Badge>
                  <span className="font-mono text-xs text-muted">
                    {mmss(info.trackMs)}
                    {info.durationMs > 0 && ` / ${mmss(info.durationMs)}`}
                  </span>
                </>
              )}
              {live.length > 1 && <span className="text-xs text-warning">{t.multipleLive.replace("{n}", String(live.length))}</span>}
            </div>
          ) : (
            <Card className="text-center text-muted">{t.waiting}</Card>
          )}
          {current && mix && (
            <Card className="space-y-3">
              <div>
                <h3 className="font-semibold">{t.mixTitle}</h3>
                <p className="text-xs text-muted">{t.mixHint}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <HostSlider label={t.micVolume} value={mix.micVol} min={0} max={400} step={10} suffix="%" onChange={(v) => changeMix({ micVol: v })} />
                <HostSlider label={t.trackVolume} value={mix.trackVol} min={0} max={150} step={5} suffix="%" onChange={(v) => changeMix({ trackVol: v })} />
                <HostSlider label={t.syncDelay} value={mix.delayMs} min={0} max={500} step={10} suffix=" ms" onChange={(v) => changeMix({ delayMs: v })} />
              </div>
              <p className="text-xs text-muted">{t.syncHint}</p>
            </Card>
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

const sameMix = (a: MixSettings, b: MixSettings) => a.micVol === b.micVol && a.trackVol === b.trackVol && a.delayMs === b.delayMs;

function HostSlider({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-xs text-muted">
      <span className="mb-1 flex justify-between">
        {label}
        <span className="font-mono">
          {value}
          {suffix}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
    </label>
  );
}
