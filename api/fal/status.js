export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(200).json({
    configured: Boolean(process.env.FAL_KEY),
    provider: "fal.ai",
    model: "vast/eden-live-5b-video"
  });
}
