#!/usr/bin/env python3
"""
VHS // DECK-96 Virtual Camera
Real-time analog VHS & CRT processor outputting to v4l2loopback (Linux)
or OBS Virtual Camera (Windows) via pyvirtualcam.
"""

from __future__ import annotations

import argparse
import os
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional, Tuple

import cv2
import numpy as np

APP_VERSION = "1.0.0"


@dataclass(frozen=True)
class VhsPreset:
    name: str
    default_date: str
    default_speed: str
    scanlines: float
    rgb_shift: float
    tracking: float
    jitter: float
    noise: float
    bleed: float
    crt_curve: float
    vignette: float
    mono_tint: float


PRESETS: dict[str, VhsPreset] = {
    "1992": VhsPreset(
        name="1992 Home Video",
        default_date="DEC 03 1996",
        default_speed="SP",
        scanlines=0.36,
        rgb_shift=0.34,
        tracking=0.22,
        jitter=0.24,
        noise=0.22,
        bleed=0.48,
        crt_curve=0.34,
        vignette=0.34,
        mono_tint=0.0,
    ),
    "home": VhsPreset(
        name="1992 Home Video",
        default_date="DEC 03 1996",
        default_speed="SP",
        scanlines=0.36,
        rgb_shift=0.34,
        tracking=0.22,
        jitter=0.24,
        noise=0.22,
        bleed=0.48,
        crt_curve=0.34,
        vignette=0.34,
        mono_tint=0.0,
    ),
    "worn": VhsPreset(
        name="Worn Rental Tape",
        default_date="AUG 14 1994",
        default_speed="EP",
        scanlines=0.56,
        rgb_shift=0.72,
        tracking=0.78,
        jitter=0.62,
        noise=0.58,
        bleed=0.76,
        crt_curve=0.48,
        vignette=0.52,
        mono_tint=0.0,
    ),
    "cctv": VhsPreset(
        name="CCTV Night",
        default_date="NOV 19 1997",
        default_speed="LP",
        scanlines=0.74,
        rgb_shift=0.22,
        tracking=0.30,
        jitter=0.26,
        noise=0.54,
        bleed=0.18,
        crt_curve=0.54,
        vignette=0.68,
        mono_tint=0.94,
    ),
    "clean": VhsPreset(
        name="Clean Analog",
        default_date="DEC 03 1996",
        default_speed="SP",
        scanlines=0.22,
        rgb_shift=0.16,
        tracking=0.05,
        jitter=0.08,
        noise=0.10,
        bleed=0.24,
        crt_curve=0.18,
        vignette=0.20,
        mono_tint=0.0,
    ),
}


