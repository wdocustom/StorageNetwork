import { describe, it, expect } from "vitest";
import { decodeImage } from "./tote-photos";

const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc(200, 1)]);
const jpeg = pad(Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
const png = pad(Buffer.from("89504e470d0a1a0a", "hex"));
const webp = pad(Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP")]));

describe("decodeImage", () => {
  it("takes JPEG, PNG and WebP, with or without a data URL prefix", () => {
    expect(decodeImage(`data:image/jpeg;base64,${jpeg.toString("base64")}`)?.type).toBe("image/jpeg");
    expect(decodeImage(jpeg.toString("base64"))?.ext).toBe("jpg");
    expect(decodeImage(`data:image/png;base64,${png.toString("base64")}`)?.ext).toBe("png");
    expect(decodeImage(webp.toString("base64"))?.type).toBe("image/webp");
  });

  it("goes by the bytes, not the label", () => {
    expect(decodeImage(`data:image/jpeg;base64,${png.toString("base64")}`)?.type).toBe("image/png");
  });

  it("refuses anything that isn't an image, or is too small or too big", () => {
    expect(decodeImage(pad(Buffer.from("<svg onload=alert(1)>")).toString("base64"))).toBeNull();
    expect(decodeImage("abc")).toBeNull();
    expect(decodeImage("A".repeat(4_300_000))).toBeNull();
    expect(decodeImage(42 as unknown as string)).toBeNull();
  });
});
