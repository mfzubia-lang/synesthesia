import { Router, type IRouter } from "express";
import { GetLyricsQueryParams, GetLyricsResponse } from "@workspace/api-zod";
import { getLyrics, MusixmatchNotConfiguredError } from "../lib/musixmatch";

const router: IRouter = Router();

router.get("/lyrics", async (req, res) => {
  const parsed = GetLyricsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: "invalid_query",
      detail: "Query param 'track' is required.",
    });
  }

  try {
    const result = await getLyrics(parsed.data.track, parsed.data.artist);
    const data = GetLyricsResponse.parse(result);
    return res.json(data);
  } catch (err) {
    if (err instanceof MusixmatchNotConfiguredError) {
      return res.status(503).json({
        error: "musixmatch_not_configured",
        detail: "MUSIXMATCH_API_KEY is not set on the server.",
      });
    }
    req.log.error({ err }, "getLyrics failed");
    return res.status(502).json({
      error: "musixmatch_error",
      detail: "Failed to fetch lyrics from Musixmatch.",
    });
  }
});

export default router;