class VhsProcessor:
    """Vectorized OpenCV + NumPy VHS signal processor."""

    def __init__(
        self,
        width: int,
        height: int,
        preset: VhsPreset,
        osd_enabled: bool = True,
        osd_date: Optional[str] = None,
        osd_speed: Optional[str] = None,
    ) -> None:
        self.width = width
        self.height = height
        self.preset = preset
        self.osd_enabled = osd_enabled
        self.osd_date = (osd_date or preset.default_date).upper()
        self.osd_speed = (osd_speed or preset.default_speed).upper()

        self._row_indices = np.arange(height, dtype=np.float32)
        self._col_base = np.arange(width, dtype=np.int32)[None, :]
        self._rng = np.random.default_rng(1996)

        self._map_x, self._map_y = self._build_crt_remap(width, height, preset.crt_curve)
        self._vignette_mask = self._build_vignette_mask(width, height, preset.vignette)
        self._scanline_mask = self._build_scanline_mask(height, preset.scanlines)

    @staticmethod
    def _build_crt_remap(
        width: int, height: int, amount: float
    ) -> Tuple[Optional[np.ndarray], Optional[np.ndarray]]:
        if amount <= 0.01:
            return None, None
        nx = np.linspace(-1.0, 1.0, width, dtype=np.float32)
        ny = np.linspace(-1.0, 1.0, height, dtype=np.float32)
        xx, yy = np.meshgrid(nx, ny)
        r2 = xx * xx + yy * yy
        k = amount * 0.18
        scale = 1.0 + k * r2
        map_x = ((xx * scale) * 0.5 + 0.5) * (width - 1)
        map_y = ((yy * scale) * 0.5 + 0.5) * (height - 1)
        return map_x, map_y

    @staticmethod
    def _build_vignette_mask(width: int, height: int, amount: float) -> np.ndarray:
        if amount <= 0.01:
            return np.ones((height, width, 1), dtype=np.float32)
        u = np.linspace(0.0, 1.0, width, dtype=np.float32)
        v = np.linspace(0.0, 1.0, height, dtype=np.float32)
        uu, vv = np.meshgrid(u, v)
        edge = np.clip(uu * (1.0 - uu) * vv * (1.0 - vv) * 16.0, 0.0, 1.0)
        vig = np.power(edge, 0.32 + amount * 0.55)
        mask = (1.0 - amount * 0.80) + (amount * 0.80) * vig
        return mask[:, :, None].astype(np.float32)

    @staticmethod
    def _build_scanline_mask(height: int, amount: float) -> np.ndarray:
        if amount <= 0.01:
            return np.ones((height, 1, 1), dtype=np.float32)
        rows = np.arange(height, dtype=np.float32)
        wave = 0.5 + 0.5 * np.sin(rows * np.pi)
        mask = (1.0 - amount * 0.42) + (amount * 0.42) * wave
        return mask[:, None, None].astype(np.float32)

    def _apply_chroma_bleed(self, bgr: np.ndarray) -> np.ndarray:
        bleed = self.preset.bleed
        if bleed <= 0.01:
            return bgr
        ycrcb = cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb)
        y, cr, cb = cv2.split(ycrcb)
        kernel_w = max(3, int(3 + bleed * 18) | 1)
        cr_blur = cv2.GaussianBlur(cr, (kernel_w, 1), 0)
        cb_blur = cv2.GaussianBlur(cb, (kernel_w, 1), 0)
        cr = cv2.addWeighted(cr, 1.0 - 0.85 * bleed, cr_blur, 0.85 * bleed, 0)
        cb = cv2.addWeighted(cb, 1.0 - 0.85 * bleed, cb_blur, 0.85 * bleed, 0)
        return cv2.cvtColor(cv2.merge((y, cr, cb)), cv2.COLOR_YCrCb2BGR)

    def _apply_rgb_shift(self, bgr: np.ndarray) -> np.ndarray:
        shift = int(round(self.preset.rgb_shift * self.width * 0.012))
        if shift <= 0:
            return bgr
        b, g, r = cv2.split(bgr)
        r_shifted = np.roll(r, shift, axis=1)
        b_shifted = np.roll(b, -shift, axis=1)
        r_shifted[:, :shift] = r[:, :1]
        b_shifted[:, -shift:] = b[:, -1:]
        return cv2.merge((b_shifted, g, r_shifted))

    def _apply_jitter_and_tracking(self, bgr: np.ndarray, t: float) -> np.ndarray:
        h, w = self.height, self.width
        ny = self._row_indices / float(h)
        offsets = np.zeros(h, dtype=np.float32)

        if self.preset.jitter > 0.01:
            flutter = (
                np.sin(ny * 28.0 + t * 14.0) * 1.1
                + np.sin(ny * 170.0 - t * 37.0) * 1.4
            )
            rand_rows = (self._rng.random(h, dtype=np.float32) - 0.5) * 3.0
            offsets += (flutter + rand_rows) * self.preset.jitter * (w / 640.0)

        bar_mask = np.zeros(h, dtype=np.float32)
        if self.preset.tracking > 0.01:
            # Bottom head-switching band
            head_band = np.clip((ny - 0.94) / 0.06, 0.0, 1.0)
            head_wave = (
                np.sin(ny * 420.0 + t * 50.0) * 16.0
                + (self._rng.random(h, dtype=np.float32) - 0.5) * 20.0
            )
            offsets += head_band * head_wave * self.preset.tracking * (w / 640.0)
            bar_mask = np.maximum(bar_mask, head_band)

            # Rolling tracking bar
            bar_center = (t * 0.17) % 1.0
            bar_half = 0.04 + self.preset.tracking * 0.055
            dist = np.abs(ny - bar_center)
            rolling = np.clip(1.0 - dist / bar_half, 0.0, 1.0)
            burst = 0.3 + 0.7 * (0.5 + 0.5 * np.sin(t * 1.9))
            tear = (
                (self._rng.random(h, dtype=np.float32) - 0.5)
                * 46.0
                * rolling
                * self.preset.tracking
                * burst
                * (w / 640.0)
            )
            offsets += tear
            bar_mask = np.maximum(bar_mask, rolling * burst)

        int_offsets = np.rint(offsets).astype(np.int32)[:, None]
        col_idx = np.clip(self._col_base - int_offsets, 0, w - 1)
        row_idx = np.arange(h, dtype=np.int32)[:, None]
        warped = bgr[row_idx, col_idx]

        # Add white horizontal tracking snow streaks inside active tracking band
        if self.preset.tracking > 0.05:
            active_rows = np.where(bar_mask > 0.15)[0]
            if len(active_rows) > 0:
                streak_prob = 0.08 + 0.16 * self.preset.tracking
                noise_band = self._rng.random((len(active_rows), w), dtype=np.float32)
                snow = (noise_band > (1.0 - streak_prob)).astype(np.uint8) * 180
                warped[active_rows] = np.clip(
                    warped[active_rows].astype(np.int16) + snow[:, :, None], 0, 255
                ).astype(np.uint8)

        return warped

    def _draw_osd(self, bgr: np.ndarray, elapsed: float) -> None:
        if not self.osd_enabled:
            return

        h, w = self.height, self.width
        scale = max(0.65, h / 480.0 * 0.92)
        thickness = max(1, int(round(scale * 2)))
        pad_x = int(round(w * 0.05))
        pad_y = int(round(h * 0.09))
        font = cv2.FONT_HERSHEY_SIMPLEX

        total_sec = max(0, int(elapsed))
        hrs = total_sec // 3600
        mins = (total_sec % 3600) // 60
        secs = total_sec % 60
        counter = f"{hrs}:{mins:02d}:{secs:02d}"

        def put_shadow_text(text: str, org: Tuple[int, int], color=(244, 246, 240)) -> None:
            cv2.putText(bgr, text, (org[0] + 2, org[1] + 2), font, scale, (0, 0, 0), thickness + 2, cv2.LINE_AA)
            cv2.putText(bgr, text, org, font, scale, color, thickness, cv2.LINE_AA)

        # Top-left PLAY >
        put_shadow_text("PLAY >", (pad_x, pad_y))

        # Top-right speed + counter
        right_label = f"{self.osd_speed}  {counter}"
        (tw, _), _ = cv2.getTextSize(right_label, font, scale, thickness)
        put_shadow_text(right_label, (w - pad_x - tw, pad_y))

        # Bottom-left 90s date
        put_shadow_text(self.osd_date, (pad_x, h - int(round(h * 0.06))))

    def process(self, frame_bgr: np.ndarray, elapsed: float) -> np.ndarray:
        if frame_bgr.shape[1] != self.width or frame_bgr.shape[0] != self.height:
            frame_bgr = cv2.resize(frame_bgr, (self.width, self.height), interpolation=cv2.INTER_LINEAR)

        # 1. Chroma bleed + RGB convergence shift
        out = self._apply_chroma_bleed(frame_bgr)
        out = self._apply_rgb_shift(out)

        # 2. Tape jitter + tracking tear
        out = self._apply_jitter_and_tracking(out, elapsed)

        # 3. Composite OSD before CRT scanlines/curvature
        self._draw_osd(out, elapsed)

        # 4. CCTV monochrome phosphor tint if configured
        if self.preset.mono_tint > 0.01:
            gray = cv2.cvtColor(out, cv2.COLOR_BGR2GRAY).astype(np.float32)
            gray = np.clip((gray - 12.0) * 1.12, 0.0, 255.0)
            cctv = np.stack([gray * 0.80, gray * 1.0, gray * 0.76], axis=-1).astype(np.uint8)
            alpha = self.preset.mono_tint
            out = cv2.addWeighted(out, 1.0 - alpha, cctv, alpha, 0)

        # 5. Analog tape grain + scanlines + vignette
        out_f = out.astype(np.float32)
        if self.preset.noise > 0.01:
            grain_sigma = self.preset.noise * 24.0
            grain = self._rng.normal(0.0, grain_sigma, (self.height, self.width, 1)).astype(np.float32)
            out_f += grain

        out_f *= self._scanline_mask
        out_f *= self._vignette_mask
        out = np.clip(out_f, 0.0, 255.0).astype(np.uint8)

        # 6. CRT barrel geometry
        if self._map_x is not None and self._map_y is not None:
            out = cv2.remap(
                out,
                self._map_x,
                self._map_y,
                interpolation=cv2.INTER_LINEAR,
                borderMode=cv2.BORDER_CONSTANT,
                borderValue=(4, 4, 6),
            )

        return out


