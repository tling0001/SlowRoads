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

Never put a permanent provider API key in this browser function. For a managed provider, issue short-lived session credentials from a server-side route and keep the provider key in server environment variables. For self-hosted EdenLive, implement the upstream realtime signaling and TURN configuration. Restrict session creation to the game origin and rate-limit it.

The game calls the connector only after the player enables the setting while City is selected. The source is `renderer.domElement.captureStream(24)`; the generated stream is displayed in `#edenLiveVideo`. Switching off closes the session and restores the standard canvas.

## Provider choices

- **Self-hosted VAST EdenLive:** upstream deployment documents an 80 GB VRAM-class NVIDIA GPU, CUDA 13, and a large model-weight tree. See [upstream repository](https://github.com/VAST-AI-Research/EdenLive) and [realtime deployment guide](https://github.com/VAST-AI-Research/EdenLive/tree/main/realtime).
- **Managed real-time API:** fal.ai documents EdenLive 5B/14B browser WebRTC sessions through `fal.realtime.open`, with `FAL_KEY` kept behind a server proxy. This is the quickest testing path but needs a provider account, key, and billing configuration. See [5B endpoint docs](https://fal.ai/models/vast/eden-live-5b-game/api) and [14B endpoint docs](https://fal.ai/models/vast/eden-live-14b-game/api).

The in-game toggle and generated-video presentation layer are implemented. A live generative session still requires the secure connector and provider credentials; do not describe EdenLive as active until a generated stream is received.
