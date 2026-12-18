---
name: visual-anchor
description: Use when auditing or implementing xGym screens and components against the approved visual references in design-refs.
---

# Visual anchor for xGym

1. Extract the approved reference archive in full into `design-refs/`. Inventory every image and visually inspect every file, including raster and vector variants, before editing any component. If any reference is missing or unreadable, resolve that gap before editing the affected component.
2. Use the visual references and their accompanying source as the authority for palette, fonts, layout, and material. Do not invent palettes, typography, layouts, generic flat gray-bordered AI cards, or standard charts.
3. Reproduce the reference's proportions, lighting, and transparency without simplification. When shown, preserve every layer of glassmorphism, blurred mesh gradients, inset and cast shadows, specular edge highlights, and overflowing organic SVG outlines. Reuse the corresponding reference paths, textures, and styles where available.
4. Record the source file for each token. A sampled pixel is a composited color. Derive exact CSS values from source declarations and measure rendered geometry at a known scale. When the source lacks a value, record the uncertainty and leave undocumented layout or treatments unchanged.
5. Compare the running implementation with its reference at matching viewport sizes and supported interaction states. Correct visible deviations and report any remaining differences or screens without a reference.
