"use client";

// A design in 3D to turn and look at, nothing to edit: the customer's
// project page, the sample page and the installer offer use it.

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { frameStructure } from "@/lib/structures/framing";
import { buildSurfaces } from "@/lib/structures/render/surfaces";
import type { StructureSpec } from "@/lib/structures/spec";

const StructureViewport3D = dynamic(() => import("@/components/structures/StructureViewport3D"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-stone-400" />
    </div>
  ),
});

const noop = () => {};

/** `capture`: keep the frame so the canvas can be saved as a picture */
export default function StructurePreview3D({ spec, className = "", capture = false }: { spec: StructureSpec; className?: string; capture?: boolean }) {
  const framing = useMemo(() => frameStructure(spec), [spec]);
  const slabs = useMemo(() => buildSurfaces(spec, framing), [spec, framing]);
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#d9e6ee] to-[#f4efe6] ${className}`}>
      <StructureViewport3D
        spec={spec}
        members={framing.members}
        slabs={slabs}
        run={framing.run}
        view="finished"
        floorTop={framing.floor.floorTop}
        selectedId={null}
        onSelect={noop}
        frameRequest={0}
        fitKey={`${spec.width}|${spec.depth}`}
        capture={capture}
      />
    </div>
  );
}
