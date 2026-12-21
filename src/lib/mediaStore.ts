export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function isAllowedImageMimeType(mimeType: string): boolean {
  return ALLOWED_IMAGE_MIME_TYPES.has(mimeType.trim().toLowerCase());
}

const DB_NAME = 'aurora_v2_media';
const DB_VERSION = 1;
const STORE_NAME = 'images';
const CONVERSATION_INDEX = 'byConversation';

interface StoredImageRecord {
  id: string;
  conversationId: string;
  mimeType: string;
  base64: string;
  blob?: Blob;
  createdAt: number;
}

const memoryStore = new Map<string, StoredImageRecord>();
const objectUrlCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function canUseObjectUrl(): boolean {
  return (
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof URL.revokeObjectURL === 'function'
  );
}

function revokeCachedUrl(id: string): void {
  const existing = objectUrlCache.get(id);
  if (existing && existing.startsWith('blob:') && canUseObjectUrl()) {
    try {
      URL.revokeObjectURL(existing);
    } catch {
      // Ignore revoke errors
    }
  }
  objectUrlCache.delete(id);
}

function base64ToBlob(base64: string, mimeType: string): Blob | undefined {
  if (typeof Blob === 'undefined' || typeof atob !== 'function') {
    return undefined;
  }
  try {
    const clean = base64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return undefined;
  }
}

function recordToUrl(record: StoredImageRecord): string {
  const cached = objectUrlCache.get(record.id);
  if (cached) return cached;

  if (canUseObjectUrl()) {
    const blob = record.blob || base64ToBlob(record.base64, record.mimeType);
    if (blob) {
      const url = URL.createObjectURL(blob);
      objectUrlCache.set(record.id, url);
      return url;
    }
  }

  const dataUrl = `data:${record.mimeType};base64,${record.base64}`;
  objectUrlCache.set(record.id, dataUrl);
  return dataUrl;
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex(CONVERSATION_INDEX, 'conversationId', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export interface SaveGeneratedImageOptions {
  id: string;
  conversationId: string;
  mimeType: string;
  base64: string;
}

export async function saveGeneratedImage(
  opts: SaveGeneratedImageOptions
): Promise<string> {
  const mimeType = opts.mimeType.trim().toLowerCase();
  if (!isAllowedImageMimeType(mimeType)) {
    throw new Error(`Unsupported generated image MIME type: ${opts.mimeType}`);
  }

  const cleanBase64 = opts.base64.trim();
  if (!cleanBase64) {
    throw new Error('Generated image payload is empty.');
  }

  const blob = base64ToBlob(cleanBase64, mimeType);
  const record: StoredImageRecord = {
    id: opts.id,
    conversationId: opts.conversationId,
    mimeType,
    base64: cleanBase64,
    blob,
    createdAt: Date.now(),
  };

  revokeCachedUrl(opts.id);
  memoryStore.set(opts.id, record);

  const db = await openMediaDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return recordToUrl(record);
}

async function getImageRecord(id: string): Promise<StoredImageRecord | null> {
  const mem = memoryStore.get(id);
  if (mem) return mem;

  const db = await openMediaDb();
  if (!db) return null;

  return await new Promise<StoredImageRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const result = req.result as StoredImageRecord | undefined;
        if (result && isAllowedImageMimeType(result.mimeType)) {
          memoryStore.set(id, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getGeneratedImageUrl(id: string): Promise<string | null> {
  const cached = objectUrlCache.get(id);
  if (cached) return cached;

  const record = await getImageRecord(id);
  if (!record) return null;
  return recordToUrl(record);
}

export async function getGeneratedImageBase64(
  id: string
): Promise<{ mimeType: string; base64: string } | null> {
  const record = await getImageRecord(id);
  if (!record) return null;
  return {
    mimeType: record.mimeType,
    base64: record.base64,
  };
}

export async function deleteGeneratedImage(id: string): Promise<void> {
  revokeCachedUrl(id);
  memoryStore.delete(id);

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteConversationImages(
  conversationId: string
): Promise<void> {
  for (const [id, record] of memoryStore.entries()) {
    if (record.conversationId === conversationId) {
      revokeCachedUrl(id);
      memoryStore.delete(id);
    }
  }

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index(CONVERSATION_INDEX);
      const req = index.getAllKeys(conversationId);
      req.onsuccess = () => {
        const keys = (req.result || []) as string[];
        for (const key of keys) {
          revokeCachedUrl(String(key));
          memoryStore.delete(String(key));
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearMemoryMediaCache(): void {
  for (const id of objectUrlCache.keys()) {
    revokeCachedUrl(id);
  }
  memoryStore.clear();
}
