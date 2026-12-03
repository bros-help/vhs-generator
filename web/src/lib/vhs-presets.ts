export type VhsPresetId = "home" | "worn" | "cctv" | "clean";

export type VhsTapeSpeed = "SP" | "LP" | "EP";
export type VhsAspectRatio = "4:3" | "16:9";
export type VhsSourceType = "demo" | "camera" | "file";

export interface VhsSliderParams {
  scanlines: number;
  chromaticAberration: number;
  trackingGlitch: number;
  horizontalJitter: number;
  tapeNoise: number;
  colorBleed: number;
  crtCurvature: number;
  vignette: number;
  monochromeTint: number;
}

export interface VhsConfig extends VhsSliderParams {
  presetId: VhsPresetId | "custom";
  osdEnabled: boolean;
  osdDate: string;
  osdSpeed: VhsTapeSpeed;
  aspectRatio: VhsAspectRatio;
}

export interface VhsPresetDefinition {
  id: VhsPresetId;
  name: string;
  shortTag: string;
  description: string;
  defaultDate: string;
  defaultSpeed: VhsTapeSpeed;
  params: VhsSliderParams;
}

export const VHS_PRESETS: Record<VhsPresetId, VhsPresetDefinition> = {
  home: {
    id: "home",
    name: "1992 Home Video",
    shortTag: "CAM-92",
    description: "Warm consumer camcorder chroma, mild jitter & classic family tape wear.",
    defaultDate: "DEC 03 1996",
    defaultSpeed: "SP",
    params: {
      scanlines: 0.36,
      chromaticAberration: 0.34,
      trackingGlitch: 0.22,
      horizontalJitter: 0.24,
      tapeNoise: 0.22,
      colorBleed: 0.48,
      crtCurvature: 0.34,
      vignette: 0.34,
      monochromeTint: 0.0,
    },
  },
  worn: {
    id: "worn",
    name: "Worn Rental Tape",
    shortTag: "RENTAL",
    description: "Heavy head-switching tear, smeared chroma, RGB convergence drift & snow.",
    defaultDate: "AUG 14 1994",
    defaultSpeed: "EP",
    params: {
      scanlines: 0.56,
      chromaticAberration: 0.72,
      trackingGlitch: 0.78,
      horizontalJitter: 0.62,
      tapeNoise: 0.58,
      colorBleed: 0.76,
      crtCurvature: 0.48,
      vignette: 0.52,
      monochromeTint: 0.0,
    },
  },
  cctv: {
    id: "cctv",
    name: "CCTV Night",
    shortTag: "CAM-04",
    description: "High-contrast monochrome security feed with crisp scanlines & grain.",
    defaultDate: "NOV 19 1997",
    defaultSpeed: "LP",
    params: {
      scanlines: 0.74,
      chromaticAberration: 0.22,
      trackingGlitch: 0.30,
      horizontalJitter: 0.26,
      tapeNoise: 0.54,
      colorBleed: 0.18,
      crtCurvature: 0.54,
      vignette: 0.68,
      monochromeTint: 0.94,
    },
  },
  clean: {
    id: "clean",
    name: "Clean Analog",
    shortTag: "S-VHS",
    description: "Broadcast S-VHS deck warmth with subtle phosphor scanlines & soft color.",
    defaultDate: "DEC 03 1996",
    defaultSpeed: "SP",
    params: {
      scanlines: 0.22,
      chromaticAberration: 0.16,
      trackingGlitch: 0.05,
      horizontalJitter: 0.08,
      tapeNoise: 0.10,
      colorBleed: 0.24,
      crtCurvature: 0.18,
      vignette: 0.20,
      monochromeTint: 0.0,
    },
  },
};

export const PRESET_LIST: VhsPresetDefinition[] = [
  VHS_PRESETS.home,
  VHS_PRESETS.worn,
  VHS_PRESETS.cctv,
  VHS_PRESETS.clean,
];

export const SLIDER_DEFINITIONS: Array<{
  key: keyof VhsSliderParams;
  label: string;
  hint: string;
}> = [
  { key: "scanlines", label: "Scanlines", hint: "CRT horizontal raster lines" },
  { key: "chromaticAberration", label: "RGB Shift", hint: "Chromatic convergence offset" },
  { key: "trackingGlitch", label: "Tracking Glitch", hint: "Head-switching tear & dropouts" },
  { key: "horizontalJitter", label: "Tape Jitter", hint: "Line-by-line horizontal flutter" },
  { key: "tapeNoise", label: "Tape Noise", hint: "Analog grain & static flecks" },
  { key: "colorBleed", label: "Color Bleed", hint: "YIQ chroma blur & saturation" },
  { key: "crtCurvature", label: "CRT Curve", hint: "Barrel screen geometry" },
  { key: "vignette", label: "Vignette", hint: "Tube corner falloff" },
  { key: "monochromeTint", label: "CCTV Mono", hint: "Security phosphor tint" },
];

