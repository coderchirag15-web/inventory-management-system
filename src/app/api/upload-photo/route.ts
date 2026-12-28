import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { pool } from '@/lib/db';

const BUCKET = 'product-photos';
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_FALLBACK_BYTES = 700 * 1024;

function normalizeSku(raw: string): string {
  return raw.trim().toUpperCase();
}

function safePathSegment(raw: string): string {
  return (
    raw
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'SKU'
  );
}

export async function GET() {
  try {
    const res = await pool.query<{ sku: string; photo_url: string }>(
      `select sku, photo_url
       from variants
       where photo_url is not null and btrim(photo_url) <> ''`
    );

    const photos: Record<string, string> = {};
    for (const row of res.rows) {
      if (row.sku && row.photo_url) {
        photos[normalizeSku(row.sku)] = row.photo_url;
      }
    }

    return NextResponse.json(
      { photos },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to load shared photos.';
    return NextResponse.json({ error: message, photos: {} }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const rawSku = String(formData.get('sku') ?? '');
    const sku = normalizeSku(rawSku);
    const variantId = String(formData.get('variantId') ?? '').trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'No image file provided.' },
        { status: 400 }
      );
    }

    if (!file.type.startsWith('image/')) {
      return NextResponse.json(
        { error: 'Please upload a valid image file.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Image must be 8 MB or smaller.' },
        { status: 400 }
      );
    }

    if (!sku && !variantId) {
      return NextResponse.json(
        { error: 'SKU or variantId is required.' },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const contentType = file.type || 'image/jpeg';
    const ext = (file.name.split('.').pop() || 'jpg')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    let photoUrl = '';
    let storage: 'supabase' | 'postgres' = 'supabase';
    let storageErrorMsg = '';

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY;

    if (supabaseUrl && serviceKey) {
      try {
        const supabase = createClient(supabaseUrl, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const path = `variants/${safePathSegment(sku || variantId)}.${ext || 'jpg'}`;

        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, bytes, { contentType, upsert: true });

        if (uploadError) {
          storageErrorMsg = uploadError.message;
        } else {
          const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
          photoUrl = `${data.publicUrl}?v=${Date.now()}`;
        }
      } catch (e) {
        storageErrorMsg =
          e instanceof Error ? e.message : 'Supabase Storage upload failed.';
      }
    } else {
      storageErrorMsg = 'Supabase Storage service key not configured.';
    }

    if (!photoUrl) {
      if (bytes.byteLength <= MAX_FALLBACK_BYTES) {
        console.warn(
          `[upload-photo] Falling back to Postgres photo_url (${storageErrorMsg})`
        );
        storage = 'postgres';
        photoUrl = `data:${contentType};base64,${bytes.toString('base64')}`;
      } else {
        return NextResponse.json(
          {
            error: `Storage upload failed (${storageErrorMsg}) and image is too large for database fallback.`,
          },
          { status: 500 }
        );
      }
    }

    let updatedRows = 0;

    if (variantId) {
      const updateById = await pool.query(
        `update variants set photo_url = $1 where id = $2`,
        [photoUrl, variantId]
      );
      updatedRows = updateById.rowCount ?? 0;
    }

    if (updatedRows === 0 && sku) {
      const updateBySku = await pool.query(
        `update variants set photo_url = $1 where upper(btrim(sku)) = $2`,
        [photoUrl, sku]
      );
      updatedRows = updateBySku.rowCount ?? 0;
    }

    return NextResponse.json(
      { ok: true, photoUrl, sku, storage, updatedRows },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Photo upload failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}