# Somé (染め) — AI Color Grading & Palette Transfer Studio

A browser-based **color grading & palette-transfer studio** powered by real-time **WebGL2 OKLAB/OKLCH** shaders and **AI Neural Recoloring** (routed through your local Antigravity `agy` Nano Banana quota with $0 extra billing).

## Features

- **36 Curated Palette Presets** across 6 categories (*Cinematic, Noir & Neon, Film Stock, Moody, Editorial, Vibrant*).
- **Real-Time 60 FPS WebGL2 Grading Engine**:
  - **Film Grade:** 3-Zone Lift / Gamma / Gain + chromatic hue steering + filmic S-curve.
  - **Cluster Recolor:** SIGGRAPH Chang et al. 3D OKLAB source-to-target cluster RBF displacement field.
  - **3D Ref Match:** 3×3 OKLAB Monge-Kantorovich covariance optimal transport from any uploaded reference image.
- **AI Neural Recolor**: Semantic color & lighting transfer with optional reference image and director prompt, live GPU blending, version history, and **Learn 60fps Video LUT** to transfer an AI keyframe look across an entire video.
- **Interactive Before / After Compare**, live editable HEX swatches, reusable saved palettes (`localStorage` + JSON), campaign batch grading, full-res PNG/video export, and **33³ Adobe `.cube` 3D LUT** export.

## Quick Start

```bash
cd ~/some
python3 serve.py
```

Open **http://127.0.0.1:8420** in your browser.
