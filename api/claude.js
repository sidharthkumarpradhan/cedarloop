// CedarLoop: serverless endpoint that lets the demo talk to Claude.
//
// POST /api/claude  { messages: [{ role: "user" | "assistant", content: string }, ...] }
//   -> 200 { text, truncated }
//
// Two ways to reach Claude, chosen by environment variables (never by code):
//   1. ANTHROPIC_API_KEY set: call the Anthropic Messages API directly.
//      Optional ANTHROPIC_MODEL (default claude-sonnet-4-5).
//   2. Otherwise: the Vercel AI Gateway. On Vercel the function authenticates
//      with the project's OIDC token automatically (or AI_GATEWAY_API_KEY).
//      Optional CEDARLOOP_MODEL (default anthropic/claude-sonnet-5). Claude
//      models on the AI Gateway need AI Gateway credit on the Vercel team.
// No key is ever stored in the code or the repository.
//
// Guard rails for a public website:
//   * same-origin requests only, POST only, JSON only
//   * size limits on the conversation and on Claude's answer
//   * a best-effort per-visitor rate limit
//   * a server-side system prompt that repeats CedarLoop's core rule:
//     Claude never decides eligibility, never discusses income limits,
//     and never promises an outcome.

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
const MODEL = process.env.CEDARLOOP_MODEL || "anthropic/claude-sonnet-5";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5";
const MAX_MESSAGES = 12;
const MAX_CHARS_PER_MESSAGE = 12000;
const MAX_TOTAL_CHARS = 40000;
const MAX_OUTPUT_TOKENS = 600;
const RATE_LIMIT = { windowMs: 60_000, max: 12 };

const SYSTEM_GUARD = [
  "You are the assistant inside CedarLoop, a compliance tracker demo for a fictional affordable housing property. You help the compliance staff.",
  "Never decide or state whether any resident is eligible, qualifies, or can stay, and never promise an outcome. Staff make those decisions.",
  "Anything written for a resident must never mention income or income limits.",
  "Follow the more specific instructions in the user's message, including any instruction to reply only with \"Needs Staff Review\".",
  "Politely decline requests that have nothing to do with lease renewals, recertification documents or resident follow-ups. Keep answers short and plain."
].join(" ");

const hits = new Map();

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "");
  return fwd.split(",")[0].trim() || (req.socket && req.socket.remoteAddress) || "unknown";
}

function rateLimited(ip, now = Date.now()) {
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < RATE_LIMIT.windowMs)) hits.delete(k);
  }
  return recent.length > RATE_LIMIT.max;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin fetches from older browsers may omit it
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function validate(body) {
  const messages = body && body.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) return "Send between 1 and " + MAX_MESSAGES + " messages.";
  let total = 0;
  for (const m of messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return "Each message needs a role (user or assistant) and text.";
    if (m.content.length > MAX_CHARS_PER_MESSAGE) return "A message is too long.";
    total += m.content.length;
  }
  if (total > MAX_TOTAL_CHARS) return "The conversation is too long.";
  if (messages[messages.length - 1].role !== "user") return "The last message must come from the user.";
  return null;
}

async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 100_000) throw new Error("too large");
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { error: "Use POST." });
  }
  if (!sameOrigin(req)) return send(res, 403, { error: "Requests must come from the CedarLoop site." });
  if (rateLimited(clientIp(req))) return send(res, 429, { error: "Too many requests. Please wait a minute and try again." });

  let body;
  try {
    body = await readJson(req);
  } catch {
    return send(res, 400, { error: "Send JSON." });
  }
  const problem = validate(body);
  if (problem) return send(res, 400, { error: problem });

  let result;
  try {
    result = process.env.ANTHROPIC_API_KEY ? await viaAnthropic(body.messages) : await viaGateway(body.messages, req);
  } catch {
    return send(res, 502, { error: "Couldn't reach Claude. Please try again." });
  }
  if (result.status === 503) return send(res, 503, { error: "Claude is not configured for this deployment yet." });
  if (result.status === 429) return send(res, 429, { error: "Claude is busy right now. Please try again shortly." });
  if (result.status !== 200) {
    console.error("Claude upstream error", result.status, String(result.detail || "").slice(0, 500));
    return send(res, 502, { error: "Claude couldn't answer right now. Please try again." });
  }
  if (!result.text) return send(res, 502, { error: "Claude returned an empty answer. Please try again." });
  return send(res, 200, { text: result.text, truncated: !!result.truncated });
}

async function viaGateway(messages, req) {
  const token = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || req.headers["x-vercel-oidc-token"];
  if (!token) return { status: 503 };
  const upstream = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "system", content: SYSTEM_GUARD }, ...messages.map((m) => ({ role: m.role, content: m.content }))],
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0.3
    }),
    signal: AbortSignal.timeout(45_000)
  });
  if (!upstream.ok) return { status: upstream.status === 429 ? 429 : 502, detail: await upstream.text().catch(() => "") };
  const json = await upstream.json().catch(() => null);
  const choice = json && json.choices && json.choices[0];
  const text = choice && choice.message && typeof choice.message.content === "string" ? choice.message.content.trim() : "";
  return { status: 200, text, truncated: choice && choice.finish_reason === "length" };
}

async function viaAnthropic(messages) {
  const upstream = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      system: SYSTEM_GUARD,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0.3
    }),
    signal: AbortSignal.timeout(45_000)
  });
  if (!upstream.ok) return { status: upstream.status === 429 ? 429 : 502, detail: await upstream.text().catch(() => "") };
  const json = await upstream.json().catch(() => null);
  const text = json && Array.isArray(json.content) ? json.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim() : "";
  return { status: 200, text, truncated: json && json.stop_reason === "max_tokens" };
}

module.exports = handler;
module.exports._internals = { validate, rateLimited, sameOrigin, SYSTEM_GUARD, hits, RATE_LIMIT };
