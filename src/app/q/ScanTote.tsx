"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScanLine } from "lucide-react";
import ToteCamera from "@/components/totes/ToteCamera";
import { codeFromScan } from "@/lib/tote-codes";

/** A button that opens the camera, and the page of the tote it reads. from: the tote it's on */
export default function ScanTote({ className, from, children }: { className: string; from?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setScanning(true)} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-lg font-bold ${className}`}>
        <ScanLine className="h-5 w-5" aria-hidden /> {children}
      </button>
      {scanning && (
        <ToteCamera
          onClose={() => setScanning(false)}
          onScan={async (scanned) => {
            const code = codeFromScan(scanned);
            if (!code) return "That isn't a tote label. Look for the QR code on the side of the tote.";
            if (code === from) return "That's the tote you have open. Point at the next one.";
            router.push(`/q/${code}`);
            setScanning(false);
            return null;
          }}
        />
      )}
    </>
  );
}
