# Anatomy Asset Licenses

## Legend reference (visual target only — NOT reused)

Inspected for layout/interaction reference only on 2026-11-28:

- Product page: https://legend-tracker.com/
- Visual search reference: https://search.brave.com/images?q=legend+mobile+app+gym
- Performance anatomy reference: https://legend-tracker.com/_astro/16.1.%20Performance%20-%20Anatomy.9fr46sGm_Zz2zmO.png
- Muscle-fatigue reference: https://legend-tracker.com/_astro/feature-muscle-fatigue.BwvtPbPt_Z2vTMtY.png

Observed target: detailed muscular front/back anatomy, individual muscle regions colored by training load/fatigue, date/metric controls, selected-muscle detail, dark premium fitness UI. **No Legend artwork, screenshots, SVG paths, 3D models, meshes, or branding are copied into this app.** Public image URLs do not grant reuse rights.

## Integrated asset: vulovix/body-muscles (current)

- **Source**: https://github.com/vulovix/body-muscles
- **Author**: Ivan Vulović (vulovix)
- **License**: Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0)
- **Copyright**: Copyright 2024 Ivan Vulović
- **NOTICE**: "Body Muscles / Copyright 2024 Ivan Vulović / This product includes software developed by Ivan Vulović. https://github.com/vulovix/body-muscles"
- **Files used as data source**: `src/data/muscles.front.ts`, `src/data/muscles.back.ts` (SVG path data). Paths were copied into `frontend/src/mission/anatomy/AnatomySvg.jsx` and mapped to this app's stable taxonomy IDs; interaction/a11y/coloring is bound from React (no embedded scripts).
- **Allowed modifications**: Yes, under Apache-2.0. Modifications: extracted SVG paths, mapped to app taxonomy, rendered as React-bound accessible SVG with heatmap coloring/selection; unmapped regions rendered as neutral context.
- **Redistribution**: Permitted under Apache-2.0. Include Apache-2.0 license text and NOTICE attribution when redistributing the asset/data or substantial portions thereof.
- **Coverage**: Front/back detailed muscular figure with individually selectable regions. Mapped to taxonomy: pectoralis_major, anterior_deltoid, lateral_deltoid, posterior_deltoid, trapezius, latissimus_dorsi, erector_spinae (includes QL), biceps, triceps, forearms, rectus_abdominis, obliques, gluteus_maximus, adductors, quadriceps, hamstrings, calves. Unmapped vulovix regions (head/face/neck/hands/feet/knees/elbows/serratus/hip-flexor/tibialis/spine/gluteus-medius) render as neutral non-interactive context for anatomical completeness.
- **Known gaps vs app taxonomy**: `rhomboids` and `abductors` have no direct vulovix path; they remain selectable in the muscle list/detail panel but have no SVG highlight region. Replace or extend asset if exact coverage is required.

## Candidate asset review

| Asset | Source | License | Result |
|---|---|---|---|
| Muscles front and back.svg | https://commons.wikimedia.org/wiki/File:Muscles_front_and_back.svg (OpenStax / Tomáš Kebert / umimeto.org) | CC BY-SA 4.0 | **Not used** - no stable per-muscle IDs; share-alike derivative concerns. |
| vulovix/body-muscles | https://github.com/vulovix/body-muscles | Apache-2.0 | **Integrated** - per-muscle front/back SVG paths, permissive license, attribution recorded. |

## Superseded interim asset

`AnatomySvg.jsx` previously contained an original in-repo stylized SVG (2026-11-28) created by project contributors, not copied from Legend/third parties. It was replaced by the vulovix-derived asset above for better anatomical detail. The original interim is no longer shipped.

## Integration notes

- Renderer: `frontend/src/mission/anatomy/AnatomyRenderer.jsx` (replaceable).
- SVG asset: `frontend/src/mission/anatomy/AnatomySvg.jsx` (vulovix-derived paths mapped to taxonomy).
- Taxonomy/data contract: `frontend/src/mission/anatomy/taxonomy.js`.
- Heatmap panel: `frontend/src/mission/anatomy/AnatomyHeatmapPanel.jsx`.
- When replacing the asset, record source URL, author, license, attribution/NOTICE, modification rights, and redistribution terms here before shipping.
