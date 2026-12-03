import React, { Suspense } from "react";
import { CleanFeedView } from "@/components/CleanFeedView";

export default function CamPage() {
  return (
    <Suspense fallback={<div className="h-screen w-screen bg-black" />}>
      <CleanFeedView />
    </Suspense>
  );
}
