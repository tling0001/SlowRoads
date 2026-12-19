# EdenLive City integration

## In-game setting

Graphics includes an opt-in **EdenLive · City** toggle. It is off by default. The existing game remains the authoritative simulation; EdenLive only replaces the visible frame after a generated stream is actually playing. If the service is absent or connection fails, the game remains on its standard renderer.

## Secure connector contract

The game expects a deployment-injected function:

```js
window.SLOWROADS_EDENLIVE_CONNECT = async function ({ sourceStream, biome, prompt, onStream }) {
  // Obtain a short-lived session token from your own backend.
  // Connect sourceStream to EdenLive through your selected WebRTC provider.
  // Call onStream(generatedMediaStream) when the generated video track arrives.
  // Return { close: async () => { /* close peer connection and release session */ } }.
};
```

Never put a permanent provider API key in this browser function. The Vercel route uses the official `@fal-ai/server-proxy` handler, restricts calls to `vast/eden-live-5b-video`, checks same-origin requests, and applies a best-effort per-instance rate limit. The Vercel project is currently protected by team SSO on its deployment aliases. Do not attach a custom domain without adding real user authentication to the proxy first: this project’s current SSO policy exempts custom domains. For self-hosted EdenLive, implement the upstream realtime signaling and TURN configuration.

The game calls the connector only after the player enables the setting while City is selected. The browser captures `renderer.domElement.captureStream(24)` and sends it to fal.ai over WebRTC; the returned generated video stream is displayed in `#edenLiveVideo`. The chosen endpoint is `vast/eden-live-5b-video` (video-to-video), not the separate EdenLive Game endpoint. Switching off closes the session and restores the standard canvas.

## Provider choices

- **Self-hosted VAST EdenLive:** upstream deployment documents an 80 GB VRAM-class NVIDIA GPU, CUDA 13, and a large model-weight tree. See [upstream repository](https://github.com/VAST-AI-Research/EdenLive) and [realtime deployment guide](https://github.com/VAST-AI-Research/EdenLive/tree/main/realtime).
- **Managed real-time API:** the integration uses fal.ai EdenLive 5B Video (`vast/eden-live-5b-video`) through `fal.realtime.open` and WebRTC. Vercel serves `/api/fal/proxy` and keeps `FAL_KEY` server-side. The provider currently lists $0.0035 per generated video second with a 10-second minimum per session, so usage is billed while a session runs. Add `FAL_KEY` as a sensitive Vercel environment variable before enabling it. See [5B Video endpoint docs](https://fal.ai/models/vast/eden-live-5b-video/api).

The in-game toggle, WebRTC connector, and Vercel server-side proxy are implemented. A live generative session still requires `FAL_KEY` in the Vercel project environment and a successful provider session; do not describe EdenLive as active until a generated stream is received. Each session costs $0.0035 per generated video second, with a 10-second minimum ($0.035).
