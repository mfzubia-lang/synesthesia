const { getDefaultConfig } = require("expo/metro-config");
const http = require("node:http");

// Proxy /api/* to the api-server so the phone reaches BOTH the JS bundle and the
// lyrics API through one origin (Metro's port). With `expo start --tunnel` that
// origin is a public *.exp.direct URL, so no separate API tunnel is needed.
const API_PORT = Number(process.env.API_PORT ?? 8080);

const config = getDefaultConfig(__dirname);

config.server.enhanceMiddleware = (metroMiddleware) => {
  return (req, res, next) => {
    if (req.url && req.url.startsWith("/api/")) {
      const proxyReq = http.request(
        {
          host: "127.0.0.1",
          port: API_PORT,
          method: req.method,
          path: req.url,
          headers: { ...req.headers, host: `127.0.0.1:${API_PORT}` },
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
          proxyRes.pipe(res);
        },
      );
      proxyReq.on("error", (e) => {
        res.writeHead(502, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "api_proxy_error", detail: e.message }));
      });
      req.pipe(proxyReq);
      return;
    }
    return metroMiddleware(req, res, next);
  };
};

module.exports = config;
