import { PhotoRecord } from '../types/fleet';

const DB_NAME = 'indaco_flotta_photos';
const STORE_NAME = 'photos';
const DB_VERSION = 1;

const memoryFallback = new Map<string, PhotoRecord>();

function openPhotoDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function compressImageFile(file: File, maxDimension = 1280, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Formato immagine non valido.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Comprime la foto o miniatura del veicolo in JPEG compatto (<= 80 KB in stringa base64)
 * così può essere salvata direttamente in Firestore e vista da tutti i dispositivi.
 */
export async function compressVehicleThumbnail(file: File): Promise<string> {
  const attempts = [
    { maxDimension: 520, quality: 0.78 },
    { maxDimension: 480, quality: 0.68 },
    { maxDimension: 400, quality: 0.58 },
    { maxDimension: 320, quality: 0.5 },
  ];
  for (const attempt of attempts) {
    const dataUrl = await compressImageFile(file, attempt.maxDimension, attempt.quality);
    if (dataUrl.length <= 80000 && dataUrl.startsWith('data:image/jpeg;base64,')) {
      return dataUrl;
    }
  }
  const fallback = await compressImageFile(file, 260, 0.42);
  if (fallback.length > 88000) {
    throw new Error('Immagine troppo pesante: scegli un file più piccolo o un URL.');
  }
  return fallback;
}

export async function savePhoto(record: PhotoRecord): Promise<void> {
  memoryFallback.set(record.id, record);
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPhotosByIds(ids: string[]): Promise<PhotoRecord[]> {
  if (!ids.length) return [];
  const db = await openPhotoDb();
  if (!db) {
    return ids.map((id) => memoryFallback.get(id)).filter((p): p is PhotoRecord => Boolean(p));
  }
  const results = await Promise.all(
    ids.map(
      (id) =>
        new Promise<PhotoRecord | undefined>((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(id);
          req.onsuccess = () => resolve(req.result as PhotoRecord | undefined);
          req.onerror = () => resolve(memoryFallback.get(id));
        }),
    ),
  );
  return results.filter((p): p is PhotoRecord => Boolean(p));
}

export async function deletePhoto(id: string): Promise<void> {
  memoryFallback.delete(id);
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function clearAllPhotos(): Promise<void> {
  memoryFallback.clear();
  const db = await openPhotoDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
