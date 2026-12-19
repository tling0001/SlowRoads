# Slow Roads release notes

<!--
Add the newest release section at the top.
The heading version must exactly match package.json.
GitHub Actions extracts only the matching section and uses it as the release body.
-->

## [8.0.0] - 2026-12-19

### Driving environments
- Add a City biome with level urban streets, sidewalks, curbs, low-rise storefronts and homes, streetlights, parked vehicles, traffic signals, and crosswalks.
- Keep City buildings and street furniture grounded to the local road elevation, including when switching from a hilly biome.

### Driving visualization
- Bring the sensor view closer to Tesla Reality View with a full-colour urban scene and a blue FSD planned-path corridor.
- Add recognizable city details while preserving the existing driving physics, vehicle controls, HUD, and settings.

### Project structure
- Separate the web game into `index.html`, `style.css`, and `app.js`.
- Ensure the Tauri build copies all three frontend assets into its distribution directory.
