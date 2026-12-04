# Meowvibesia

## Overview
Meowvibesia is a fully deterministic pipeline that turns an AI‑generated background video and a slowed+reverb audio track into a vertical TikTok video (1080×1920, 30 FPS) with kinetic lyric typography, glow/glitch VFX, and camera dynamics. All visual motion is driven by Remotion frame‑based hooks, guaranteeing perfect loopability and frame‑accurate sync.

## Tech Stack
- **Frontend / Visual:** TypeScript, React, Remotion 4, @remotion/google-fonts, Zod
- **Backend / Data:** Python 3.11, stable‑whisper, moviepy, rich, dotenv
- **Assets:** Veo Lite / Runway for background video, custom NumPy‑driven dream‑core shader, audio processing via FFmpeg
- **Build:** npm scripts (`remotion render`), optional turbo‑render worker, TypeScript type‑checking

## Architecture
1. **Transcriber (`scripts/transcriber.py`)**
   - Loads the audio, runs forced alignment with `stable_whisper`, converts word‑level timestamps to frames (30 FPS).
   - Places each word in a non‑overlapping box on the 1920×1080 canvas using configurable box profiles (SMALL/MEDIUM/LARGE) and Euclidean distance heuristics.
   - Emits `data/lyrics_payload.json` (frame‑accurate positions, highlights) and updates `INDEX_LYRICS.md`.
2. **Demo Asset Generator (`scripts/generate_demo_assets.py`)**
   - Synthesises a 4‑second dream‑core background video using vectorised NumPy math, writes to `assets/bg.mp4`.
3. **Remotion UI (`src/`)**
   - `src/Root.tsx` registers compositions. The main composition `WhipPan` renders the background via `OffthreadVideo` and overlays kinetic lyrics.
   - Animations use `useCurrentFrame()`, `interpolate`, and `spring` exclusively; no real‑time timers.
   - Camera dynamics (`src/config/camera.ts`) read focus durations from `.env` via `readEnvInt`.
4. **Configuration (`src/config/*.ts`)**
   - Centralised env parsing (`env.ts`) with safe stripping of comments/quotes.
   - Typography and font loading are driven by environment variables, allowing runtime font swaps.
5. **Build & Render**
   - `npm run build` renders `WhipPan` to `out/video.mp4`.
   - `npm run build:captions` renders a caption‑only version for verification.

## Quick Setup
```bash
# Clone repository
git clone https://github.com/yourorg/meowvibesia.git && cd meowvibesia

# Install Node dependencies
npm ci

# Set up Python environment
python -m venv .venv && source .venv/bin/activate
pip install -r scripts/requirements.txt  # (stable_whisper, moviepy, rich, python‑dotenv)

# Generate demo background (optional)
python scripts/generate_demo_assets.py

# Process audio and create lyrics payload
python scripts/transcriber.py  # follow interactive prompts

# Render video
npm run build
```

## License
MIT