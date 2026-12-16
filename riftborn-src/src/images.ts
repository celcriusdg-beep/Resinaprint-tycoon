// Photos from the phone are often 3–8 MB; Discord takes about 10 MB per message. Shrink them on the phone
// (max 2048 px, JPEG) so up to 10 fit. GIFs are kept as they are (so they stay animated).

const MAX_SIDE = 2048;
const TARGET = 900 * 1024;

function toBlob(c: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((res) => c.toBlob(res, type, q));
}

async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number }> {
  if ('createImageBitmap' in window) {
    try {
      const b = await createImageBitmap(file);
      return { img: b, w: b.width, h: b.height };
    } catch { /* fall back to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shrink(file: File): Promise<{ blob: Blob; name: string }> {
  const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
  if (file.type === 'image/gif') return { blob: file, name: file.name };
  const { img, w, h } = await decode(file);
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  if (k === 1 && file.size <= TARGET && /jpe?g|png|webp/.test(file.type)) return { blob: file, name: file.name };
  let blob: Blob | null = null;
  // Try full size at falling quality; if it's still big (very detailed photos), go down to 1600 px.
  for (const side of [MAX_SIDE, 1600]) {
    const kk = Math.min(1, side / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * kk);
    c.height = Math.round(h * kk);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    for (let q = 0.88; q > 0.55; q -= 0.1) {
      blob = await toBlob(c, 'image/jpeg', q);
      if (blob && blob.size <= TARGET) break;
    }
    if (blob && blob.size <= TARGET) break;
  }
  if (!blob) return { blob: file, name: file.name };
  return { blob, name: `${base}.jpg` };
}

/** A tiny picture for the history list. */
export async function thumbnail(blob: Blob): Promise<string | undefined> {
  try {
    const { img, w, h } = await decode(blob);
    const k = 96 / Math.max(w, h);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch {
    return undefined;
  }
}
