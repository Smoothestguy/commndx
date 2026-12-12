// Shrinks a phone photo or screenshot for a text message: under 1 MB, JPEG, longest side 1600px at most.
export const PHOTO_PICK_MAX = 5 * 1024 * 1024;
export const PHOTO_SEND_MAX = 1_000_000;

export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Why this file cannot be attached, or null. */
export function photoProblem(file: { size: number; type: string; name: string }): string | null {
  const ok = /^image\/(jpe?g|png|heic|heif)$/i.test(file.type) || /\.(jpe?g|png|heic|heif)$/i.test(file.name);
  if (!ok) return "Choose a photo or screenshot (JPG, PNG or HEIC).";
  if (file.size > PHOTO_PICK_MAX) return "That photo is over 5 MB. Choose a smaller one or take a screenshot of it.";
  return null;
}

async function decode(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number }> {
  try { const b = await createImageBitmap(file); return { src: b, w: b.width, h: b.height }; } catch { /* fall through */ }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("decode")); img.src = url; });
    return { src: img, w: img.naturalWidth, h: img.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}

export async function compressPhoto(file: File): Promise<Blob> {
  const problem = photoProblem(file);
  if (problem) throw new Error(problem);
  let d: Awaited<ReturnType<typeof decode>>;
  try { d = await decode(file); } catch { throw new Error("This phone could not read that photo. Take a screenshot of it and attach the screenshot."); }
  for (const max of [1600, 1280, 1024, 800]) for (const q of [0.85, 0.7, 0.55]) {
    const { w, h } = fitWithin(d.w, d.h, max);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); if (!g) break;
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(d.src, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= PHOTO_SEND_MAX) return blob;
  }
  throw new Error("That photo could not be made small enough. Try a screenshot.");
}

export const blobBase64 = (b: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => bad(new Error("read"));
  r.readAsDataURL(b);
});
