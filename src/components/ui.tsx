import React, { useEffect, useRef, useState } from 'react';
import { Camera, Car, Trash2, X } from 'lucide-react';
import { PhotoRecord } from '../types/fleet';
import { compressImageFile, deletePhoto, getPhotosByIds, savePhoto } from '../lib/photoStore';
import { createId } from '../lib/format';

export type StatusTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

export function StatusText({
  label,
  tone = 'neutral',
  className = '',
}: {
  label: string;
  tone?: StatusTone;
  className?: string;
}) {
  const toneClass: Record<StatusTone, string> = {
    ok: 'text-[#15803d]',
    warn: 'text-[#b45309]',
    danger: 'text-[#b91c1c]',
    info: 'text-[#1d4ed8]',
    neutral: 'text-[#5b6472]',
  };
  return (
    <span className={`inline-block text-xs font-semibold whitespace-nowrap ${toneClass[tone]} ${className}`}>
      {label}
    </span>
  );
}

export function VehicleThumb({
  src,
  alt,
  plate,
  className = 'w-16 h-12',
}: {
  src?: string;
  alt: string;
  plate?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} rounded-md bg-[#eef0f4] border border-[#e4e7ec] flex flex-col items-center justify-center text-[#667085] shrink-0 overflow-hidden`}
        aria-label={alt}
      >
        <Car className="w-4 h-4" />
        {plate ? <span className="plate-text text-[9px] leading-none mt-0.5">{plate.slice(0, 2)}</span> : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-md object-cover border border-[#e4e7ec] bg-[#eef0f4] shrink-0`}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  size = 'lg',
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sizeClass: Record<string, string> = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${sizeClass[size]} bg-white rounded-xl border border-[#e4e7ec] shadow-xl flex flex-col max-h-[90vh] overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#e4e7ec]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#111827] leading-snug">{title}</h2>
            {subtitle ? <p className="text-sm text-[#5b6472] mt-0.5">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="p-2 -mr-2 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#e4e7ec] bg-[#fafbfc]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Conferma',
  cancelLabel = 'Annulla',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#344054] bg-white border border-[#d0d5dd] rounded-lg hover:bg-[#f9fafb] transition-colors whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              danger ? 'bg-[#b91c1c] hover:bg-[#991b1b]' : 'bg-[#1d4ed8] hover:bg-[#1e40af]'
            }`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-[#475467] leading-relaxed">{description}</p>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-6 text-center bg-white border border-[#e4e7ec] rounded-xl">
      <h3 className="text-base font-semibold text-[#111827]">{title}</h3>
      <p className="text-sm text-[#5b6472] mt-1 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] hover:bg-[#1e40af] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function Field({
  label,
  required,
  hint,
  children,
  className = '',
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-semibold text-[#344054] mb-1.5">
        {label}
        {required ? <span className="text-[#b91c1c] ml-0.5">*</span> : null}
      </span>
      {children}
      {hint ? <span className="block text-xs text-[#667085] mt-1">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-sm text-[#111827] bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/20 focus:border-[#1d4ed8] transition-colors';

export const btnPrimaryClass =
  'px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2';

export const btnSecondaryClass =
  'px-4 py-2 text-sm font-medium text-[#344054] bg-white border border-[#d0d5dd] hover:bg-[#f9fafb] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2';

export function PhotoUploader({
  label = 'Foto allegate',
  photoIds,
  onChange,
  hint = 'Carica o scatta foto da smartphone o PC (carrozzeria, cruscotto km, eventuali danni).',
}: {
  label?: string;
  photoIds: string[];
  onChange: (nextIds: string[]) => void;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getPhotosByIds(photoIds).then((loaded) => {
      if (active) setPhotos(loaded);
    });
    return () => {
      active = false;
    };
  }, [photoIds]);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setError('');
    setUploading(true);
    try {
      const addedIds: string[] = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await compressImageFile(file);
        const id = createId('pho');
        await savePhoto({
          id,
          dataUrl,
          fileName: file.name,
          createdAt: new Date().toISOString(),
        });
        addedIds.push(id);
      }
      if (addedIds.length > 0) {
        onChange([...photoIds, ...addedIds]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore nel caricamento delle foto.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async (id: string) => {
    await deletePhoto(id);
    onChange(photoIds.filter((pid) => pid !== id));
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <span className="text-xs font-semibold text-[#344054]">{label}</span>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af] whitespace-nowrap shrink-0"
        >
          <Camera className="w-3.5 h-3.5" />
          {uploading ? 'Caricamento...' : 'Aggiungi foto'}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFiles}
      />
      {photos.length > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 mt-2">
          {photos.map((photo) => (
            <div key={photo.id} className="relative group rounded-lg overflow-hidden border border-[#e4e7ec] bg-[#f6f7f9] aspect-[4/3]">
              <img
                src={photo.dataUrl}
                alt={photo.fileName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => handleRemove(photo.id)}
                aria-label={`Rimuovi ${photo.fileName}`}
                className="absolute top-1.5 right-1.5 p-1.5 rounded-md bg-[#111827]/75 text-white hover:bg-[#b91c1c] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-5 px-4 border border-dashed border-[#d0d5dd] rounded-lg bg-[#fafbfc] hover:bg-[#f2f4f7] transition-colors text-center"
        >
          <span className="block text-sm font-medium text-[#344054]">Clicca per allegare fotografie</span>
          <span className="block text-xs text-[#667085] mt-0.5">{hint}</span>
        </button>
      )}
      {error ? <p className="text-xs text-[#b91c1c] mt-1.5">{error}</p> : null}
    </div>
  );
}

export function PhotoGallery({
  photoIds,
  emptyText = 'Nessuna foto allegata.',
}: {
  photoIds: string[];
  emptyText?: string;
}) {
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [selected, setSelected] = useState<PhotoRecord | null>(null);

  useEffect(() => {
    let active = true;
    getPhotosByIds(photoIds).then((loaded) => {
      if (active) setPhotos(loaded);
    });
    return () => {
      active = false;
    };
  }, [photoIds]);

  if (!photoIds.length || !photos.length) {
    return <p className="text-sm text-[#667085]">{emptyText}</p>;
  }

  return (
    <>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
        {photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelected(p)}
            className="rounded-lg overflow-hidden border border-[#e4e7ec] aspect-[4/3] bg-[#f6f7f9] hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
          >
            <img
              src={p.dataUrl}
              alt={p.fileName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </button>
        ))}
      </div>
      {selected ? (
        <Modal
          open={true}
          onClose={() => setSelected(null)}
          title={selected.fileName}
          size="xl"
        >
          <div className="flex justify-center bg-[#f6f7f9] rounded-lg overflow-hidden">
            <img
              src={selected.dataUrl}
              alt={selected.fileName}
              referrerPolicy="no-referrer"
              className="max-h-[70vh] w-auto object-contain"
            />
          </div>
        </Modal>
      ) : null}
    </>
  );
}
