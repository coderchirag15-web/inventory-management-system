const DB_NAME = 'ak_retail_photos_db';
const STORE_NAME = 'variant_photos';
const DB_VERSION = 1;

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open photo DB'));
  });
}

export async function saveVariantPhoto(key: string, value: string): Promise<void> {
  const normKey = key.trim().toUpperCase();
  if (!normKey || !value) return;
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, normKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save photo'));
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function deleteVariantPhoto(key: string): Promise<void> {
  const normKey = key.trim().toUpperCase();
  if (!normKey) return;
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(normKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete photo'));
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function loadAllVariantPhotos(): Promise<Record<string, string>> {
  try {
    const db = await openPhotoDb();
    const map: Record<string, string> = {};
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          map[String(cursor.key).trim().toUpperCase()] = String(cursor.value);
          cursor.continue();
        } else {
          resolve();
        }
      };
      cursorReq.onerror = () =>
        reject(cursorReq.error ?? new Error('Failed to read photos'));
    });
    db.close();
    return map;
  } catch {
    return {};
  }
}