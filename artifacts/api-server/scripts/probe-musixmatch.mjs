// Probe Musixmatch API: reporta qué devuelve tu API key por cada canción.
// NO almacena letras (regla del concurso): solo imprime disponibilidad/estructura/status codes.
//
// Uso:
//   MUSIXMATCH_API_KEY=... node artifacts/api-server/scripts/probe-musixmatch.mjs
//   (o, con el secret en Replit, simplemente: node artifacts/api-server/scripts/probe-musixmatch.mjs)
//
// Podés pasar canciones por CLI:  node probe-musixmatch.mjs "Título|Artista" "Otro|Artista"
// Si no pasás ninguna, usa la lista CANDIDATES de abajo.

const API_KEY = process.env.MUSIXMATCH_API_KEY || process.env.MUSIXMATCH_PRO_API_KEY;
const BASE = "https://api.musixmatch.com/ws/1.1";

if (!API_KEY) {
  console.error("❌ Falta MUSIXMATCH_API_KEY en el entorno (cargala en Replit → Tools → Secrets).");
  process.exit(1);
}

// Lista por defecto: mezcla de mainstream (para ver qué permite tu PLAN) y candidatas CC/royalty-free.
const CANDIDATES = [
  // mainstream — casi seguro tienen richsync en la base de Musixmatch (probamos el plan):
  "Shape of You|Ed Sheeran",
  "Blinding Lights|The Weeknd",
  // candidatas Creative Commons / royalty-free con voz y letra:
  "Ana|Josh Woodward",
  "Making Me Nervous|Brad Sucks",
  "Still Alive|Jonathan Coulton",
];

const songs = (process.argv.slice(2).length ? process.argv.slice(2) : CANDIDATES).map((s) => {
  const [title, artist] = s.split("|");
  return { title: (title || "").trim(), artist: (artist || "").trim() };
});

async function call(endpoint, params) {
  const url = new URL(`${BASE}/${endpoint}`);
  url.searchParams.set("apikey", API_KEY);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  try {
    const res = await fetch(url, { headers: { "User-Agent": "synesthesia-probe/1.0" } });
    const json = await res.json();
    return json?.message ?? {};
  } catch (e) {
    return { header: { status_code: -1 }, _error: e.message };
  }
}

// status_code de Musixmatch: 200 ok, 401 auth, 402 límite de uso, 403 no incluido en tu plan, 404 no encontrado
function code(msg) {
  return msg?.header?.status_code ?? "?";
}

function tag(c) {
  return ({ 200: "OK", 401: "AUTH", 402: "LIMIT", 403: "NO-PLAN", 404: "NOT-FOUND", "-1": "NET-ERR" })[c] || `code:${c}`;
}

console.log(`\n🔎 Probando ${songs.length} canciones con tu API key…\n`);

for (const { title, artist } of songs) {
  console.log(`──────────────────────────────────────────────`);
  console.log(`🎵 ${title} — ${artist}`);

  // 1) matcher.track.get → encuentra el track y sus flags
  const m = await call("matcher.track.get", { q_track: title, q_artist: artist });
  const mc = code(m);
  if (mc !== 200) {
    console.log(`   matcher.track.get: ${tag(mc)} → no se pudo identificar el track`);
    continue;
  }
  const t = m?.body?.track ?? {};
  const trackId = t.track_id;
  console.log(`   track_id=${trackId} | matched: "${t.track_name}" — "${t.artist_name}"`);
  console.log(`   flags Musixmatch: has_lyrics=${t.has_lyrics} has_subtitles=${t.has_subtitles} has_richsync=${t.has_richsync}`);
  if (t.explicit !== undefined) console.log(`   explicit=${t.explicit} | instrumental=${t.instrumental}`);

  // 2) RichSync (palabra-por-palabra)
  const rs = await call("track.richsync.get", { track_id: trackId });
  const rsc = code(rs);
  if (rsc === 200) {
    let words = "?";
    try {
      const body = JSON.parse(rs.body.richsync_body);
      const lines = body.length;
      const sampleWords = body[0]?.l?.length ?? 0;
      words = `${lines} líneas, ej. ${sampleWords} palabras/línea con timing`;
    } catch {}
    console.log(`   ▶ RICHSYNC (word-by-word): ✅ DISPONIBLE (${words})`);
  } else {
    console.log(`   ▶ RICHSYNC (word-by-word): ❌ ${tag(rsc)}`);
  }

  // 3) Subtitle (línea-por-línea, tipo LRC)
  const sub = await call("track.subtitle.get", { track_id: trackId });
  const subc = code(sub);
  if (subc === 200) {
    const len = sub?.body?.subtitle?.subtitle_length ?? "?";
    console.log(`   ▶ SUBTITLE (line-by-line): ✅ DISPONIBLE (duración ${len}s)`);
  } else {
    console.log(`   ▶ SUBTITLE (line-by-line): ❌ ${tag(subc)}`);
  }

  // 4) Mood / sentiment
  const mood = await call("track.lyrics.mood.get", { track_id: trackId });
  const moodc = code(mood);
  if (moodc === 200) {
    const list = mood?.body?.mood_list ?? [];
    const names = list.map((x) => x.label).slice(0, 5).join(", ") || "(vacío)";
    console.log(`   ▶ MOOD: ✅ ${names}`);
  } else {
    console.log(`   ▶ MOOD: ❌ ${tag(moodc)}`);
  }
}

console.log(`\n✅ Listo. Con esto elegimos las 3 mejores (que tengan richsync o al menos subtitle + mood).\n`);
