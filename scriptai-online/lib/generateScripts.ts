import { GoogleGenAI, Type } from "@google/genai";
import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

export interface GeneratedScripts {
  verticalScript: string;
  horizontalScript: string;
  narratedStory: string;
}

export interface GenerateScriptsResult {
  title: string;
  scripts: GeneratedScripts;
}

export async function generateScriptsFromUrl(rawUrl: string): Promise<GenerateScriptsResult> {
  const url = rawUrl?.trim();
  if (!url) {
    throw new Error("URL is required");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("URL inválida. Certifique-se de incluir http:// ou https://");
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("A URL deve começar com http:// ou https://");
  }

  // 1. Fetch the URL content
  const response = await fetch(parsedUrl.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch the article: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();

  // 2. Extract article text using Readability
  let title = "Notícia";
  let textContent = "";

  try {
    const dom = new JSDOM(html, { url: parsedUrl.toString() });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    if (article && article.textContent) {
      title = article.title || title;
      textContent = article.textContent;
    } else {
      throw new Error("Readability could not extract content");
    }
  } catch (err) {
    console.warn("Readability failed, falling back to simple extraction:", err);
    const stripped = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    textContent = stripped;

    const titleMatch = html.match(/<title>([^<]*)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      title = titleMatch[1].trim();
    }
  }

  textContent = textContent.trim().substring(0, 40000);
  if (!textContent || textContent.length < 80) {
    throw new Error(
      "Não foi possível extrair texto suficiente dessa página. O site pode exigir login ou bloquear leitura automática."
    );
  }

  // 3. Initialize Gemini
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY não configurada. Adicione a variável de ambiente GEMINI_API_KEY nas configurações da hospedagem ou no arquivo .env."
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  // 4. Call Gemini with retry and fallback
  const prompt = `Com base na seguinte notícia, atue como um especialista em roteiros para vídeos de redes sociais e crie três roteiros em português do Brasil:

1. Roteiro Vertical (TikTok/Reels/Shorts): Rápido, com gancho forte nos primeiros 3 segundos, linguagem dinâmica e duração máxima de 60 segundos. Indique recursos visuais (b-roll) e inclua sugestões específicas de imagens (como prompts para IAs geradoras de imagem ou descrições para bancos de imagens) para cada cena.
2. Roteiro Horizontal (YouTube/Facebook): Roteiro aprofundado para um vídeo longo, com duração estimada entre 10 e 15 minutos. Deve ser muito detalhado, com introdução envolvente, desenvolvimento profundo e extenso da notícia (dividido em blocos/tópicos) e call to action no final. Indique recursos visuais e inclua sugestões específicas de imagens (como prompts para IAs geradoras de imagem ou descrições para bancos de imagens) para cada bloco.
3. História Narrada: Um roteiro de história narrada, estilo storytelling/podcast ou vídeo ensaio, com linguagem imersiva, narrativa envolvente, descrições de ambientação sonora e sugestões de imagens/vídeos (prompts em inglês para IAs) para cada momento chave da narrativa.

Notícia:
Título: ${title}
Texto:
${textContent}`;

  const schemaConfig = {
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        verticalScript: {
          type: Type.STRING,
          description: "O roteiro completo para vídeo vertical, formatado com Markdown.",
        },
        horizontalScript: {
          type: Type.STRING,
          description: "O roteiro completo para vídeo horizontal, formatado com Markdown.",
        },
        narratedStory: {
          type: Type.STRING,
          description: "O roteiro completo para história narrada, formatado com Markdown.",
        },
      },
      required: ["verticalScript", "horizontalScript", "narratedStory"],
    },
  };

  const candidateModels = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
  let aiResponse: any = null;
  let lastError: any = null;

  for (const modelName of candidateModels) {
    let attempts = 0;
    const maxAttempts = 2;

    while (attempts < maxAttempts) {
      attempts++;
      try {
        console.log(`[Gemini] Calling model ${modelName} (attempt ${attempts}/${maxAttempts})...`);
        aiResponse = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: schemaConfig,
        });
        if (aiResponse && aiResponse.text) {
          break;
        }
      } catch (err: any) {
        lastError = err;
        const errStr = String(err?.message || err);
        const isTransient =
          errStr.includes("503") ||
          errStr.includes("UNAVAILABLE") ||
          errStr.includes("high demand") ||
          errStr.includes("429") ||
          errStr.includes("RESOURCE_EXHAUSTED");

        console.warn(`[Gemini] Error with ${modelName} (attempt ${attempts}):`, errStr);

        if (isTransient && attempts < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 1500 * attempts));
          continue;
        } else {
          break;
        }
      }
    }

    if (aiResponse && aiResponse.text) {
      break;
    }
  }

  if (!aiResponse || !aiResponse.text) {
    throw lastError || new Error("Não foi possível obter resposta dos modelos de IA.");
  }

  const scripts = JSON.parse(aiResponse.text.trim()) as GeneratedScripts;
  return { title, scripts };
}

export function formatApiErrorMessage(error: any): string {
  let clientMessage = error?.message || "Falha ao gerar os roteiros.";

  try {
    if (typeof clientMessage === "string" && clientMessage.trim().startsWith("{")) {
      const parsed = JSON.parse(clientMessage);
      if (parsed?.error?.message) {
        clientMessage = parsed.error.message;
      }
    }
  } catch {
    // keep clientMessage as is
  }

  if (
    clientMessage.includes("503") ||
    clientMessage.includes("UNAVAILABLE") ||
    clientMessage.includes("high demand")
  ) {
    return "O serviço de IA do Google está enfrentando uma alta demanda temporária neste momento. Por favor, aguarde alguns instantes e tente clicar em Gerar novamente.";
  }
  if (clientMessage.includes("429") || clientMessage.includes("quota")) {
    return "Limite temporário de requisições atingido. Aguarde alguns segundos e tente novamente.";
  }
  if (clientMessage.includes("Failed to fetch the article")) {
    return "Não foi possível carregar a notícia do link fornecido. O site pode estar bloqueando leitura automatizada. Experimente outra fonte ou notícia.";
  }

  return clientMessage;
}
