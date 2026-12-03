import { renderDemoPattern } from "./vhs-demo-pattern";
import { renderOsdLayer } from "./vhs-osd";
import type { VhsConfig, VhsSourceType } from "./vhs-presets";

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_video;
uniform sampler2D u_osd;
uniform vec2 u_resolution;
uniform float u_time;

uniform float u_scanlines;
uniform float u_rgbShift;
uniform float u_tracking;
uniform float u_jitter;
uniform float u_noise;
uniform float u_bleed;
uniform float u_crt;
uniform float u_vignette;
uniform float u_mono;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec2 crtCurve(vec2 uv, float amount) {
  if (amount <= 0.001) return uv;
  vec2 centered = uv * 2.0 - 1.0;
  float dist2 = dot(centered, centered);
  float k = amount * 0.22;
  centered *= 1.0 + k * dist2;
  return centered * 0.5 + 0.5;
}

vec3 rgbToYiq(vec3 c) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float i = dot(c, vec3(0.596, -0.274, -0.322));
  float q = dot(c, vec3(0.211, -0.523, 0.312));
  return vec3(y, i, q);
}

vec3 yiqToRgb(vec3 yiq) {
  float r = yiq.x + 0.956 * yiq.y + 0.621 * yiq.z;
  float g = yiq.x - 0.272 * yiq.y - 0.647 * yiq.z;
  float b = yiq.x - 1.106 * yiq.y + 1.703 * yiq.z;
  return clamp(vec3(r, g, b), 0.0, 1.0);
}

