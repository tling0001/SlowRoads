// Vercel Node Function: narrowly scoped fal.ai proxy for EdenLive signaling.
// The permanent FAL_KEY remains server-side and is never sent to the browser.
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 90;
const buckets = new Map();

function send(res, status, message) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error: message }));
}

function sameOrigin(req) {
  const expectedHost = String(req.headers.host || "").toLowerCase();
  const source = req.headers.origin || req.headers.referer;
  if (!source) return false;
  try {
    const parsed = new URL(source);
    const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    return parsed.host.toLowerCase() === expectedHost &&
      (parsed.protocol === "https:" || (local && parsed.protocol === "http:"));
  } catch {
    return false;
  }
}

function rateAllowed(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "");
  const ip = forwarded.split(",")[0].trim() || req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const entry = buckets.get(ip);
  if (!entry || now - entry.start >= WINDOW_MS) {
    buckets.set(ip, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_REQUESTS;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export const config = { api: { bodyParser: false } };

export default async function handler(req, res) {
  if (!["GET", "POST", "PUT"].includes(req.method || "")) {
    res.setHeader("Allow", "GET, POST, PUT");
    return send(res, 405, "Method not allowed");
  }
  if (!sameOrigin(req)) return send(res, 403, "Same-origin requests only");
  if (!rateAllowed(req)) return send(res, 429, "Too many renderer connection requests");
  if (!process.env.FAL_KEY) return send(res, 503, "EdenLive is not configured on this deployment");

  const targetHeader = req.headers["x-fal-target-url"];
  if (typeof targetHeader !== "string") return send(res, 400, "Missing x-fal-target-url");

  let target;
  try {
    target = new URL(targetHeader);
  } catch {
    return send(res, 412, "Invalid fal target URL");
  }
  const host = target.hostname.toLowerCase();
  const allowedHost = host === "fal.ai" || host.endsWith(".fal.ai") ||
    host === "fal.run" || host.endsWith(".fal.run");
  const allowedPath = /(?:realtime|wma)/i.test(target.pathname) ||
    /\/vast\/eden-live-5b-video(?:\/|$)/.test(target.pathname);
  if (target.protocol !== "https:" || !allowedHost || !allowedPath) {
    return send(res, 412, "Target is outside the EdenLive realtime API");
  }

  const contentType = String(req.headers["content-type"] || "");
  if (req.method !== "GET" && !contentType.toLowerCase().includes("application/json")) {
    return send(res, 415, "JSON requests only");
  }

  try {
    const body = req.method === "GET" ? undefined : await readBody(req);
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value !== "string") continue;
      const lower = key.toLowerCase();
      if (["host", "connection", "content-length", "authorization", "origin", "referer", "x-fal-target-url"].includes(lower)) continue;
      headers.set(key, value);
    }
    headers.set("authorization", `Key ${process.env.FAL_KEY}`);

    const upstream = await fetch(target, { method: req.method, headers, body });
    res.statusCode = upstream.status;
    upstream.headers.forEach((value, key) => {
      if (!["content-length", "content-encoding", "transfer-encoding", "connection"].includes(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });
    const payload = Buffer.from(await upstream.arrayBuffer());
    res.end(payload);
  } catch (error) {
    console.error("[EdenLive proxy]", error);
    send(res, 502, "EdenLive signaling proxy failed");
  }
}
