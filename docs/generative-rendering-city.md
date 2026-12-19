# Optional generative rendering and AlayaRenderer experiments

## In-game setting

Graphics includes an opt-in **Photorealistic generative rendering** toggle. It is off by default on a fresh install; the game does not automatically start an AI session. The selected biome is passed to the provider as a biome-specific prompt. The existing game remains the authoritative simulation; the generative stream only replaces the visible frame after a generated stream is actually playing. If the service is absent or connection fails, the game remains on its standard renderer.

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

The game calls the connector only after the player explicitly enables the setting. It supplies a biome-specific prompt for Hills, Forest, Desert, Snow, Coastal or City. The browser captures `renderer.domElement.captureStream(24)` and sends it to fal.ai over WebRTC; the returned generated video stream is displayed in `#edenLiveVideo`. The chosen endpoint is `vast/eden-live-5b-video` (video-to-video), not the separate EdenLive Game endpoint. Switching off closes the session and restores the standard canvas. Changing biomes restarts an active session with the new biome prompt.

## Provider choices

- **Self-hosted VAST EdenLive:** upstream deployment documents an 80 GB VRAM-class NVIDIA GPU, CUDA 13, and a large model-weight tree. See [upstream repository](https://github.com/VAST-AI-Research/EdenLive) and [realtime deployment guide](https://github.com/VAST-AI-Research/EdenLive/tree/main/realtime).
- **Managed real-time API:** the integration uses fal.ai EdenLive 5B Video (`vast/eden-live-5b-video`) through `fal.realtime.open` and WebRTC. Vercel serves `/api/fal/proxy` and keeps `FAL_KEY` server-side. The provider currently lists $0.0035 per generated video second with a 10-second minimum per session, so usage is billed while a session runs. Add `FAL_KEY` as a sensitive Vercel environment variable before enabling it. See [5B Video endpoint docs](https://fal.ai/models/vast/eden-live-5b-video/api).

The in-game toggle, WebRTC connector, and Vercel server-side proxy are implemented. A live generative session still requires `FAL_KEY` in the Vercel project environment and a successful provider session; do not describe EdenLive as active until a generated stream is received. Each session costs $0.0035 per generated video second, with a 10-second minimum ($0.035).


## Biome coverage

The procedural Three.js renderer now has dedicated geometry, terrain palettes and roadside detail for all six selectable environments: original Hills plus Forest, Desert, Snow, Coastal and City. Forest has mixed broadleaf/conifer trees, denser ground cover and a forest floor palette. Coastal has a flattened offshore bed, a separate reflective water mesh with a multi-tone ocean gradient, a sandy shoreline, coastal trees and scrub. City retains its generated street-front buildings, sidewalks, crossings, traffic signals and parked vehicles. The biome selector and previous/next controls include all six.

The five target environments requested for the photorealistic-rendering investigation are **Forest, Desert, Snow, Coastal and City**. Hills remains available as an additional original environment rather than being removed.

## AlayaRenderer-Flash research (not yet integrated)

AlayaRenderer-Flash is a more relevant research candidate than the original offline AlayaRenderer: it is an autoregressive G-buffer-to-video renderer and its published SuperTuxKart demonstration reports approximately 30 FPS on an NVIDIA H200. However, the released checkpoint is tuned for SuperTuxKart at 832×448 and the authors explicitly warn that quality drops with other engines or G-buffer conventions. Consumer GPUs may run more slowly. See [the model card](https://huggingface.co/AlayaLab/AlayaRenderer-Flash), [the project repository](https://github.com/AlayaLab/AlayaRenderer-Flash), and [the paper](https://arxiv.org/abs/2607.18703).

SlowRoads now has an experimental **Export 16-frame G-buffer sample** action in Graphics. It captures 16 frames at approximately 30 samples/second at 832×448 and writes an NPZ archive containing separate uint8 arrays for albedo, depth, metallic, normal and roughness, plus a manifest. Python can inspect it with `numpy.load(..., allow_pickle=False)` and stack the arrays in the declared channel order to form `(16, 5, 448, 832, 3)`. To create a first AlayaRenderer-Flash CLI input from the downloaded archive, install Python 3 and NumPy, then run this conversion script in the folder containing the file:

```python
import numpy as np

with np.load("slowroads-gbuffer-forest.npz", allow_pickle=False) as data:
    channels = ["albedo.npy", "depth.npy", "metallic.npy", "normal.npy", "roughness.npy"]
    window = np.stack([data[name] for name in channels], axis=1)

assert window.shape == (16, 5, 448, 832, 3), window.shape
np.save("slowroads-window-00.npy", window)
print("Saved", window.shape, window.dtype)
```

Then clone [AlayaRenderer-Flash](https://github.com/AlayaLab/AlayaRenderer-Flash), follow its Linux/NVIDIA/CUDA setup, and try its CLI with the converted window:

```bash
uv run alayarender-flash render slowroads-window-00.npy --prompt "dense temperate forest highway, realistic foliage, soft overcast daylight" -o slowroads-test.mp4
```

This is a compatibility experiment, not a promise of good output: the model's released weights were trained for SuperTuxKart, and SlowRoads' channel encodings still need validation. Do not use the result as a live renderer yet. The exported archive is about 90 MB.

The capture is a first integration experiment, not yet a training-data-equivalent Alaya input: albedo uses unlit base color, vertex colors and base-color maps (custom ShaderMaterial meshes remain in this pass); depth uses Three.js RGBADepthPacking; normals are view-space; metallic uses the blue channel of the metalness map and roughness uses the green channel of the roughness map, each multiplied by its material scalar. Custom ShaderMaterial meshes are omitted from the depth, metallic, normal and roughness passes. Compare these conventions and missing materials with the upstream SuperTuxKart sample data before attempting inference. The exporter is manual and does not activate generative rendering. The existing procedural renderer remains the reliable gameplay path.
