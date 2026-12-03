# VHS // DECK-96 (`vhs-generator`)

Real-time analog VHS & CRT video generator for the browser (**WebGL2** at 60 FPS) plus a native Python system virtual camera (**Linux `v4l2loopback` & Windows OBS Virtual Camera**) for Discord, Zoom, and OBS.

- **Live Web Studio:** https://vhs-generator.vercel.app (Clean Feed: https://vhs-generator.vercel.app/cam)
- **Windows Installer & EXE:** [GitHub Releases (`vhs-cam-setup.exe` / `vhs-cam.exe`)](https://github.com/bros-help/vhs-generator/releases/latest)
- **Repository:** https://github.com/bros-help/vhs-generator

---

## Monorepo Structure

```text
vhs-generator/
├── web/            # Next.js + React + TypeScript WebGL2 VHS Studio & /cam OBS Clean Feed
└── virtual-cam/    # Python OpenCV/NumPy + pyvirtualcam system virtual camera CLI
```

## Web Studio (`web/`)

- **60 FPS WebGL2 Shader Pipeline** (with automatic Canvas 2D fallback):
  - YIQ horizontal chroma bleed & analog color curve
  - RGB chromatic aberration, horizontal line jitter & rolling VHS tracking tear + bottom head-switching noise
  - Tape snow / dropout flecks, CRT scanlines, barrel curvature & vignette
- **Sources:** Live Webcam (`getUserMedia`), uploaded Video or Image files (drag & drop), and built-in SMPTE Test Signal (`Demo Mode`).
- **Authentic 90s VCR OSD:** `PLAY ▶` / `REC ●`, tape speed (`SP` / `LP` / `EP`), live counter, and editable date stamp (`DEC 03 1996`).
- **Presets & Manual Sliders:** `1992 Home Video`, `Worn Rental Tape`, `CCTV Night`, `Clean Analog` + 9 live calibration sliders.
- **Export:** Instant PNG snapshots and WebM recording (`MediaRecorder`) with optional webcam mic or video audio.
- **OBS Clean Feed (`/cam`):** Fullscreen chromeless VHS feed configured via query parameters (e.g. `/cam?preset=worn&osd=true&date=DEC+03+1996&source=demo`).

### Run `web/` locally

```bash
cd web
npm install
npm run dev
```

## System Virtual Camera (`virtual-cam/`)

Stream the real-time VHS pipeline directly into Discord, Zoom, Google Meet, or OBS.

See [`virtual-cam/README.md`](virtual-cam/README.md) for complete setup instructions for **Arch / CachyOS**, **Ubuntu / Debian**, and **Windows**.

Quick test (no physical camera or virtual camera driver needed):

```bash
cd virtual-cam
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python vhs_cam.py --test --preset worn --test-output test_vhs.png
```
