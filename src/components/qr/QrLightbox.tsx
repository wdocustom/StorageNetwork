"use client";

// A QR code in a pop-out, with print-ready downloads (PNG at 1200px, and
// SVG for any size). Used for the booking-site QR and every tote's label.

import { useEffect, useRef } from "react";
import QRCode from "react-qr-code";
import { Download, X } from "lucide-react";

function svgString(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(clone);
}

function save(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadQrSvg(svg: SVGSVGElement, filename: string) {
  const url = URL.createObjectURL(new Blob([svgString(svg)], { type: "image/svg+xml" }));
  save(url, `${filename}.svg`);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** PNG with a white quiet zone and an optional caption under the code. */
export function downloadQrPng(svg: SVGSVGElement, filename: string, caption?: string) {
  const size = 1200;
  const pad = 80;
  const captionH = caption ? 140 : 0;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svgString(svg)], { type: "image/svg+xml" }));
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size + captionH;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
    if (caption) {
      ctx.fillStyle = "#0E1A2B";
      ctx.font = "700 72px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(caption, size / 2, size + captionH / 2 - 10, size - pad);
    }
    URL.revokeObjectURL(url);
    save(canvas.toDataURL("image/png"), `${filename}.png`);
  };
  img.src = url;
}

export default function QrLightbox({
  value,
  title,
  caption,
  filename,
  onClose,
  children,
}: {
  value: string;
  title: string;
  /** Large text under the code (and on the PNG), e.g. a tote ID */
  caption?: string;
  filename: string;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const svg = () => box.current?.querySelector("svg") ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-lg font-extrabold">{title}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div ref={box} className="mx-auto mt-4 w-full max-w-[260px] bg-white p-3">
          <QRCode value={value} size={512} level="M" style={{ width: "100%", height: "auto" }} />
        </div>
        {caption && <p className="mt-2 text-center font-mono text-2xl font-bold tracking-wider">{caption}</p>}
        <p className="mt-1 break-all text-center text-xs text-slate-500">{value}</p>
        {children}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => svg() && downloadQrPng(svg()!, filename, caption)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
          >
            <Download className="h-4 w-4" /> PNG
          </button>
          <button
            type="button"
            onClick={() => svg() && downloadQrSvg(svg()!, filename)}
            className="flex items-center justify-center gap-1.5 rounded-xl border-2 border-slate-900 py-3 text-sm font-bold hover:bg-slate-100"
          >
            <Download className="h-4 w-4" /> SVG
          </button>
        </div>
      </div>
    </div>
  );
}
