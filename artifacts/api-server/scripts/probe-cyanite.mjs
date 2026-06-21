// Probe Cyanite: analiza una canción por URL de YouTube y reporta mood/energy/bpm.
// Uso:  CYANITE_ACCESS_TOKEN=... node artifacts/api-server/scripts/probe-cyanite.mjs "<youtube-url>"
//
// Flujo: youTubeTrackEnqueue -> poll libraryTrack.audioAnalysisV7 hasta Finished.
// Los resultados son análisis del AUDIO (no contenido Musixmatch) => se pueden cachear.

const TOKEN = process.env.CYANITE_ACCESS_TOKEN;
if (!TOKEN) {
  console.error("❌ Falta CYANITE_ACCESS_TOKEN");
  process.exit(1);
}
const URL_IN = process.argv[2] || "https://www.youtube.com/watch?v=K4DyBUG242c"; // Cartoon - On & On [NCS]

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

const ENQUEUE = `
mutation Enqueue($input: YouTubeTrackEnqueueInput!) {
  youTubeTrackEnqueue(input: $input) {
    __typename
    ... on YouTubeTrackEnqueueSuccess { enqueuedLibraryTrack { id title } }
    ... on YouTubeTrackEnqueueError { message }
  }
}`;

const POLL = `
query Track($id: ID!) {
  libraryTrack(id: $id) {
    __typename
    ... on LibraryTrack {
    id
    title
    audioAnalysisV7 {
      __typename
      ... on AudioAnalysisV7Finished {
        result {
          mood { aggressive calm chilled dark energetic epic happy romantic sad scary sexy ethereal uplifting }
          moodTags
          valence
          arousal
          energyLevel
          energyDynamics
          emotionalProfile
          genreTags
          bpmPrediction { value confidence }
          keyPrediction { value confidence }
          timeSignature
          transformerCaption
          voiceoverExists
        }
      }
      ... on AudioAnalysisV7Failed { __typename }
    }
    }
  }
}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log("🎧 Enqueue (YouTube):", URL_IN);
  const enq = await gql(ENQUEUE, { input: { videoUrl: URL_IN } });
  const res = enq.youTubeTrackEnqueue;
  if (res.__typename !== "YouTubeTrackEnqueueSuccess") {
    console.error("❌ enqueue falló:", res.__typename, res.message || "");
    process.exit(1);
  }
  const id = res.enqueuedLibraryTrack.id;
  console.log("   libraryTrack id:", id, "| título:", res.enqueuedLibraryTrack.title);

  // poll hasta Finished/Failed (máx ~3 min)
  let result = null;
  for (let i = 0; i < 36; i++) {
    await sleep(5000);
    const d = await gql(POLL, { id });
    const a = d.libraryTrack.audioAnalysisV7;
    process.stdout.write(`   [${(i + 1) * 5}s] ${a.__typename}\n`);
    if (a.__typename === "AudioAnalysisV7Finished") { result = a.result; break; }
    if (a.__typename === "AudioAnalysisV7Failed") { console.error("❌ análisis falló"); process.exit(1); }
  }
  if (!result) { console.error("⏱️ timeout esperando el análisis"); process.exit(1); }

  // reportar
  const moods = Object.entries(result.mood).sort((a, b) => b[1] - a[1]);
  console.log("\n========== RESULTADO ==========");
  console.log("moodTags:", result.moodTags.join(", "));
  console.log("top moods:", moods.slice(0, 5).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(", "));
  console.log("valence:", result.valence?.toFixed(3), "| arousal:", result.arousal?.toFixed(3));
  console.log("energyLevel:", result.energyLevel, "| energyDynamics:", result.energyDynamics, "| emotionalProfile:", result.emotionalProfile);
  console.log("genreTags:", (result.genreTags || []).join(", "));
  console.log("BPM:", result.bpmPrediction?.value, "(conf", result.bpmPrediction?.confidence, ") | key:", result.keyPrediction?.value, "| timeSig:", result.timeSignature);
  console.log("voiceover:", result.voiceoverExists);
  console.log("caption:", result.transformerCaption);
  console.log("================================");
})().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
