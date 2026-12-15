// Profile photos are squared and shrunk on the phone before upload:
// 512 px is sharp on any screen and keeps each file around 30-60 KB.
import { DataError } from "@/lib/data/types";

const SIZE = 512;

export async function squarePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new DataError(400, "Choose a photo (JPG, PNG or WebP).");
  if (file.size > 20 * 1024 * 1024) throw new DataError(400, "That photo is over 20 MB. Choose a smaller one.");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new DataError(400, "Couldn't open that photo. Try a JPG or PNG.");
  }
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(SIZE, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = out;
  const g = canvas.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  const blob = (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85)))
    ?? (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88)));
  if (!blob) throw new DataError(400, "Couldn't prepare that photo. Try another one.");
  // Safari can't write WebP and quietly hands back a PNG; prefer JPEG then.
  if (blob.type === "image/png") return (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88))) ?? blob;
  return blob;
}

export const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result as string);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});

export async function dataUrlToBlob(url: string) {
  return (await fetch(url)).blob();
}
