import type { VhsTapeSpeed } from "./vhs-presets";

export interface OsdRenderOptions {
  enabled: boolean;
  dateText: string;
  speed: VhsTapeSpeed;
  elapsedSeconds: number;
  isRecording?: boolean;
}

function formatTapeCounter(elapsedSeconds: number): string {
  const total = Math.max(0, Math.floor(elapsedSeconds));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const secs = (total % 60).toString().padStart(2, "0");
  return `${hours}:${mins}:${secs}`;
}

function drawOsdText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color = "#f6f7f2"
): void {
  // Crisp VCR dark outline + shadow for readability over bright footage
  ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
  ctx.fillText(text, x + 2, y + 2);
  ctx.fillText(text, x - 1, y);
  ctx.fillText(text, x + 1, y);
  ctx.fillText(text, x, y - 1);
  ctx.fillText(text, x, y + 1);

  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/**
 * Draws authentic 1990s VCR On-Screen Display onto a 2D canvas.
 * Composited prior to CRT curvature/scanlines in WebGL for authentic tube glow.
 */
export function renderOsdLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: OsdRenderOptions
): void {
  ctx.clearRect(0, 0, width, height);
  if (!options.enabled) return;

  const fontSize = Math.max(20, Math.round(height * 0.056));
  const padX = Math.round(width * 0.055);
  const padY = Math.round(height * 0.065);

  ctx.save();
  ctx.font = `400 ${fontSize}px "VT323", "Courier New", monospace`;
  ctx.textBaseline = "top";

  // Top-left transport status: PLAY ▶ or REC ●
  ctx.textAlign = "left";
  if (options.isRecording) {
    const blink = Math.floor(options.elapsedSeconds * 2) % 2 === 0;
    drawOsdText(ctx, blink ? "REC \u25CF" : "REC", padX, padY, "#ff4d5a");
  } else {
    drawOsdText(ctx, "PLAY \u25B6", padX, padY);
  }

  // Top-right tape speed & running counter
  ctx.textAlign = "right";
  const counter = formatTapeCounter(options.elapsedSeconds);
  drawOsdText(ctx, `${options.speed}  ${counter}`, width - padX, padY);

  // Bottom-left classic 90s camcorder date stamp
  const cleanDate = (options.dateText || "DEC 03 1996").toUpperCase();
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  drawOsdText(ctx, cleanDate, padX, height - padY);

  ctx.restore();
}
