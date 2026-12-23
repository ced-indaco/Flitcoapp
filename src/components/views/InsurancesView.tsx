import React, { useMemo, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, Pencil, Plus, ScanLine, Sparkles, Trash2 } from 'lucide-react';
import { InsuranceRecord, InsuranceType, PhotoRecord, Vehicle } from '../../types/fleet';
import { createId, formatDate, formatEuro, getExpiryTone, todayISO } from '../../lib/format';
import { compressImageFile, getPhotosByIds, savePhoto } from '../../lib/photoStore';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  StatusText,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '../ui';

interface ExtractedInsurancePayload {
  targa: string | null;
  compagnia: string | null;
  numeroPolizza: string | null;
  tipologia: InsuranceType | null;
  dataInizio: string | null;
  dataScadenza: string | null;
  premioAnnuo: number | null;
  massimale: string | null;
  frazionamento: 'Annuale' | 'Semestrale' | 'Trimestrale' | null;
  note: string | null;
}

const POLICY_TYPES: InsuranceType[] = [
  'RCA',
  'RCA + Furto/Incendio',
  'Mini Kasko',
  'Kasko Completa',
];

export function InsurancesView({
  records,
  vehicles,
  canEdit,
  onSave,
  onDelete,
  openNewTrigger,
  onConsumeNewTrigger,
}: {
  records: InsuranceRecord[];
  vehicles: Vehicle[];
  canEdit: boolean;
  onSave: (record: InsuranceRecord) => void;
  onDelete: (id: string) => void;
  openNewTrigger?: boolean;
  onConsumeNewTrigger?: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InsuranceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InsuranceRecord | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<PhotoRecord | null>(null);
  const [highlightScan, setHighlightScan] = useState(false);

  React.useEffect(() => {
    if (openNewTrigger) {
      setEditing(null);
      setFormOpen(true);
      onConsumeNewTrigger?.();
    }
  }, [openNewTrigger, onConsumeNewTrigger]);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const sorted = useMemo(
    () => [...records].sort((a, b) => a.dataScadenza.localeCompare(b.dataScadenza)),
    [records],
  );

  const annualTotal = useMemo(
    () => sorted.reduce((acc, r) => acc + (r.premioAnnuo || 0), 0),
    [sorted],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Assicurazioni</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            {sorted.length} polizze attive · Premio annuo complessivo{' '}
            <span className="font-mono tabular-nums font-semibold text-[#111827]">
              {formatEuro(annualTotal)}
            </span>
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setHighlightScan(true);
                setFormOpen(true);
              }}
              className={btnSecondaryClass}
            >
              <ScanLine className="w-4 h-4 text-[#0b63e5]" />
              Scansiona vetrofania
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setHighlightScan(false);
                setFormOpen(true);
              }}
              className={btnPrimaryClass}
            >
              <Plus className="w-4 h-4" />
              Nuova polizza
            </button>
          </div>
        ) : null}
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          title="Nessuna polizza registrata"
          description="Inserisci compagnie, numeri di polizza e scadenze RCA / Kasko per tutta la flotta."
          actionLabel={canEdit ? 'Aggiungi polizza' : undefined}
          onAction={
            canEdit
              ? () => {
                  setEditing(null);
                  setFormOpen(true);
                }
              : undefined
          }
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Compagnia e polizza</th>
                  <th className="py-3 px-4">Copertura</th>
                  <th className="py-3 px-4">Scadenza</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4">Frazionamento</th>
                  <th className="py-3 px-4 text-right">Premio annuo</th>
                  {canEdit ? <th className="py-3 px-4 text-right">Azioni</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {sorted.map((r) => {
                  const v = vehicleMap.get(r.vehicleId);
                  const exp = getExpiryTone(r.dataScadenza);
                  return (
                    <tr key={r.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">{v ? `${v.marca} ${v.modello}` : '—'}</p>
                        <p className="plate-text text-xs text-[#667085]">{v?.targa}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827]">{r.compagnia}</p>
                        <p className="text-xs font-mono text-[#667085]">{r.numeroPolizza}</p>
                      </td>
                      <td className="py-3 px-4 text-[#344054] whitespace-nowrap">
                        <div>{r.tipologia}</div>
                        <div className="text-xs text-[#667085]">Mass. {r.massimale}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatDate(r.dataScadenza)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={exp.label} tone={exp.tone} />
                      </td>
                      <td className="py-3 px-4 text-[#344054] whitespace-nowrap">{r.frazionamento}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatEuro(r.premioAnnuo)}
                      </td>
                      {canEdit ? (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {r.vetrofaniaFotoId ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  const [photo] = await getPhotosByIds([r.vetrofaniaFotoId!]);
                                  if (photo) setPreviewPhoto(photo);
                                }}
                                title="Apri foto vetrofania"
                                className="p-1.5 text-[#0b63e5] hover:bg-[#eff4ff] rounded-md"
                              >
                                <ImageIcon className="w-4 h-4" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(r);
                                setHighlightScan(false);
                                setFormOpen(true);
                              }}
                              title="Modifica polizza"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Elimina polizza"
                              className="p-1.5 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <InsuranceModal
        open={formOpen}
        initial={editing}
        vehicles={vehicles}
        highlightScan={highlightScan}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
          setHighlightScan(false);
        }}
        onSave={(rec) => {
          onSave(rec);
          setFormOpen(false);
          setEditing(null);
          setHighlightScan(false);
        }}
      />

      <Modal
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        title="Foto vetrofania / certificato"
        subtitle={previewPhoto?.fileName}
        size="xl"
      >
        {previewPhoto ? (
          <div className="flex justify-center bg-[#f6f7f9] rounded-lg overflow-hidden">
            <img
              src={previewPhoto.dataUrl}
              alt={previewPhoto.fileName}
              className="max-h-[70vh] w-auto object-contain"
            />
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina polizza"
        description="Vuoi eliminare definitivamente questa polizza assicurativa?"
        confirmLabel="Elimina"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDelete(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

function InsuranceModal({
  open,
  initial,
  vehicles,
  highlightScan = false,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: InsuranceRecord | null;
  vehicles: Vehicle[];
  highlightScan?: boolean;
  onClose: () => void;
  onSave: (record: InsuranceRecord) => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [compagnia, setCompagnia] = useState('');
  const [numeroPolizza, setNumeroPolizza] = useState('');
  const [tipologia, setTipologia] = useState<InsuranceType>('RCA + Furto/Incendio');
  const [dataInizio, setDataInizio] = useState(todayISO());
  const [dataScadenza, setDataScadenza] = useState('');
  const [premioAnnuo, setPremioAnnuo] = useState('');
  const [massimale, setMassimale] = useState('10.000.000 €');
  const [frazionamento, setFrazionamento] = useState<'Annuale' | 'Semestrale' | 'Trimestrale'>('Annuale');
  const [vetrofaniaFotoId, setVetrofaniaFotoId] = useState<string | undefined>(undefined);
  const [vetrofaniaPreview, setVetrofaniaPreview] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanSuccess, setScanSuccess] = useState('');
  const [note, setNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setScanError('');
    setScanSuccess('');
    setScanning(false);
    setVetrofaniaPreview('');
    if (initial) {
      setVehicleId(initial.vehicleId);
      setCompagnia(initial.compagnia);
      setNumeroPolizza(initial.numeroPolizza);
      setTipologia(initial.tipologia);
      setDataInizio(initial.dataInizio);
      setDataScadenza(initial.dataScadenza);
      setPremioAnnuo(String(initial.premioAnnuo));
      setMassimale(initial.massimale);
      setFrazionamento(initial.frazionamento);
      setVetrofaniaFotoId(initial.vetrofaniaFotoId);
      setNote(initial.note || '');
      if (initial.vetrofaniaFotoId) {
        getPhotosByIds([initial.vetrofaniaFotoId]).then(([photo]) => {
          if (photo) setVetrofaniaPreview(photo.dataUrl);
        });
      }
    } else {
      const firstVeh = vehicles.find((v) => v.stato !== 'dismesso') || vehicles[0];
      const next = new Date();
      next.setFullYear(next.getFullYear() + 1);
      setVehicleId(firstVeh?.id || '');
      setCompagnia('');
      setNumeroPolizza('');
      setTipologia('RCA + Furto/Incendio');
      setDataInizio(todayISO());
      setDataScadenza(next.toISOString().slice(0, 10));
      setPremioAnnuo('');
      setMassimale('10.000.000 €');
      setFrazionamento('Annuale');
      setVetrofaniaFotoId(undefined);
      setNote('');
    }
  }, [open, initial, vehicles]);

  const handleScanVetrofania = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setScanError('Seleziona un file immagine valido (JPG, PNG o WebP).');
      return;
    }

    setScanError('');
    setScanSuccess('');
    setScanning(true);
    try {
      const dataUrl = await compressImageFile(file, 1400, 0.82);
      const fotoId = createId('vetro');
      await savePhoto({
        id: fotoId,
        dataUrl,
        fileName: file.name,
        caption: 'Vetrofania / certificato assicurazione',
        createdAt: new Date().toISOString(),
      });
      setVetrofaniaFotoId(fotoId);
      setVetrofaniaPreview(dataUrl);

      const resp = await fetch('/api/ocr-insurance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
        }),
      });
      const extracted = (await resp.json()) as ExtractedInsurancePayload & { error?: string };
      if (!resp.ok) {
        throw new Error(extracted.error || 'Lettura vetrofania non riuscita.');
      }

      const applied: string[] = [];
      if (extracted.targa) {
        const normPlate = extracted.targa.replace(/[^A-Z0-9]/gi, '').toUpperCase();
        const match = vehicles.find(
          (v) => v.targa.replace(/[^A-Z0-9]/gi, '').toUpperCase() === normPlate,
        );
        if (match) {
          setVehicleId(match.id);
          applied.push(`targa ${match.targa}`);
        } else {
          applied.push(`targa ${normPlate} (verifica abbinamento)`);
        }
      }
      if (extracted.compagnia) {
        setCompagnia(extracted.compagnia);
        applied.push('compagnia');
      }
      if (extracted.numeroPolizza) {
        setNumeroPolizza(extracted.numeroPolizza.toUpperCase());
        applied.push('numero polizza');
      }
      if (extracted.tipologia) {
        setTipologia(extracted.tipologia);
        applied.push('copertura');
      }
      if (extracted.dataInizio) {
        setDataInizio(extracted.dataInizio);
        applied.push('decorrenza');
      }
      if (extracted.dataScadenza) {
        setDataScadenza(extracted.dataScadenza);
        applied.push('scadenza');
      }
      if (extracted.premioAnnuo !== null) {
        setPremioAnnuo(String(extracted.premioAnnuo));
        applied.push('premio');
      }
      if (extracted.massimale) {
        setMassimale(extracted.massimale);
        applied.push('massimale');
      }
      if (extracted.frazionamento) {
        setFrazionamento(extracted.frazionamento);
        applied.push('frazionamento');
      }
      if (extracted.note) {
        setNote((prev) => (prev ? `${prev} · ${extracted.note}` : extracted.note || ''));
        applied.push('note');
      }

      setScanSuccess(
        applied.length > 0
          ? `Dati estratti dalla vetrofania: ${applied.join(', ')}. Verifica i campi prima di salvare.`
          : 'Foto salvata, ma nessun dato testuale è risultato chiaramente leggibile. Compila i campi manualmente.',
      );
    } catch (err) {
      setScanError(
        err instanceof Error
          ? `${err.message} Puoi comunque compilare i campi manualmente.`
          : 'Errore durante la lettura della vetrofania.',
      );
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica polizza' : 'Nuova polizza assicurativa'}
      subtitle="Puoi scattare o caricare una foto della vetrofania per precompilare automaticamente i dati."
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="ins-form" disabled={scanning} className={btnPrimaryClass}>
            Salva polizza
          </button>
        </>
      }
    >
      <form
        id="ins-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId || !compagnia.trim() || !numeroPolizza.trim()) return;
          onSave({
            id: initial?.id || createId('ins'),
            vehicleId,
            compagnia: compagnia.trim(),
            numeroPolizza: numeroPolizza.trim().toUpperCase(),
            tipologia,
            dataInizio,
            dataScadenza,
            premioAnnuo: Number(premioAnnuo.replace(',', '.')) || 0,
            massimale: massimale.trim() || '10.000.000 €',
            frazionamento,
            vetrofaniaFotoId,
            note: note.trim() || undefined,
          });
        }}
        className="space-y-4"
      >
        <div
          className={`p-3.5 rounded-xl border-2 border-dashed transition-colors ${
            highlightScan
              ? 'border-[#0b63e5] bg-[#eff4ff]/50'
              : 'border-[#d0d5dd] bg-[#fafbfc]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            capture="environment"
            onChange={handleScanVetrofania}
            className="hidden"
          />
          <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
            {vetrofaniaPreview ? (
              <img
                src={vetrofaniaPreview}
                alt="Anteprima vetrofania"
                className="w-24 h-16 rounded-lg object-cover border border-[#e4e7ec] bg-white shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#eff4ff] text-[#0b63e5] flex items-center justify-center shrink-0">
                {scanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <ScanLine className="w-5 h-5" />}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#0c1e35]">
                {scanning ? 'Lettura dati dalla vetrofania in corso...' : 'Foto vetrofania / certificato assicurativo'}
              </p>
              <p className="text-[11px] text-[#667085] mt-0.5">
                Carica o scatta la foto: compila automaticamente targa, compagnia, numero polizza e date leggibili.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className={btnSecondaryClass}
              >
                <Camera className="w-3.5 h-3.5" />
                {vetrofaniaPreview ? 'Sostituisci foto' : 'Scatta / carica'}
              </button>
              {vetrofaniaPreview && !scanning ? (
                <button
                  type="button"
                  onClick={() => {
                    setVetrofaniaFotoId(undefined);
                    setVetrofaniaPreview('');
                    setScanSuccess('');
                  }}
                  title="Rimuovi foto"
                  className="p-2 text-[#b91c1c] hover:bg-[#fef2f2] rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              ) : null}
            </div>
          </div>
          {scanSuccess ? (
            <div className="mt-2.5 flex items-center gap-2 text-xs text-[#15803d] bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-3 py-2">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{scanSuccess}</span>
            </div>
          ) : null}
          {scanError ? (
            <div className="mt-2.5 text-xs text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] rounded-lg px-3 py-2">
              {scanError}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Veicolo" required>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputClass}>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Compagnia assicurativa" required>
            <input value={compagnia} onChange={(e) => setCompagnia(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Numero polizza" required>
            <input
              value={numeroPolizza}
              onChange={(e) => setNumeroPolizza(e.target.value.toUpperCase())}
              className={`${inputClass} font-mono`}
            />
          </Field>
          <Field label="Tipologia copertura">
            <select
              value={tipologia}
              onChange={(e) => setTipologia(e.target.value as InsuranceType)}
              className={inputClass}
            >
              {POLICY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data decorrenza">
            <input
              type="date"
              value={dataInizio}
              onChange={(e) => setDataInizio(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Data scadenza" required>
            <input
              type="date"
              value={dataScadenza}
              onChange={(e) => setDataScadenza(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Premio annuo (€)">
            <input
              type="text"
              inputMode="decimal"
              value={premioAnnuo}
              onChange={(e) => setPremioAnnuo(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Frazionamento">
            <select
              value={frazionamento}
              onChange={(e) => setFrazionamento(e.target.value as 'Annuale' | 'Semestrale' | 'Trimestrale')}
              className={inputClass}
            >
              <option value="Annuale">Annuale</option>
              <option value="Semestrale">Semestrale</option>
              <option value="Trimestrale">Trimestrale</option>
            </select>
          </Field>
        </div>
        <Field label="Massimale">
          <input value={massimale} onChange={(e) => setMassimale(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Note">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
      </form>
    </Modal>
  );
}