def generate_test_pattern(width: int, height: int, elapsed: float) -> np.ndarray:
    """Generates an animated SMPTE broadcast test card in BGR format."""
    frame = np.zeros((height, width, 3), dtype=np.uint8)
    top_colors = [
        (192, 192, 192),  # White
        (0, 192, 192),    # Yellow
        (192, 192, 0),    # Cyan
        (0, 192, 0),      # Green
        (192, 0, 192),    # Magenta
        (0, 0, 192),      # Red
        (192, 0, 0),      # Blue
    ]
    top_h = int(height * 0.66)
    mid_h = int(height * 0.09)
    bar_w = width / 7.0

    for i, col in enumerate(top_colors):
        x0 = int(i * bar_w)
        x1 = int((i + 1) * bar_w) + 1
        frame[:top_h, x0:x1] = col
        mid_col = top_colors[6 - i] if i % 2 == 0 else (20, 20, 20)
        frame[top_h : top_h + mid_h, x0:x1] = mid_col

    frame[top_h + mid_h :, :] = (18, 18, 22)
    frame[top_h + mid_h :, int(width * 0.18) : int(width * 0.36)] = (235, 235, 235)

    # Moving vertical sweep bar
    sweep_x = int((elapsed * 140) % (width + 60)) - 30
    x_start = max(0, sweep_x - 16)
    x_end = min(width, sweep_x + 16)
    if x_end > x_start:
        frame[:top_h, x_start:x_end] = np.clip(
            frame[:top_h, x_start:x_end].astype(np.int16) + 55, 0, 255
        ).astype(np.uint8)

    # Center slate
    box_w = min(340, int(width * 0.56))
    box_h = min(115, int(height * 0.26))
    bx = (width - box_w) // 2
    by = (top_h - box_h) // 2
    frame[by : by + box_h, bx : bx + box_w] = (14, 16, 20)
    cv2.rectangle(frame, (bx, by), (bx + box_w, by + box_h), (225, 225, 230), 2)

    cv2.putText(
        frame,
        "CH-03  TEST SIGNAL",
        (bx + 22, by + int(box_h * 0.42)),
        cv2.FONT_HERSHEY_SIMPLEX,
        max(0.55, width / 900.0),
        (240, 240, 245),
        2,
        cv2.LINE_AA,
    )

    # Bouncing green motion bar
    track_w = box_w - 40
    pos = int((0.5 + 0.5 * np.sin(elapsed * 2.4)) * max(1, track_w - 14))
    bar_y = by + box_h - 24
    cv2.rectangle(frame, (bx + 20, bar_y), (bx + 20 + track_w, bar_y + 6), (60, 60, 220), -1)
    cv2.rectangle(frame, (bx + 20 + pos, bar_y - 2), (bx + 34 + pos, bar_y + 8), (133, 255, 57), -1)
    return frame


