import { existsSync } from "node:fs";
import path from "node:path";
import express, { type Express } from "express";
import cors from "cors";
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

// In production we serve the Expo web export (the static demo app) from the same
// origin as /api, so the public demo URL hosts BOTH the app and the live lyrics
// API. The app's API client uses relative /api paths (same-origin) when no base
// URL is set, so no client config is needed. WEB_DIST_DIR points at the export.
const webDistDir = process.env["WEB_DIST_DIR"];
if (webDistDir && existsSync(webDistDir)) {
  logger.info({ webDistDir }, "Serving static web export");
  app.use(express.static(webDistDir));
  // SPA fallback: any non-/api GET returns index.html so client routing works.
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(path.join(webDistDir, "index.html"));
  });
}

export default app;
