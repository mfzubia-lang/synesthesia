// Live Musixmatch client.
//
// Compliance (Musicathon rule): we fetch lyrics + timings on demand and return
// them to the caller for real-time display. We do NOT persist any Musixmatch
// content to disk or a database here.
//
// Flow: resolve track -> RichSync (word-by-word) -> fallback Subtitle (line) -> mood.

import { logger } from "./logger";

const BASE = "https://api.musixmatch.com/ws/1.1";
const TIMEOUT_MS = 10_000;

export type LyricsWord = { time: number; text: string };
export type LyricsLine = { time: number; text: string; words?: LyricsWord[] };
export type MoodTag = { label: string; value?: number };
export type TrackInfo = {
  id: number;
  name: string;
  artist: string;
  hasRichsync: boolean;
  hasSubtitles: boolean;
};
export type LyricsResult = {
  track?: TrackInfo;
  source: "richsync" | "subtitle" | "none";
  lines: LyricsLine[];
  mood: MoodTag[];
};

export class MusixmatchNotConfiguredError extends Error {
  constructor() {
    super("MUSIXMATCH_API_KEY is not set");
    this.name = "MusixmatchNotConfiguredError";
  }
}

function apiKey(): string {
  // Accept either name: MUSIXMATCH_API_KEY (canonical) or MUSIXMATCH_PRO_API_KEY
  // (the name used by the Musicathon Pro key in Replit Secrets).
  const key =
    process.env.MUSIXMATCH_API_KEY?.trim() ||
    process.env.MUSIXMATCH_PRO_API_KEY?.trim();
  if (!key) throw new MusixmatchNotConfiguredError();
  return key;
}

// Musixmatch status codes worth naming. 401 auth, 402 usage limit, 403 not in plan.
function statusTag(code: number): string {
  return (
    { 200: "ok", 401: "auth", 402: "limit", 403: "no-plan", 404: "not-found" }[
      code
    ] ?? `code:${code}`
  );
}

async function call(
  endpoint: string,
  params: Record<string, string | number>,
): Promise<{ status: number; body: any }> {
  const url = new URL(`${BASE}/${endpoint}`);
  url.searchParams.set("apikey", apiKey());
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "synesthesia/1.0" },
      signal: controller.signal,
    });
    const json: any = await res.json();
    const status = json?.message?.header?.status_code ?? res.status;
    return { status, body: json?.message?.body };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveTrack(
  track: string,
  artist?: string,
): Promise<TrackInfo | undefined> {
  const params: Record<string, string> = { q_track: track };
  if (artist) params.q_artist = artist;
  const { status, body } = await call("matcher.track.get", params);
  if (status !== 200 || !body?.track) {
    logger.warn({ status: statusTag(status), track, artist }, "matcher.track.get failed");
    return undefined;
  }
  const t = body.track;
  return {
    id: t.track_id,
    name: t.track_name,
    artist: t.artist_name,
    hasRichsync: Boolean(t.has_richsync),
    hasSubtitles: Boolean(t.has_subtitles),
  };
}

// RichSync body is a JSON array of lines:
//   { ts: lineStart, te: lineEnd, x: "full line text", l: [{ c: chunk, o: offsetFromTs }] }
function parseRichsync(richsyncBody: string): LyricsLine[] {
  const raw = JSON.parse(richsyncBody) as Array<{
    ts: number;
    te?: number;
    x: string;
    l?: Array<{ c: string; o: number }>;
  }>;
  return raw.map((line) => {
    const words = (line.l ?? [])
      .map((w) => ({ time: line.ts + w.o, text: w.c }))
      .filter((w) => w.text.trim().length > 0);
    return { time: line.ts, text: line.x, words };
  });
}

// Subtitle (mxm JSON format): [{ text: "line", time: { total: seconds } }]
function parseSubtitle(subtitleBody: string): LyricsLine[] {
  const raw = JSON.parse(subtitleBody) as Array<{
    text: string;
    time: { total: number };
  }>;
  return raw
    .filter((l) => l.text.trim().length > 0)
    .map((l) => ({ time: l.time.total, text: l.text }));
}

async function getRichsync(trackId: number): Promise<LyricsLine[] | null> {
  const { status, body } = await call("track.richsync.get", { track_id: trackId });
  if (status !== 200 || !body?.richsync?.richsync_body) {
    logger.info({ status: statusTag(status), trackId }, "richsync unavailable");
    return null;
  }
  try {
    return parseRichsync(body.richsync.richsync_body);
  } catch (err) {
    logger.warn({ err }, "failed to parse richsync_body");
    return null;
  }
}

async function getSubtitle(trackId: number): Promise<LyricsLine[] | null> {
  const { status, body } = await call("track.subtitle.get", {
    track_id: trackId,
    subtitle_format: "mxm",
  });
  if (status !== 200 || !body?.subtitle?.subtitle_body) {
    logger.info({ status: statusTag(status), trackId }, "subtitle unavailable");
    return null;
  }
  try {
    return parseSubtitle(body.subtitle.subtitle_body);
  } catch (err) {
    logger.warn({ err }, "failed to parse subtitle_body");
    return null;
  }
}

async function getMood(trackId: number): Promise<MoodTag[]> {
  const { status, body } = await call("track.lyrics.mood.get", { track_id: trackId });
  if (status !== 200) {
    logger.info({ status: statusTag(status), trackId }, "mood unavailable");
    return [];
  }
  const list = body?.mood_list ?? [];
  return list.map((m: any) => ({ label: m.label, value: m.value }));
}

/**
 * Fetch live synced lyrics + mood for a track. Prefers word-level RichSync,
 * falls back to line-level Subtitle. Returns source: "none" when neither is
 * available for this key/plan/track. Never persists anything.
 */
export async function getLyrics(track: string, artist?: string): Promise<LyricsResult> {
  const trackInfo = await resolveTrack(track, artist);
  if (!trackInfo) {
    return { source: "none", lines: [], mood: [] };
  }

  const [richsync, mood] = await Promise.all([
    getRichsync(trackInfo.id),
    getMood(trackInfo.id),
  ]);

  if (richsync && richsync.length > 0) {
    return { track: trackInfo, source: "richsync", lines: richsync, mood };
  }

  const subtitle = await getSubtitle(trackInfo.id);
  if (subtitle && subtitle.length > 0) {
    return { track: trackInfo, source: "subtitle", lines: subtitle, mood };
  }

  return { track: trackInfo, source: "none", lines: [], mood };
}