void main() {
  // Texture Y is flipped relative to GL bottom-left origin
  vec2 baseUv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 curved = crtCurve(baseUv, u_crt);

  if (curved.x < 0.0 || curved.x > 1.0 || curved.y < 0.0 || curved.y > 1.0) {
    outColor = vec4(0.015, 0.015, 0.02, 1.0);
    return;
  }

  float row = floor(curved.y * u_resolution.y);
  float t = u_time;

  // 1. Horizontal tape jitter (flutter + per-line noise)
  float flutter = sin(curved.y * 28.0 + t * 14.0) * 0.0012
                + sin(curved.y * 170.0 - t * 37.0) * 0.0016;
  float lineJitter = (hash12(vec2(row, floor(t * 24.0))) - 0.5) * 0.0045;
  float xOffset = (flutter + lineJitter) * u_jitter;

  // 2. VHS tracking glitch: bottom head-switching band + periodic rolling tear bar
  float trackingStatic = 0.0;
  if (u_tracking > 0.01) {
    // Classic bottom head-switching curl (bottom 4.5% of frame)
    float headBand = smoothstep(0.945, 0.998, curved.y);
    float headWave = sin(curved.y * 420.0 + t * 50.0) * 0.032 + (hash12(vec2(row, floor(t * 60.0))) - 0.5) * 0.04;
    xOffset += headBand * headWave * u_tracking;
    trackingStatic += headBand * hash12(vec2(floor(curved.x * 180.0), row + t * 60.0)) * 0.45 * u_tracking;

    // Periodic rolling tracking bar
    float barCenter = fract(t * 0.17);
    float distBar = abs(curved.y - barCenter);
    float barHeight = 0.045 + u_tracking * 0.055;
    float barMask = smoothstep(barHeight, 0.0, distBar);
    float burst = smoothstep(0.35, 0.95, sin(t * 1.9) * 0.5 + 0.5) * 0.75 + 0.25;
    float tear = (hash12(vec2(row * 0.5, floor(t * 30.0))) - 0.5) * 0.08 * barMask * u_tracking * burst;
    xOffset += tear;

    // White tracking snow streaks inside the rolling bar
    float streakNoise = hash12(vec2(floor(curved.x * 90.0 + t * 40.0), row));
    float streak = step(0.84 - u_tracking * 0.28, streakNoise) * barMask * burst;
    trackingStatic += streak * 0.75;
  }

  vec2 sampleUv = vec2(clamp(curved.x + xOffset, 0.001, 0.999), curved.y);

  // 3. YIQ Chroma Bleed + RGB Chromatic Aberration
  float rgbDelta = u_rgbShift * 0.014;
  vec2 rUv = vec2(clamp(sampleUv.x + rgbDelta, 0.001, 0.999), sampleUv.y);
  vec2 bUv = vec2(clamp(sampleUv.x - rgbDelta, 0.001, 0.999), sampleUv.y);

  vec3 centerCol = vec3(
    texture(u_video, rUv).r,
    texture(u_video, sampleUv).g,
    texture(u_video, bUv).b
  );

  vec3 yiqCenter = rgbToYiq(centerCol);
  if (u_bleed > 0.01) {
    float stepX = (0.003 + u_bleed * 0.011);
    vec3 c1 = texture(u_video, vec2(clamp(sampleUv.x - stepX * 2.0, 0.001, 0.999), sampleUv.y)).rgb;
    vec3 c2 = texture(u_video, vec2(clamp(sampleUv.x - stepX, 0.001, 0.999), sampleUv.y)).rgb;
    vec3 c3 = texture(u_video, vec2(clamp(sampleUv.x + stepX, 0.001, 0.999), sampleUv.y)).rgb;
    vec3 c4 = texture(u_video, vec2(clamp(sampleUv.x + stepX * 2.0, 0.001, 0.999), sampleUv.y)).rgb;

    vec3 avgChroma = (rgbToYiq(c1) + rgbToYiq(c2) + yiqCenter + rgbToYiq(c3) + rgbToYiq(c4)) * 0.2;
    // VHS keeps luma relatively crisp while smearing I/Q chroma horizontally
    float luma = mix(yiqCenter.x, avgChroma.x, u_bleed * 0.18);
    float chromaI = mix(yiqCenter.y, avgChroma.y, 0.85 * u_bleed) * (1.0 + u_bleed * 0.16);
    float chromaQ = mix(yiqCenter.z, avgChroma.z, 0.85 * u_bleed) * (1.0 + u_bleed * 0.16);
    centerCol = yiqToRgb(vec3(luma, chromaI, chromaQ));
  }

  // Slight analog black-level lift & warm tape curve
  centerCol = mix(centerCol, centerCol * vec3(1.03, 1.0, 0.96) + vec3(0.018, 0.014, 0.018), 0.55);

  // 4. Composite OSD inside the CRT signal path
  vec4 osd = texture(u_osd, vec2(clamp(curved.x + xOffset * 0.18, 0.001, 0.999), curved.y));
  centerCol = mix(centerCol, osd.rgb, osd.a);

  // 5. Optional CCTV Monochrome Night Tint
  if (u_mono > 0.01) {
    float lum = dot(centerCol, vec3(0.299, 0.587, 0.114));
    lum = smoothstep(0.05, 0.95, lum * 1.08);
    vec3 cctvCol = lum * vec3(0.76, 1.0, 0.80);
    centerCol = mix(centerCol, cctvCol, u_mono);
  }

  // 6. Tape grain & occasional horizontal dropouts
  if (u_noise > 0.01) {
    float grain = (hash12(vec2(curved.x * u_resolution.x, row + t * 120.0)) - 0.5) * 0.24 * u_noise;
    float dropoutSeed = hash11(floor(t * 18.0) + row * 0.37);
    float dropout = step(0.9965 - u_noise * 0.004, dropoutSeed)
                  * step(0.65, hash12(vec2(floor(curved.x * 24.0), row)));
    centerCol += grain + dropout * 0.55 * u_noise;
  }

  centerCol += trackingStatic;

  // 7. Scanlines
  if (u_scanlines > 0.01) {
    float scanWave = 0.5 + 0.5 * sin(curved.y * u_resolution.y * 3.14159265 * 1.0);
    float mask = mix(1.0, 0.58 + 0.42 * scanWave, u_scanlines);
    centerCol *= mask;
  }

  // 8. CRT Vignette & subtle glass corner falloff
  if (u_vignette > 0.01) {
    vec2 vigUv = curved * (1.0 - curved);
    float vig = pow(clamp(vigUv.x * vigUv.y * 16.0, 0.0, 1.0), 0.35 + u_vignette * 0.65);
    centerCol *= mix(1.0, vig, u_vignette * 0.85);
  }

  if (u_crt > 0.01) {
    vec2 edge = smoothstep(0.0, 0.025, curved) * smoothstep(1.0, 0.975, curved);
    centerCol *= edge.x * edge.y;
  }

  outColor = vec4(clamp(centerCol, 0.0, 1.0), 1.0);
}
`;

export interface RenderFrameInput {
  sourceType: VhsSourceType;
  videoEl: HTMLVideoElement | null;
  imageEl: HTMLImageElement | null;
  config: VhsConfig;
  elapsedSeconds: number;
  isRecording: boolean;
}

export class VhsEngine {
  private outputCanvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;

  private sourceCanvas: HTMLCanvasElement;
  private sourceCtx: CanvasRenderingContext2D;
  private osdCanvas: HTMLCanvasElement;
  private osdCtx: CanvasRenderingContext2D;

  private program: WebGLProgram | null = null;
  private videoTexture: WebGLTexture | null = null;
  private osdTexture: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  private lastOsdKey = "";
  private width = 640;
  private height = 480;
  public readonly mode: "webgl2" | "canvas2d";

  constructor(outputCanvas: HTMLCanvasElement, width = 640, height = 480) {
    this.outputCanvas = outputCanvas;
    this.width = width;
    this.height = height;
    this.outputCanvas.width = width;
    this.outputCanvas.height = height;

    this.sourceCanvas = document.createElement("canvas");
    this.sourceCanvas.width = width;
    this.sourceCanvas.height = height;
    const sCtx = this.sourceCanvas.getContext("2d", { willReadFrequently: false });
    if (!sCtx) throw new Error("Failed to initialize 2D source canvas");
    this.sourceCtx = sCtx;

    this.osdCanvas = document.createElement("canvas");
    this.osdCanvas.width = width;
    this.osdCanvas.height = height;
    const oCtx = this.osdCanvas.getContext("2d");
    if (!oCtx) throw new Error("Failed to initialize 2D OSD canvas");
    this.osdCtx = oCtx;

    const gl = this.outputCanvas.getContext("webgl2", {
      preserveDrawingBuffer: true,
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
    });

    if (gl && this.initWebGL(gl)) {
      this.gl = gl;
      this.mode = "webgl2";
    } else {
      const fallback = this.outputCanvas.getContext("2d");
      if (!fallback) {
        throw new Error("Neither WebGL2 nor 2D canvas context is available");
      }
      this.ctx2d = fallback;
      this.mode = "canvas2d";
    }
  }

  public resize(width: number, height: number): void {
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    this.outputCanvas.width = width;
    this.outputCanvas.height = height;
    this.sourceCanvas.width = width;
    this.sourceCanvas.height = height;
    this.osdCanvas.width = width;
    this.osdCanvas.height = height;
    this.lastOsdKey = "";
    if (this.gl) {
      this.gl.viewport(0, 0, width, height);
    }
  }

  private initWebGL(gl: WebGL2RenderingContext): boolean {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return false;

    const program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      return false;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) return false;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.program = program;
    this.vao = vao;
    this.videoTexture = this.createTexture(gl);
    this.osdTexture = this.createTexture(gl);

    const names = [
      "u_video",
      "u_osd",
      "u_resolution",
      "u_time",
      "u_scanlines",
      "u_rgbShift",
      "u_tracking",
      "u_jitter",
      "u_noise",
      "u_bleed",
      "u_crt",
      "u_vignette",
      "u_mono",
    ];
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }

    gl.viewport(0, 0, this.width, this.height);
    return true;
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    src: string
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private createTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private drawCoverImage(
    ctx: CanvasRenderingContext2D,
    media: HTMLVideoElement | HTMLImageElement,
    mediaW: number,
    mediaH: number
  ): void {
    if (mediaW <= 0 || mediaH <= 0) return;
    const canvasRatio = this.width / this.height;
    const mediaRatio = mediaW / mediaH;

    let sx = 0;
    let sy = 0;
    let sw = mediaW;
    let sh = mediaH;

    if (mediaRatio > canvasRatio) {
      sw = mediaH * canvasRatio;
      sx = (mediaW - sw) / 2;
    } else {
      sh = mediaW / canvasRatio;
      sy = (mediaH - sh) / 2;
    }

    ctx.drawImage(media, sx, sy, sw, sh, 0, 0, this.width, this.height);
  }

  private updateSourceCanvas(input: RenderFrameInput): void {
    const { sourceType, videoEl, imageEl, elapsedSeconds } = input;
    const ctx = this.sourceCtx;

    if (
      (sourceType === "camera" || sourceType === "file") &&
      videoEl &&
      videoEl.readyState >= 2 &&
      videoEl.videoWidth > 0
    ) {
      this.drawCoverImage(ctx, videoEl, videoEl.videoWidth, videoEl.videoHeight);
      return;
    }

    if (sourceType === "file" && imageEl && imageEl.complete && imageEl.naturalWidth > 0) {
      this.drawCoverImage(ctx, imageEl, imageEl.naturalWidth, imageEl.naturalHeight);
      return;
    }

    renderDemoPattern(ctx, this.width, this.height, elapsedSeconds);
  }

  private updateOsdIfDirty(config: VhsConfig, elapsedSeconds: number, isRecording: boolean): boolean {
    const secBucket = Math.floor(elapsedSeconds * (isRecording ? 2 : 1));
    const key = `${this.width}x${this.height}|${config.osdEnabled}|${config.osdDate}|${config.osdSpeed}|${isRecording}|${secBucket}`;
    if (key === this.lastOsdKey) return false;
    this.lastOsdKey = key;

    renderOsdLayer(this.osdCtx, this.width, this.height, {
      enabled: config.osdEnabled,
      dateText: config.osdDate,
      speed: config.osdSpeed,
      elapsedSeconds,
      isRecording,
    });
    return true;
  }

  public render(input: RenderFrameInput): void {
    this.updateSourceCanvas(input);
    const osdDirty = this.updateOsdIfDirty(
      input.config,
      input.elapsedSeconds,
      input.isRecording
    );

    if (this.gl && this.program && this.vao) {
      this.renderWebGL(input, osdDirty);
    } else if (this.ctx2d) {
      this.renderFallback2D(input);
    }
  }

  private renderWebGL(input: RenderFrameInput, osdDirty: boolean): void {
    const gl = this.gl!;
    const { config, elapsedSeconds } = input;

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sourceCanvas);
    gl.uniform1i(this.uniforms.u_video, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.osdTexture);
    if (osdDirty) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.osdCanvas);
    }
    gl.uniform1i(this.uniforms.u_osd, 1);

    gl.uniform2f(this.uniforms.u_resolution, this.width, this.height);
    gl.uniform1f(this.uniforms.u_time, elapsedSeconds);
    gl.uniform1f(this.uniforms.u_scanlines, config.scanlines);
    gl.uniform1f(this.uniforms.u_rgbShift, config.chromaticAberration);
    gl.uniform1f(this.uniforms.u_tracking, config.trackingGlitch);
    gl.uniform1f(this.uniforms.u_jitter, config.horizontalJitter);
    gl.uniform1f(this.uniforms.u_noise, config.tapeNoise);
    gl.uniform1f(this.uniforms.u_bleed, config.colorBleed);
    gl.uniform1f(this.uniforms.u_crt, config.crtCurvature);
    gl.uniform1f(this.uniforms.u_vignette, config.vignette);
    gl.uniform1f(this.uniforms.u_mono, config.monochromeTint);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private renderFallback2D(input: RenderFrameInput): void {
    const ctx = this.ctx2d!;
    const { config, elapsedSeconds } = input;
    const w = this.width;
    const h = this.height;

    ctx.fillStyle = "#08090c";
    ctx.fillRect(0, 0, w, h);

    // Draw horizontal strips with tape jitter + tracking tear
    const stripH = 4;
    const barCenter = (elapsedSeconds * 0.17) % 1;
    for (let y = 0; y < h; y += stripH) {
      const ny = y / h;
      let dx = Math.sin(ny * 28 + elapsedSeconds * 14) * config.horizontalJitter * 4;
      if (config.trackingGlitch > 0.05) {
        const dist = Math.abs(ny - barCenter);
        if (dist < 0.05) {
          dx += Math.sin(y * 1.7 + elapsedSeconds * 55) * config.trackingGlitch * 26;
        }
        if (ny > 0.94) {
          dx += Math.sin(y * 2.3 + elapsedSeconds * 65) * config.trackingGlitch * 18;
        }
      }
      ctx.drawImage(this.sourceCanvas, 0, y, w, stripH, dx, y, w, stripH);
    }

    // Subtle RGB chromatic split overlay
    if (config.chromaticAberration > 0.05) {
      ctx.save();
      ctx.globalAlpha = 0.2 * config.chromaticAberration;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(this.sourceCanvas, config.chromaticAberration * 8, 0);
      ctx.restore();
    }

    // CCTV monochrome tint
    if (config.monochromeTint > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = "color";
      ctx.fillStyle = `rgba(175, 255, 190, ${config.monochromeTint * 0.85})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // OSD overlay
    ctx.drawImage(this.osdCanvas, 0, 0);

    // Scanlines
    if (config.scanlines > 0.02) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * config.scanlines})`;
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }
    }

    // Vignette
    if (config.vignette > 0.02) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${0.75 * config.vignette})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }

  public dispose(): void {
    if (this.gl) {
      if (this.videoTexture) this.gl.deleteTexture(this.videoTexture);
      if (this.osdTexture) this.gl.deleteTexture(this.osdTexture);
      if (this.program) this.gl.deleteProgram(this.program);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
    }
  }
}
