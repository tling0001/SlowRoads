# Slow Roads release notes

<!--
Add the newest release section at the top.
The heading version must exactly match package.json.
GitHub Actions extracts only the matching section and uses it as the release body.
-->

## [9.6.0] - 2026-12-25

### Material 3 Expressive interface
- The interface is now built with [M3E](https://github.com/matraic/m3e) (`@m3e/web` 2.15.1) and is the only actively maintained version. It ships inside the project, so no CDN or install step is needed for it.
- Rebuild the start screen, taskbar, lights and turn signals, media controls, zoom, gear selector, status chips (including "FSD disengaged"), the Settings, Vehicle, Tuning, Graphics and Shortcuts panels, and first-time setup with M3E components.
- Use the `@m3e/icons` 2.15.1 icons for most controls. The headlight, self-driving steering wheel and GitHub icons stay custom.
- Show RPM and power on a wavy M3E circular progress ring that turns red at the redline and now starts and ends at the bottom. The ring stays the same size as the classic dial, except on very short screens such as landscape phones.
- Show connected button groups that follow the game state, such as Day, Sunset and Night.
- Follow the Dark, Auto and Light interface theme with standard M3 colour roles, button shapes and outlines.
- Show the off-road and wrong-way warnings as a solid red card with white text and a white **R** button, on one line wherever it fits.
- Show the "Generating road…" card with the M3E loading indicator on first load, instead of plain text, with the M3E start screen faintly behind it.
- Replace the hard-to-read Shortcuts keys in light mode with a compact list of high-contrast keycaps.
- Draw the volume popup above the other widgets, with a shadow, and keep its slider inside it.
- Keep the two-column tablet Settings layout with Drive on the right, and restore its fade and slide animation.
- Make the menu icon follow the button colour, and stop the top pill's SlowRoads icon being clipped.
- Set the touch-mode bottom bar to 64px, matching desktop, and style the joystick and Tilt pedals with M3E. On narrow phones, hide the top badge and move zoom down.
- The 3D view, speed readout, rev gauge, map, native colour picker and pressure-sensitive pedal input are intentionally not M3E.

### Classic interface
- `/classic.html` runs from its own snapshot in `classic-frozen/` and no longer receives updates or fixes.
- Remove the `m3e/build.js` generator. Edit `index.html` directly.
- Old `/m3e/` links redirect to the main page.

### Tilt and Rotate steering
- Add **Rotate** next to **Tilt** under **Settings → Driving controls**: turn the phone like a steering wheel. It has its own maximum angle (10° to 90°, default 50°). Hold the phone fairly upright and lock screen rotation for best results.
- Turn the drawn front wheels further, following the controls even at speed, so steering input is visible. Handling is unchanged.
- Steering is proportional to how far you tilt, reaching full lock at a maximum you can set (10° to 90°, default 50°) under **Settings → Driving controls**. Tilting past the maximum does not turn more sharply.
- Read the tilt from the direction of gravity, so it works with the phone held flat or upright.
- Recalibrate when the screen changes orientation.

### Guardrails
- The guardrail bar no longer moves a car that is outside it back onto the road. It is solid from both sides: square-on hits stop the car, glancing hits slide along it. Posts are unchanged.
- Give the bar a rounded profile with the same clear-coated metallic finish as the car body.

### Windows installer
- Use the Slow Roads icon for the installer.
- When another version is already installed, preselect installing without uninstalling it first.
- Stop a terminal window opening alongside the game.

### Narrow screens
- When the car cannot fit between the widgets or Tilt pedals on each side, the chase view shifts it up and pulls back slightly so it sits above them. Wider screens are unchanged.

### Driving and world
- Ride a smooth curve over terrain and road segments instead of following each flat triangle, cutting simulated vertical jolts by about 75%.
- Stop the car sinking into the ground off-road, in hollows and where the terrain folds over itself far from a bend.
- Fix off-road scenery repeating in straight rows. Placement now depends only on world position, so the layout differs from before.
- Blend lighting and colour smoothly across the ground, and more than double the landscape grid density for rounder ridgelines.
- Start at 11:30 PM when the browser theme is dark and 11:30 AM when it is light, until you choose a time yourself.
- Initialise reflected sky light after the sky is set up, so WebGPU lighting is right before you move the time slider.
- Stop requesting a low-power GPU for the WebGPU car preview.
- Replace any non-finite geometry value with zero and log it as `[SlowRoads] NaN geometry`.

### App icon
- New flat icon in Material 3 Expressive style: a winding road, rolling hills and a scalloped sun, with Android adaptive layers.

### Build, deployment and release
- A GitHub release is created or edited only by a manual workflow run with the release checkbox ticked. Pushes to `main` only build.
- On Vercel, build with `node restore-index.js` and serve `dist`. On Cloudflare, build with `npm run cloudflare:build`.
- Bump the application version to 9.6.0.

## [9.5.0] - 2026-12-22

### Dashboard follow-up
- Keep the GitHub logo on the welcome link and the SlowRoads icon on the in-game repository pill.
- Set the normal keyboard/mouse and joystick right-side widget column width cap to 420px, retaining the 380px height limit; in Tilt mode, match the widget column width to the accelerator pedal rather than imposing a fixed height cap and clearance for HUD controls and pedals.
- Recalculate Tilt dashboard sizing after the pedals become visible (including when a drive starts) so the parked-car preview fits immediately without waiting for a pedal press.
- Scale the parked-preview powertrain, Frunk, and Trunk label elements with the responsive preview factor while calculating their positions from their unscaled design widths, keeping the pills proportional and inside compact cards without double-scaling.
- Restore the map in Tilt mode and keep the full map viewport visible rather than cropping it in touch control modes.
- Reserve the music card and spacing within the normal-mode column height limit so the map retains its original aspect ratio without flex shrinking.

### Rendering and vehicle visuals
- Restore the original lit terrain material for every biome, including desert and tundra, removing the special unlit ground-material path and its manual day/night tint.
- Restore the original desert and snow terrain palettes so their ground, rock, and distant colors return to the prior appearance and respond naturally to sun, ambient light, weather, and nighttime lighting.
- Restore rounded vehicle body-panel shading and smoother silhouettes across the supported renderer paths.

### World generation and biomes
- Stream newly explored off-road scenery in incremental lateral bands across biomes without rebuilding or replacing existing terrain and scenery.
- Preserve vegetation density as the explored world expands, and avoid duplicating city frontage during lateral scenery generation.
- Improve city scenery coverage and detail as the player explores farther from the road.
- Rename the visible Snow biome to **Tundra**, Hills to **Savanna**, and City to **Urban**, while retaining the existing internal biome identifiers for saved-setting compatibility.
- Lower the minimum world-detail distance setting from 250m to 150m.

### Park preview
- Size the parked-vehicle preview canvas and viewport to the actual preview widget instead of rendering fullscreen and cropping it.
- Replace the blue parking-pad accents and preview background with neutral charcoal tones.

### Tablet settings
- Arrange the tablet settings dialog as a two-column layout with Environment, Weather, Interface theme, Units, and Audio on the left, and the complete Drive / Driving controls section on the right; keep all sections in the scrollable panel.

### Park preview controls
- Fit the powertrain, Frunk, and Trunk pills to the actual parking preview width, with compact spacing and centered positioning that accounts for their scaled widths, keeping controls inside smaller Tilt widgets without excessive gaps.

### Follow-up dashboard layout corrections
- Restore the original vehicle/profile symbol in the in-game status pill; put the current SlowRoads app icon on the welcome-screen GitHub repository link instead.
- Keep the parked-car preview visible in Tilt mode on short screens, position it above the accelerator/brake pedals, and constrain it to the available vertical space. Use a more-specific layout rule so the pedal clearance is not overridden by the dashboard's base positioning.
- Remove the obsolete directions-widget height allowance from responsive dashboard scaling so the remaining widgets can use more of the available screen height.

### Driving interface and world detail
- In Tilt mode, move the parked-vehicle preview above the accelerator and brake pedals with spacing based on the pedals' actual responsive height.
- Replace the in-game top status pill's generic profile glyph with the current SlowRoads app icon.
- Keep the splash-screen GitHub shortcut in the centered welcome content flow so it remains correctly placed on short and narrow screens.

### Savanna scenery and geometry stability
- Increase Savanna's off-road tree-and-rock variety, using a more open tree distribution and larger, more visible rock outcrops.
- Sanitize non-finite procedural vertex attributes before computing Three.js mesh bounds, preventing a single invalid generated vertex from producing a NaN bounding sphere and invalidating an entire scenery mesh.

### Dashboard
- Remove the directions/turn-by-turn widget from the driving dashboard.
- Refresh the welcome screen with a modern glass treatment and reuse the current landscape-road app icon in the welcome brand, favicon, and first-run setup header.
- Restyle the first-run setup dialog to match the game's glass dashboard widgets and dialogs.
- Match off-road scenery density to the near-road baseline when extending lateral world coverage, preventing distant Savanna trees and ground cover from forming dense clumps.
- Reclaim the removed directions card's map-overlay space by expanding the remaining dashboard controls across the available width.
- Use the supported PCF shadow-map mode without referencing the removed PCFSoftShadowMap constant.
- Omit the WebGPU adapter power-preference hint on Windows, where Chromium ignores it.
- Fix renderer startup after the directions widget removal by avoiding stale `navAp` element lookups while retaining touchscreen autopilot icon behavior.
- Guard optional dashboard elements during renderer initialization and per-frame HUD updates, including the vehicle preview icon and cruise gauge markers, so removed or unavailable UI nodes do not stop the driving loop.
- Remove obsolete turn-by-turn DOM updates after removing the directions widget, while keeping the map's biome label updated.

### Release
- Bump the desktop application version to 9.5.0.

## [9.1.0] - 2026-12-21

### Rendering
- Use the latest Three.js release for both WebGPU and WebGL, rather than pinning separate revisions.
- Keep WebGL available as the fallback when WebGPU is unavailable. The renderer lab also follows the latest Three.js release.
- Improve Three.js WebGL vehicle material handling so exterior body panels render correctly, and brighten daylight with more vivid surface color grading.
- Add an experimental, separate Babylon.js driving renderer lab; the main game still uses Three.js.
- Improve Babylon.js vehicle PBR materials, environment reflections, vertex-color fidelity, and synchronization of dynamic point and vehicle spotlight lighting.
- Restore Babylon.js roadside posts and reflector details by correctly handling vertex colors and thin-instance bounds.
- Improve Babylon.js night rendering with adaptive ambient illumination, stronger local lights, and balanced exposure, contrast, and bloom.

### World generation
- Rebuild nearby resident world chunks incrementally as the player explores farther sideways from the road, so hills and other off-road scenery continue generating around the player's changing lateral position.

- Prevent roadside rocks, bushes and ground cover from overlapping the road.
- Increase City building setbacks and check building footprints against nearby road segments.

### Branding and release
- Add a new landscape and winding-road icon, used as the web favicon and as the source for generated desktop app icons.
- Bump the desktop application version to 9.1.0.

### Setup and startup
- Add a first-run setup wizard for vehicle type, powertrain, body color, graphics quality, world detail distance, and driving controls.
- Save setup completion locally so onboarding appears only on the first game load; later visits start directly when Begin or Relax is selected.
- Prevent keyboard input from starting a drive before first-run setup has been completed, while keeping the welcome-screen buttons as the initial entry point.
- Ensure finishing setup closes the dialog and starts the requested driving mode without reopening onboarding.

### Renderer stability and diagnostics
- Correct the parked-vehicle preview so its rendering canvas and viewport use the preview widget's actual dimensions and position, rather than drawing at fullscreen size and cropping the result.

- Add opt-in road-generation diagnostics through the `?debug=n` URL parameter.
- Guard road chunk updates against uninitialized vehicle and road-point data during startup.
- Fix a Three.js vehicle-visualization helper that shadowed a geometry coordinate array and could interrupt 3D visualization.
- Include the EdenLive connector script in the static website output so its URL is served by the deployment.
- Avoid applying the rounded-vehicle TSL attribute shader to geometries that do not provide its required vertex attribute.
- Disable the incompatible optional WebGPU screen-space-reflection node graph while retaining SMAA anti-aliasing and bloom.
- Use the supported PCF shadow-map mode and omit the WebGPU adapter power-preference hint that browsers ignore on Windows.
- Keep F12 reserved for the browser's developer tools instead of treating it as a gameplay start key.

## [9.0.0] - 2026-12-19

### Rendering and graphics
- Introduce Three.js r187 WebGPU rendering as the preferred game renderer.
- Keep the original Three.js r128 WebGL renderer available as a selectable compatibility backend. WebGL remains the fallback if WebGPU modules cannot load, the browser lacks a usable WebGPU device, or renderer initialization fails.
- Load WebGPU-only modules lazily so the classic WebGL path does not depend on WebGPU or TSL modules.
- Port the custom road, lane-line, terrain, foliage, and water surface effects to Three.js Shading Language (TSL) node materials for WebGPU.
- Port rounded vehicle-panel normals to TSL node materials while retaining the existing vehicle paint, glass, clearcoat, and material properties.
- Add a native WebGPU post-processing pipeline with screen-space reflections, SMAA anti-aliasing, bloom, the filmic tone curve, vignette, and animated film grain.
- Increase WebGPU color vibrance with stronger daylight saturation and brightness, plus a more vivid final color grade across terrain, vegetation, roads, and lane markings.
- Restore dynamic image-based lighting for vehicle paint, glass, and chrome using a time-, weather-, and biome-sensitive environment map.
- Connect WebGPU reflection and bloom quality to the graphics quality presets.
- Keep the separate vehicle preview renderer working in WebGPU mode with its own asynchronous initialization.
- Retain the original WebGL reflection and bloom pipeline when WebGL is selected.

### Road, terrain, water, and weather
- Improve procedural road surfaces with wet-asphalt stains, patches, tire-polished tracks, cracks, surface variation, and rain ripples.
- Reduce excessive road and terrain grain, especially on brighter surfaces, and soften road bump detail.
- Reduce fine texture contrast on bright terrain and sand so sunny areas look smoother and less noisy.
- Separate coastal beach sand from the asphalt material so the beach uses the smoother terrain surface.
- Add directional coastal swells and smaller moving ripples, with wave crests and multiple foam bands approaching the shoreline.
- Build the coastal water from segmented shore and ocean strips, with a continuous deep-ocean surface extending to the horizon so the sea does not disappear between terrain chunks.
- Use stable, planar deep-ocean surfaces per road chunk rather than large twisted water quads; keep the water geometry aligned with the road's local heading.
- Preserve the shoreline transition with separate sand and shallow-water geometry, vertex-colored water, and visible surf/foam bands.
- Keep WebGPU coastal water visible with a robust vertex-colored water material and dynamic night tint, avoiding the shader path that caused the ocean to disappear.
- Prevent hidden seaward terrain from affecting driving height: coastal ocean-side collision resolves to a flat sea-level surface rather than making the car bob over invisible terrain.
- Improve the visibility of shallow turquoise water, surf, and beach transitions across coastal chunks.

### Driving environments
- Expand the selectable procedural environments to six biomes: Hills, Forest, Desert, Snow, Coastal, and City.
- Set the default time of day to 11:30 AM instead of 3:30 PM.
- Build denser mixed Forest scenery with taller broadleaf and conifer trees, exposed roots, tapered trunks, primary and secondary branches, irregular low-poly foliage clusters, bushes, and richer ground cover.
- Rework conifers with irregular drooping branch whorls, clustered needles, and snow accumulation in snowy conditions.
- Develop the Coastal biome into a recognizable shoreline with blue-to-turquoise water, sandy beach, foam-colored surf, rocks, trees, and landward vegetation.
- Expand City with varied low- and mid-rise buildings, residential roof forms, multi-floor facades, recessed glazing, window surrounds and mullions, floor bands, pilasters, balconies, shopfronts, doors, fascia, awnings, parapets, rooftop HVAC equipment, ducts, and fire escapes.
- Add planted street trees and retain urban street details such as sidewalks, curbs, streetlights, parked vehicles, traffic signals, and crosswalks.
- Improve biome-specific map colors and distant scenery for Forest, Coastal, and City.
- Fix the City biome's building-generation exception and improve the placement of urban buildings and roadside vegetation.
- Replace full-world synchronous biome rebuilds with incremental chunk generation to reduce browser hangs when switching environments.

### Roadside placement and clearance
- Prevent rocks, rock clusters, bushes, and other roadside scenery and ground cover from overlapping the road by checking their footprints against nearby road segments.
- Increase the City biome building setback slightly, keeping buildings farther from the roadway and more consistent with the Hills biome.
- Check building footprints conservatively to reduce buildings appearing on the road, including along bends.

### Touch controls
- Add default device-motion controls for supported phones and tablets; request motion permission when required and calibrate the device's neutral position when gameplay begins.
- Use tilt on both axes: roll left/right to steer and pitch the top edge forward/back to accelerate/brake, with dead zones and smoothing for stable control.
- Keep keyboard and virtual-joystick controls available alongside motion controls; disable or re-enable motion input from the Shortcuts panel.

- Add an on-screen, glass-styled virtual joystick for touchscreen driving; drag from its center to steer left/right and accelerate/reverse.
- Let players start a touch drag on any non-interactive gameplay surface, rather than requiring the initial touch to hit the canvas specifically; move the joystick so its center appears at the initial touch point, then return it to its normal dashboard position when the touch ends or is cancelled.
- Ignore the introduction screen and preserve normal interaction with dashboard buttons and other interactive controls when detecting touch-drive gestures.
- Keep dashboard controls and widgets above the joystick in the touch hit-testing order, so their own interactions are never intercepted.
- In Tilt mode, show separate on-screen accelerator and brake pedals; pressing anywhere on either pedal immediately applies the corresponding amount, holding maintains it, dragging adjusts it continuously, and releasing or cancelling the touch immediately returns it to zero.
- Allow the Tilt-mode accelerator and brake pedals to be pressed and held at the same time; their inputs offset one another, so the stronger pedal determines the remaining acceleration or braking, and equal inputs cancel out.
- Keep Tilt-mode pedals below the settings and vehicle/graphics dialogs so those controls remain accessible, and preserve the upper park/vehicle preview while the lower driving widgets are replaced by the pedals.
- Keep touch driving in a dedicated touch mode so reversing does not automatically flip the camera view.
- Show the joystick only after touch interaction begins during gameplay; keep it hidden on the introduction/start screen and while idle for desktop users.
- Match the joystick ring's 156px diameter to the dashboard power ring, keeping their circles aligned with consistent spacing.
- Adapt its resting placement to the viewport: position it above the power ring on taller or narrow layouts, and to the right on short, wide layouts, including very short screens; preserve the full ring size and prevent overlap.
- Respect device safe areas and layer the joystick beneath the welcome/introduction screen, like the other gameplay widgets.
- Remove the instructional “DRAG TO DRIVE” overlay text; the joystick itself is the touch control affordance.

### Generative rendering experiments
- Keep photorealistic generative rendering opt-in and off by default; the normal procedural Three.js game remains the default experience.
- Allow the selected biome to supply its own generative-rendering prompt, with the procedural renderer retained as the fallback.
- Add the EdenLive integration point for displaying a connected renderer's WebRTC stream without replacing the authoritative driving simulation.
- Keep provider credentials out of the browser; a secured provider/session configuration is required before live generation can run. Provider usage may incur third-party charges.
- Add a manual 16-frame, 832×448 G-buffer NPZ exporter for AlayaRenderer-Flash experiments and document conversion to the model's NPY window format.
- Keep G-buffer export experimental and WebGL-only for this release; the custom export/readback path is not yet ported to WebGPU.

### WebGPU renderer laboratory
- Add a standalone WebGPU renderer laboratory built with pinned Three.js r187.
- Include a representative procedural driving scene with road, rolling terrain, deterministic instanced forest, water, and a moving vehicle.
- Report the active backend, rolling FPS and frame time, draw calls, triangles, and geometry count.
- Support `?backend=webgl` to force the WebGL 2 backend for side-by-side renderer comparisons.
- Copy the renderer bootstrap, TSL helpers, and WebGPU laboratory assets into the static distribution output so the lab is available in deployed builds.

### Build and release workflow
- Add a manual workflow-dispatch checkbox to control whether a manually started build also creates or updates a GitHub release. Manual builds no longer publish a release unless that checkbox is selected.
- Preserve automatic release creation for qualifying pushes to `main` and published GitHub release events.
- Keep build concurrency enabled so a newer run for the same ref cancels an older in-progress run.
- Align the npm package, Tauri application configuration, Rust package manifest, and Cargo lockfile at version 9.0.0.
- Generate release assets and release notes from the version declared in `package.json`.

### Compatibility and known limitations
- WebGPU is the preferred renderer, but browser/GPU support and visual parity should still be checked on target devices; WebGL remains available as a fallback.
- WebGPU reflections use screen-space reflections rather than the previous WebGL planar reflection render target, so the two renderers are not expected to be pixel-identical.
- G-buffer export remains WebGL-only. High-resolution authored terrain textures, facade decal atlases, and imported photogrammetry assets are not part of this release.
- The generative-rendering and AlayaRenderer workflows remain experiments and do not replace the standard procedural game.
