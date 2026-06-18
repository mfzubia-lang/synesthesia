// Dev reverse proxy: one public origin for both the Expo app and the API.
//   /api/*  -> api-server (localhost:5055)
//   else    -> Metro dev server (localhost:METRO_PORT)
// Put a single ngrok tunnel in front of this (ngrok http 7000) so the phone
// reaches both the app bundle and the lyrics API through one host.
import http from "node:http";

const PORT = Number(process.env.PROXY_PORT ?? 7000);
const METRO = { host: "127.0.0.1", port: Number(process.env.METRO_PORT ?? 18676) };
const API = { host: "127.0.0.1", port: Number(process.env.API_PORT ?? 5055) };

const server = http.createServer((req, res) => {
  const target = req.url?.startsWith("/api/") ? API : METRO;
  const proxyReq = http.request(
    { host: target.host, port: target.port, method: req.method, path: req.url, headers: req.headers },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on("error", (e) => {
    res.writeHead(502, { "content-type": "text/plain" });
    res.end(`proxy error -> ${target.host}:${target.port}: ${e.message}`);
  });
  req.pipe(proxyReq);
});

server.listen(PORT, () => console.log(`dev-proxy on ${PORT} (api->${API.port}, metro->${METRO.port})`));
