// Uploads the bundled MP3s to Cyanite, waits for AudioAnalysisV7, and emits:
//   1) constants/songSegments.ts  (per-15s color timeline)
//   2) a printed SONGS snippet (mood/valence/arousal/bpm) to paste into app/index.tsx
//
// Why upload (vs the YouTube path in probe-cyanite.mjs): we analyze the EXACT
// bundled recording, so the color segments line up with playback to the second.
// Cyanite analysis is audio-derived (no Musixmatch content) => safe to cache.
//
// Usage: CYANITE_ACCESS_TOKEN=... node scripts/gen-tracks.mjs
import { writeFileSync, readFileSync } from "node:fs";

const TOKEN = process.env.CYANITE_ACCESS_TOKEN;
if (!TOKEN) { console.error("❌ Falta CYANITE_ACCESS_TOKEN"); process.exit(1); }

// title (must match app SONGS + SONG_SEGMENTS keys) -> bundled mp3
const TRACKS = [
  { title: "She Dreams In Blue", file: "../assets/audio/she-dreams-in-blue.mp3" },
  { title: "Coffee", file: "../assets/audio/coffee.mp3" },
  { title: "Gravity", file: "../assets/audio/gravity.mp3" },
];

const MOOD_TAGS = ["aggressive","calm","chilled","dark","energetic","epic","happy","romantic","sad","scary","sexy","ethereal","uplifting"];

async function gql(query, variables) {
  const r = await fetch("https://api.cyanite.ai/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + TOKEN },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error("GraphQL: " + JSON.stringify(j.errors));
  return j.data;
}

const UPLOAD_REQ = `mutation { fileUploadRequest { id uploadUrl } }`;
const CREATE = `
mutation Create($input: LibraryTrackCreateInput!) {
  libraryTrackCreate(input: $input) {
    __typename
    ... on LibraryTrackCreateSuccess { createdLibraryTrack { id title } }
    ... on LibraryTrackCreateError { code message }
  }
}`;
const POLL = `
query Track($id: ID!) {
  libraryTrack(id: $id) {
    ... on LibraryTrack {
      id title
      audioAnalysisV7 {
        __typename
        ... on AudioAnalysisV7Finished {
          result {
            mood { ${MOOD_TAGS.join(" ")} }
            valence arousal
            bpmPrediction { value confidence }
            voiceoverExists
            segments {
              timestamps
              valence
              arousal
              mood { ${MOOD_TAGS.join(" ")} }
            }
          }
        }
        ... on AudioAnalysisV7Failed { __typename }
      }
    }
  }
}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n) => Math.round(n * 1000) / 1000;

async function analyzeOne({ title, file }) {
  const url = new URL(file, import.meta.url);
  const buf = readFileSync(url);
  console.log(`\n🎧 ${title} — subiendo ${(buf.length / 1e6).toFixed(1)}MB…`);

  const { fileUploadRequest: up } = await gql(UPLOAD_REQ, {});
  const putRes = await fetch(up.uploadUrl, { method: "PUT", body: buf });
  if (!putRes.ok) throw new Error(`PUT upload falló (${putRes.status})`);

  const cr = (await gql(CREATE, { input: { uploadId: up.id, title } })).libraryTrackCreate;
  if (cr.__typename !== "LibraryTrackCreateSuccess") {
    throw new Error(`create falló: ${cr.code} ${cr.message}`);
  }
  const id = cr.createdLibraryTrack.id;
  console.log(`   libraryTrack id=${id} | analizando…`);

  let result = null;
  for (let i = 0; i < 60; i++) {
    await sleep(5000);
    const a = (await gql(POLL, { id })).libraryTrack.audioAnalysisV7;
    if (a.__typename === "AudioAnalysisV7Finished") { result = a.result; break; }
    if (a.__typename === "AudioAnalysisV7Failed") throw new Error("análisis falló");
    if (i % 3 === 0) process.stdout.write(`   [${(i + 1) * 5}s] ${a.__typename}\n`);
  }
  if (!result) throw new Error("timeout esperando análisis");
  return { id, result };
}

(async () => {
  const segOut = {};
  const songsOut = [];

  for (const t of TRACKS) {
    const { id, result } = await analyzeOne(t);

    // aggregate mood -> SONGS.mood (keep tags > 0.1, top-6, rounded)
    const agg = Object.entries(result.mood)
      .filter(([, v]) => v != null)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .filter(([, v]) => v > 0.1)
      .map(([k, v]) => [k, round(v)]);
    songsOut.push({
      title: t.title,
      bpm: Math.round(result.bpmPrediction?.value ?? 0),
      valence: round(result.valence),
      arousal: round(result.arousal),
      mood: Object.fromEntries(agg),
      voiceover: result.voiceoverExists,
    });

    // per-segment color timeline -> songSegments.ts
    const s = result.segments;
    const n = s.timestamps.length;
    const stops = [];
    for (let i = 0; i < n; i++) {
      const end = s.timestamps[i];
      const start = i === 0 ? 0 : s.timestamps[i - 1];
      const mood = {};
      for (const tag of MOOD_TAGS) {
        const v = s.mood[tag]?.[i] ?? 0;
        if (v > 0.001) mood[tag] = round(v);
      }
      stops.push({ t: round((start + end) / 2), valence: round(s.valence[i]), arousal: round(s.arousal[i]), mood });
    }
    segOut[t.title] = stops;
    console.log(`   ✓ ${n} segmentos | bpm=${songsOut.at(-1).bpm} valence=${songsOut.at(-1).valence} arousal=${songsOut.at(-1).arousal}`);
  }

  const header = `// AUTO-GENERATED by scripts/gen-tracks.mjs from Cyanite segment analysis.\n// Per-song color timeline: each stop is a 15s window midpoint with its mood +\n// valence/arousal. The app feeds these to moodToColors and interpolates between\n// stops by playback time, so the background evolves across the song. Re-run the\n// generator to refresh. Do NOT edit by hand.\n`;
  const body = `import type { MoodScores } from "./moodColors";\n\nexport type SegmentStop = { t: number; valence: number; arousal: number; mood: MoodScores };\n\nexport const SONG_SEGMENTS: Record<string, SegmentStop[]> = ${JSON.stringify(segOut, null, 2)};\n`;
  writeFileSync(new URL("../constants/songSegments.ts", import.meta.url), header + "\n" + body);
  console.log("\n→ escrito constants/songSegments.ts");

  console.log("\n===== PEGAR EN app/index.tsx (campos por canción) =====");
  for (const s of songsOut) {
    const moodStr = Object.entries(s.mood).map(([k, v]) => `${k}: ${v}`).join(", ");
    console.log(`\n  // ${s.title}  (voiceover=${s.voiceover})`);
    console.log(`  mood: { ${moodStr} } as MoodScores,`);
    console.log(`  valence: ${s.valence},`);
    console.log(`  arousal: ${s.arousal},`);
    console.log(`  bpm: ${s.bpm},`);
  }
  console.log("\n========================================================");
})().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
