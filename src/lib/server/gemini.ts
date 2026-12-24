import "server-only";
import { LEAD_RESEARCH_MODEL, slimHtml } from "@/lib/lead-research";

// The lite model and the page fetcher behind lead packs and their details.

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const UA = "Mozilla/5.0 (compatible; StorageNetworkBot/1.0; +https://storage-network.app)";

export interface GeminiReply {
  text: string;
  searched: boolean;
  sources: string[];
}

/** `tool` null: answers from the prompt alone, as JSON */
export async function gemini(prompt: string, tool: "search" | "url" | null): Promise<GeminiReply> {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const r = await fetch(`${API}/${LEAD_RESEARCH_MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      ...(tool ? { tools: tool === "search" ? [{ google_search: {} }] : [{ url_context: {} }, { google_search: {} }] } : {}),
      generationConfig: { temperature: 0.2, ...(tool ? {} : { responseMimeType: "application/json" }) },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { webSearchQueries?: string[]; groundingChunks?: { web?: { uri?: string } }[] } }[];
  };
  const c = j.candidates?.[0];
  const g = c?.groundingMetadata;
  return {
    text: (c?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
    searched: !!g?.webSearchQueries?.length || !!g?.groundingChunks?.length,
    sources: (g?.groundingChunks ?? []).map((x) => x.web?.uri ?? "").filter(Boolean),
  };
}

export interface Page {
  url: string;
  status: number;
  html: string;
}

/** A page, following redirects; null when it doesn't answer */
export async function getPage(url: string, max = 800_000): Promise<Page | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
    const html = r.ok ? slimHtml(await r.text(), max) : "";
    return { url: r.url || url, status: r.status, html };
  } catch {
    return null;
  }
}

/** The model's answer about pictures, as JSON text */
export async function geminiImages(prompt: string, images: { mime: string; data: string }[], opts: { model?: string; temperature?: number } = {}): Promise<string> {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const r = await fetch(`${API}/${opts.model ?? LEAD_RESEARCH_MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: prompt }] }],
      generationConfig: { temperature: opts.temperature ?? 0.1, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
}

export const geminiImage = (prompt: string, mime: string, data: string) => geminiImages(prompt, [{ mime, data }]);

/** Draws a picture (JPEG or PNG), with an optional reference image. null when it wouldn't. */
export async function geminiDraw(prompt: string, ref: { mime: string; data: string } | null): Promise<{ mime: string; data: string } | null> {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  const r = await fetch(`${API}/gemini-3.1-flash-lite-image:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [...(ref ? [{ inline_data: { mime_type: ref.mime, data: ref.data } }] : []), { text: prompt }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3" } },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[] };
  const d = (j.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)?.inlineData;
  return d ? { mime: d.mimeType, data: d.data } : null;
}
