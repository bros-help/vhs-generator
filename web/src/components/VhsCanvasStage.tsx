"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { VhsEngine } from "@/lib/vhs-renderer";
import type { VhsConfig, VhsSourceType } from "@/lib/vhs-presets";

export interface VhsCanvasHandle {
  takeSnapshot: () => string | null;
  startRecording: (withAudio: boolean) => boolean;
  stopRecording: () => void;
}

interface VhsCanvasStageProps {
  config: VhsConfig;
  sourceType: VhsSourceType;
  cameraDeviceId?: string;
  micEnabled?: boolean;
  fileUrl?: string | null;
  fileKind?: "video" | "image" | null;
  videoPaused?: boolean;
  videoMuted?: boolean;
  videoLoop?: boolean;
  isRecording: boolean;
  silentFallbackToDemo?: boolean;
  fitMode?: "contain" | "cover";
  className?: string;
  onFpsUpdate?: (fps: number, mode: "webgl2" | "canvas2d") => void;
  onCameraError?: (message: string | null) => void;
  onCameraDevices?: (devices: MediaDeviceInfo[]) => void;
  onRecordingComplete?: (blob: Blob) => void;
}

export const VhsCanvasStage = forwardRef<VhsCanvasHandle, VhsCanvasStageProps>(
  function VhsCanvasStage(
    {
      config,
      sourceType,
      cameraDeviceId,
      micEnabled = false,
      fileUrl = null,
      fileKind = null,
      videoPaused = false,
      videoMuted = false,
      videoLoop = true,
      isRecording,
      silentFallbackToDemo = false,
      fitMode = "contain",
      className = "",
      onFpsUpdate,
      onCameraError,
      onCameraDevices,
      onRecordingComplete,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const engineRef = useRef<VhsEngine | null>(null);

    const activeStreamRef = useRef<MediaStream | null>(null);
    const recorderRef = useRef<MediaRecorder | null>(null);
    const recordedChunksRef = useRef<Blob[]>([]);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const mediaElementSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
    const audioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

    const effectiveSourceRef = useRef<VhsSourceType>(sourceType);
    const configRef = useRef<VhsConfig>(config);
    const isRecordingRef = useRef<boolean>(isRecording);

    useEffect(() => {
      configRef.current = config;
    }, [config]);

    useEffect(() => {
      isRecordingRef.current = isRecording;
    }, [isRecording]);

    useEffect(() => {
      effectiveSourceRef.current = sourceType;
    }, [sourceType]);

    // Sync video element playback state for uploaded video files
    useEffect(() => {
      const video = videoRef.current;
      if (!video || sourceType !== "file" || fileKind !== "video") return;
      video.loop = videoLoop;
      video.muted = videoMuted;
      if (videoPaused) {
        video.pause();
      } else {
        void video.play().catch(() => {});
      }
    }, [sourceType, fileKind, videoPaused, videoMuted, videoLoop]);

    // Manage media input sources (webcam or file)
    useEffect(() => {
      const video = videoRef.current;
      const image = imageRef.current;
      let cancelled = false;

      const stopCameraStream = () => {
        if (activeStreamRef.current) {
          for (const track of activeStreamRef.current.getTracks()) {
            track.stop();
          }
          activeStreamRef.current = null;
        }
      };

      if (sourceType === "demo") {
        stopCameraStream();
        if (video) {
          video.srcObject = null;
          video.removeAttribute("src");
        }
        onCameraError?.(null);
        effectiveSourceRef.current = "demo";
        return;
      }

      if (sourceType === "file") {
        stopCameraStream();
        onCameraError?.(null);
        if (fileKind === "video" && fileUrl && video) {
          video.srcObject = null;
          video.src = fileUrl;
          video.loop = videoLoop;
          video.muted = videoMuted;
          void video.play().catch(() => {});
          effectiveSourceRef.current = "file";
        } else if (fileKind === "image" && fileUrl && image) {
          if (video) {
            video.srcObject = null;
            video.removeAttribute("src");
          }
          image.src = fileUrl;
          effectiveSourceRef.current = "file";
        } else {
          effectiveSourceRef.current = "demo";
        }
        return;
      }

      // sourceType === "camera"
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        if (silentFallbackToDemo) {
          effectiveSourceRef.current = "demo";
        } else {
          onCameraError?.("Camera API unavailable in this browser context.");
        }
        return;
      }

      const startCamera = async () => {
        stopCameraStream();
        onCameraError?.(null);
        try {
          const videoConstraints: MediaTrackConstraints = {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 60, max: 60 },
          };
          if (cameraDeviceId) {
            videoConstraints.deviceId = { exact: cameraDeviceId };
          }
          const stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: micEnabled,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          activeStreamRef.current = stream;
          effectiveSourceRef.current = "camera";

          if (video) {
            video.srcObject = stream;
            video.muted = true; // prevent local mic feedback loop
            await video.play().catch(() => {});
          }

          if (onCameraDevices && navigator.mediaDevices.enumerateDevices) {
            const devices = await navigator.mediaDevices.enumerateDevices();
            if (!cancelled) {
              onCameraDevices(devices.filter((d) => d.kind === "videoinput"));
            }
          }
        } catch (err) {
          if (cancelled) return;
          if (silentFallbackToDemo) {
            effectiveSourceRef.current = "demo";
            return;
          }
          const message =
            err instanceof Error
              ? err.message
              : "Could not access webcam. Check permissions or use Demo Signal.";
          onCameraError?.(message);
          effectiveSourceRef.current = "demo";
        }
      };

      void startCamera();

      return () => {
        cancelled = true;
        stopCameraStream();
      };
    }, [
      sourceType,
      cameraDeviceId,
      micEnabled,
      fileUrl,
      fileKind,
      videoLoop,
      videoMuted,
      silentFallbackToDemo,
      onCameraError,
      onCameraDevices,
    ]);

    // Initialize WebGL2 / fallback 2D VHS engine & 60 FPS render loop
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const width = config.aspectRatio === "16:9" ? 960 : 800;
      const height = config.aspectRatio === "16:9" ? 540 : 600;

      if (!engineRef.current) {
        engineRef.current = new VhsEngine(canvas, width, height);
      } else {
        engineRef.current.resize(width, height);
      }

      const engine = engineRef.current;
      let rafId = 0;
      const startTime = performance.now();
      let fpsWindowStart = startTime;
      let frameCount = 0;

      const tick = (now: number) => {
        const elapsedSeconds = (now - startTime) / 1000;
        engine.render({
          sourceType: effectiveSourceRef.current,
          videoEl: videoRef.current,
          imageEl: imageRef.current,
          config: configRef.current,
          elapsedSeconds,
          isRecording: isRecordingRef.current,
        });

        frameCount++;
        if (now - fpsWindowStart >= 500) {
          const fps = Math.round((frameCount * 1000) / (now - fpsWindowStart));
          onFpsUpdate?.(fps, engine.mode);
          fpsWindowStart = now;
          frameCount = 0;
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(rafId);
      };
    }, [config.aspectRatio, onFpsUpdate]);

    // Dispose engine on unmount
    useEffect(() => {
      return () => {
        engineRef.current?.dispose();
        engineRef.current = null;
        if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
          void audioCtxRef.current.close().catch(() => {});
        }
      };
    }, []);

    useImperativeHandle(ref, () => ({
      takeSnapshot: () => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        return canvas.toDataURL("image/png");
      },
      startRecording: (withAudio: boolean) => {
        const canvas = canvasRef.current;
        if (!canvas || typeof MediaRecorder === "undefined") return false;

        try {
          const canvasStream = canvas.captureStream(60);
          const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

          if (withAudio) {
            if (effectiveSourceRef.current === "camera" && activeStreamRef.current) {
              const audioTracks = activeStreamRef.current.getAudioTracks();
              tracks.push(...audioTracks);
            } else if (
              effectiveSourceRef.current === "file" &&
              fileKind === "video" &&
              videoRef.current
            ) {
              const videoEl = videoRef.current;
              if (!audioCtxRef.current) {
                audioCtxRef.current = new AudioContext();
              }
              const ctx = audioCtxRef.current;
              if (ctx.state === "suspended") {
                void ctx.resume();
              }
              if (!mediaElementSourceRef.current) {
                mediaElementSourceRef.current = ctx.createMediaElementSource(videoEl);
                audioDestRef.current = ctx.createMediaStreamDestination();
                mediaElementSourceRef.current.connect(ctx.destination);
                mediaElementSourceRef.current.connect(audioDestRef.current);
              }
              if (audioDestRef.current) {
                tracks.push(...audioDestRef.current.stream.getAudioTracks());
              }
            }
          }

          const combinedStream = new MediaStream(tracks);
          const candidates = [
            "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus",
            "video/webm;codecs=vp9",
            "video/webm",
          ];
          const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m));
          const recorder = mimeType
            ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 6_000_000 })
            : new MediaRecorder(combinedStream);

          recordedChunksRef.current = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              recordedChunksRef.current.push(ev.data);
            }
          };
          recorder.onstop = () => {
            const blob = new Blob(recordedChunksRef.current, {
              type: recorder.mimeType || "video/webm",
            });
            onRecordingComplete?.(blob);
          };

          recorder.start(250);
          recorderRef.current = recorder;
          return true;
        } catch {
          return false;
        }
      },
      stopRecording: () => {
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
          recorderRef.current.stop();
        }
      },
    }));

    return (
      <div className={`relative flex items-center justify-center overflow-hidden bg-black ${className}`}>
        <canvas
          ref={canvasRef}
          aria-label="Live VHS Video Output"
          className={`h-full w-full ${fitMode === "cover" ? "object-cover" : "object-contain"}`}
        />
        <video
          ref={videoRef}
          playsInline
          crossOrigin="anonymous"
          className="hidden"
          aria-hidden="true"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imageRef}
          alt=""
          crossOrigin="anonymous"
          className="hidden"
          aria-hidden="true"
        />
      </div>
    );
  }
);
