import "dotenv/config";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { generateScripts, formatApiErrorMessage } from "./lib/generateScripts";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/generate-scripts", async (req, res) => {
    try {
      const { url, text, title } = req.body || {};
      if (!url && !text) {
        return res.status(400).json({ error: "Informe a URL ou o texto da notícia." });
      }

      const result = await generateScripts({ url, text, title });
      res.json(result);
    } catch (error: any) {
      console.error("Error generating scripts:", error);
      res.status(500).json({ error: formatApiErrorMessage(error) });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
