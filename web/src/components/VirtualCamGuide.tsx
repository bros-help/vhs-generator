"use client";

import React, { useState } from "react";
import { Check, Copy, ExternalLink, Terminal, Video } from "lucide-react";

type PlatformTab = "arch" | "ubuntu" | "windows";

interface CommandBlockProps {
  label: string;
  code: string;
}

function CommandBlock({ label, code }: CommandBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in insecure contexts
    }
  };

  return (
    <div className="rounded border border-[#252a34] bg-[#0b0d11] overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#1d222b] bg-[#12151c] px-3 py-1.5">
        <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8b93a7]">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded border border-[#2c3340] bg-[#181c24] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11px] text-[#d8dee9] transition hover:border-[#39ff85]/60 hover:text-[#39ff85]"
        >
          {copied ? <Check className="h-3 w-3 text-[#39ff85]" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-[family-name:var(--font-mono)] text-xs leading-relaxed text-[#e5e9f0]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const PLATFORM_GUIDES: Record<
  PlatformTab,
  {
    title: string;
    subtitle: string;
    steps: Array<{ label: string; code: string }>;
  }
> = {
  arch: {
    title: "Arch Linux / CachyOS",
    subtitle: "Uses v4l2loopback kernel module to expose a system-wide /dev/video* camera device.",
    steps: [
      {
        label: "1. Install kernel headers & v4l2loopback",
        code: `sudo pacman -S --needed v4l2loopback-dkms linux-headers v4l-utils`,
      },
      {
        label: "2. Load virtual camera device",
        code: `sudo modprobe v4l2loopback devices=1 video_nr=10 card_label="VHS-DECK-96" exclusive_caps=1`,
      },
      {
        label: "3. Clone repo & install Python dependencies",
        code: `git clone https://github.com/bros-help/vhs-generator.git\ncd vhs-generator/virtual-cam\npython -m venv .venv && source .venv/bin/activate\npip install -r requirements.txt`,
      },
      {
        label: "4. Stream physical webcam through VHS pipeline",
        code: `python vhs_cam.py --camera 0 --preset worn --date "DEC 03 1996" --preview`,
      },
    ],
  },
  ubuntu: {
    title: "Ubuntu / Debian",
    subtitle: "Loads v4l2loopback-dkms and pipes processed frames into Discord, Zoom, or Chromium.",
    steps: [
      {
        label: "1. Install v4l2loopback & Python venv",
        code: `sudo apt update && sudo apt install -y v4l2loopback-dkms v4l2loopback-utils python3-venv`,
      },
      {
        label: "2. Create loopback camera device",
        code: `sudo modprobe v4l2loopback devices=1 video_nr=10 card_label="VHS-DECK-96" exclusive_caps=1`,
      },
      {
        label: "3. Set up virtual-cam Python environment",
        code: `git clone https://github.com/bros-help/vhs-generator.git\ncd vhs-generator/virtual-cam\npython3 -m venv .venv && source .venv/bin/activate\npip install -r requirements.txt`,
      },
      {
        label: "4. Launch VHS virtual camera",
        code: `python vhs_cam.py --camera 0 --preset 1992 --width 640 --height 480 --fps 30`,
      },
    ],
  },
  windows: {
    title: "Windows 10 / 11 (Inno Setup .exe or Python)",
    subtitle: "Uses the OBS Virtual Camera driver. Download vhs-cam-setup.exe from GitHub Releases or build from source.",
    steps: [
      {
        label: "1. Register OBS Virtual Camera driver (one-time)",
        code: `# Install OBS Studio (30+): https://obsproject.com\n# Open OBS once -> Click "Start Virtual Camera" -> Click "Stop Virtual Camera" -> Close OBS`,
      },
      {
        label: "2. Install via Inno Setup (vhs-cam-setup.exe) or winget/build",
        code: `# Download vhs-cam-setup.exe or standalone vhs-cam.exe:\nhttps://github.com/bros-help/vhs-generator/releases/latest`,
      },
      {
        label: "3. Or run/build locally from PowerShell",
        code: `git clone https://github.com/bros-help/vhs-generator.git\ncd vhs-generator\\virtual-cam\n.\\build_windows.ps1   # builds vhs-cam.exe + vhs-cam-setup.exe`,
      },
      {
        label: "4. Launch GUI or CLI flags",
        code: `vhs-cam.exe --gui\nvhs-cam.exe --camera 0 --preset worn --date "DEC 03 1996" --preview`,
      },
    ],
  },
};

export function VirtualCamGuide() {
  const [platform, setPlatform] = useState<PlatformTab>("arch");
  const guide = PLATFORM_GUIDES[platform];

  return (
    <section
      id="virtual-camera"
      className="rounded-md border border-[#252a34] bg-[#111318] p-5 md:p-6"
    >
      <div className="flex flex-col gap-4 border-b border-[#252a34] pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2 font-[family-name:var(--font-mono)] text-xs uppercase tracking-widest text-[#39ff85]">
            <Video className="h-4 w-4" />
            <span>System Virtual Camera // virtual-cam/</span>
          </div>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-[#eceff4]">
            Use VHS Camera in Discord, Zoom, Google Meet &amp; OBS
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#8b93a7]">
            Browsers cannot expose virtual system webcams directly. Run{" "}
            <code className="rounded bg-[#1a1e27] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-xs text-[#eceff4]">
              virtual-cam/vhs_cam.py
            </code>{" "}
            locally to capture your webcam (or video file / test pattern), apply real-time VHS DSP,
            and output straight to <code className="font-[family-name:var(--font-mono)] text-xs text-[#eceff4]">v4l2loopback</code> or OBS Virtual Camera.
          </p>
        </div>

        <a
          href="https://github.com/bros-help/vhs-generator"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-2 rounded border border-[#39ff85]/40 bg-[#39ff85]/10 px-3.5 py-2 font-[family-name:var(--font-mono)] text-xs font-medium text-[#39ff85] transition hover:bg-[#39ff85]/20"
        >
          <span>bros-help/vhs-generator</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* OS Tabs */}
      <div className="mt-5 flex flex-wrap gap-2">
        {(
          [
            { id: "arch", label: "Arch / CachyOS" },
            { id: "ubuntu", label: "Ubuntu / Debian" },
            { id: "windows", label: "Windows (OBS)" },
          ] as const
        ).map((tab) => {
          const active = platform === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPlatform(tab.id)}
              className={`rounded border px-3.5 py-1.5 font-[family-name:var(--font-mono)] text-xs transition ${
                active
                  ? "border-[#39ff85] bg-[#39ff85]/15 text-[#39ff85]"
                  : "border-[#252a34] bg-[#161920] text-[#9aa3b8] hover:border-[#394150] hover:text-[#eceff4]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        <div className="mb-3 flex items-center gap-2 text-xs text-[#8b93a7]">
          <Terminal className="h-3.5 w-3.5 text-[#ffb020]" />
          <span>
            <strong className="text-[#eceff4]">{guide.title}:</strong> {guide.subtitle}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {guide.steps.map((step) => (
            <CommandBlock key={step.label} label={step.label} code={step.code} />
          ))}
        </div>
      </div>

      {/* CLI Reference */}
      <div className="mt-5 rounded border border-[#252a34] bg-[#0c0e13] p-4">
        <div className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-wider text-[#ffb020]">
          CLI Flags &amp; Presets
        </div>
        <div className="mt-2.5 grid gap-2 font-[family-name:var(--font-mono)] text-xs text-[#9aa3b8] sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <span className="text-[#eceff4]">--camera 0 | video.mp4</span> — input device or file
          </div>
          <div>
            <span className="text-[#eceff4]">--test</span> — built-in SMPTE test signal
          </div>
          <div>
            <span className="text-[#eceff4]">--preset 1992|worn|cctv|clean</span> — tape profile
          </div>
          <div>
            <span className="text-[#eceff4]">--width 640 --height 480 --fps 30</span> — stream format
          </div>
          <div>
            <span className="text-[#eceff4]">--date &quot;DEC 03 1996&quot;</span> /{" "}
            <span className="text-[#eceff4]">--no-osd</span>
          </div>
          <div>
            <span className="text-[#eceff4]">--preview</span> /{" "}
            <span className="text-[#eceff4]">--test-output out.png</span>
          </div>
        </div>
      </div>
    </section>
  );
}