class FrameSource:
    """Unified source reader for physical webcams, video/image files, or test signal."""

    def __init__(self, camera_arg: str, use_test: bool, width: int, height: int, fps: int) -> None:
        self.use_test = use_test
        self.width = width
        self.height = height
        self.cap: Optional[cv2.VideoCapture] = None
        self.static_image: Optional[np.ndarray] = None
        self.is_file = False

        if use_test:
            return

        cam_path = Path(camera_arg)
        if cam_path.exists() and cam_path.is_file():
            ext = cam_path.suffix.lower()
            if ext in {".png", ".jpg", ".jpeg", ".bmp", ".webp"}:
                img = cv2.imread(str(cam_path))
                if img is None:
                    raise RuntimeError(f"Could not read image file: {camera_arg}")
                self.static_image = cv2.resize(img, (width, height), interpolation=cv2.INTER_AREA)
                self.is_file = True
                return

            cap = cv2.VideoCapture(str(cam_path))
            if not cap.isOpened():
                raise RuntimeError(f"Could not open video file: {camera_arg}")
            self.cap = cap
            self.is_file = True
            return

        source: int | str = int(camera_arg) if camera_arg.isdigit() else camera_arg
        cap = cv2.VideoCapture(source)
        if not cap.isOpened():
            raise RuntimeError(
                f"Could not open camera '{camera_arg}'. Pass --test to use the built-in test signal."
            )
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
        cap.set(cv2.CAP_PROP_FPS, fps)
        self.cap = cap

    def read(self, elapsed: float) -> np.ndarray:
        if self.use_test:
            return generate_test_pattern(self.width, self.height, elapsed)
        if self.static_image is not None:
            return self.static_image.copy()
        assert self.cap is not None
        ok, frame = self.cap.read()
        if not ok and self.is_file:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ok, frame = self.cap.read()
        if not ok or frame is None:
            return generate_test_pattern(self.width, self.height, elapsed)
        return frame

    def close(self) -> None:
        if self.cap is not None:
            self.cap.release()


