import assert from "node:assert/strict";
import test from "node:test";
import { requestGemini } from "../src/lib/gemini.server.ts";

test("Gemini falls back when the preferred free-tier model is unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const endpoints: string[] = [];
  globalThis.fetch = async (input) => {
    endpoints.push(String(input));
    if (endpoints.length === 1)
      return new Response(JSON.stringify({ error: { message: "Model overloaded" } }), {
        status: 503,
        headers: { "content-type": "application/json" },
      });
    return new Response(
      JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "OK" }] } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  try {
    const response = await requestGemini("test-key", "gemini-3.8-flash", {
      contents: [{ parts: [{ text: "Hello" }] }],
    });
    assert.equal(response.candidates?.[0]?.content?.parts[0]?.text, "OK");
    assert.match(endpoints[0]!, /gemini-3\.8-flash/);
    assert.match(endpoints[1]!, /gemini-3\.1-flash-lite/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Gemini does not retry a rejected API key", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: "API key not valid" } }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    await assert.rejects(
      requestGemini("bad-key", "gemini-3.1-flash-lite", {}),
      /API key was rejected/,
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Gemini falls back after a provider network failure", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError("fetch failed");
    return new Response(
      JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "OK" }] } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  try {
    const response = await requestGemini("test-key", "gemini-3.8-flash", {});
    assert.equal(response.candidates?.[0]?.content?.parts[0]?.text, "OK");
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