export function createConfigFromPreset(presetId: VhsPresetId): VhsConfig {
  const preset = VHS_PRESETS[presetId];
  return {
    ...preset.params,
    presetId,
    osdEnabled: true,
    osdDate: preset.defaultDate,
    osdSpeed: preset.defaultSpeed,
    aspectRatio: "4:3",
  };
}

const PRESET_ALIASES: Record<string, VhsPresetId> = {
  home: "home",
  "1992": "home",
  "home-video": "home",
  "1992-home-video": "home",
  worn: "worn",
  rental: "worn",
  "worn-rental": "worn",
  "worn-rental-tape": "worn",
  cctv: "cctv",
  night: "cctv",
  "cctv-night": "cctv",
  clean: "clean",
  svhs: "clean",
  "s-vhs": "clean",
  "clean-analog": "clean",
};

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function parseBoolParam(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
  if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  return fallback;
}

function parseNumParam(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? clamp01(parsed) : fallback;
}

export interface ParsedCamQuery {
  config: VhsConfig;
  source: "camera" | "demo";
  fit: "contain" | "cover";
}

export function parseCamQueryParams(search: string): ParsedCamQuery {
  const params = new URLSearchParams(search);
  const rawPreset = (params.get("preset") ?? "home").trim().toLowerCase();
  const presetId = PRESET_ALIASES[rawPreset] ?? "home";
  const base = createConfigFromPreset(presetId);

  const osdEnabled = parseBoolParam(params.get("osd"), base.osdEnabled);
  const rawDate = params.get("date");
  const osdDate = rawDate && rawDate.trim().length > 0 ? rawDate.trim().slice(0, 20) : base.osdDate;

  const rawSpeed = (params.get("speed") ?? "").trim().toUpperCase();
  const osdSpeed: VhsTapeSpeed =
    rawSpeed === "SP" || rawSpeed === "LP" || rawSpeed === "EP" ? rawSpeed : base.osdSpeed;

  const rawAspect = (params.get("aspect") ?? "").trim();
  const aspectRatio: VhsAspectRatio = rawAspect === "16:9" ? "16:9" : "4:3";

  const scanlines = parseNumParam(params.get("scanlines"), base.scanlines);
  const chromaticAberration = parseNumParam(params.get("rgb"), base.chromaticAberration);
  const trackingGlitch = parseNumParam(params.get("tracking"), base.trackingGlitch);
  const horizontalJitter = parseNumParam(params.get("jitter"), base.horizontalJitter);
  const tapeNoise = parseNumParam(params.get("noise"), base.tapeNoise);
  const colorBleed = parseNumParam(params.get("bleed"), base.colorBleed);
  const crtCurvature = parseNumParam(params.get("crt"), base.crtCurvature);
  const vignette = parseNumParam(params.get("vignette"), base.vignette);
  const monochromeTint = parseNumParam(params.get("mono"), base.monochromeTint);

  const rawSource = (params.get("source") ?? "camera").trim().toLowerCase();
  const source: "camera" | "demo" = rawSource === "demo" ? "demo" : "camera";

  const rawFit = (params.get("fit") ?? "contain").trim().toLowerCase();
  const fit: "contain" | "cover" = rawFit === "cover" ? "cover" : "contain";

  const hasCustomOverride =
    params.has("scanlines") ||
    params.has("rgb") ||
    params.has("tracking") ||
    params.has("jitter") ||
    params.has("noise") ||
    params.has("bleed") ||
    params.has("crt") ||
    params.has("vignette") ||
    params.has("mono");

  return {
    config: {
      presetId: hasCustomOverride ? "custom" : presetId,
      scanlines,
      chromaticAberration,
      trackingGlitch,
      horizontalJitter,
      tapeNoise,
      colorBleed,
      crtCurvature,
      vignette,
      monochromeTint,
      osdEnabled,
      osdDate,
      osdSpeed,
      aspectRatio,
    },
    source,
    fit,
  };
}

export function buildCamQueryString(config: VhsConfig, source: "camera" | "demo" = "camera"): string {
  const params = new URLSearchParams();
  if (config.presetId !== "custom") {
    params.set("preset", config.presetId);
  } else {
    params.set("preset", "home");
    params.set("scanlines", config.scanlines.toFixed(2));
    params.set("rgb", config.chromaticAberration.toFixed(2));
    params.set("tracking", config.trackingGlitch.toFixed(2));
    params.set("jitter", config.horizontalJitter.toFixed(2));
    params.set("noise", config.tapeNoise.toFixed(2));
    params.set("bleed", config.colorBleed.toFixed(2));
    params.set("crt", config.crtCurvature.toFixed(2));
    params.set("vignette", config.vignette.toFixed(2));
    params.set("mono", config.monochromeTint.toFixed(2));
  }
  params.set("osd", String(config.osdEnabled));
  params.set("date", config.osdDate);
  params.set("speed", config.osdSpeed);
  params.set("aspect", config.aspectRatio);
  if (source === "demo") {
    params.set("source", "demo");
  }
  return params.toString();
}