def run_virtual_camera_loop(
    camera_arg: str,
    use_test: bool,
    width: int,
    height: int,
    fps: int,
    preset_key: str,
    osd_enabled: bool,
    osd_date: Optional[str],
    osd_speed: Optional[str],
    preview: bool,
    device: Optional[str],
    stop_event: Optional[threading.Event] = None,
    status_cb: Optional[Callable[[str], None]] = None,
) -> int:
    preset = PRESETS[preset_key]
    processor = VhsProcessor(
        width=width,
        height=height,
        preset=preset,
        osd_enabled=osd_enabled,
        osd_date=osd_date,
        osd_speed=osd_speed,
    )

    def log(msg: str) -> None:
        print(msg)
        if status_cb:
            status_cb(msg)

    source = FrameSource(camera_arg, use_test=use_test, width=width, height=height, fps=fps)

    try:
        try:
            import pyvirtualcam  # Lazy import so --test-output works without loopback drivers
        except ImportError as exc:
            raise RuntimeError(
                f"pyvirtualcam is required for virtual camera output ({exc}). "
                "Install dependencies with: pip install -r requirements.txt"
            ) from exc

        cam_kwargs = {
            "width": width,
            "height": height,
            "fps": fps,
            "fmt": pyvirtualcam.PixelFormat.BGR,
        }
        if device:
            cam_kwargs["device"] = device

        log(
            f"Starting VHS Virtual Camera [{preset.name}] at {width}x{height}@{fps}fps "
            f"(source={'test-signal' if use_test else camera_arg})"
        )

        start = time.monotonic()
        with pyvirtualcam.Camera(**cam_kwargs) as vcam:
            log(f"Streaming to virtual camera: {vcam.device}")
            while not (stop_event and stop_event.is_set()):
                elapsed = time.monotonic() - start
                raw = source.read(elapsed)
                processed = processor.process(raw, elapsed)
                vcam.send(processed)

                if preview:
                    cv2.imshow("VHS // DECK-96 Preview (press q to quit)", processed)
                    key = cv2.waitKey(1) & 0xFF
                    if key in (ord("q"), 27):
                        break

                vcam.sleep_until_next_frame()
    except KeyboardInterrupt:
        log("Stopped VHS Virtual Camera.")
    finally:
        source.close()
        if preview:
            cv2.destroyAllWindows()

    return 0


