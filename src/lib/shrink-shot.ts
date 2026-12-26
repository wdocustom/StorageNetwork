// Browser only: a screenshot made small enough to send.

export interface Shot {
  id: string;
  preview: string;
  mime: string;
  data: string;
}

/** Shrunk to 1600px on its longest side, as base64 JPEG */
export async function shrinkShot(file: File): Promise<Shot> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("not an image"));
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const preview = c.toDataURL("image/jpeg", 0.85);
    return { id: `${Date.now()}-${Math.random()}`, preview, mime: "image/jpeg", data: preview.split(",")[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}
