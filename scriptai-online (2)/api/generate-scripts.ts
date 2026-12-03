import { generateScripts, formatApiErrorMessage } from "../lib/generateScripts";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const { url, text, title } = body || {};

    if (!url && !text) {
      return res.status(400).json({ error: "Informe a URL ou o texto da notícia." });
    }

    const result = await generateScripts({ url, text, title });
    return res.status(200).json(result);
  } catch (error: any) {
    console.error("Error generating scripts:", error);
    return res.status(500).json({ error: formatApiErrorMessage(error) });
  }
}
