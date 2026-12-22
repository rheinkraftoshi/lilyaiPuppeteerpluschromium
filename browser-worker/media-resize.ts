export interface ResizeResult {
  base64: string;
  width: number;
  height: number;
  resized: boolean;
}

/**
 * Downscales a captured screenshot inside the page using createImageBitmap + canvas so we need
 * zero native image libraries (like sharp) and keep RAM minimal on 512 MB hosts.
 */
export const resizeImageInPageFn: (args: {
  base64: string;
  mimeType: string;
  maxWidth: number;
  quality: number;
}) => Promise<ResizeResult> = new Function(`return (async (args) => {
  const bin = atob(args.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: args.mimeType });
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width <= args.maxWidth) {
      return { base64: args.base64, width: bitmap.width, height: bitmap.height, resized: false };
    }
    const scale = args.maxWidth / bitmap.width;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { base64: args.base64, width: bitmap.width, height: bitmap.height, resized: false };
    ctx.drawImage(bitmap, 0, 0, width, height);
    const dataUrl = canvas.toDataURL(args.mimeType, args.mimeType === 'image/png' ? undefined : args.quality / 100);
    const idx = dataUrl.indexOf(',');
    return { base64: idx >= 0 ? dataUrl.slice(idx + 1) : args.base64, width, height, resized: true };
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
});`)() as (args: {
  base64: string;
  mimeType: string;
  maxWidth: number;
  quality: number;
}) => Promise<ResizeResult>;
