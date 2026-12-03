import { generateScriptsFromUrl, formatApiErrorMessage } from "../lib/generateScripts";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const url = body?.url;

    if (!url) {
      return res.status(400).json({ error: "URL is required" });
    }

    const result = await generateScriptsFromUrl(url);
    return res.status(200).json(result);
  } catch (error: any) {
    console.error("Error generating scripts:", error);
    return res.status(500).json({ error: formatApiErrorMessage(error) });
  }
}
