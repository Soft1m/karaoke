"use client";
import { useEffect, useMemo, useRef, useState } from "react";

/* Minimal typings for the YouTube IFrame Player API (https://developers.google.com/youtube/iframe_api_reference) */
type YTPlayer = {
  playVideo(): void;
  setVolume(v: number): void;
  getVolume(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
};
type YTNamespace = {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number; BUFFERING: number };
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT!);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      // Blocked (ad blocker, no network): report it, and let the next attempt load the script again.
      s.onerror = () => {
        s.remove();
        apiPromise = null;
        reject(new Error("YouTube API failed to load"));
      };
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

export type PlayerStatus = "loading" | "ready" | "playing" | "paused" | "buffering" | "ended" | "error";

/** A clock the lyrics read from; implemented by the YouTube player or a manual timer. */
export type PlaybackClock = {
  getMs(): number;
  play(): void;
  pause(): void;
  seekMs(ms: number): void;
  durationMs(): number;
};

/**
 * Mounts a YouTube player into `mountRef` and exposes a smoothed clock.
 * getCurrentTime() updates in coarse steps in some browsers, so between polls we
 * extrapolate with performance.now() — the reference is always the real player position.
 */
export function useYouTubePlayer(mountRef: React.RefObject<HTMLDivElement | null>, videoId: string | null) {
  const playerRef = useRef<YTPlayer | null>(null);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [duration, setDuration] = useState(0);
  const anchor = useRef({ ytMs: 0, at: 0, playing: false });
  // Player methods exist only after onReady — calling them earlier throws.
  const readyRef = useRef(false);

  useEffect(() => {
    if (!videoId || !mountRef.current) return;
    let cancelled = false;
    readyRef.current = false;
    // Forget the previous video: a clock left "playing" would keep the lyrics running over the new, stopped one.
    anchor.current = { ytMs: 0, at: 0, playing: false };
    setStatus("loading");
    setErrorCode(null);
    setDuration(0);
    const host = document.createElement("div");
    mountRef.current.appendChild(host);

    const onApi = (YT: YTNamespace) => {
      if (cancelled) return;
      playerRef.current = new YT.Player(host, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 1, fs: 0, iv_load_policy: 3 },
        events: {
          onReady: () => {
            if (cancelled) return;
            readyRef.current = true;
            setStatus("ready");
            setDuration((playerRef.current?.getDuration() ?? 0) * 1000);
          },
          onStateChange: ({ data }) => {
            const now = performance.now();
            let ytMs = 0;
            try {
              ytMs = (playerRef.current?.getCurrentTime() ?? 0) * 1000;
            } catch {
              /* not ready yet */
            }
            const playing = data === YT.PlayerState.PLAYING;
            anchor.current = { ytMs, at: now, playing };
            if (data === YT.PlayerState.PLAYING) setStatus("playing");
            else if (data === YT.PlayerState.PAUSED) setStatus("paused");
            else if (data === YT.PlayerState.ENDED) setStatus("ended");
            else if (data === YT.PlayerState.BUFFERING) setStatus("buffering");
            try {
              const d = playerRef.current?.getDuration();
              if (d) setDuration(d * 1000);
            } catch {
              /* not ready yet */
            }
          },
          onError: ({ data }) => {
            setErrorCode(data);
            setStatus("error");
          },
        },
      });
    };
    loadYouTubeApi().then(onApi, () => {
      if (!cancelled) setStatus("error");
    });

    return () => {
      cancelled = true;
      readyRef.current = false;
      playerRef.current?.destroy();
      playerRef.current = null;
      host.remove();
    };
  }, [videoId, mountRef]);

  const ready = () => (readyRef.current ? playerRef.current : null);

  // Stable identity: the clock only reads refs, so consumers (rAF loops, effects) don't restart every render.
  const clock = useMemo<PlaybackClock>(() => {
    const player = () => (readyRef.current ? playerRef.current : null);
    return {
      getMs() {
        const p = player();
        if (!p) return 0;
        const now = performance.now();
        const reported = safe(() => p.getCurrentTime(), 0) * 1000;
        const a = anchor.current;
        if (!a.playing) return reported;
        // Re-anchor whenever the player reports a new value; otherwise extrapolate.
        if (Math.abs(reported - a.ytMs) > 1) {
          const extrapolated = a.ytMs + (now - a.at);
          // Accept the player's value unless it's a stale step behind our estimate (< 300 ms).
          if (reported > extrapolated || extrapolated - reported > 300) anchor.current = { ytMs: reported, at: now, playing: true };
          else return extrapolated;
        }
        return anchor.current.ytMs + (now - anchor.current.at);
      },
      play: () => safe(() => player()?.playVideo(), undefined),
      pause: () => safe(() => player()?.pauseVideo(), undefined),
      seekMs: (ms) => {
        safe(() => player()?.seekTo(Math.max(0, ms) / 1000, true), undefined);
        anchor.current = { ytMs: Math.max(0, ms), at: performance.now(), playing: anchor.current.playing };
      },
      durationMs: () => safe(() => player()?.getDuration() ?? 0, 0) * 1000,
    };
  }, []);

  const setVolume = (v: number) =>
    safe(() => {
      const p = ready();
      if (!p) return;
      const vol = Math.max(0, Math.min(100, Math.round(v)));
      p.setVolume(vol);
      if (vol === 0) p.mute();
      else if (p.isMuted()) p.unMute();
    }, undefined);
  const getVolume = () => safe(() => (ready()?.isMuted() ? 0 : (ready()?.getVolume() ?? 100)), 100);

  return { status, errorCode, duration, clock, setVolume, getVolume };
}

/** Fallback when there is no embeddable video: a plain stopwatch. */
export function useManualClock() {
  const state = useRef({ startedAt: 0, base: 0, running: false });
  const [running, setRunning] = useState(false);
  const clock = useMemo<PlaybackClock>(() => {
    const c: PlaybackClock = {
      getMs: () => (state.current.running ? state.current.base + performance.now() - state.current.startedAt : state.current.base),
      play: () => {
        if (state.current.running) return;
        state.current = { ...state.current, startedAt: performance.now(), running: true };
        setRunning(true);
      },
      pause: () => {
        if (!state.current.running) return;
        state.current = { base: c.getMs(), startedAt: 0, running: false };
        setRunning(false);
      },
      seekMs: (ms) => {
        state.current = { ...state.current, base: Math.max(0, ms), startedAt: performance.now() };
      },
      durationMs: () => 0,
    };
    return c;
  }, []);
  return { running, clock };
}
