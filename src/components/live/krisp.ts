import type { Room, Track } from "livekit-client";
import type { KrispNoiseFilterProcessor } from "@livekit/krisp-noise-filter";

/**
 * LiveKit's Krisp noise filter (@livekit/krisp-noise-filter), loaded only when the performer picks it.
 *
 * What the package does (read from its source, v0.4.6):
 * - it runs in the browser: WASM + an AudioWorklet in our AudioContext, models downloaded from integrations.livekit.io;
 * - it only switches on after `onPublish(room)`: it asks the connected LiveKit Cloud project whether
 *   "enhanced noise cancellation" is allowed (with the room's token) and reports usage every 10 s;
 *   without a room, or if the project isn't allowed, it stays off. So it works on air only, never in the sound check;
 * - after 7 failed usage reports, or a processing overload, it switches itself off.
 */

const START_TIMEOUT_MS = 30_000;

/** Loads the filter code (only now) and asks whether this browser can run it. */
export async function krispSupported(): Promise<boolean> {
  try {
    const { isKrispNoiseFilterSupported } = await import("@livekit/krisp-noise-filter");
    return isKrispNoiseFilterSupported();
  } catch {
    return false;
  }
}

export type Krisp = {
  /** The cleaned microphone, to feed into the voice chain. */
  track: MediaStreamTrack;
  /** False once the filter switched itself off. */
  isActive: () => boolean;
  /** Stops the filter and gives the microphone its earlier browser settings back. Never throws. */
  destroy: () => Promise<void>;
};

/**
 * Puts Krisp on the raw microphone track (before our gate and compressor) and switches it on for this room.
 * Resolves null when it can't run — unsupported browser, download or start failed, project not allowed, too slow —
 * after cleaning up. Never throws.
 */
export async function attachKrisp(ctx: AudioContext, micTrack: MediaStreamTrack, room: Room): Promise<Krisp | null> {
  let proc: KrispNoiseFilterProcessor | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const destroy = async () => {
    try {
      await proc?.destroy();
    } catch {
      /* already gone */
    }
  };
  try {
    const { KrispNoiseFilter, isKrispNoiseFilterSupported } = await import("@livekit/krisp-noise-filter");
    if (!isKrispNoiseFilterSupported()) return null;
    const p = KrispNoiseFilter();
    proc = p;
    const started = (async () => {
      // The same steps LiveKit takes for a published track's processor (LocalAudioTrack.setProcessor, then onPublish),
      // but on the raw microphone, which we don't publish: we publish the processed voice.
      // init turns the browser's noise suppression off on the mic and builds the filter in our AudioContext.
      await p.init({ kind: "audio" as Track.Kind.Audio, track: micTrack, audioContext: ctx });
      await p.onPublish(room); // starts switching on (checks the project); doesn't wait for it
      await p.setEnabled(true); // waits for that attempt (they share a lock); tries again if it failed
      return p.isEnabled() && p.processedTrack ? p.processedTrack : null;
    })();
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), START_TIMEOUT_MS);
    });
    const track = await Promise.race([started, timeout]);
    if (!track) {
      void started.catch(() => {}).finally(destroy); // a late start must not stay on
      return null;
    }
    return { track, isActive: () => p.isEnabled(), destroy };
  } catch (e) {
    console.warn("Krisp noise filter could not start", e);
    await destroy();
    return null;
  } finally {
    clearTimeout(timer);
  }
}
