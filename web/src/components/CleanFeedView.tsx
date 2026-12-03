"use client";

import React, { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { parseCamQueryParams } from "@/lib/vhs-presets";
import { VhsCanvasStage } from "./VhsCanvasStage";

export function CleanFeedView() {
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();

  const parsed = useMemo(
    () => parseCamQueryParams(queryString ? `?${queryString}` : ""),
    [queryString]
  );

  return (
    <main className="h-screen w-screen overflow-hidden bg-black">
      <VhsCanvasStage
        config={parsed.config}
        sourceType={parsed.source}
        isRecording={false}
        silentFallbackToDemo={true}
        fitMode={parsed.fit}
        className="h-full w-full"
      />
    </main>
  );
}
