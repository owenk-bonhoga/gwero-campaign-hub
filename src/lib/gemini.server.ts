import { deadlineFetch } from "./request-deadline";

export const GEMINI_API_ORIGIN = "https://generativelanguage.googleapis.com";
export const GEMINI_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
] as const;
export const DEFAULT_GEMINI_MODEL = GEMINI_MODELS[0];
const SUPPORTED_GEMINI_MODELS = new Set<string>(GEMINI_MODELS);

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
  const preferred = SUPPORTED_GEMINI_MODELS.has(model) ? model : DEFAULT_GEMINI_MODEL;
  const candidates = [preferred, ...GEMINI_MODELS.filter((candidate) => candidate !== preferred)];
  let lastStatus = 503;

  for (const [index, candidate] of candidates.entries()) {
    let response: Response;
    try {
      response = await deadlineFetch(geminiEndpoint(candidate), {
        method: "POST",
        redirect: "error",
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      if (index === candidates.length - 1)
        throw new Error(
          "Gemini is temporarily unavailable across the configured free-tier models. Try again shortly.",
        );
      await new Promise((resolve) => setTimeout(resolve, 250 * (index + 1)));
      continue;
    }
    if (response.ok) return (await response.json()) as GeminiResponse;

    lastStatus = response.status;
    const providerMessage = await response
      .json()
      .then((payload) => String((payload as { error?: { message?: string } }).error?.message || ""))
      .catch(() => "");
    if (
      response.status === 400 &&
      /api[_ ]?key[_ ]?invalid|api key (?:is )?(?:not valid|invalid)/i.test(providerMessage)
    )
      throw new Error("The configured Gemini API key was rejected.");
    if (response.status === 401 || response.status === 403)
      throw new Error("The configured Gemini API key was rejected or lacks access.");

    const canFailOver =
      response.status === 404 || response.status === 429 || response.status >= 500;
    if (!canFailOver) throw new Error(`Gemini request failed (${response.status}).`);
    if (index < candidates.length - 1)
      await new Promise((resolve) => setTimeout(resolve, 250 * (index + 1)));
  }

  if (lastStatus === 429)
    throw new Error(
      "Gemini's free-tier limits are currently exhausted. Try again after they reset.",
    );
  throw new Error(
    "Gemini is temporarily unavailable across the configured free-tier models. Try again shortly.",
  );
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
