"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Badge, Button, ButtonLink, Icon, Input, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import {
  NO_TIMING,
  finalizeTimings,
  formatTime,
  linesStamp,
  parseOwnTiming,
  solveTiming,
  syncLevel,
  syncTargetLine,
  toTrackTime,
  type LyricLine,
  type SyncAnchor,
  type Timing,
} from "@/lib/domain/lyrics";
import type { LiveStatus } from "@/lib/domain/live";
import { getYouTubeVideoId } from "@/lib/domain/media";
import type { LrclibCandidate } from "@/lib/lyrics/match";
import {
  applySongVersionAction,
  changeTrackAction,
  importLyricsCandidate,
  saveManualLyrics,
  searchLyricsCandidates,
  setTimingAction,
} from "@/app/karaoke/[id]/actions";
import { useManualClock, useYouTubePlayer } from "./youtube";
import { LyricsView } from "./lyrics-view";
import { LinesEditor } from "./lines-editor";
import { SongPicker } from "./song-picker";
import { AutoSync } from "./auto-sync";
import { GoLive } from "@/components/live/go-live";
import { StageVisualizer, VISUAL_MODES } from "@/components/stage/visualizer";
import { TheaterBar, useOwnSound, useVisualMode, type VisualSource } from "./theater";

/** Keys in the settings tiles: full tile width; a long label wraps instead of overflowing the key. */
const tileKey = "h-auto min-h-11 w-full whitespace-normal py-2 text-center leading-tight";

const OFFSET_LIMIT = 300_000;
const mmss = (ms: number) => formatTime(ms).slice(0, 5);
type Mode = "singer" | "minus";
const OWN_LYRICS_KEY = "karaoke.stage.ownLyrics.v1";
const originalTimingKey = (performanceId: string) => `karaoke.stage.originalTiming.v1:${performanceId}`;

type Props = {
  performanceId: string;
  songTitle: string;
  artist: string;
  originalUrl: string | null;
  trackUrl: string;
  videoHasLyrics: boolean;
  liveStatus: LiveStatus;
  initialLines: LyricLine[] | null;
  initialOffsetMs: number;
  initialRate: number;
  initialSourceTitle: string | null;
  t: Dictionary;
};

