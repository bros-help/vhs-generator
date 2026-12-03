"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Monitor,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sliders,
  Square,
  Tv,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  buildCamQueryString,
  createConfigFromPreset,
  PRESET_LIST,
  SLIDER_DEFINITIONS,
  VHS_PRESETS,
  type VhsConfig,
  type VhsPresetId,
  type VhsSliderParams,
  type VhsSourceType,
  type VhsTapeSpeed,
} from "@/lib/vhs-presets";
import { VhsCanvasStage, type VhsCanvasHandle } from "./VhsCanvasStage";
import { VirtualCamGuide } from "./VirtualCamGuide";

type ActiveTab = "studio" | "virtual-cam";

export function VhsStudio() {
  const stageRef = useRef<VhsCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [config, setConfig] = useState<VhsConfig>(() => createConfigFromPreset("home"));
  const [lastPreset, setLastPreset] = useState<VhsPresetId>("home");

  const [sourceType, setSourceType] = useState<VhsSourceType>("demo");
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraDeviceId, setCameraDeviceId] = useState<string>("");
  const [micEnabled, setMicEnabled] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileKind, setFileKind] = useState<"video" | "image" | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [videoPaused, setVideoPaused] = useState<boolean>(false);
  const [videoMuted, setVideoMuted] = useState<boolean>(false);
  const [videoLoop, setVideoLoop] = useState<boolean>(true);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const [fps, setFps] = useState<number>(60);
  const [engineMode, setEngineMode] = useState<"webgl2" | "canvas2d">("webgl2");

  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordWithAudio, setRecordWithAudio] = useState<boolean>(true);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const [copiedObsUrl, setCopiedObsUrl] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Revoke object URL on replacement/unmount
  useEffect(() => {
    return () => {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    };
  }, [fileUrl]);

  // Recording duration timer
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const handleFpsUpdate = useCallback((nextFps: number, mode: "webgl2" | "canvas2d") => {
    setFps(nextFps);
    setEngineMode(mode);
  }, []);

  const applyPreset = (presetId: VhsPresetId) => {
    const preset = VHS_PRESETS[presetId];
    setLastPreset(presetId);
    setConfig((prev) => ({
      ...prev,
      ...preset.params,
      presetId,
      osdDate: preset.defaultDate,
      osdSpeed: preset.defaultSpeed,
    }));
  };

  const resetToLastPreset = () => {
    applyPreset(lastPreset);
  };

  const updateSlider = (key: keyof VhsSliderParams, value: number) => {
    setConfig((prev) => ({
      ...prev,
      [key]: value,
      presetId: "custom",
    }));
  };

  const handleFileLoad = (file: File) => {
    const isVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");
    if (!isVideo && !isImage) {
      showToast("Unsupported file. Choose a video or image.");
      return;
    }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    const nextUrl = URL.createObjectURL(file);
    setFileUrl(nextUrl);
    setFileKind(isVideo ? "video" : "image");
    setFileName(file.name);
    setVideoPaused(false);
    setSourceType("file");
  };

  const handleSnapshot = () => {
    const dataUrl = stageRef.current?.takeSnapshot();
    if (!dataUrl) {
      showToast("Snapshot unavailable while canvas is initializing.");
      return;
    }
    const a = document.createElement("a");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    a.href = dataUrl;
    a.download = `vhs-deck96-${stamp}.png`;
    a.click();
    showToast("Saved PNG snapshot");
  };

  const handleToggleRecord = () => {
    if (isRecording) {
      stageRef.current?.stopRecording();
      setIsRecording(false);
      setRecordSeconds(0);
      return;
    }
    setRecordSeconds(0);
    const started = stageRef.current?.startRecording(recordWithAudio);
    if (started) {
      setIsRecording(true);
    } else {
      showToast("MediaRecorder is not supported in this browser.");
    }
  };

  const handleRecordingComplete = useCallback(
    (blob: Blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      a.href = url;
      a.download = `vhs-recording-${stamp}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("Exported WebM recording");
    },
    [showToast]
  );

  const camQuery = buildCamQueryString(
    config,
    sourceType === "demo" ? "demo" : "camera"
  );
  const camHref = `/cam?${camQuery}`;

  const handleCopyObsUrl = async () => {
    try {
      const fullUrl = `${window.location.origin}${camHref}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedObsUrl(true);
      setTimeout(() => setCopiedObsUrl(false), 1800);
      showToast("Copied OBS Browser Source URL");
    } catch {
      showToast("Clipboard unavailable");
    }
  };

  const formattedRecTime = `${Math.floor(recordSeconds / 60)
    .toString()
    .padStart(2, "0")}:${(recordSeconds % 60).toString().padStart(2, "0")}`;

  return (
    <div className="min-h-screen bg-[#0a0b0e] text-[#eceff4]">
      {/* Top Deck Rack Header */}
      <header className="sticky top-0 z-30 border-b border-[#252a34] bg-[#0e1015]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded border border-[#39ff85]/40 bg-[#39ff85]/10 text-[#39ff85]">
              <Tv className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-[family-name:var(--font-mono)] text-sm font-semibold tracking-wider text-[#eceff4]">
                  VHS // DECK-96
                </span>
                <span className="rounded border border-[#2c3340] bg-[#161a22] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[10px] uppercase text-[#39ff85]">
                  {engineMode} · {fps} FPS
                </span>
              </div>
              <p className="font-[family-name:var(--font-mono)] text-[11px] text-[#8b93a7]">
                Real-Time Analog Tape &amp; CRT Signal Processor
              </p>
            </div>
          </div>

          {/* Navigation & Mode Switch */}
          <nav className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                activeTab === "studio"
                  ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                  : "border-[#252a34] bg-[#13161d] text-[#9aa3b8] hover:text-[#eceff4]"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Studio
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("virtual-cam")}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                activeTab === "virtual-cam"
                  ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                  : "border-[#252a34] bg-[#13161d] text-[#9aa3b8] hover:text-[#eceff4]"
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              Virtual Camera
            </button>

            <Link
              href={camHref}
              className="inline-flex items-center gap-1.5 rounded border border-[#2c3340] bg-[#151821] px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs text-[#ffb020] transition hover:border-[#ffb020]/60"
            >
              <Monitor className="h-3.5 w-3.5" />
              Clean Feed (/cam)
            </Link>

            <a
              href="https://github.com/bros-help/vhs-generator"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-[#252a34] bg-[#13161d] px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-xs text-[#8b93a7] transition hover:border-[#3c4456] hover:text-[#eceff4]"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 md:px-6">
        {activeTab === "virtual-cam" ? (
          <VirtualCamGuide />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left / Main Column: CRT Monitor & Transport */}
              <div className="space-y-4 lg:col-span-8">
                {/* CRT Monitor Housing */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFileLoad(file);
                  }}
                  className={`relative rounded-md border bg-[#111318] p-3 transition ${
                    isDraggingFile ? "border-[#39ff85]" : "border-[#252a34]"
                  }`}
                >
                  {/* Top Monitor Status Bar */}
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 font-[family-name:var(--font-mono)] text-[11px]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          isRecording ? "animate-pulse bg-[#ff3b5c]" : "bg-[#39ff85]"
                        }`}
                      />
                      <span className="uppercase tracking-wider text-[#d8dee9]">
                        {sourceType === "demo" && "INPUT: TEST SIGNAL (DEMO)"}
                        {sourceType === "camera" && "INPUT: LIVE WEBCAM"}
                        {sourceType === "file" && `INPUT: ${fileName || "MEDIA FILE"}`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[#8b93a7]">
                      <span>
                        PRESET:{" "}
                        <strong className="text-[#eceff4]">
                          {config.presetId === "custom"
                            ? "CUSTOM"
                            : VHS_PRESETS[config.presetId].name.toUpperCase()}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>{config.aspectRatio}</span>
                    </div>
                  </div>

                  {/* Viewport */}
                  <div
                    className={`relative w-full overflow-hidden rounded border border-[#1f242e] bg-black ${
                      config.aspectRatio === "16:9" ? "aspect-video" : "aspect-[4/3]"
                    }`}
                  >
                    <VhsCanvasStage
                      ref={stageRef}
                      config={config}
                      sourceType={sourceType}
                      cameraDeviceId={cameraDeviceId}
                      micEnabled={micEnabled}
                      fileUrl={fileUrl}
                      fileKind={fileKind}
                      videoPaused={videoPaused}
                      videoMuted={videoMuted}
                      videoLoop={videoLoop}
                      isRecording={isRecording}
                      onFpsUpdate={handleFpsUpdate}
                      onCameraError={setCameraError}
                      onCameraDevices={setCameraDevices}
                      onRecordingComplete={handleRecordingComplete}
                      className="h-full w-full"
                    />

                    {isDraggingFile && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/75 font-[family-name:var(--font-mono)] text-sm text-[#39ff85]">
                        DROP VIDEO OR IMAGE TO LOAD ONTO TAPE
                      </div>
                    )}
                  </div>

                  {/* Camera error notice (non-blocking) */}
                  {cameraError && sourceType === "camera" && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded border border-[#ffb020]/40 bg-[#ffb020]/10 px-3 py-2 text-xs text-[#ffd27d]">
                      <span>
                        Webcam unavailable ({cameraError}). Falling back to Demo Test Signal.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCameraError(null);
                          setSourceType("demo");
                        }}
                        className="rounded border border-[#ffb020]/50 px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11px] hover:bg-[#ffb020]/20"
                      >
                        Switch to Demo
                      </button>
                    </div>
                  )}
                </div>

                {/* Source & Export Transport Panel */}
                <div className="grid gap-4 rounded-md border border-[#252a34] bg-[#111318] p-4 sm:grid-cols-2">
                  {/* Input Sources */}
                  <div className="space-y-3">
                    <div className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8b93a7]">
                      Video Source
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSourceType("demo")}
                        className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                          sourceType === "demo"
                            ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                            : "border-[#252a34] bg-[#161920] text-[#b4bcd0] hover:border-[#3c4456]"
                        }`}
                      >
                        <Radio className="h-3.5 w-3.5" />
                        Demo Signal
                      </button>

                      <button
                        type="button"
                        onClick={() => setSourceType("camera")}
                        className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                          sourceType === "camera"
                            ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                            : "border-[#252a34] bg-[#161920] text-[#b4bcd0] hover:border-[#3c4456]"
                        }`}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Webcam
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                          sourceType === "file"
                            ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                            : "border-[#252a34] bg-[#161920] text-[#b4bcd0] hover:border-[#3c4456]"
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Upload Media
                      </button>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/*,image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileLoad(file);
                          e.currentTarget.value = "";
                        }}
                      />
                    </div>

                    {/* Webcam extra controls */}
                    {sourceType === "camera" && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {cameraDevices.length > 0 && (
                          <select
                            aria-label="Select webcam device"
                            value={cameraDeviceId}
                            onChange={(e) => setCameraDeviceId(e.target.value)}
                            className="max-w-[220px] rounded border border-[#2c3340] bg-[#0d1016] px-2 py-1 font-[family-name:var(--font-mono)] text-xs text-[#eceff4]"
                          >
                            <option value="">Default Camera</option>
                            {cameraDevices.map((d, idx) => (
                              <option key={d.deviceId || idx} value={d.deviceId}>
                                {d.label || `Camera ${idx + 1}`}
                              </option>
                            ))}
                          </select>
                        )}
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-[family-name:var(--font-mono)] text-xs text-[#9aa3b8]">
                          <input
                            type="checkbox"
                            checked={micEnabled}
                            onChange={(e) => setMicEnabled(e.target.checked)}
                            className="accent-[#39ff85]"
                          />
                          Capture Mic
                        </label>
                      </div>
                    )}

                    {/* Uploaded video playback controls */}
                    {sourceType === "file" && fileKind === "video" && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setVideoPaused((p) => !p)}
                          className="inline-flex items-center gap-1 rounded border border-[#2c3340] bg-[#161920] px-2.5 py-1 font-[family-name:var(--font-mono)] text-xs hover:border-[#39ff85]/60"
                        >
                          {videoPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                          {videoPaused ? "Play" : "Pause"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setVideoMuted((m) => !m)}
                          className="inline-flex items-center gap-1 rounded border border-[#2c3340] bg-[#161920] px-2.5 py-1 font-[family-name:var(--font-mono)] text-xs hover:border-[#39ff85]/60"
                        >
                          {videoMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                          {videoMuted ? "Muted" : "Audio On"}
                        </button>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-[family-name:var(--font-mono)] text-xs text-[#9aa3b8]">
                          <input
                            type="checkbox"
                            checked={videoLoop}
                            onChange={(e) => setVideoLoop(e.target.checked)}
                            className="accent-[#39ff85]"
                          />
                          Loop
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Export & OBS Clean Feed */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8b93a7]">
                      <span>Capture &amp; OBS Output</span>
                      <div className="flex items-center gap-1">
                        {(["4:3", "16:9"] as const).map((ratio) => (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, aspectRatio: ratio }))
                            }
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${
                              config.aspectRatio === ratio
                                ? "border-[#39ff85] text-[#39ff85]"
                                : "border-[#252a34] text-[#8b93a7]"
                            }`}
                          >
                            {ratio}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSnapshot}
                        className="inline-flex items-center gap-1.5 rounded border border-[#2c3340] bg-[#161920] px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs text-[#eceff4] transition hover:border-[#39ff85]/60 hover:text-[#39ff85]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Snapshot PNG
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleRecord}
                        className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                          isRecording
                            ? "border-[#ff3b5c] bg-[#ff3b5c]/20 text-[#ff6b81]"
                            : "border-[#2c3340] bg-[#161920] text-[#eceff4] hover:border-[#ff3b5c]/70 hover:text-[#ff6b81]"
                        }`}
                      >
                        {isRecording ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            Stop REC ({formattedRecTime})
                          </>
                        ) : (
                          <>
                            <Film className="h-3.5 w-3.5" />
                            Record WebM
                          </>
                        )}
                      </button>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-[family-name:var(--font-mono)] text-xs text-[#9aa3b8]">
                        <input
                          type="checkbox"
                          checked={recordWithAudio}
                          disabled={isRecording}
                          onChange={(e) => setRecordWithAudio(e.target.checked)}
                          className="accent-[#39ff85]"
                        />
                        Audio
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleCopyObsUrl}
                        className="inline-flex items-center gap-1.5 rounded border border-[#2c3340] bg-[#0e1117] px-2.5 py-1 font-[family-name:var(--font-mono)] text-[11px] text-[#ffb020] transition hover:border-[#ffb020]/60"
                      >
                        {copiedObsUrl ? (
                          <Check className="h-3 w-3 text-[#39ff85]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedObsUrl ? "OBS URL Copied" : "Copy OBS Browser Source URL"}
                      </button>

                      <Link
                        href={camHref}
                        className="inline-flex items-center gap-1 font-[family-name:var(--font-mono)] text-[11px] text-[#8b93a7] underline-offset-4 hover:text-[#eceff4] hover:underline"
                      >
                        Launch /cam
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: VCR Control Deck */}
              <aside className="space-y-4 lg:col-span-4">
                {/* Presets */}
                <div className="rounded-md border border-[#252a34] bg-[#111318] p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-wider text-[#8b93a7]">
                      Tape Presets
                    </span>
                    {config.presetId === "custom" && (
                      <button
                        type="button"
                        onClick={resetToLastPreset}
                        className="inline-flex items-center gap-1 font-[family-name:var(--font-mono)] text-[11px] text-[#ffb020] hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {PRESET_LIST.map((preset) => {
                      const active = config.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`preset-${preset.id}`}
                          onClick={() => applyPreset(preset.id)}
                          className={`flex flex-col items-start rounded border p-2.5 text-left transition ${
                            active
                              ? "border-[#39ff85] bg-[#39ff85]/10"
                              : "border-[#252a34] bg-[#161920] hover:border-[#3c4456]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-wider text-[#8b93a7]">
                              {preset.shortTag}
                            </span>
                            <span
                              className={`h-2 w-2 rounded-full ${
                                active ? "bg-[#39ff85]" : "bg-[#2c3340]"
                              }`}
                            />
                          </div>
                          <span className="mt-1 text-xs font-medium text-[#eceff4]">
                            {preset.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* OSD Controls */}
                <div className="rounded-md border border-[#252a34] bg-[#111318] p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-wider text-[#8b93a7]">
                      VCR On-Screen Display
                    </span>
                    <button
                      type="button"
                      data-testid="toggle-osd"
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, osdEnabled: !prev.osdEnabled }))
                      }
                      className={`rounded border px-2.5 py-0.5 font-[family-name:var(--font-mono)] text-[11px] transition ${
                        config.osdEnabled
                          ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                          : "border-[#2c3340] bg-[#161920] text-[#8b93a7]"
                      }`}
                    >
                      {config.osdEnabled ? "OSD ON" : "OSD OFF"}
                    </button>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="OSD Date Stamp"
                        data-testid="osd-date-input"
                        maxLength={20}
                        value={config.osdDate}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            osdDate: e.target.value.toUpperCase(),
                          }))
                        }
                        className="w-full rounded border border-[#2c3340] bg-[#0b0d12] px-2.5 py-1.5 font-[family-name:var(--font-vcr)] text-lg tracking-wider text-[#eceff4] outline-none focus:border-[#39ff85]"
                        placeholder="DEC 03 1996"
                      />
                      <div className="flex shrink-0 rounded border border-[#252a34] bg-[#0e1016] p-0.5">
                        {(["SP", "LP", "EP"] as VhsTapeSpeed[]).map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, osdSpeed: spd }))
                            }
                            className={`rounded px-2 py-1 font-[family-name:var(--font-mono)] text-[11px] ${
                              config.osdSpeed === spd
                                ? "bg-[#252b38] text-[#39ff85]"
                                : "text-[#8b93a7] hover:text-[#eceff4]"
                            }`}
                          >
                            {spd}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {["DEC 03 1996", "AUG 14 1994", "OCT 31 1992"].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, osdDate: d }))
                          }
                          className="rounded border border-[#252a34] bg-[#161920] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[#9aa3b8] hover:border-[#3c4456] hover:text-[#eceff4]"
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Manual Effect Sliders */}
                <div className="rounded-md border border-[#252a34] bg-[#111318] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-wider text-[#8b93a7]">
                      Analog Signal Calibration
                    </span>
                    <span className="font-[family-name:var(--font-mono)] text-[11px] text-[#8b93a7]">
                      0–100%
                    </span>
                  </div>

                  <div className="space-y-3">
                    {SLIDER_DEFINITIONS.map((item) => {
                      const val = config[item.key];
                      const pct = Math.round(val * 100);
                      return (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <label
                              htmlFor={`slider-${item.key}`}
                              className="font-medium text-[#d8dee9]"
                              title={item.hint}
                            >
                              {item.label}
                            </label>
                            <span
                              data-testid={`value-${item.key}`}
                              className="font-[family-name:var(--font-mono)] text-[11px] text-[#39ff85]"
                            >
                              {pct}%
                            </span>
                          </div>
                          <input
                            id={`slider-${item.key}`}
                            data-testid={`slider-${item.key}`}
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={pct}
                            onChange={(e) =>
                              updateSlider(item.key, Number(e.target.value) / 100)
                            }
                            className="vhs-slider"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </aside>
            </div>

            {/* Compact Virtual Camera Callout + Full Guide below */}
            <VirtualCamGuide />
          </div>
        )}
      </main>

      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 rounded border border-[#39ff85]/50 bg-[#11151c] px-3.5 py-2 font-[family-name:var(--font-mono)] text-xs text-[#39ff85] shadow-lg">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
