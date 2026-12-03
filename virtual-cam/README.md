# VHS // DECK-96 Virtual Camera (`virtual-cam/`)

Real-time analog VHS & CRT processor in Python (`opencv-python`, `numpy`, `pyvirtualcam`) that exposes a system-wide virtual webcam for **Discord**, **Zoom**, **Google Meet**, **Teams**, and **OBS**.

## Features

- Captures a physical webcam (`--camera 0` / `/dev/video0`), a video/image file (`--camera clip.mp4`), or the built-in animated SMPTE test signal (`--test`).
- Vectorized real-time VHS effects: YCrCb chroma smear / color bleed, RGB chromatic shift, horizontal tape jitter, rolling tracking tear & bottom head-switching noise, analog grain, scanlines, CRT barrel curvature & vignette.
- Authentic VCR OSD (`PLAY >`, `SP`/`LP`/`EP`, running counter, customizable 90s date).
- Matching presets: `1992` (`home`), `worn`, `cctv`, `clean`.

---

## Installation

### Arch Linux / CachyOS

```bash
sudo pacman -S --needed v4l2loopback-dkms linux-headers v4l-utils
sudo modprobe v4l2loopback devices=1 video_nr=10 card_label="VHS-DECK-96" exclusive_caps=1

git clone https://github.com/bros-help/vhs-generator.git
cd vhs-generator/virtual-cam
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

To make `v4l2loopback` persistent across reboots:

```bash
echo "v4l2loopback" | sudo tee /etc/modules-load.d/v4l2loopback.conf
echo 'options v4l2loopback devices=1 video_nr=10 card_label="VHS-DECK-96" exclusive_caps=1' | sudo tee /etc/modprobe.d/v4l2loopback.conf
```

### Ubuntu / Debian

```bash
sudo apt update
sudo apt install -y v4l2loopback-dkms v4l2loopback-utils python3-venv
sudo modprobe v4l2loopback devices=1 video_nr=10 card_label="VHS-DECK-96" exclusive_caps=1

git clone https://github.com/bros-help/vhs-generator.git
cd vhs-generator/virtual-cam
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### Windows 10 / 11 (`.exe` Installer or Python)

#### Option A: Windows Installer (Recommended)
1. Install [OBS Studio](https://obsproject.com/) (v30+), open it once, click **Start Virtual Camera** -> **Stop Virtual Camera**, then close OBS.
2. Download **`vhs-cam-setup.exe`** (Inno Setup installer) or standalone **`vhs-cam.exe`** from [GitHub Releases](https://github.com/bros-help/vhs-generator/releases/latest).
3. Run `vhs-cam-setup.exe` and launch **VHS Virtual Camera** from the Start Menu (opens the GUI) or run `vhs-cam` in PowerShell with CLI flags.

#### Option B: Build `.exe` + Inno Setup Installer Locally (PowerShell)
```powershell
winget install JRSoftware.InnoSetup
git clone https://github.com/bros-help/vhs-generator.git
cd vhs-generator\virtual-cam
.\build_windows.ps1
```
Outputs `dist\installer\vhs-cam-setup.exe` and `dist\vhs-cam-standalone.exe`.

#### Option C: Run Directly from Python
```powershell
git clone https://github.com/bros-help/vhs-generator.git
cd vhs-generator\virtual-cam
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python vhs_cam.py --camera 0 --preset worn --date "DEC 03 1996" --preview
```

---

## Usage

Stream your physical webcam (`0`) with the worn rental tape preset and local preview:

```bash
python vhs_cam.py --camera 0 --preset worn --date "DEC 03 1996" --preview
```

Stream the built-in test signal (no webcam required):

```bash
python vhs_cam.py --test --preset 1992 --device /dev/video10
```

Loop a local MP4 video file as your virtual webcam:

```bash
python vhs_cam.py --camera ./clip.mp4 --preset cctv
```

Test the pipeline offline and save a single processed PNG frame:

```bash
python vhs_cam.py --test --preset worn --test-output test_vhs.png
```

### CLI Options

| Flag | Default | Description |
| --- | --- | --- |
| `--camera` | `0` | Camera index (`0`), device path (`/dev/video0`), or video/image file |
| `--test` | `false` | Use built-in animated SMPTE test signal |
| `--width` | `640` | Output frame width |
| `--height` | `480` | Output frame height |
| `--fps` | `30` | Target frame rate |
| `--preset` | `1992` | Preset: `1992` (`home`), `worn`, `cctv`, `clean` |
| `--no-osd` | `false` | Disable VCR On-Screen Display |
| `--date` | preset default | Custom OSD date string (e.g. `"DEC 03 1996"`) |
| `--speed` | preset default | Tape speed label (`SP`, `LP`, `EP`) |
| `--device` | auto | Explicit virtual camera device (e.g. `/dev/video10`) |
| `--preview` | `false` | Open local preview window (`q` or `Esc` to quit) |
| `--test-output` | `none` | Render a single processed PNG frame and exit |