export function KaraokeStage(props: Props) {
  const { performanceId, t } = props;
  const k = t.karaoke;
  const s = t.stage;
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const showRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);

  // --- Versions & mode -----------------------------------------------------------------------
  const singerId = props.originalUrl ? getYouTubeVideoId(props.originalUrl) : null;
  const minusId = props.trackUrl && props.trackUrl !== props.originalUrl ? getYouTubeVideoId(props.trackUrl) : null;
  const [mode, setMode] = useState<Mode>(() => (minusId && props.videoHasLyrics ? "minus" : singerId ? "singer" : "minus"));
  const videoId = mode === "singer" ? singerId : (minusId ?? (singerId ? null : getYouTubeVideoId(props.trackUrl)));
  const minusVideoShowsLyrics = mode === "minus" && props.videoHasLyrics;
  // A karaoke video brings its own text, so ours is hidden there — unless the singer asks for it (remembered).
  const [ownLyrics, setOwnLyrics] = useState(false);
  useEffect(() => {
    try {
      setOwnLyrics(window.localStorage.getItem(OWN_LYRICS_KEY) === "1");
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggleOwnLyrics = () => {
    const next = !ownLyrics;
    setOwnLyrics(next);
    try {
      window.localStorage.setItem(OWN_LYRICS_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  };

  const yt = useYouTubePlayer(mountRef, videoId);
  const manual = useManualClock();
  const clock = videoId && yt.status !== "error" ? yt.clock : manual.clock;

  // --- Lyrics & timing ------------------------------------------------------------------------
  const [lines, setLines] = useState<LyricLine[] | null>(props.initialLines?.length ? props.initialLines : null);
  const [sourceTitle, setSourceTitle] = useState(props.initialSourceTitle);
  // Two recordings, two corrections: the saved one (database) belongs to the minus, "with voice" keeps its own in
  // this browser. Only one video to play → there is only the saved one.
  const [saved, setSaved] = useState<Timing>({ offsetMs: props.initialOffsetMs, rate: props.initialRate || 1 });
  const [original, setOriginal] = useState<Timing>(NO_TIMING);
  const onOriginal = mode === "singer" && !!singerId && !!minusId;
  const { offsetMs, rate } = onOriginal ? original : saved;
  const offsetRef = useRef(offsetMs);
  const rateRef = useRef(rate);
  offsetRef.current = offsetMs;
  rateRef.current = rate;
  const stamp = linesStamp(lines);
  useEffect(() => {
    try {
      setOriginal(parseOwnTiming(window.localStorage.getItem(originalTimingKey(performanceId)), stamp));
    } catch {
      /* storage unavailable */
    }
  }, [performanceId, stamp]);
  const [anchors, setAnchors] = useState<SyncAnchor[]>([]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyTiming = (o: number, r = rateRef.current) => {
    const next: Timing = { offsetMs: Math.round(Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, o))), rate: r };
    offsetRef.current = next.offsetMs;
    rateRef.current = next.rate;
    if (onOriginal) {
      setOriginal(next);
      try {
        window.localStorage.setItem(originalTimingKey(performanceId), JSON.stringify({ ...next, stamp }));
      } catch {
        /* storage unavailable: the correction still works until the page is closed */
      }
      return;
    }
    setSaved(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const result = await setTimingAction(performanceId, next.offsetMs, next.rate).catch(() => ({ ok: false }));
      setActionError(result.ok ? null : s.saveFailed);
    }, 700);
  };
  /** New lines come with their own timing: drop both corrections, sync points and any save still waiting. */
  const resetTiming = (o = 0, r = 1) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaved({ offsetMs: o, rate: r });
    setOriginal(NO_TIMING);
    try {
      window.localStorage.removeItem(originalTimingKey(performanceId));
    } catch {
      /* storage unavailable */
    }
    setAnchors([]);
  };
  // "Change song / versions" replaces the lyrics on the server; the refreshed props must reach the open screen.
  const lyricsKey = useMemo(() => JSON.stringify([props.initialLines, props.initialSourceTitle]), [props.initialLines, props.initialSourceTitle]);
  const seenLyrics = useRef(lyricsKey);
  useEffect(() => {
    if (seenLyrics.current === lyricsKey) return;
    seenLyrics.current = lyricsKey;
    setLines(props.initialLines?.length ? props.initialLines : null);
    setSourceTitle(props.initialSourceTitle);
    resetTiming(props.initialOffsetMs, props.initialRate || 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the saved lyrics themselves change
  }, [lyricsKey]);
  // A sync point belongs to one recording: mixing two would give a wrong tempo.
  useEffect(() => setAnchors([]), [videoId]);
  const getMs = useCallback(() => rateRef.current * clock.getMs() + offsetRef.current, [clock]);

  // The original recording IS the timing reference: never apply offsets there by accident
  // (they were tuned for some other track) — but keep them for the minus.
  const timed = lines ? syncLevel(lines) !== "none" : false;

  // --- UI state -------------------------------------------------------------------------------
  const [panel, setPanel] = useState<"none" | "settings" | "song" | "lyrics">("none");
  const [editing, setEditing] = useState<LyricLine[] | null>(null);
  const [savingEdit, startSave] = useTransition();
  const [applying, startApply] = useTransition();
  const [actionError, setActionError] = useState<string | null>(null);

  // "Sync now" target
  const [syncIdx, setSyncIdx] = useState(0);
  useEffect(() => {
    if (!lines) return;
    const id = setInterval(() => {
      try {
        setSyncIdx(syncTargetLine(lines, getMs()));
      } catch {
        /* not ready */
      }
    }, 250);
    return () => clearInterval(id);
  }, [lines, getMs]);
  const syncNow = () => {
    const target = lines?.[syncIdx];
    if (target?.startMs == null) return;
    const next = anchors.length ? [anchors[0], { trackMs: clock.getMs(), lyricMs: target.startMs }] : [{ trackMs: clock.getMs(), lyricMs: target.startMs }];
    setAnchors(next);
    const solved = solveTiming(next, rateRef.current);
    applyTiming(solved.offsetMs, solved.rate);
  };

  // Progress bar (direct DOM writes)
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const seekRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let lastSec = -1;
    const tick = () => {
      try {
        const ms = clock.getMs();
        const dur = clock.durationMs();
        if (barRef.current) barRef.current.style.width = dur ? `${Math.min(100, (ms / dur) * 100)}%` : "0%";
        const sec = Math.floor(ms / 1000);
        if (sec !== lastSec) {
          lastSec = sec;
          const text = `${mmss(ms)}${dur ? ` / ${mmss(dur)}` : ""}`;
          if (timeRef.current) timeRef.current.textContent = text;
          // Keep the seek slider's accessible value in step without re-rendering React every frame.
          const seek = seekRef.current;
          if (seek) {
            seek.setAttribute("aria-valuemax", String(Math.round(dur / 1000)));
            seek.setAttribute("aria-valuenow", String(Math.min(sec, Math.round(dur / 1000) || sec)));
            seek.setAttribute("aria-valuetext", text);
          }
        }
      } catch {
        /* not ready */
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clock]);

  const playing = videoId && yt.status !== "error" ? yt.status === "playing" || yt.status === "buffering" : manual.running;
  const playingRef = useRef(playing);
  playingRef.current = !!playing;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement)?.closest("input, textarea, select, button, a, [role=radio], [role=slider], [contenteditable]")) return;
      e.preventDefault();
      if (playing) clock.pause();
      else clock.play();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, clock]);

  // Inline timing editor works in TRACK time: bake offset/tempo into the lines first.
  const startEditing = () => {
    if (!lines) return;
    setEditing(toTrackTime(lines, offsetRef.current, rateRef.current));
    setPanel("none");
  };
  const saveEditing = () => {
    if (!editing) return;
    setActionError(null);
    startSave(async () => {
      const r = await saveManualLyrics(performanceId, editing).catch(() => ({ ok: false as const }));
      if (!r.ok) setActionError(s.saveFailed);
      if (r.ok) {
        setLines(finalizeTimings(editing));
        resetTiming();
        setEditing(null);
      }
    });
  };

  const [bigVideo, setBigVideo] = useState(false);
  const [volume, setVolumeState] = useState(100);
  const lastVolume = useRef(100);
  const playerUsable = yt.status !== "loading" && yt.status !== "error";
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  // Keep the chosen volume when the player is (re)created, e.g. after switching With voice ⇄ Minus.
  useEffect(() => {
    if (playerUsable) yt.setVolume(volumeRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the player becomes usable
  }, [playerUsable, videoId]);
  const changeVolume = (v: number) => {
    if (v > 0) lastVolume.current = v;
    setVolumeState(v);
    yt.setVolume(v);
  };

  // ── Full screen lyrics ──────────────────────────────────────────────
  // The same element that the broadcast is cut from, only spread over the screen: the player is not re-created,
  // and the host's picture follows. `native` = the browser's own full screen (iPhone has none for this).
  const [theater, setTheater] = useState(false);
  const [native, setNative] = useState(false);
  const [visual, setVisual] = useVisualMode();
  const [visualStep, setVisualStep] = useState(0);
  const visualPreset = useRef(-1); // -1 until Milkdrop has put a pattern up
  const [onAirSound, setOnAirSound] = useState<VisualSource | null>(null);
  const own = useOwnSound(theater && !onAirSound);
  const sound = onAirSound ?? own.source;
  const theaterButton = useRef<HTMLButtonElement>(null);
  // Not while on air: for a tab that is being captured Chrome does not use the real full screen. It puts the element
  // inside the tab at the capture's shape, with grey bars at the sides and its blue outline. The view already covers
  // the whole tab by itself.
  const goNative = () => {
    if (!onAirSound) void showRef.current?.requestFullscreen?.().catch(() => {});
  };
  const openTheater = () => {
    setPanel("none");
    setTheater(true);
    goNative();
  };
  const closeTheater = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setTheater(false);
  }, []);
  // Back to where the singer was, however the view was left (the key, Esc or the browser's own exit).
  // Only once the browser's full screen is over: until then nothing outside it takes focus.
  const wasTheater = useRef(false);
  useEffect(() => {
    if (theater) wasTheater.current = true;
    else if (!native && wasTheater.current) {
      wasTheater.current = false;
      theaterButton.current?.focus({ preventScroll: true });
    }
  }, [theater, native]);
  const askingForSound = own.asking;
  const wanted = useRef(false);
  useEffect(() => {
    wanted.current = theater;
  }, [theater]);
  useEffect(() => {
    const onChange = () => {
      const full = document.fullscreenElement === showRef.current;
      setNative(full);
      // Granted only after the singer had already left the view (a slow computer): give it back.
      if (full && !wanted.current) void document.exitFullscreen().catch(() => {});
      // Esc leaves the browser's full screen: leave the view with it (but not when Chrome's share dialog did that).
      if (!full && !askingForSound.current) setTheater(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [askingForSound]);
  useEffect(() => {
    if (!theater) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") closeTheater();
      else if (e.code === "KeyV") setVisual(VISUAL_MODES[(VISUAL_MODES.indexOf(visual) + 1) % VISUAL_MODES.length]);
      else if (e.code === "KeyN") setVisualStep((n) => n + 1);
    };
    window.addEventListener("keydown", onKey);
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = scroll;
    };
  }, [theater, visual, setVisual, closeTheater]);

  const showOurLyrics = !minusVideoShowsLyrics || ownLyrics;
  const embedBlocked = yt.status === "error" && [100, 101, 150].includes(yt.errorCode ?? 0);
  const noVersions = !singerId && !getYouTubeVideoId(props.trackUrl);
  const currentUrl = mode === "singer" && props.originalUrl ? props.originalUrl : props.trackUrl;
  const openTrackLink = currentUrl && (
    <a href={currentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-accent underline underline-offset-2">
      {k.openTrack}
      <Icon name="external" size={14} />
    </a>
  );

  return (
    <div ref={stageRef} className="flex flex-col gap-3 [&:fullscreen]:overflow-y-auto [&:fullscreen]:bg-bg [&:fullscreen]:p-3 [&:fullscreen_.transport]:top-0">
      {/* ── Control bar ──────────────────────────────────────────────── */}
      <div className="transport sticky top-16 z-30 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface/95 p-2 backdrop-blur">
        {(singerId || minusId) && (
          <div role="radiogroup" aria-label={s.version} className="hw-segment mode-switch flex rounded-md border border-border p-0.5">
            {(
              [
                ["singer", s.modeSinger, !!singerId],
                ["minus", s.modeMinus, !!minusId],
              ] as const
            ).map(([m, label, available]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                tabIndex={mode === m ? 0 : -1}
                disabled={!available}
                onKeyDown={(e) => {
                  if (!e.key.startsWith("Arrow") || !singerId || !minusId) return;
                  e.preventDefault();
                  setMode(m === "singer" ? "minus" : "singer");
                  ((e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling) as HTMLElement | null)?.focus();
                }}
                title={m === "singer" ? s.modeSingerHint : s.modeMinusHint}
                onClick={() => setMode(m)}
                className={cn(
                  "h-9 rounded px-3 text-sm font-semibold transition-colors disabled:opacity-30",
                  mode === m ? "bg-accent text-inverse" : "text-muted hover:text-text",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {minusVideoShowsLyrics && (
          <Button size="sm" variant="secondary" className={cn(ownLyrics && "key-lit")} aria-pressed={ownLyrics} title={s.ownLyricsHint} onClick={toggleOwnLyrics}>
            <Icon name="note" />
            {s.ownLyrics}
          </Button>
        )}
        <Button
          size="sm"
          className="transport-key"
          aria-label={playing ? k.pause : k.play}
          onClick={() => (playing ? clock.pause() : clock.play())}
          disabled={!!videoId && yt.status === "loading"}
        >
          <Icon name={playing ? "pause" : "play"} />
        </Button>
        <Button size="sm" variant="secondary" className="transport-key" onClick={() => clock.seekMs(0)} aria-label={k.restart}>
          <Icon name="prev" />
        </Button>
        {/* Tall hit area (44px on phones) around the thin track; keyboard: ←/→ 5 s, Home/End. */}
        <div
          ref={seekRef}
          role="slider"
          tabIndex={0}
          aria-label={s.seek}
          aria-valuemin={0}
          aria-valuemax={0}
          aria-valuenow={0}
          className="flex h-9 min-w-24 flex-1 cursor-pointer items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-sm:h-11"
          onClick={(e) => {
            const dur = clock.durationMs();
            if (!dur) return;
            const r = e.currentTarget.getBoundingClientRect();
            clock.seekMs(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur);
          }}
          onKeyDown={(e) => {
            const dur = clock.durationMs();
            const now = clock.getMs();
            const to =
              e.key === "ArrowRight" || e.key === "ArrowUp"
                ? now + 5000
                : e.key === "ArrowLeft" || e.key === "ArrowDown"
                  ? now - 5000
                  : e.key === "Home"
                    ? 0
                    : e.key === "End" && dur
                      ? dur - 1000
                      : null;
            if (to === null) return;
            e.preventDefault();
            clock.seekMs(Math.max(0, dur ? Math.min(dur, to) : to));
          }}
        >
          <div className="seek h-2 w-full overflow-hidden rounded-full bg-border">
            <div ref={barRef} className="seek-fill h-full bg-[image:var(--gradient-brand)]" style={{ width: "0%" }} />
          </div>
        </div>
        <span ref={timeRef} className="time-readout font-mono text-xs text-muted">
          00:00
        </span>
        {videoId && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={volume > 0 ? s.mute : s.unmute}
              title={volume > 0 ? s.mute : s.unmute}
              onClick={() => changeVolume(volume > 0 ? 0 : lastVolume.current || 100)}
              className="transport-key inline-flex h-9 w-9 items-center justify-center rounded-md text-base hover:bg-surface-2"
            >
              <Icon name={volume === 0 ? "mute" : volume < 50 ? "volumeLow" : "volume"} />
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              aria-label={s.volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              className="volume-slider w-20 accent-[var(--color-accent)] sm:w-28"
            />
          </div>
        )}
        {videoId && showOurLyrics && (
          <Button size="sm" variant="ghost" aria-label={s.bigVideo} title={s.bigVideo} aria-pressed={bigVideo} onClick={() => setBigVideo((b) => !b)}>
            <Icon name={bigVideo ? "shrink" : "expand"} />
          </Button>
        )}
        <Button ref={theaterButton} size="sm" variant="secondary" className="key-lit" onClick={openTheater}>
          <Icon name="fullscreen" />
          {s.fullLyrics}
        </Button>
        <Button
          size="sm"
          variant={panel === "settings" ? "primary" : "secondary"}
          aria-expanded={panel === "settings"}
          onClick={() => setPanel(panel === "settings" ? "none" : "settings")}
        >
          <Icon name="settings" />
          {s.settings}
        </Button>
      </div>

      <GoLive
        performanceId={performanceId}
        initialStatus={props.liveStatus}
        getState={() => ({
          lyricMs: getMs(),
          playing: playingRef.current,
          mode: modeRef.current,
          videoHasLyrics: props.videoHasLyrics,
          trackMs: clock.getMs(),
          durationMs: clock.durationMs(),
          visual: theater && (visual !== "milkdrop" || visualPreset.current >= 0) ? { mode: visual, preset: Math.max(0, visualPreset.current) } : undefined,
        })}
        getCropElement={() => showRef.current}
        onAudio={setOnAirSound}
        // Bring the lyrics on screen: the host's picture is cut from what the performer can see.
        onLive={() => setTimeout(() => showRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 300)}
        t={t.live}
      />

      {/* ── Settings drawer ──────────────────────────────────────────────
          Timing on the left (when there are timed lyrics), the song/lyrics/track actions as a responsive
          grid of tiles on the right: each action keeps its explanation right under it. */}
      {panel === "settings" && (
        <div
          className={cn(
            "drawer grid gap-5 rounded-lg border border-accent/40 bg-surface p-4 text-sm sm:p-5",
            lines && timed && showOurLyrics && "lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start",
          )}
        >
          {lines && showOurLyrics && (
            <section className="drawer-section lg:col-span-full" aria-labelledby="drawer-autosync">
              <AutoSync
                performanceId={performanceId}
                lines={toTrackTime(lines, offsetMs, rate)}
                videoDurationMs={yt.duration}
                t={t.autoSync}
                onApplied={(next) => {
                  setLines(next);
                  resetTiming();
                }}
              />
            </section>
          )}
          {lines && timed && showOurLyrics && (
            <section className="drawer-section max-w-xl space-y-3 lg:max-w-none" aria-labelledby="drawer-timing">
              <h2 id="drawer-timing" className="drawer-title">
                {s.timing}
              </h2>
              <Button size="sm" className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left" onClick={syncNow}>
                <Icon name="target" />
                {k.syncNow}: «{lines[syncIdx]?.text ?? ""}»
              </Button>
              <p className="drawer-hint">{k.syncHint}</p>
              <div className="flex items-center justify-between gap-1">
                {[-1000, -250].map((d) => (
                  <Button key={d} size="sm" variant="secondary" onClick={() => applyTiming(offsetRef.current + d)}>
                    {d === -1000 ? `−1 ${s.seconds}` : "−¼"}
                    <span className="sr-only"> {k.later}</span>
                  </Button>
                ))}
                <span className="offset-readout min-w-16 justify-center text-center font-mono">
                  {offsetMs > 0 ? "+" : ""}
                  {(offsetMs / 1000).toFixed(2)} {s.seconds}
                </span>
                {[250, 1000].map((d) => (
                  <Button key={d} size="sm" variant="secondary" onClick={() => applyTiming(offsetRef.current + d)}>
                    {d === 1000 ? `+1 ${s.seconds}` : "+¼"}
                    <span className="sr-only"> {k.earlier}</span>
                  </Button>
                ))}
              </div>
              <p className="drawer-hint">{k.offsetHint}</p>
              {!!singerId && !!minusId && <p className="drawer-hint">{k.offsetPerVersion}</p>}
              {actionError && (
                <p role="alert" className="text-sm text-danger">
                  {actionError}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {k.tempo}: <span className="font-mono">{(rate * 100).toFixed(1)}%</span>
                </span>
                {(rate !== 1 || offsetMs !== 0) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setAnchors([]);
                      applyTiming(0, 1);
                    }}
                  >
                    {k.tempoReset}
                  </Button>
                )}
              </div>
              <Button size="sm" variant="secondary" className="w-full" onClick={startEditing}>
                <Icon name="edit" />
                {s.editTimings}
              </Button>
            </section>
          )}
          <section className="drawer-section space-y-3" aria-labelledby="drawer-song">
            <h2 id="drawer-song" className="drawer-title">
              {s.songTools}
            </h2>
            <div className="drawer-tiles grid gap-3">
              <div className="drawer-tile">
                <Button variant="secondary" className={tileKey} onClick={() => setPanel("song")}>
                  <Icon name="search" />
                  {s.changeSong}
                </Button>
                <p className="drawer-hint">{s.changeSongHint}</p>
              </div>
              <div className="drawer-tile">
                {lines ? (
                  <Button variant="secondary" className={tileKey} onClick={() => setPanel("lyrics")}>
                    <Icon name="note" />
                    {k.wrongLyrics}
                  </Button>
                ) : (
                  <ButtonLink href={`/karaoke/${performanceId}/lyrics`} variant="secondary" className={tileKey}>
                    <Icon name="edit" />
                    {s.pasteOwn}
                  </ButtonLink>
                )}
                <p className="drawer-hint">
                  {lines ? (sourceTitle ? format(k.lyricsFound, { title: sourceTitle }) : s.lyricsHint) : k.lyricsNotFound}
                </p>
                {lines && (
                  <Link href={`/karaoke/${performanceId}/lyrics`} className="drawer-link">
                    {s.pasteOwn}
                  </Link>
                )}
              </div>
              <TrackLinkForm performanceId={performanceId} current={props.trackUrl} currentHasLyrics={props.videoHasLyrics} t={t} onDone={() => router.refresh()} />
            </div>
          </section>
          <p className="drawer-tip lg:col-span-full">
            <Icon name="headphones" size={18} />
            <span>{k.discordTip}</span>
          </p>
        </div>
      )}

      {/* ── Change song / versions ───────────────────────────────────── */}
      {(panel === "song" || noVersions) && (
        <div className="space-y-2 rounded-lg border border-accent/40 bg-surface p-3">
          {noVersions && <p className="text-sm text-muted">{s.chooseVersion}</p>}
          <SongPicker
            t={t.songPicker}
            getQuery={() => ({ artist: props.artist, title: props.songTitle })}
            applyLabel={t.songPicker.apply}
            busy={applying}
            onSelect={(sel) => {
              setActionError(null);
              startApply(async () => {
                const r = await applySongVersionAction(performanceId, {
                  originalUrl: sel.original?.url ?? undefined,
                  lrclibId: sel.lrclibId,
                  minusUrl: sel.minus?.url ?? null,
                  minusHasLyrics: !!sel.minus,
                }).catch(() => ({ ok: false as const }));
                if (r.ok) {
                  setPanel("none");
                  router.refresh();
                } else setActionError(s.saveFailed);
              });
            }}
          />
          {actionError && (
            <p role="alert" className="text-sm text-danger">
              {actionError}
            </p>
          )}
        </div>
      )}

      {panel === "lyrics" && (
        <LyricsPicker
          performanceId={performanceId}
          defaultQuery={`${props.artist} ${props.songTitle}`}
          videoDurationMs={yt.duration}
          t={k}
          labels={{ searchFailed: t.songPicker.failed, saveFailed: s.saveFailed }}
          onPicked={(newLines, title) => {
            setLines(newLines);
            setSourceTitle(title);
            resetTiming();
            setPanel("none");
          }}
        />
      )}

      {/* ── Stage ────────────────────────────────────────────────────── */}
      <div
        ref={showRef}
        className={
          theater
            ? "theater fixed inset-0 z-[60] overflow-hidden bg-[#04100e] text-stage-text"
            : cn(
                "grid scroll-mt-40 gap-3",
                // Wide enough for the player's own menu (quality, speed) to be usable; "bigger video" gives it most of the row.
                showOurLyrics && (bigVideo ? "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_30rem]"),
              )
        }
      >
        {theater && sound && visual !== "off" && (
          <StageVisualizer
            mode={visual}
            step={visualStep}
            onPreset={(i) => (visualPreset.current = i)}
            ctx={sound.ctx}
            input={sound.input}
            className="absolute inset-0 h-full w-full opacity-85"
          />
        )}
        {/* Darkens the middle so the words stay readable over a bright pattern. */}
        {theater && <div aria-hidden className="stage-shade" />}
        {showOurLyrics && (
          <div
            className={
              theater
                ? // Timed words sit in the middle with a backdrop; the editor and plain text use the whole screen.
                  !editing && lines && timed
                    ? "lyrics-focus z-10"
                    : "absolute inset-0 z-10 overflow-y-auto"
                : cn(
                    "order-2 overflow-hidden rounded-lg border border-accent/30 lg:order-1",
                    (lines || editing) && "min-h-[60vh] lg:min-h-[72vh]",
                    !editing && lines && timed ? "stage-surface bg-stage bg-[image:var(--stage-backdrop)] text-stage-text" : "bg-surface/60",
                  )
            }
          >
            {editing ? (
              <div className="flex h-[60vh] flex-col gap-2 p-3 lg:h-[72vh]">
                <p className="text-sm text-muted">{s.editing}</p>
                <LinesEditor lines={editing} onChange={setEditing} getNow={() => clock.getMs()} t={t.lyricsEditor} className="flex-1" />
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={saveEditing} disabled={savingEdit}>
                    {s.save}
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(null)}>
                    {s.cancel}
                  </Button>
                  {actionError && (
                    <p role="alert" className="text-sm text-danger">
                      {actionError}
                    </p>
                  )}
                </div>
              </div>
            ) : lines && timed ? (
              <LyricsView lines={lines} getMs={getMs} labels={{ getReady: k.getReady, end: k.end }} className={theater ? "h-full" : "h-[60vh] lg:h-[72vh]"} />
            ) : lines ? (
              <div className="h-[60vh] space-y-3 overflow-y-auto p-6 text-center lg:h-[72vh]">
                <p className="text-sm text-warning">{k.notTimed}</p>
                {lines.map((l, i) => (
                  <p key={i} className="text-2xl font-semibold">
                    {l.text}
                  </p>
                ))}
              </div>
            ) : (
              // No lyrics: a compact empty state with the two ways forward, not a tall empty screen.
              <div className="lyrics-empty flex h-full min-h-56 flex-col items-center justify-center gap-4 p-6 text-center">
                <p className="text-base text-muted">{k.lyricsNotFound}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" onClick={() => setPanel("lyrics")}>
                    <Icon name="search" />
                    {k.chooseLyrics}
                  </Button>
                  <ButtonLink href={`/karaoke/${performanceId}/lyrics`} variant="secondary">
                    <Icon name="edit" />
                    {s.pasteOwn}
                  </ButtonLink>
                </div>
              </div>
            )}
          </div>
        )}

        <div
          className={
            theater
              ? cn(
                  "z-20 [&>:not(.theater-video)]:hidden",
                  // Our words on screen: the player waits in the corner. Words in the video: it takes the middle.
                  showOurLyrics ? "absolute right-3 top-3 w-[clamp(14rem,20vw,24rem)]" : "absolute left-1/2 top-1/2 w-[min(92vw,145vh)] -translate-x-1/2 -translate-y-1/2",
                )
              : cn("order-1 space-y-2 lg:order-2", !showOurLyrics && "mx-auto w-full max-w-5xl")
          }
        >
          {videoId ? (
            <div className="theater-video relative aspect-video overflow-hidden rounded-lg border border-border bg-black">
              <div ref={mountRef} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
              {yt.status === "loading" && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/80">{k.loadingPlayer}</p>}
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-border p-3 text-sm text-muted">
              <p>{noVersions ? k.noYoutube : s.noTrack}</p>
              {openTrackLink}
            </div>
          )}
          {videoId && yt.status === "error" && (
            <div role="status" className="space-y-2 rounded-lg border border-warning/50 bg-warning/5 p-3 text-sm">
              <p>{embedBlocked ? k.embedBlocked : k.playerFailed}</p>
              {openTrackLink}
            </div>
          )}
          {mode === "singer" && <Badge tone="success">{s.modeSingerHint}</Badge>}
          {mode === "minus" && showOurLyrics && lines && timed && <p className="text-sm text-warning">{s.minusDrift}</p>}
        </div>
        {theater && (
          <TheaterBar
            playing={!!playing}
            onPlayPause={() => (playing ? clock.pause() : clock.play())}
            onRestart={() => clock.seekMs(0)}
            volume={videoId ? volume : null}
            onVolume={changeVolume}
            mode={visual}
            onMode={setVisual}
            onNext={() => setVisualStep((n) => n + 1)}
            canListen={!onAirSound && !own.listening}
            onListen={() => void own.listen()}
            listenFailed={own.failed}
            native={native}
            onNative={onAirSound ? undefined : goNative}
            onExit={closeTheater}
            t={t}
          />
        )}
      </div>
    </div>
  );
}

function TrackLinkForm({ performanceId, current, currentHasLyrics, t, onDone }: { performanceId: string; current: string; currentHasLyrics: boolean; t: Dictionary; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(current);
  const [hasLyrics, setHasLyrics] = useState(currentHasLyrics);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <div className="drawer-tile">
        <Button variant="secondary" className={tileKey} aria-expanded={false} onClick={() => setOpen(true)}>
          <Icon name="playSolid" />
          {t.karaoke.changeTrack}
        </Button>
        <p className="drawer-hint">{t.karaoke.changeTrackHint}</p>
      </div>
    );
  return (
    <form
      className="drawer-tile col-span-full space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await changeTrackAction(performanceId, url, hasLyrics).catch(() => ({ ok: false as const, error: "generic" as const }));
          if (r.ok) {
            setOpen(false);
            onDone();
          } else setError(r.error === "invalidUrl" ? t.karaoke.invalidUrl : t.karaoke.changeFailed);
        });
      }}
    >
      <label htmlFor={`track-url-${performanceId}`} className="block font-semibold">
        {t.karaoke.changeTrack}
      </label>
      <p id={`track-url-hint-${performanceId}`} className="drawer-hint">
        {t.karaoke.changeTrackHint}
      </p>
      <Input
        id={`track-url-${performanceId}`}
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-describedby={`track-url-hint-${performanceId}`}
        aria-invalid={error ? true : undefined}
        className="text-base"
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={hasLyrics} onChange={(e) => setHasLyrics(e.target.checked)} className="accent-[var(--color-accent)]" />
        {t.karaoke.videoHasLyrics}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" type="submit" disabled={pending}>
          {t.karaoke.save}
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)}>
          {t.stage.cancel}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function LyricsPicker({
  performanceId,
  defaultQuery,
  videoDurationMs,
  t,
  labels,
  onPicked,
}: {
  performanceId: string;
  defaultQuery: string;
  videoDurationMs: number;
  t: Dictionary["karaoke"];
  labels: { searchFailed: string; saveFailed: string };
  onPicked: (lines: LyricLine[], title: string) => void;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<LrclibCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const search = () =>
    start(async () => {
      setError(null);
      const r = await searchLyricsCandidates(performanceId, query).catch(() => null);
      setResults(r?.ok ? r.candidates : []);
      if (!r?.ok) setError(labels.searchFailed);
    });
  useEffect(() => {
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);
  // Closest length first; until the video length is known keep the server's order (synced lyrics first).
  const sorted = [...(results ?? [])];
  if (videoDurationMs > 0) sorted.sort((a, b) => Math.abs(a.durationSec * 1000 - videoDurationMs) - Math.abs(b.durationSec * 1000 - videoDurationMs));
  return (
    <div className="space-y-3 rounded-lg border border-accent/40 bg-surface p-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.searchLyrics} aria-label={t.searchLyrics} className="h-9 text-sm" />
        <Button size="sm" type="submit" disabled={pending}>
          {t.search}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {pending || results === null ? (
        <p role="status" className="animate-pulse text-sm text-muted motion-reduce:animate-none">
          {t.findingLyrics}
        </p>
      ) : sorted.length === 0 ? (
        !error && <p className="text-sm text-muted">{t.noResults}</p>
      ) : (
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {sorted.map((c) => {
            const same = videoDurationMs > 0 && Math.abs(c.durationSec * 1000 - videoDurationMs) <= 2500;
            return (
              <li key={c.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.title}</p>
                  <p className="truncate text-sm text-muted">
                    {c.artist}
                    {c.album ? ` · ${c.album}` : ""}
                  </p>
                </div>
                <span className={cn("font-mono text-xs", same ? "text-success" : "text-muted")}>
                  {same && <Icon name="check" size={14} className="mr-1 inline" />}
                  {mmss(c.durationSec * 1000)}
                </span>
                {!c.synced && <Badge>{t.plainOnly}</Badge>}
                <Button
                  size="sm"
                  variant={same ? "primary" : "secondary"}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      setError(null);
                      const r = await importLyricsCandidate(performanceId, c.id).catch(() => null);
                      if (r?.ok) onPicked(r.lines, r.sourceTitle);
                      else setError(labels.saveFailed);
                    })
                  }
                >
                  {t.use}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
