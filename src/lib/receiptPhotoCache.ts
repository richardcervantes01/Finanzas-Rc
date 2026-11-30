import { sanitizeReceiptPhoto } from '../types/finance';

const DB_NAME = 'caudal_receipt_photos_v1';
const DB_VERSION = 1;
const STORE_NAME = 'receipt_photos';

interface ReceiptPhotoRecord {
  key: string; // `${uid}:${txId}`
  uid: string;
  txId: string;
  dataUrl: string;
  updatedAt: number;
}

function makeKey(uid: string, txId: string): string {
  return `${uid}:${txId}`;
}

function openPhotoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('by_uid', 'uid', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getReceiptPhotosMap(uid: string): Promise<Record<string, string>> {
  const db = await openPhotoDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('by_uid');
      const req = index.getAll(uid);
      req.onsuccess = () => {
        const result: Record<string, string> = {};
        const records = (req.result || []) as ReceiptPhotoRecord[];
        for (const rec of records) {
          const clean = sanitizeReceiptPhoto(rec.dataUrl);
          if (clean) result[rec.txId] = clean;
        }
        resolve(result);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export async function saveReceiptPhotoLocal(
  uid: string,
  txId: string,
  dataUrl?: string
): Promise<string> {
  const clean = sanitizeReceiptPhoto(dataUrl);
  const db = await openPhotoDb();
  if (!db) return clean;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const key = makeKey(uid, txId);
      if (!clean) {
        store.delete(key);
      } else {
        const record: ReceiptPhotoRecord = {
          key,
          uid,
          txId,
          dataUrl: clean,
          updatedAt: Date.now(),
        };
        store.put(record);
      }
      tx.oncomplete = () => resolve(clean);
      tx.onerror = () => resolve(clean);
    } catch {
      resolve(clean);
    }
  });
}

export async function deleteReceiptPhotoLocal(uid: string, txId: string): Promise<void> {
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(makeKey(uid, txId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
