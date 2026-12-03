import { deadlineFetch } from "./request-deadline";

export const GEMINI_API_ORIGIN = "https://generativelanguage.googleapis.com";
export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const SUPPORTED_GEMINI_MODELS = new Set([DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite"]);

export type GeminiPart = {
  text?: string;
  functionCall?: { name?: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  thoughtSignature?: string;
};

export type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

export type GeminiResponse = {
  candidates?: Array<{
    content?: GeminiContent;
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
    };
  }>;
};

export function geminiEndpoint(model: string) {
  const safeModel = SUPPORTED_GEMINI_MODELS.has(model) ? model : DEFAULT_GEMINI_MODEL;
  return `${GEMINI_API_ORIGIN}/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;
}

export async function requestGemini(apiKey: string, model: string, body: Record<string, unknown>) {
  const response = await deadlineFetch(geminiEndpoint(model), {
    method: "POST",
    redirect: "error",
    headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const providerMessage = await response
      .json()
      .then((payload) => String((payload as { error?: { message?: string } }).error?.message || ""))
      .catch(() => "");
    if (response.status === 400 && /api key/i.test(providerMessage))
      throw new Error("The configured Gemini API key was rejected.");
    if (response.status === 401 || response.status === 403)
      throw new Error("The configured Gemini API key was rejected or lacks access.");
    if (response.status === 429)
      throw new Error("Gemini's free-tier limit has been reached. Try again after it resets.");
    throw new Error(`Gemini request failed (${response.status}).`);
  }
  return (await response.json()) as GeminiResponse;
}

export function geminiText(payload: GeminiResponse | null) {
  return (payload?.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("\n")
    .trim();
}

export function parseGeminiJson<T>(text: string): T {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(cleaned) as T;
}
