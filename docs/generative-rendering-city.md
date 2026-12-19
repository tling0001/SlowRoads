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


## Biome coverage

The procedural world now includes the original Hills, Desert, Snow and City environments, plus dedicated Forest and Coastal environments. Forest uses denser mixed broadleaf/conifer vegetation and darker ground palettes. Coastal uses low-relief sandy terrain, shoreline vegetation and an ocean-side water band. The biome selector and previous/next biome controls include all six environments.

The five target environments requested for the photorealistic-rendering investigation are **Forest, Desert, Snow, Coastal and City**. Hills remains available as an additional original environment rather than being removed.

## AlayaRenderer-Flash research (not yet integrated)

AlayaRenderer-Flash is a more relevant research candidate than the original offline AlayaRenderer: it is an autoregressive G-buffer-to-video renderer and its published SuperTuxKart demonstration reports approximately 30 FPS on an NVIDIA H200. However, the released checkpoint is tuned for SuperTuxKart at 832×448 and the authors explicitly warn that quality drops with other engines or G-buffer conventions. Consumer GPUs may run more slowly. See [the model card](https://huggingface.co/AlayaLab/AlayaRenderer-Flash), [the project repository](https://github.com/AlayaLab/AlayaRenderer-Flash), and [the paper](https://arxiv.org/abs/2607.18703).

SlowRoads currently renders its scene through a single Three.js canvas and does not export the five synchronized G-buffer channels expected by AlayaRenderer-Flash (albedo, depth, metallic, normal and roughness). Therefore this project does **not** claim AlayaRenderer-Flash integration or real-time compatibility yet. A future adapter must first export and validate those channels, then benchmark temporal stability and latency on SlowRoads scenes across Forest, Desert, Snow, Coastal and City. The existing procedural renderer remains the reliable fallback.
