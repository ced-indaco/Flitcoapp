import React, { useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, ScanLine, Sparkles, Upload } from 'lucide-react';
import { OcrDocumentRecord, OcrDocumentType, Vehicle } from '../types/fleet';
import { createId, todayISO } from '../lib/format';
import { compressImageFile, savePhoto } from '../lib/photoStore';
import { Field, Modal, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

interface ExtractedOcrPayload {
  tipoDocumento: OcrDocumentType;
  data: string | null;
  importo: number | null;
  litri: number | null;
  iva: number | null;
  aliquotaIva: number | null;
  targa: string | null;
  fornitore: string | null;
  km: number | null;
  note: string | null;
}

export function OcrUploadModal({
  open,
  onClose,
  vehicles,
  canApprove,
  currentUserId,
  currentUserEmail,
  defaultTipo = 'rifornimento',
  onSubmitDocument,
}: {
  open: boolean;
  onClose: () => void;
  vehicles: Vehicle[];
  canApprove: boolean;
  currentUserId: string;
  currentUserEmail?: string | null;
  defaultTipo?: OcrDocumentType;
  onSubmitDocument: (doc: OcrDocumentRecord, approveImmediately: boolean) => Promise<void> | void;
}) {
  const [tipo, setTipo] = useState<OcrDocumentType>(defaultTipo);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [fotoId, setFotoId] = useState<string | undefined>(undefined);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extractedDone, setExtractedDone] = useState(false);
  const [error, setError] = useState('');

  // Editable extracted fields (empty string = unreadable/null, never fabricated)
  const [dataDoc, setDataDoc] = useState('');
  const [importo, setImporto] = useState('');
  const [litri, setLitri] = useState('');
  const [iva, setIva] = useState('');
  const [aliquotaIva, setAliquotaIva] = useState('');
  const [targa, setTarga] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [fornitore, setFornitore] = useState('');
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.stato !== 'dismesso'),
    [vehicles],
  );

  React.useEffect(() => {
    if (!open) return;
    setTipo(defaultTipo);
    setPreviewUrl('');
    setFileName('');
    setFotoId(undefined);
    setExtracting(false);
    setSaving(false);
    setExtractedDone(false);
    setError('');
    setDataDoc('');
    setImporto('');
    setLitri('');
    setIva('');
    setAliquotaIva('');
    setTarga('');
    setVehicleId('');
    setFornitore('');
    setKm('');
    setNote('');
  }, [open, defaultTipo]);

  const matchVehicleByPlate = (plate: string | null) => {
    if (!plate) return '';
    const norm = plate.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    if (!norm) return '';
    const found = activeVehicles.find(
      (v) => v.targa.replace(/[^A-Z0-9]/gi, '').toUpperCase() === norm,
    );
    return found?.id || '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Seleziona un file immagine (JPG, PNG o WebP).');
      return;
    }

    setError('');
    setExtracting(true);
    setExtractedDone(false);
    try {
      // Compress receipt cleanly to keep OCR readable yet fast (< 2 MB)
      const dataUrl = await compressImageFile(file, 1400, 0.82);
      const newFotoId = createId('ocrimg');
      await savePhoto({
        id: newFotoId,
        dataUrl,
        fileName: file.name,
        caption: tipo === 'officina' ? 'Fattura officina' : 'Scontrino rifornimento',
        createdAt: new Date().toISOString(),
      });
      setPreviewUrl(dataUrl);
      setFileName(file.name);
      setFotoId(newFotoId);

      const resp = await fetch('/api/ocr-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
          hintTipo: tipo,
        }),
      });
      const json = (await resp.json()) as ExtractedOcrPayload & { error?: string };
      if (!resp.ok) {
        throw new Error(json.error || 'Estrazione OCR non riuscita.');
      }

      setTipo(json.tipoDocumento === 'officina' ? 'officina' : 'rifornimento');
      setDataDoc(json.data ?? '');
      setImporto(json.importo !== null ? String(json.importo) : '');
      setLitri(json.litri !== null ? String(json.litri) : '');
      setIva(json.iva !== null ? String(json.iva) : '');
      setAliquotaIva(json.aliquotaIva !== null ? String(json.aliquotaIva) : '');
      setTarga(json.targa ?? '');
      setVehicleId(matchVehicleByPlate(json.targa));
      setFornitore(json.fornitore ?? '');
      setKm(json.km !== null ? String(json.km) : '');
      setNote(json.note ?? '');
      setExtractedDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} Puoi comunque verificare o compilare i campi manualmente.`
          : 'Errore durante la lettura del documento.',
      );
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const parseOptNum = (raw: string): number | null => {
    const clean = raw.trim().replace(',', '.');
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  };

  const handleSave = async (approveImmediately: boolean) => {
    setSaving(true);
    setError('');
    try {
      const normalizedPlate = targa.trim().toUpperCase() || null;
      const resolvedVehId = vehicleId || matchVehicleByPlate(normalizedPlate) || undefined;
      const kmVal = parseOptNum(km);

      const record: OcrDocumentRecord = {
        id: createId('ocr'),
        ownerId: currentUserId,
        ownerEmail: currentUserEmail || undefined,
        tipoDocumento: tipo,
        stato: approveImmediately && canApprove ? 'approved' : 'pending_review',
        data: dataDoc.trim() || null,
        importo: parseOptNum(importo),
        litri: tipo === 'rifornimento' ? parseOptNum(litri) : parseOptNum(litri),
        iva: parseOptNum(iva),
        aliquotaIva: parseOptNum(aliquotaIva),
        targa: normalizedPlate,
        vehicleId: resolvedVehId,
        fornitore: fornitore.trim() || null,
        km: kmVal !== null ? Math.round(kmVal) : null,
        note: note.trim() || null,
        fotoId,
        createdAt: todayISO(),
      };

      await onSubmitDocument(record, approveImmediately && canApprove);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore nel salvataggio del documento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scansiona scontrino o fattura officina"
      subtitle="Carica la foto: i campi leggibili vengono estratti automaticamente senza inventare dati mancanti."
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <button type="button" onClick={onClose} className={btnSecondaryClass} disabled={saving}>
            Annulla
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving || extracting}
            className={btnSecondaryClass}
          >
            {saving ? 'Salvataggio...' : canApprove ? 'Salva in revisione' : 'Invia per conferma Admin'}
          </button>
          {canApprove ? (
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving || extracting}
              className={btnPrimaryClass}
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Contabilizzazione...' : 'Conferma e salva'}
            </button>
          ) : null}
        </div>
      }
    >
      <div className="space-y-5">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Upload & preview column */}
          <div className="md:col-span-5 space-y-3">
            <Field label="Tipo documento">
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value as OcrDocumentType)}
                className={inputClass}
              >
                <option value="rifornimento">Scontrino rifornimento</option>
                <option value="officina">Fattura / ricevuta officina</option>
              </select>
            </Field>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={extracting}
              className="w-full min-h-[168px] rounded-xl border-2 border-dashed border-[#d0d5dd] hover:border-[#0b63e5] bg-[#fafbfc] hover:bg-[#eff4ff]/40 transition-colors p-4 flex flex-col items-center justify-center text-center gap-2 overflow-hidden relative"
            >
              {extracting ? (
                <>
                  <Loader2 className="w-7 h-7 text-[#0b63e5] animate-spin" />
                  <p className="text-xs font-semibold text-[#0c1e35]">Lettura OCR in corso...</p>
                  <p className="text-[11px] text-[#667085]">Estrazione data, importo, litri, targa e IVA</p>
                </>
              ) : previewUrl ? (
                <>
                  <img
                    src={previewUrl}
                    alt={fileName || 'Documento caricato'}
                    className="max-h-48 w-auto rounded-lg object-contain border border-[#e4e7ec]"
                  />
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0b63e5]">
                    <Camera className="w-3.5 h-3.5" />
                    Scatta o sostituisci foto
                  </span>
                </>
              ) : (
                <>
                  <div className="w-11 h-11 rounded-xl bg-[#eff4ff] text-[#0b63e5] flex items-center justify-center">
                    <ScanLine className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-semibold text-[#0c1e35]">
                    Scatta foto o carica immagine
                  </p>
                  <p className="text-[11px] text-[#667085]">
                    JPG, PNG o WebP. L’originale resta salvato localmente sul dispositivo.
                  </p>
                </>
              )}
            </button>

            {extractedDone ? (
              <div className="flex items-center gap-2 text-xs text-[#15803d] bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-3 py-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Campi estratti: controlla eventuali celle vuote (non leggibili).</span>
              </div>
            ) : (
              <p className="text-[11px] text-[#667085] flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 shrink-0" />
                Su Firestore vengono archiviati solo i metadati strutturati.
              </p>
            )}
          </div>

          {/* Editable review fields */}
          <div className="md:col-span-7 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data documento" hint="Vuoto se non leggibile">
                <input
                  type="date"
                  value={dataDoc}
                  onChange={(e) => setDataDoc(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Importo totale (€)" hint="IVA inclusa">
                <input
                  type="text"
                  inputMode="decimal"
                  value={importo}
                  onChange={(e) => setImporto(e.target.value)}
                  placeholder="Non rilevato"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Field label="Litri">
                <input
                  type="text"
                  inputMode="decimal"
                  value={litri}
                  onChange={(e) => setLitri(e.target.value)}
                  placeholder="—"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="IVA (€)">
                <input
                  type="text"
                  inputMode="decimal"
                  value={iva}
                  onChange={(e) => setIva(e.target.value)}
                  placeholder="—"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Aliquota %">
                <input
                  type="text"
                  inputMode="decimal"
                  value={aliquotaIva}
                  onChange={(e) => setAliquotaIva(e.target.value)}
                  placeholder="es. 22"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Targa rilevata">
                <input
                  value={targa}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setTarga(val);
                    const matched = matchVehicleByPlate(val);
                    if (matched) setVehicleId(matched);
                  }}
                  placeholder="Non rilevata"
                  className={`${inputClass} plate-text`}
                />
              </Field>
              <Field label="Abbina veicolo flotta">
                <select
                  value={vehicleId}
                  onChange={(e) => {
                    setVehicleId(e.target.value);
                    const found = activeVehicles.find((v) => v.id === e.target.value);
                    if (found && !targa) setTarga(found.targa);
                  }}
                  className={inputClass}
                >
                  <option value="">Seleziona veicolo...</option>
                  {activeVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.targa} · {v.marca} {v.modello}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={tipo === 'officina' ? 'Officina / fornitore' : 'Stazione / gestore'}>
                <input
                  value={fornitore}
                  onChange={(e) => setFornitore(e.target.value)}
                  placeholder="Non rilevato"
                  className={inputClass}
                />
              </Field>
              <Field label="Chilometri (se presenti)">
                <input
                  type="text"
                  inputMode="numeric"
                  value={km}
                  onChange={(e) => setKm(e.target.value)}
                  placeholder="—"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>

            <Field label="Note / descrizione estratta">
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Dettagli aggiuntivi o motivazione..."
                className={inputClass}
              />
            </Field>
          </div>
        </div>
      </div>
    </Modal>
  );
}