def launch_gui() -> int:
    """Compact dark desktop launcher for Windows/Linux when started without CLI flags."""
    import tkinter as tk
    from tkinter import filedialog, messagebox, ttk

    root = tk.Tk()
    root.title(f"VHS // DECK-96 Virtual Camera v{APP_VERSION}")
    root.geometry("500x470")
    root.resizable(False, False)
    root.configure(bg="#0a0b0e")

    style = ttk.Style(root)
    style.theme_use("clam")
    style.configure("TFrame", background="#0a0b0e")
    style.configure("Panel.TFrame", background="#111318")
    style.configure("TLabel", background="#111318", foreground="#eceff4", font=("Consolas", 10))
    style.configure("Title.TLabel", background="#0a0b0e", foreground="#39ff85", font=("Consolas", 13, "bold"))
    style.configure("Sub.TLabel", background="#0a0b0e", foreground="#8b93a7", font=("Consolas", 9))
    style.configure("TCheckbutton", background="#111318", foreground="#eceff4", font=("Consolas", 10))

    stop_event = threading.Event()
    worker_thread: Optional[threading.Thread] = None

    source_mode = tk.StringVar(value="camera")
    camera_idx = tk.StringVar(value="0")
    file_path = tk.StringVar(value="")
    preset_var = tk.StringVar(value="worn")
    res_var = tk.StringVar(value="640x480")
    fps_var = tk.StringVar(value="30")
    osd_var = tk.BooleanVar(value=True)
    date_var = tk.StringVar(value="DEC 03 1996")
    speed_var = tk.StringVar(value="SP")
    preview_var = tk.BooleanVar(value=True)
    status_var = tk.StringVar(value="Ready. Requires OBS Virtual Camera (Windows) or v4l2loopback (Linux).")

    header = ttk.Frame(root)
    header.pack(fill="x", padx=16, pady=(14, 8))
    ttk.Label(header, text="VHS // DECK-96 VIRTUAL CAMERA", style="Title.TLabel").pack(anchor="w")
    ttk.Label(header, text="Select input source & tape preset for Discord / Zoom / OBS", style="Sub.TLabel").pack(anchor="w")

    panel = ttk.Frame(root, style="Panel.TFrame", padding=14)
    panel.pack(fill="both", expand=True, padx=16, pady=6)

    def row(r: int, label_text: str) -> ttk.Frame:
        ttk.Label(panel, text=label_text).grid(row=r, column=0, sticky="w", pady=6, padx=(0, 10))
        holder = ttk.Frame(panel, style="Panel.TFrame")
        holder.grid(row=r, column=1, sticky="ew", pady=6)
        return holder

    panel.columnconfigure(1, weight=1)

    # Source
    r0 = row(0, "Input Source:")
    src_combo = ttk.Combobox(r0, textvariable=source_mode, values=["camera", "test", "file"], state="readonly", width=10)
    src_combo.pack(side="left")
    cam_entry = ttk.Entry(r0, textvariable=camera_idx, width=8)
    cam_entry.pack(side="left", padx=(6, 0))

    def pick_file() -> None:
        chosen = filedialog.askopenfilename(
            title="Select video or image file",
            filetypes=[("Media files", "*.mp4 *.mkv *.avi *.mov *.webm *.png *.jpg *.jpeg")],
        )
        if chosen:
            file_path.set(chosen)
            source_mode.set("file")

    browse_btn = tk.Button(r0, text="Browse...", command=pick_file, bg="#181c24", fg="#eceff4", relief="flat", padx=8)
    browse_btn.pack(side="left", padx=(6, 0))

    # Preset
    r1 = row(1, "Tape Preset:")
    ttk.Combobox(r1, textvariable=preset_var, values=["1992", "worn", "cctv", "clean"], state="readonly", width=14).pack(side="left")

    # Resolution & FPS
    r2 = row(2, "Format:")
    ttk.Combobox(r2, textvariable=res_var, values=["640x480", "800x600", "1280x720"], state="readonly", width=11).pack(side="left")
    ttk.Combobox(r2, textvariable=fps_var, values=["30", "60"], state="readonly", width=5).pack(side="left", padx=(6, 0))
    ttk.Label(r2, text="FPS").pack(side="left", padx=(4, 0))

    # OSD
    r3 = row(3, "VCR OSD:")
    ttk.Checkbutton(r3, text="Enabled", variable=osd_var).pack(side="left")
    ttk.Combobox(r3, textvariable=speed_var, values=["SP", "LP", "EP"], state="readonly", width=4).pack(side="left", padx=(8, 0))

    r4 = row(4, "OSD Date:")
    ttk.Entry(r4, textvariable=date_var, width=18).pack(side="left")

    r5 = row(5, "Local Preview:")
    ttk.Checkbutton(r5, text="Show preview window", variable=preview_var).pack(side="left")

    # Status box
    status_lbl = tk.Label(
        panel,
        textvariable=status_var,
        bg="#0b0d12",
        fg="#39ff85",
        wraplength=430,
        justify="left",
        anchor="w",
        padx=10,
        pady=8,
        font=("Consolas", 9),
    )
    status_lbl.grid(row=6, column=0, columnspan=2, sticky="ew", pady=(12, 8))

    btn_row = ttk.Frame(panel, style="Panel.TFrame")
    btn_row.grid(row=7, column=0, columnspan=2, sticky="ew", pady=(4, 0))

    def set_status(msg: str) -> None:
        root.after(0, lambda: status_var.set(msg))

    def on_stop() -> None:
        stop_event.set()
        start_btn.config(state="normal")
        stop_btn.config(state="disabled")
        set_status("Stopped.")

    def on_start() -> None:
        nonlocal worker_thread
        if worker_thread and worker_thread.is_alive():
            return
        stop_event.clear()
        start_btn.config(state="disabled")
        stop_btn.config(state="normal")

        mode = source_mode.get()
        use_test = mode == "test"
        cam_arg = file_path.get() if mode == "file" else camera_idx.get().strip() or "0"
        if mode == "file" and not cam_arg:
            messagebox.showwarning("VHS // DECK-96", "Pick a video or image file first.")
            on_stop()
            return

        w_str, h_str = res_var.get().split("x")

        def worker() -> None:
            try:
                run_virtual_camera_loop(
                    camera_arg=cam_arg,
                    use_test=use_test,
                    width=int(w_str),
                    height=int(h_str),
                    fps=int(fps_var.get()),
                    preset_key=preset_var.get(),
                    osd_enabled=osd_var.get(),
                    osd_date=date_var.get().strip() or None,
                    osd_speed=speed_var.get(),
                    preview=preview_var.get(),
                    device=None,
                    stop_event=stop_event,
                    status_cb=set_status,
                )
            except Exception as exc:
                err_msg = str(exc)
                set_status(f"Error: {err_msg}")
                root.after(0, lambda: messagebox.showerror("Virtual Camera Error", err_msg))
            finally:
                root.after(0, lambda: (start_btn.config(state="normal"), stop_btn.config(state="disabled")))

        worker_thread = threading.Thread(target=worker, daemon=True)
        worker_thread.start()

    start_btn = tk.Button(
        btn_row,
        text="START VIRTUAL CAMERA",
        command=on_start,
        bg="#39ff85",
        fg="#0a0b0e",
        activebackground="#2ce072",
        font=("Consolas", 10, "bold"),
        relief="flat",
        padx=14,
        pady=8,
    )
    start_btn.pack(side="left", expand=True, fill="x", padx=(0, 6))

    stop_btn = tk.Button(
        btn_row,
        text="STOP",
        command=on_stop,
        state="disabled",
        bg="#252a34",
        fg="#eceff4",
        font=("Consolas", 10, "bold"),
        relief="flat",
        padx=14,
        pady=8,
    )
    stop_btn.pack(side="right")

    def on_close() -> None:
        stop_event.set()
        root.destroy()

    root.protocol("WM_DELETE_WINDOW", on_close)
    root.mainloop()
    return 0


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Real-time VHS virtual camera (Linux v4l2loopback / Windows OBS Virtual Camera)."
    )
    parser.add_argument(
        "--gui",
        action="store_true",
        help="Launch desktop control panel GUI.",
    )
    parser.add_argument(
        "--camera",
        default="0",
        help="Camera index (e.g. 0), device path (/dev/video0), or video/image file path.",
    )
    parser.add_argument(
        "--test",
        action="store_true",
        help="Use built-in animated SMPTE test signal instead of a camera.",
    )
    parser.add_argument("--width", type=int, default=640, help="Output width (default: 640).")
    parser.add_argument("--height", type=int, default=480, help="Output height (default: 480).")
    parser.add_argument("--fps", type=int, default=30, help="Target framerate (default: 30).")
    parser.add_argument(
        "--preset",
        choices=["1992", "home", "worn", "cctv", "clean"],
        default="1992",
        help="VHS tape preset (default: 1992).",
    )
    parser.add_argument("--no-osd", action="store_true", help="Disable VCR OSD overlay.")
    parser.add_argument("--date", default=None, help='Custom OSD date string (e.g. "DEC 03 1996").')
    parser.add_argument("--speed", choices=["SP", "LP", "EP"], default=None, help="OSD tape speed label.")
    parser.add_argument("--preview", action="store_true", help="Display local OpenCV preview window.")
    parser.add_argument(
        "--device",
        default=None,
        help="Optional explicit virtual camera device (e.g. /dev/video10 on Linux).",
    )
    parser.add_argument(
        "--test-output",
        default=None,
        metavar="FILE.PNG",
        help="Render a single processed VHS frame to FILE.PNG and exit (no virtual cam device needed).",
    )
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    raw_argv = sys.argv[1:] if argv is None else argv
    if getattr(sys, "frozen", False) and len(raw_argv) == 0:
        return launch_gui()

    args = parse_args(argv)
    if args.gui:
        return launch_gui()

    preset = PRESETS[args.preset]
    processor = VhsProcessor(
        width=args.width,
        height=args.height,
        preset=preset,
        osd_enabled=not args.no_osd,
        osd_date=args.date,
        osd_speed=args.speed,
    )

    use_test = args.test or (
        args.test_output is not None and args.camera == "0" and not os.path.exists("/dev/video0")
    )

    if args.test_output:
        source = FrameSource(args.camera, use_test=use_test, width=args.width, height=args.height, fps=args.fps)
        try:
            out_frame = None
            for idx in range(3):
                raw = source.read(elapsed=1.2 + idx * (1.0 / max(1, args.fps)))
                out_frame = processor.process(raw, elapsed=1.2 + idx * (1.0 / max(1, args.fps)))
            assert out_frame is not None
            out_path = Path(args.test_output)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            if not cv2.imwrite(str(out_path), out_frame):
                print(f"Error: failed to write {out_path}", file=sys.stderr)
                return 1
            print(f"Wrote VHS test frame ({args.width}x{args.height}, preset={args.preset}) -> {out_path}")
            return 0
        finally:
            source.close()

    try:
        return run_virtual_camera_loop(
            camera_arg=args.camera,
            use_test=use_test,
            width=args.width,
            height=args.height,
            fps=args.fps,
            preset_key=args.preset,
            osd_enabled=not args.no_osd,
            osd_date=args.date,
            osd_speed=args.speed,
            preview=args.preview,
            device=args.device,
        )
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
