import { useState } from "react";
import Markdown from "react-markdown";
import {
  Loader2,
  Clapperboard,
  Smartphone,
  AlertCircle,
  RefreshCw,
  FileDown,
  Copy,
  Check,
  Link2,
  FileText,
} from "lucide-react";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { cn } from "./lib/utils";

interface ScriptsResponse {
  title: string;
  scripts: {
    verticalScript: string;
    horizontalScript: string;
    narratedStory: string;
  };
}

export default function App() {
  const [inputMode, setInputMode] = useState<"url" | "text">("url");
  const [url, setUrl] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ScriptsResponse | null>(null);
  const [activeTab, setActiveTab] = useState<"vertical" | "horizontal" | "narrated">("vertical");
  const [isExporting, setIsExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  const generateScripts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputMode === "url" && !url.trim()) return;
    if (inputMode === "text" && !manualText.trim()) return;

    try {
      setIsLoading(true);
      setError(null);
      setData(null);

      const payload =
        inputMode === "url"
          ? { url: url.trim() }
          : { title: manualTitle.trim() || "Matéria colada", text: manualText.trim() };

      const res = await fetch("/api/generate-scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const rawText = await res.text();
        let parsedError = "";
        try {
          const errorData = JSON.parse(rawText);
          parsedError = errorData.error || "";
        } catch {
          // Non-JSON response from server/proxy
        }
        throw new Error(
          parsedError || `Erro no servidor (${res.status}). Tente novamente ou use a aba 'Colar Texto'.`
        );
      }

      const responseData = await res.json();
      setData(responseData);
    } catch (err: any) {
      console.error(err);
      let rawMsg = err.message || "";
      try {
        if (typeof rawMsg === "string" && rawMsg.trim().startsWith("{")) {
          const parsed = JSON.parse(rawMsg);
          if (parsed?.error?.message) {
            rawMsg = parsed.error.message;
          }
        }
      } catch {
        // ignore
      }
      if (rawMsg.includes("503") || rawMsg.includes("high demand") || rawMsg.includes("UNAVAILABLE")) {
        rawMsg = "O serviço de IA do Google está com alta demanda temporária no momento. Aguarde alguns instantes e tente novamente.";
      }
      setError(rawMsg || "Ocorreu um erro ao gerar os roteiros. Verifique os dados e tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setUrl("");
    setManualTitle("");
    setManualText("");
    setData(null);
    setError(null);
    setExportSuccess(false);
  };

  const handleCopyScript = async () => {
    if (!data) return;
    const content =
      activeTab === "vertical"
        ? data.scripts.verticalScript
        : activeTab === "horizontal"
        ? data.scripts.horizontalScript
        : data.scripts.narratedStory;

    try {
      await navigator.clipboard.writeText(content);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    } catch (err) {
      console.error("Erro ao copiar:", err);
    }
  };

  const handleExportPDF = async () => {
    if (!data || isExporting) return;

    const scriptContentEl = document.getElementById("active-script-content");
    if (!scriptContentEl) return;

    setIsExporting(true);
    setError(null);

    const tabLabels = {
      vertical: "Vertical (9:16)",
      horizontal: "Horizontal (16:9 - 10 a 15 min)",
      narrated: "História Narrada",
    };
    const activeLabel = tabLabels[activeTab];

    const sanitizedTitle = (data.title || "roteiro")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/gi, "_")
      .replace(/_+/g, "_")
      .substring(0, 35);
    const fileName = `roteiro_${activeTab}_${sanitizedTitle || "noticia"}.pdf`;

    const printContainer = document.createElement("div");
    printContainer.style.position = "absolute";
    printContainer.style.left = "0px";
    printContainer.style.top = "0px";
    printContainer.style.width = "720px";
    printContainer.style.backgroundColor = "#ffffff";
    printContainer.style.color = "#111111";
    printContainer.style.padding = "32px 36px";
    printContainer.style.fontFamily = "Arial, Helvetica, sans-serif";
    printContainer.style.boxSizing = "border-box";
    printContainer.style.zIndex = "-99999";
    printContainer.style.opacity = "0.99";

    const headerDiv = document.createElement("div");
    headerDiv.style.borderBottom = "3px solid #000000";
    headerDiv.style.paddingBottom = "16px";
    headerDiv.style.marginBottom = "24px";
    headerDiv.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
        <div style="font-size: 26px; font-weight: 900; letter-spacing: -1px; text-transform: uppercase;">
          SCRIPT<span style="color: #ff4d00;">AI</span>
        </div>
        <div style="background: #000000; color: #ffffff; font-size: 11px; font-weight: 800; padding: 4px 10px; text-transform: uppercase; letter-spacing: 1px; border-radius: 2px;">
          ${activeLabel}
        </div>
      </div>
      <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #666666; margin-bottom: 4px;">
        Notícia Original
      </div>
      <div style="font-size: 18px; font-weight: 800; line-height: 1.3; color: #000000; margin-bottom: 8px;">
        ${data.title}
      </div>
      <div style="font-size: 11px; color: #666666; font-weight: 600;">
        Gerado e exportado em: ${new Date().toLocaleDateString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </div>
    `;
    printContainer.appendChild(headerDiv);

    const contentClone = scriptContentEl.cloneNode(true) as HTMLElement;
    contentClone.removeAttribute("id");
    contentClone.style.fontSize = "13px";
    contentClone.style.lineHeight = "1.5";
    contentClone.style.color = "#1a1a1a";
    contentClone.style.padding = "0";
    contentClone.style.backgroundColor = "transparent";

    const headings = contentClone.querySelectorAll("h1, h2, h3, h4");
    headings.forEach((h) => {
      const el = h as HTMLElement;
      el.style.color = "#000000";
      el.style.fontWeight = "800";
      el.style.marginTop = "18px";
      el.style.marginBottom = "8px";
    });

    const paragraphs = contentClone.querySelectorAll("p, li");
    paragraphs.forEach((p) => {
      const el = p as HTMLElement;
      el.style.fontSize = "12px";
      el.style.lineHeight = "1.55";
      el.style.marginBottom = "8px";
      el.style.fontWeight = "500";
    });

    printContainer.appendChild(contentClone);

    const footerDiv = document.createElement("div");
    footerDiv.style.borderTop = "1px solid #e0e0e0";
    footerDiv.style.marginTop = "32px";
    footerDiv.style.paddingTop = "12px";
    footerDiv.style.fontSize = "10px";
    footerDiv.style.color = "#888888";
    footerDiv.style.textAlign = "center";
    footerDiv.style.fontWeight = "600";
    footerDiv.style.letterSpacing = "0.5px";
    footerDiv.style.textTransform = "uppercase";
    footerDiv.innerText = "ScriptAI • Roteiros e Prompts de Vídeo Gerados com IA";
    printContainer.appendChild(footerDiv);

    document.body.appendChild(printContainer);

    try {
      (window as any).html2canvas = html2canvas;
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "pt",
        format: "a4",
      });

      await new Promise<void>((resolve, reject) => {
        doc.html(printContainer, {
          x: 25,
          y: 25,
          width: 545,
          windowWidth: 720,
          autoPaging: "text",
          html2canvas: {
            scale: 1.5,
            useCORS: true,
            logging: false,
            scrollX: 0,
            scrollY: 0,
          },
          callback: (pdf) => {
            try {
              pdf.save(fileName);
              resolve();
            } catch (e) {
              reject(e);
            }
          },
        });
      });

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 4500);
    } catch (err: any) {
      console.error("Erro ao gerar PDF:", err);
      setError("Ocorreu um erro ao gerar o arquivo PDF. Tente novamente.");
    } finally {
      if (document.body.contains(printContainer)) {
        document.body.removeChild(printContainer);
      }
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fdfdfd] text-[#1a1a1a] font-sans selection:bg-[#ff4d00] selection:text-white p-4 sm:p-8 flex flex-col">
      <div className="max-w-5xl mx-auto w-full border-8 border-black flex flex-col bg-white shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] flex-1 overflow-hidden">
        
        {/* Header */}
        <header className="flex justify-between items-center px-6 py-6 sm:px-8 sm:py-8 border-b-4 border-black shrink-0">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tighter uppercase">
            Script<span className="text-[#ff4d00]">AI</span>
          </h1>
          <div className="hidden sm:flex gap-4 items-center">
            <span className="px-3 py-1 bg-black text-white text-xs font-bold uppercase tracking-widest">Beta Access</span>
            <div className="w-12 h-12 bg-black rounded-full flex items-center justify-center">
              <Clapperboard className="w-6 h-6 text-white" />
            </div>
          </div>
        </header>

        <div className="p-6 sm:p-8 flex flex-col gap-8 flex-1 overflow-y-auto">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl font-black italic uppercase leading-none">The Paradigm Shift</h2>
            <p className="text-[#666] text-lg font-bold leading-tight">
              Transforme qualquer notícia em roteiros dinâmicos para vídeos curtos e longos, utilizando inteligência artificial.
            </p>
          </div>

        {/* Input Section */}
        {!data && !isLoading && (
          <div className="flex flex-col gap-6">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setInputMode("url");
                  setError(null);
                }}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 text-xs font-black uppercase tracking-widest border-4 border-black transition-all cursor-pointer",
                  inputMode === "url"
                    ? "bg-black text-white shadow-[4px_4px_0px_0px_rgba(255,77,0,1)]"
                    : "bg-white text-black hover:bg-neutral-100"
                )}
              >
                <Link2 className="w-4 h-4" />
                Link da Notícia
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode("text");
                  setError(null);
                }}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 text-xs font-black uppercase tracking-widest border-4 border-black transition-all cursor-pointer",
                  inputMode === "text"
                    ? "bg-black text-white shadow-[4px_4px_0px_0px_rgba(255,77,0,1)]"
                    : "bg-white text-black hover:bg-neutral-100"
                )}
              >
                <FileText className="w-4 h-4" />
                Colar Texto
              </button>
            </div>

            <form onSubmit={generateScripts} className="flex flex-col gap-3">
              {inputMode === "url" ? (
                <>
                  <label htmlFor="url-input" className="block text-xs font-black uppercase tracking-widest text-[#666]">
                    Cole o link da notícia
                  </label>
                  <div className="flex flex-col sm:flex-row gap-4">
                    <input
                      id="url-input"
                      type="url"
                      placeholder="https://exame.com/..."
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      className="flex-1 border-4 border-black p-4 font-bold focus:outline-none placeholder:text-[#aaa]"
                      required
                    />
                    <button
                      type="submit"
                      disabled={!url.trim() || isLoading}
                      className="px-8 py-4 bg-black text-white font-black uppercase text-xl shadow-[8px_8px_0px_0px_rgba(255,77,0,1)] hover:translate-y-1 hover:shadow-[4px_4px_0px_0px_rgba(255,77,0,1)] active:translate-y-2 active:shadow-none transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                    >
                      Gerar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label htmlFor="title-input" className="block text-xs font-black uppercase tracking-widest text-[#666]">
                    Título da matéria (opcional)
                  </label>
                  <input
                    id="title-input"
                    type="text"
                    placeholder="Ex: Epic Games libera jogo grátis para celular..."
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    className="border-4 border-black p-3 font-bold focus:outline-none placeholder:text-[#aaa]"
                  />
                  <label htmlFor="text-input" className="block text-xs font-black uppercase tracking-widest text-[#666] mt-1">
                    Cole o texto da notícia
                  </label>
                  <textarea
                    id="text-input"
                    rows={6}
                    placeholder="Cole aqui o conteúdo completo da matéria..."
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    className="border-4 border-black p-4 font-bold focus:outline-none placeholder:text-[#aaa] resize-y"
                    required
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!manualText.trim() || isLoading}
                      className="px-8 py-4 bg-black text-white font-black uppercase text-xl shadow-[8px_8px_0px_0px_rgba(255,77,0,1)] hover:translate-y-1 hover:shadow-[4px_4px_0px_0px_rgba(255,77,0,1)] active:translate-y-2 active:shadow-none transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
                    >
                      Gerar Roteiros
                    </button>
                  </div>
                </>
              )}
            </form>

            {error && (
              <div className="p-5 bg-[#ff4d00] text-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-6 h-6 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-black text-xs uppercase tracking-widest text-black/80 mb-1">Aviso</p>
                    <p className="font-bold leading-tight text-base sm:text-lg">{error}</p>
                  </div>
                </div>
                <div className="flex gap-2 self-end sm:self-center shrink-0">
                  {inputMode === "url" && (
                    <button
                      onClick={() => {
                        setInputMode("text");
                        setError(null);
                      }}
                      type="button"
                      className="px-4 py-2.5 bg-white text-black font-black text-xs uppercase tracking-widest border-2 border-black hover:bg-neutral-100 active:translate-y-0.5 transition-all shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] cursor-pointer"
                    >
                      Colar Texto
                    </button>
                  )}
                  <button
                    onClick={(e) => generateScripts(e)}
                    type="button"
                    className="px-4 py-2.5 bg-black text-white font-black text-xs uppercase tracking-widest border-2 border-black hover:bg-neutral-900 active:translate-y-0.5 transition-all shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] cursor-pointer"
                  >
                    Tentar Novamente
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="p-12 border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] flex flex-col items-center justify-center gap-6 min-h-[300px] bg-[#f0f0f0]">
            <Loader2 className="w-12 h-12 text-[#ff4d00] animate-spin" />
            <div className="text-center">
              <h3 className="font-black text-2xl uppercase tracking-tighter mb-2">Processando...</h3>
              <p className="text-[#666] font-bold text-lg">Lendo a notícia e escrevendo os roteiros.</p>
            </div>
          </div>
        )}

        {/* Results Section */}
        {data && !isLoading && (
          <div className="flex flex-col border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] fade-in bg-[#f0f0f0] flex-1">
            {/* Header info */}
            <div className="p-6 border-b-4 border-black flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#ff4d00] text-white">
              <div className="space-y-1">
                <span className="text-xs font-black uppercase tracking-widest text-white/80">Notícia Original</span>
                <h2 className="text-xl sm:text-2xl font-black italic uppercase leading-none line-clamp-2" title={data.title}>
                  {data.title}
                </h2>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={handleExportPDF}
                  disabled={isExporting}
                  className="flex items-center gap-2 px-4 py-3 text-sm font-black uppercase tracking-widest text-white bg-black border-4 border-black hover:bg-neutral-900 transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] active:translate-y-1 active:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#ff4d00]" />
                      <span>Exportando...</span>
                    </>
                  ) : (
                    <>
                      <FileDown className="w-4 h-4 text-[#ff4d00]" />
                      <span>Exportar PDF</span>
                    </>
                  )}
                </button>
                <button
                  onClick={handleReset}
                  className="flex items-center gap-2 px-4 py-3 text-sm font-black uppercase tracking-widest text-black bg-white border-4 border-black hover:bg-neutral-100 transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] active:translate-y-1 active:shadow-none cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Novo
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b-4 border-black shrink-0">
              <button
                onClick={() => setActiveTab("vertical")}
                className={cn(
                  "flex-1 py-4 sm:py-6 border-r-4 border-black font-black text-sm sm:text-xl uppercase tracking-tighter flex items-center justify-center gap-2 transition-colors cursor-pointer",
                  activeTab === "vertical"
                    ? "bg-white text-black"
                    : "bg-[#eee] text-[#888] hover:bg-[#e0e0e0]"
                )}
              >
                <span className={cn("w-3 h-6 border-2 rounded-sm", activeTab === "vertical" ? "border-black" : "border-[#888]")}></span>
                <span className="hidden sm:inline">Vertical (9:16)</span>
                <span className="sm:hidden">9:16</span>
              </button>
              <button
                onClick={() => setActiveTab("horizontal")}
                className={cn(
                  "flex-1 py-4 sm:py-6 border-r-4 border-black font-black text-sm sm:text-xl uppercase tracking-tighter flex items-center justify-center gap-2 transition-colors cursor-pointer",
                  activeTab === "horizontal"
                    ? "bg-white text-black"
                    : "bg-[#eee] text-[#888] hover:bg-[#e0e0e0]"
                )}
              >
                <span className={cn("w-6 h-3 border-2 rounded-sm", activeTab === "horizontal" ? "border-black" : "border-[#888]")}></span>
                <span className="hidden sm:inline">Horizontal (16:9)</span>
                <span className="sm:hidden">16:9</span>
              </button>
              <button
                onClick={() => setActiveTab("narrated")}
                className={cn(
                  "flex-1 py-4 sm:py-6 font-black text-sm sm:text-xl uppercase tracking-tighter flex items-center justify-center gap-2 transition-colors cursor-pointer",
                  activeTab === "narrated"
                    ? "bg-white text-black"
                    : "bg-[#eee] text-[#888] hover:bg-[#e0e0e0]"
                )}
              >
                <Smartphone className={cn("w-5 h-5", activeTab === "narrated" ? "text-black" : "text-[#888]")} />
                <span className="hidden sm:inline">História Narrada</span>
                <span className="sm:hidden">Narrada</span>
              </button>
            </div>

            {/* Action Bar for Current Script */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 bg-[#f8f8f8] border-b-4 border-black">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff4d00] animate-pulse"></span>
                <span className="text-xs font-black uppercase tracking-wider text-black">
                  Formato:{" "}
                  <span className="text-[#ff4d00]">
                    {activeTab === "vertical"
                      ? "Vertical 9:16 (≤ 60s)"
                      : activeTab === "horizontal"
                      ? "Horizontal 16:9 (10 a 15 min)"
                      : "História Narrada (Storytelling)"}
                  </span>
                </span>
              </div>
              
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={handleCopyScript}
                  className="flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wider text-black bg-white border-3 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:bg-neutral-100 active:translate-y-0.5 active:shadow-none transition-all cursor-pointer"
                  title="Copiar texto do roteiro para a área de transferência"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span className="text-emerald-700">Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copiar Texto</span>
                    </>
                  )}
                </button>

                <button
                  onClick={handleExportPDF}
                  disabled={isExporting}
                  className="flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wider text-white bg-black border-3 border-black shadow-[4px_4px_0px_0px_rgba(255,77,0,1)] hover:bg-[#ff4d00] hover:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] active:translate-y-0.5 active:shadow-none transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed group"
                  title="Exportar roteiro atual em arquivo PDF para download"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Exportando PDF...</span>
                    </>
                  ) : (
                    <>
                      <FileDown className="w-4 h-4 text-[#ff4d00] group-hover:text-white transition-colors" />
                      <span>Exportar Roteiro</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Success notification */}
            {exportSuccess && (
              <div className="p-3 bg-emerald-500 text-white font-bold text-sm border-b-4 border-black flex items-center justify-between px-6 fade-in">
                <div className="flex items-center gap-2">
                  <Check className="w-5 h-5" />
                  <span>PDF gerado com sucesso! O download foi iniciado.</span>
                </div>
                <button
                  onClick={() => setExportSuccess(false)}
                  className="text-white hover:text-black font-black text-xs uppercase cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Markdown Content */}
            <div id="active-script-content" className="p-6 sm:p-8 bg-white flex-1 min-h-[400px]">
              <div className="prose prose-neutral max-w-none prose-headings:font-black prose-headings:uppercase prose-headings:tracking-tighter prose-h1:text-4xl prose-h2:text-3xl prose-h3:text-2xl prose-p:font-bold prose-p:text-lg prose-p:leading-tight prose-a:text-[#ff4d00] prose-strong:font-black prose-li:font-bold prose-li:text-lg markdown-body">
                <Markdown>
                  {activeTab === "vertical"
                    ? data.scripts.verticalScript
                    : activeTab === "horizontal"
                    ? data.scripts.horizontalScript
                    : data.scripts.narratedStory}
                </Markdown>
              </div>
            </div>
          </div>
        )}
        
        </div>
      </div>
    </div>
  );
}
