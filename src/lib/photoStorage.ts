const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_DIMENSION = 720;
const JPEG_QUALITY = 0.78;

export function normalizePhotoKey(sku: string): string {
  return sku.trim().toUpperCase();
}

export const normalizePhotoSku = normalizePhotoKey;

export function isValidSharedPhotoUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('blob:')) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

export const isPersistentPhotoUrl = isValidSharedPhotoUrl;

async function compressImage(file: File): Promise<File> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^/.]+$/, '') || 'product';
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        JPEG_QUALITY
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export async function fetchSharedPhotoMap(): Promise<Record<string, string>> {
  try {
    const res = await fetch('/api/upload-photo', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return {};

    const data = (await res.json()) as { photos?: Record<string, string> };
    const result: Record<string, string> = {};

    for (const [key, value] of Object.entries(data.photos ?? {})) {
      if (isValidSharedPhotoUrl(value)) {
        result[normalizePhotoKey(key)] = value.trim();
      }
    }

    return result;
  } catch {
    return {};
  }
}

export async function uploadSharedVariantPhoto(params: {
  file: File;
  sku: string;
  variantId?: string;
}): Promise<string> {
  const sku = normalizePhotoKey(params.sku);
  if (!sku && !params.variantId) {
    throw new Error('SKU is required before uploading a product photo.');
  }
  if (!params.file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }
  if (params.file.size > MAX_PHOTO_BYTES) {
    throw new Error('Product photo must be 8 MB or smaller.');
  }

  const processed = await compressImage(params.file);
  const fd = new FormData();
  fd.append('file', processed);
  fd.append('sku', sku);
  if (params.variantId) fd.append('variantId', params.variantId);

  const res = await fetch('/api/upload-photo', {
    method: 'POST',
    body: fd,
    cache: 'no-store',
  });

  const raw = await res.text();
  let data: { photoUrl?: string; updatedRows?: number; error?: string } = {};
  try {
    data = raw
      ? (JSON.parse(raw) as { photoUrl?: string; updatedRows?: number; error?: string })
      : {};
  } catch {
    data = {};
  }

  if (!res.ok || !data.photoUrl || !isValidSharedPhotoUrl(data.photoUrl)) {
    throw new Error(data.error || 'Failed to upload product photo to shared storage.');
  }

  return data.photoUrl.trim();
}

export async function loadAllVariantPhotos(): Promise<Record<string, string>> {
  return fetchSharedPhotoMap();
}

export async function getSharedPhotoMap(): Promise<Record<string, string>> {
  return fetchSharedPhotoMap();
}

export function resolveSharedVariantPhoto(params: {
  sku: string;
  variantPhotoUrl?: string | null;
  photoMap?: Record<string, string>;
}): string | undefined {
  if (isValidSharedPhotoUrl(params.variantPhotoUrl)) {
    return params.variantPhotoUrl.trim();
  }
  const sku = normalizePhotoKey(params.sku);
  const cached = params.photoMap?.[sku];
  return isValidSharedPhotoUrl(cached) ? cached.trim() : undefined;
}

export async function saveVariantPhoto(_key: string, _value: string): Promise<void> {}

export async function deleteVariantPhoto(_key: string): Promise<void> {}

export async function clearSharedVariantPhoto(_sku: string): Promise<void> {}