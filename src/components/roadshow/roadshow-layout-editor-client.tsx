"use client";

import React, { type ComponentProps } from "react";
import { SyahadahEditor } from "@/components/syahadah-editor";
import type { SyahadahDocument } from "@/components/syahadah-document";
import type { LayoutData } from "@/lib/syahadah-layout";

type SyahadahDocData = ComponentProps<typeof SyahadahDocument>["data"];

export function RoadshowLayoutEditorClient({
  eventId,
  programId,
  santriId,
  isMusyarokah,
  qrUrl,
  sampleData,
  initialLayout,
  titleLabel,
  backHref,
  backLabel,
  editorMode,
}: {
  eventId: string;
  programId?: string | null;
  santriId?: string | null;
  isMusyarokah: boolean;
  qrUrl: string;
  sampleData: SyahadahDocData;
  initialLayout: LayoutData;
  titleLabel: string;
  backHref: string;
  backLabel: string;
  editorMode: "global" | "per-program" | "per-santri";
}) {
  async function handleCustomSave(layoutData: LayoutData): Promise<boolean> {
    const res = await fetch("/api/roadshow/syahadah", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId,
        programId: editorMode === "per-program" ? programId : null,
        santriId: editorMode === "per-santri" ? santriId : null,
        mode: isMusyarokah ? "MUSYAROKAH" : "REGULER",
        layoutData,
      }),
    });
    return res.ok;
  }

  return (
    <SyahadahEditor
      qrUrl={qrUrl}
      data={sampleData}
      initialLayout={initialLayout}
      mode={editorMode}
      musyarokah={isMusyarokah}
      backHref={backHref}
      backLabel={backLabel}
      titleLabel={titleLabel}
      customSave={handleCustomSave}
      enableExport
      exportFileName={`Syahadah-Roadshow-${titleLabel}`}
    />
  );
}
