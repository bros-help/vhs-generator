const SMPTE_TOP_BARS = [
  "#c0c0c0", // 75% White
  "#c0c000", // Yellow
  "#00c0c0", // Cyan
  "#00c000", // Green
  "#c000c0", // Magenta
  "#c00000", // Red
  "#0000c0", // Blue
];

const SMPTE_MID_BARS = [
  "#0000c0",
  "#131313",
  "#c000c0",
  "#131313",
  "#00c0c0",
  "#131313",
  "#c0c0c0",
];

/**
 * Renders an animated 1990s broadcast test card with SMPTE color bars,
 * moving signal sweep, and high-contrast edges so VHS color bleed,
 * RGB chromatic shift, scanlines, and jitter are immediately visible.
 */
export function renderDemoPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedSeconds: number
): void {
  const barWidth = width / 7;
  const topHeight = Math.floor(height * 0.66);
  const midHeight = Math.floor(height * 0.09);
  const bottomY = topHeight + midHeight;
  const bottomHeight = height - bottomY;

  // Main SMPTE color bars
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = SMPTE_TOP_BARS[i];
    ctx.fillRect(Math.floor(i * barWidth), 0, Math.ceil(barWidth) + 1, topHeight);

    ctx.fillStyle = SMPTE_MID_BARS[i];
    ctx.fillRect(Math.floor(i * barWidth), topHeight, Math.ceil(barWidth) + 1, midHeight);
  }

  // Lower PLUGE / dark luminance strip
  ctx.fillStyle = "#081c36";
  ctx.fillRect(0, bottomY, Math.floor(width * 0.18), bottomHeight);
  ctx.fillStyle = "#ebebeb";
  ctx.fillRect(Math.floor(width * 0.18), bottomY, Math.floor(width * 0.18), bottomHeight);
  ctx.fillStyle = "#2b0057";
  ctx.fillRect(Math.floor(width * 0.36), bottomY, Math.floor(width * 0.18), bottomHeight);
  ctx.fillStyle = "#121212";
  ctx.fillRect(Math.floor(width * 0.54), bottomY, Math.ceil(width * 0.46), bottomHeight);

  // Subtle moving broadcast grid lines to highlight geometry & tracking
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, topHeight);
    ctx.stroke();
  }

  // Animated vertical sweep bar across the frame
  const sweepX = ((elapsedSeconds * 135) % (width + 80)) - 40;
  const grad = ctx.createLinearGradient(sweepX - 32, 0, sweepX + 32, 0);
  grad.addColorStop(0, "rgba(255, 255, 255, 0)");
  grad.addColorStop(0.5, "rgba(255, 255, 255, 0.22)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(sweepX - 32, 0, 64, topHeight);

  // Center broadcast slate box
  const boxW = Math.min(340, Math.floor(width * 0.52));
  const boxH = Math.min(132, Math.floor(height * 0.28));
  const boxX = Math.floor((width - boxW) / 2);
  const boxY = Math.floor((topHeight - boxH) / 2);

  ctx.fillStyle = "rgba(12, 14, 18, 0.88)";
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);

  // Inner bouncing motion indicator (proves 60 FPS live rendering)
  const dotTrackW = boxW - 44;
  const bounce = (Math.sin(elapsedSeconds * 2.4) * 0.5 + 0.5) * dotTrackW;
  ctx.fillStyle = "#ff2e54";
  ctx.fillRect(boxX + 18, boxY + boxH - 22, dotTrackW + 8, 5);
  ctx.fillStyle = "#39ff85";
  ctx.fillRect(boxX + 18 + bounce, boxY + boxH - 24, 12, 9);

  // Station / signal text
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f4f4f5";
  ctx.font = `bold ${Math.max(18, Math.floor(boxH * 0.22))}px "Courier New", monospace`;
  ctx.fillText("CH-03  TEST SIGNAL", width / 2, boxY + boxH * 0.34);

  const secs = Math.floor(elapsedSeconds);
  const frames = Math.floor((elapsedSeconds - secs) * 60)
    .toString()
    .padStart(2, "0");
  const mm = Math.floor(secs / 60)
    .toString()
    .padStart(2, "0");
  const ss = (secs % 60).toString().padStart(2, "0");

  ctx.fillStyle = "#39ff85";
  ctx.font = `bold ${Math.max(14, Math.floor(boxH * 0.16))}px "Courier New", monospace`;
  ctx.fillText(`NTSC 525  ${mm}:${ss}:${frames}`, width / 2, boxY + boxH * 0.60);
}
