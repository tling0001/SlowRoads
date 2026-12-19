# City generative-rendering plan

## Rendering architecture

SlowRoads should keep simulation state separate from visual presentation:

- The existing driving simulation remains authoritative for vehicle physics, road position, steering, collision, traffic/obstacle timing, weather, and camera transforms.
- The simulation produces a low-cost reference frame and a synchronized state/action stream.
- A real-time generative renderer transforms that reference stream into temporally coherent photorealistic frames.
- The generated stream is presented in place of the reference image; the simulation remains interactive and authoritative.
- A deterministic fallback remains available when the generative service is disconnected or too slow.

## First target: City

The first appearance prompt should describe a believable contemporary city street: correctly grounded low-rise buildings, storefronts, varied residential/commercial facades, sidewalks and curb ramps, parked cars, road markings, traffic signals, streetlights, trees/planters, realistic glass and asphalt, natural daylight/night lighting, and physically consistent rain/wet reflections. The renderer must preserve road layout, vehicle motion, object placement, camera movement, and temporal continuity from the reference stream. Do not let generated appearance alter collision or driving physics.

## Candidate: VAST AI Research EdenLive

EdenLive is a real-time video-to-video generative renderer designed to follow the layout, camera motion, and dynamics of a reference game stream. Its published 5B configuration reports around 24 FPS at 720p on an RTX 5090 using its accelerated LightX2V path. The upstream realtime deployment uses a separate GPU host and streams generated video to the browser over WebRTC.

- Project/code: https://github.com/VAST-AI-Research/EdenLive
- Model weights: https://huggingface.co/VAST-AI/EdenLive
- Project overview: https://vast-eden.ai/?p=edenlive

Important deployment constraints: this is not a Vercel Function workload. The model weights are very large, GPU inference and WebRTC/TURN services need a dedicated GPU host, and the upstream repository lists substantial CUDA/PyTorch and GPU requirements. Vercel should host the static SlowRoads web client; the generative renderer must run separately and be reached through a secure HTTPS/WebRTC-compatible endpoint.

## Integration gate

Do not claim generative rendering is active until a real EdenLive-compatible service is provisioned and tested. The frontend adapter needs the exact deployed service URL, authentication method, and signaling protocol. Keep those service credentials out of the static client; use short-lived session credentials issued by a small authenticated backend. Verify City first, then port the same presentation adapter to other biomes one at a time.
