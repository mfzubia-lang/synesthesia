import express, { type Express } from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// Serve the Expo web build so judges can try the app in a browser (no Expo Go
// needed). Static assets are content-hashed; index.html is never cached so the
// SPA router always gets the latest shell. /api routes are matched first, so
// they're never shadowed by the static handler.
const webDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../synesthesia/dist",
);
app.use(express.static(webDist, { index: "index.html", maxAge: "1y", immutable: true }));
// SPA fallback: any non-asset, non-API request returns index.html
app.use((_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(path.join(webDist, "index.html"));
});

export default app;
