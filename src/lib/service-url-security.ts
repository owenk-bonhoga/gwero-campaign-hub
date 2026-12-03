const blockedHostnames = new Set(["localhost", "localhost.localdomain"]);
const ipLiteral = (hostname: string) =>
  /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":");

function configuredOrigins(name: string) {
  return (process.env[name] || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => new URL(value).origin);
}

function publicHttpsUrl(raw: string, label: string) {
  let url: URL;
  try {
    const value = raw.trim();
    const canonical = /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`;
    url = new URL(canonical);
  } catch {
    throw new Error(`${label} must be a valid HTTPS URL.`);
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    ipLiteral(hostname) ||
    blockedHostnames.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  )
    throw new Error(`${label} must use an approved public HTTPS origin.`);
  url.hostname = hostname;
  return url;
}

export function trustedServiceUrl(
  raw: string,
  options: { label: string; defaultOrigins: string[]; allowedOriginsEnv: string },
) {
  const url = publicHttpsUrl(raw, options.label);

  const allowed = new Set([
    ...options.defaultOrigins.map((value) => new URL(value).origin),
    ...configuredOrigins(options.allowedOriginsEnv),
  ]);
  if (process.env["NODE_ENV"] === "production" && !allowed.has(url.origin))
    throw new Error(
      `${options.label} is not approved. Add its exact origin to ${options.allowedOriginsEnv}.`,
    );
  return url;
}

export function trustedOpenAiUrl(raw: string) {
  const url = publicHttpsUrl(raw, "AI base URL");

  // Treat OpenAI's official API as a built-in trusted service. Compare the parsed
  // origin instead of the raw setting so harmless URL variations cannot bypass or
  // accidentally fail the production allowlist check.
  if (url.origin === "https://api.openai.com") return new URL("https://api.openai.com/v1");

  const allowed = new Set(["https://api.openai.com", ...configuredOrigins("AI_ALLOWED_ORIGINS")]);
  if (process.env["NODE_ENV"] === "production" && !allowed.has(url.origin))
    throw new Error("AI base URL is not approved. Add its exact origin to AI_ALLOWED_ORIGINS.");
  return url;
}
