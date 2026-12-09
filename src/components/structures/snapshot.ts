// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the camera button: the current 3D view as a picture
//
// The view is drawn fresh and copied in the same task (the renderer doesn't
// keep its frames), then the Storage Network logo and the design's name are
// stamped in the corners. Phones get the share sheet (Save Image, Messages);
// everything else downloads a PNG.
// ═══════════════════════════════════════════════════════════════════════════

const LOGO = "/landing_page_logo.png";

let logo: Promise<HTMLImageElement | null> | null = null;
function loadLogo(): Promise<HTMLImageElement | null> {
  logo ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = LOGO;
  });
  return logo;
}

/** Start loading the logo, so the picture is ready the moment the button is pressed */
export function preloadSnapshotLogo() {
  void loadLogo();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Copy the frame and stamp it: call right after the frame is drawn, before anything else paints */
export function stampSnapshot(frame: HTMLCanvasElement, caption: string, logoImg: HTMLImageElement | null): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = frame.width;
  out.height = frame.height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(frame, 0, 0);
  const unit = Math.max(1, Math.min(out.width, out.height) / 600);
  const pad = 16 * unit;

  if (logoImg) {
    const w = Math.min(out.width * 0.26, 150 * unit);
    const h = (w * logoImg.height) / logoImg.width;
    ctx.globalAlpha = 0.92;
    ctx.drawImage(logoImg, out.width - pad - w, out.height - pad - h, w, h);
    ctx.globalAlpha = 1;
  }
  if (caption) {
    const size = 15 * unit;
    ctx.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const maxW = out.width * 0.6;
    let text = caption;
    while (ctx.measureText(text).width > maxW && text.length > 4) text = `${text.slice(0, -2)}…`;
    const tw = ctx.measureText(text).width;
    const bh = size * 1.9;
    roundRect(ctx, pad, out.height - pad - bh, tw + size * 1.4, bh, bh / 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(text, pad + size * 0.7, out.height - pad - bh / 2);
  }
  return out;
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));

/** Save the stamped picture: the share sheet on a phone, a download elsewhere */
export async function saveSnapshot(picture: HTMLCanvasElement, filename: string): Promise<"shared" | "downloaded" | "failed"> {
  const blob = await toBlob(picture);
  if (!blob) return "failed";
  return saveFile(blob, filename);
}

/** A picture to the phone's share sheet (save to Photos, send), or a download elsewhere */
export async function saveFile(blob: Blob, filename: string): Promise<"shared" | "downloaded" | "failed"> {
  const file = new File([blob], filename, { type: blob.type || "image/png" });
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  if (coarse && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      // Closed the sheet: nothing saved, nothing wrong
      if (e instanceof DOMException && e.name === "AbortError") return "failed";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}

/** Take the picture: draw, stamp and save */
export async function takeSnapshot(draw: () => HTMLCanvasElement, caption: string, filename: string) {
  const img = await loadLogo();
  // Draw and copy in one go: the frame is only readable until the next paint
  const picture = stampSnapshot(draw(), caption, img);
  return saveSnapshot(picture, filename);
}
