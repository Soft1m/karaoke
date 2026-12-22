"use server";
import { AccessToken } from "livekit-server-sdk";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/session";
import { getActiveEvent } from "@/lib/data/events";
import { getKaraokeData } from "@/lib/data/karaoke";
import { canGoLive } from "@/lib/domain/live";
import type { LyricLine } from "@/lib/domain/lyrics";

type TokenOk = { ok: true; url: string; token: string; room: string };
type TokenResult = TokenOk | { ok: false; error: "notConfigured" | "forbidden" | "noEvent" };
type PerformerTokenResult = TokenOk | { ok: false; error: "notConfigured" | "forbidden" | "notYourTurn" };

function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  return url && key && secret ? { url, key, secret } : null;
}

const roomFor = (eventId: string) => `stage-${eventId}`;

async function mint(
  cfg: NonNullable<ReturnType<typeof config>>,
  opts: { room: string; identity: string; name: string; metadata?: string; canPublish: boolean; canSubscribe: boolean; ttl?: string },
) {
  const at = new AccessToken(cfg.key, cfg.secret, { identity: opts.identity, name: opts.name, metadata: opts.metadata, ttl: opts.ttl ?? "6h" });
  at.addGrant({ roomJoin: true, room: opts.room, canPublish: opts.canPublish, canSubscribe: opts.canSubscribe, canPublishData: true });
  return at.toJwt();
}

/** Performer: may publish voice, music and picture of their own performance, only while it is next or on stage. */
export async function getPerformerLiveToken(performanceId: string): Promise<PerformerTokenResult> {
  const cfg = config();
  if (!cfg) return { ok: false, error: "notConfigured" };
  const user = await getCurrentUser();
  if (user?.profile.status !== "active") return { ok: false, error: "forbidden" };
  const data = await getKaraokeData(performanceId, user);
  if (!data) return { ok: false, error: "forbidden" };
  const supabase = await createClient();
  const { data: p } = await supabase.from("performances").select("event_id, application_status, queue_status").eq("id", performanceId).maybeSingle();
  if (!p) return { ok: false, error: "forbidden" };
  if (!canGoLive(p)) return { ok: false, error: "notYourTurn" };
  const room = roomFor(p.event_id);
  const metadata = JSON.stringify({
    performanceId,
    song: `${data.performance.song_title} — ${data.performance.artist}`,
    performers: [data.performance.owner_display_name, ...data.performance.participants].join(", "),
  });
  const token = await mint(cfg, {
    room,
    identity: `performer:${user.id}:${performanceId}`,
    name: user.profile.display_name || data.performance.owner_display_name,
    metadata,
    canPublish: true,
    // Only the first connection checks the expiry; LiveKit refreshes the token of a connected client itself, so
    // reconnects keep working while an unused token soon becomes worthless.
    ttl: "10m",
    canSubscribe: true, // needed to receive the host's mix adjustments; the performer client doesn't auto-subscribe to audio
  });
  return { ok: true, url: cfg.url, token, room };
}

/** Host (admin): listens to whoever is live on the active event's stage. */
export async function getHostLiveToken(): Promise<TokenResult> {
  const cfg = config();
  if (!cfg) return { ok: false, error: "notConfigured" };
  const user = await getCurrentUser();
  if (!user?.isAdmin) return { ok: false, error: "forbidden" };
  const event = await getActiveEvent();
  if (!event) return { ok: false, error: "noEvent" };
  const room = roomFor(event.id);
  const token = await mint(cfg, { room, identity: `host:${user.id}:${Date.now()}`, name: "Host", canPublish: false, canSubscribe: true });
  return { ok: true, url: cfg.url, token, room };
}

/** Host: lyrics of the performance that is live, in lyric time (the performer sends lyric-time positions). */
export async function getStageLyrics(performanceId: string): Promise<LyricLine[] | null> {
  const user = await getCurrentUser();
  if (!user?.isAdmin) return null;
  const data = await getKaraokeData(performanceId, user);
  return data?.lyrics?.lines ?? null;
}
