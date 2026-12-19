import * as falProxy from "@fal-ai/server-proxy/express";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 90;
const buckets = new Map();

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
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const entry = buckets.get(ip);
  if (!entry || now - entry.start >= WINDOW_MS) {
    buckets.set(ip, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_REQUESTS;
}

export default async function handler(req, res) {
  if (!["GET", "POST", "PUT"].includes(req.method || "")) {
    res.setHeader("Allow", "GET, POST, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: "Same-origin requests only" });
  if (!rateAllowed(req)) return res.status(429).json({ error: "Too many renderer connection requests" });
  if (!process.env.FAL_KEY) return res.status(503).json({ error: "EdenLive is not configured on this deployment" });

  const target = String(req.headers["x-fal-target-url"] || "");
  if (!target.includes("vast/eden-live-5b-video")) {
    return res.status(403).json({ error: "Only the EdenLive 5B Video endpoint is allowed" });
  }

  try {
    return await falProxy.handler(req, res, () => {
      if (!res.headersSent) res.status(404).json({ error: "Unsupported fal proxy route" });
    });
  } catch (error) {
    console.error("[EdenLive proxy]", error);
    if (!res.headersSent) return res.status(502).json({ error: "EdenLive signaling proxy failed" });
  }
}
