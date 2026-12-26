// Browser only. Phone photos are huge: 1920px at most, as a JPEG (which also
// turns an iPhone's HEIC into something every browser can show).

export async function shrinkPhoto(file: File, name = "photo.jpg"): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = new window.Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.8));
    return blob ? new File([blob], name, { type: "image/jpeg" }) : file;
  } catch {
    return file; // the browser can't read it; send it as it is
  } finally {
    URL.revokeObjectURL(url);
  }
}
