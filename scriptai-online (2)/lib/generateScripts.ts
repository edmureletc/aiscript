import { GoogleGenAI, Type } from "@google/genai";

export interface GeneratedScripts {
  verticalScript: string;
  horizontalScript: string;
  narratedStory: string;
}

export interface GenerateScriptsResult {
  title: string;
  scripts: GeneratedScripts;
}

export interface GenerateScriptsInput {
  url?: string;
  text?: string;
  title?: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  laquo: "«",
  raquo: "»",
  hellip: "...",
  aacute: "á",
  Aacute: "Á",
  agrave: "à",
  Agrave: "À",
  acirc: "â",
  Acirc: "Â",
  atilde: "ã",
  Atilde: "Ã",
  eacute: "é",
  Eacute: "É",
  ecirc: "ê",
  Ecirc: "Ê",
  iacute: "í",
  Iacute: "Í",
  oacute: "ó",
  Oacute: "Ó",
  ocirc: "ô",
  Ocirc: "Ô",
  otilde: "õ",
  Otilde: "Õ",
  uacute: "ú",
  Uacute: "Ú",
  uuml: "ü",
  Uuml: "Ü",
  ccedil: "ç",
  Ccedil: "Ç",
  ordm: "º",
  ordf: "ª",
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full);
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, " ")
      .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, " ")
      .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|br|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

function extractFromJsonLd(html: string): { title?: string; body?: string } {
  const matches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of matches) {
    try {
      const raw = JSON.parse(match[1].trim());
      const items = Array.isArray(raw) ? raw : raw["@graph"] ? raw["@graph"] : [raw];
      for (const item of items) {
        if (item && typeof item === "object" && typeof item.articleBody === "string" && item.articleBody.length > 150) {
          return {
            title: typeof item.headline === "string" ? decodeHtmlEntities(item.headline) : undefined,
            body: decodeHtmlEntities(item.articleBody),
          };
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return {};
}

function extractArticleFromHtml(html: string): { title: string; textContent: string } {
  const ld = extractFromJsonLd(html);

  const ogTitleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const title =
    ld.title ||
    (ogTitleMatch?.[1] ? decodeHtmlEntities(ogTitleMatch[1].trim()) : "") ||
    (h1Match?.[1] ? stripTags(h1Match[1]) : "") ||
    (titleTagMatch?.[1] ? stripTags(titleTagMatch[1]) : "") ||
    "Notícia";

  if (ld.body) {
    return { title, textContent: ld.body };
  }

  // Remove noisy layout sections before extracting paragraphs
  const cleanedHtml = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, " ");

  const articleMatch = cleanedHtml.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = cleanedHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const targetHtml = articleMatch?.[1] || mainMatch?.[1] || cleanedHtml;

  const paragraphs = Array.from(targetHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi))
    .map((m) => stripTags(m[1]))
    .filter((p) => p.length > 35);

  let textContent = paragraphs.join("\n\n");
  if (textContent.length < 150) {
    textContent = stripTags(targetHtml);
  }

  return { title, textContent };
}

export async function generateScripts(input: GenerateScriptsInput): Promise<GenerateScriptsResult> {
  let title = input.title?.trim() || "Notícia";
  let textContent = input.text?.trim() || "";

  if (!textContent) {
    const url = input.url?.trim();
    if (!url) {
      throw new Error("Informe o link da notícia ou cole o texto da matéria.");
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

    const response = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch the article: ${response.status} ${response.statusText}`);
    }

    const contentType = response.headers.get("content-type") || "";
    const buffer = await response.arrayBuffer();
    const isLatin1 = /iso-8859-1|windows-1252/i.test(contentType);
    const html = new TextDecoder(isLatin1 ? "iso-8859-1" : "utf-8").decode(buffer);

    const extracted = extractArticleFromHtml(html);
    title = extracted.title;
    textContent = extracted.textContent;
  }

  textContent = textContent.trim().substring(0, 40000);
  if (!textContent || textContent.length < 80) {
    throw new Error(
      "Não foi possível extrair texto suficiente dessa página (o site pode bloquear leitura automática). Use a opção 'Colar Texto' para gerar o roteiro."
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY não configurada. Adicione a variável de ambiente GEMINI_API_KEY nas configurações da hospedagem ou no arquivo .env."
    );
  }

  const ai = new GoogleGenAI({ apiKey });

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
    return "O serviço de IA do Google está enfrentando uma alta demanda temporária neste momento. Aguarde alguns instantes e tente novamente.";
  }
  if (clientMessage.includes("429") || clientMessage.includes("quota")) {
    return "Limite temporário de requisições atingido. Aguarde alguns segundos e tente novamente.";
  }
  if (clientMessage.includes("API_KEY_INVALID") || clientMessage.includes("API key not valid")) {
    return "A GEMINI_API_KEY configurada é inválida. Verifique a chave nas variáveis de ambiente.";
  }
  if (clientMessage.includes("Failed to fetch the article")) {
    return "Esse site bloqueou a leitura automática pelo link. Use a aba 'Colar Texto' logo acima para colar o texto da matéria diretamente.";
  }

  return clientMessage;
}
