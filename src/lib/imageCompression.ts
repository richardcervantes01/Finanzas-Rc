import { LIMITS, sanitizeReceiptPhoto } from '../types/finance';

const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw camera photo
const MAX_DIMENSION_PX = 960;

export async function compressReceiptImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona una imagen válida (JPG, PNG o WebP).');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('La imagen es demasiado grande. Elige una foto menor a 15 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = objectUrl;
    });

    const ratio = Math.min(1, MAX_DIMENSION_PX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tu navegador no permitió procesar la imagen.');
    }

    // Fill white background before drawing so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.74, 0.58, 0.45];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= LIMITS.RECEIPT_PHOTO_MAX_CHARS) {
        const clean = sanitizeReceiptPhoto(dataUrl);
        if (clean) return clean;
      }
    }

    // Final smaller fallback for ultra-detailed receipts
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.65));
    smallCanvas.height = Math.max(1, Math.round(height * 0.65));
    const smallCtx = smallCanvas.getContext('2d');
    if (!smallCtx) {
      throw new Error('No se pudo comprimir la foto.');
    }
    smallCtx.fillStyle = '#ffffff';
    smallCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    const fallbackUrl = sanitizeReceiptPhoto(smallCanvas.toDataURL('image/jpeg', 0.55));
    if (!fallbackUrl) {
      throw new Error('No se pudo optimizar la imagen al tamaño permitido.');
    }
    return fallbackUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
