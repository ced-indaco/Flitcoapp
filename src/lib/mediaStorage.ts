import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { MediaRef } from '../types/fleet';
import { storage } from './firebase';
import { createId } from './format';
import { compressImageFile, savePhoto } from './photoStore';

export interface MediaUploadResult {
  mediaRef: MediaRef;
  usedLocalFallback: boolean;
  warning?: string;
}

export interface MediaStorageAdapter {
  folder: 'handovers' | 'incidents' | 'fines';
  ownerId: string;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(b64 || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function sanitizeFileSegment(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'foto.jpg';
}

function isBucketUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? `${(err as { code?: string }).code || ''} ${err.message}` : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('storage/bucket-not-found') ||
    lower.includes('storage/unauthorized') ||
    lower.includes('storage/project-not-found') ||
    lower.includes('storage/unauthenticated') ||
    lower.includes('storage/retry-limit-exceeded') ||
    lower.includes('no default bucket') ||
    lower.includes('cors') ||
    lower.includes('404')
  );
}

/**
 * Carica una foto compressa su Firebase Storage salvando solo il riferimento/URL
 * in Firestore (mai stringhe Base64). Se il bucket Storage non è ancora attivo
 * o non è autorizzato, salva una copia locale marcata `localOnly: true` su
 * IndexedDB e restituisce un avviso esplicito senza bloccare il flusso.
 */
export async function uploadCompressedMedia(
  file: File,
  adapter: MediaStorageAdapter,
): Promise<MediaUploadResult> {
  const id = createId('med');
  const safeName = sanitizeFileSegment(file.name.replace(/\.[^.]+$/, '') + '.jpg');
  const dataUrl = await compressImageFile(file, 1280, 0.76);
  const blob = dataUrlToBlob(dataUrl);
  const storagePath = `flitco/${adapter.folder}/${adapter.ownerId}/${id}_${safeName}`;
  const uploadedAt = new Date().toISOString();

  if (!storage) {
    await savePhoto({ id, dataUrl, fileName: safeName, createdAt: uploadedAt });
    return {
      mediaRef: {
        id,
        storagePath: `local/${adapter.folder}/${id}`,
        fileName: safeName,
        mimeType: 'image/jpeg',
        sizeBytes: blob.size,
        uploadedAt,
        localOnly: true,
      },
      usedLocalFallback: true,
      warning:
        'Firebase Storage non configurato: foto salvata solo su questo dispositivo (nessun Base64 su Firestore).',
    };
  }

  try {
    const fileRef = ref(storage, storagePath);
    await uploadBytes(fileRef, blob, {
      contentType: 'image/jpeg',
      customMetadata: {
        ownerId: adapter.ownerId,
        folder: adapter.folder,
      },
    });
    const downloadUrl = await getDownloadURL(fileRef);
    return {
      mediaRef: {
        id,
        storagePath,
        downloadUrl,
        fileName: safeName,
        mimeType: 'image/jpeg',
        sizeBytes: blob.size,
        uploadedAt,
        localOnly: false,
      },
      usedLocalFallback: false,
    };
  } catch (err) {
    const isUnavailable = isBucketUnavailableError(err);
    await savePhoto({ id, dataUrl, fileName: safeName, createdAt: uploadedAt });
    return {
      mediaRef: {
        id,
        storagePath: `local/${adapter.folder}/${id}`,
        fileName: safeName,
        mimeType: 'image/jpeg',
        sizeBytes: blob.size,
        uploadedAt,
        localOnly: true,
      },
      usedLocalFallback: true,
      warning: isUnavailable
        ? 'Bucket Firebase Storage non ancora attivo o permessi da abilitare: allegato conservato localmente su questo dispositivo (nessun Base64 salvato su Firestore).'
        : 'Upload Storage temporaneamente non riuscito: foto conservata localmente su questo dispositivo (nessun Base64 salvato su Firestore).',
    };
  }
}

export async function removeMediaAsset(media: MediaRef): Promise<void> {
  if (!media.localOnly && storage && media.storagePath && !media.storagePath.startsWith('local/')) {
    try {
      await deleteObject(ref(storage, media.storagePath));
    } catch {
      // Ignora errori se il file remoto è già stato rimosso
    }
  }
}

export function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
