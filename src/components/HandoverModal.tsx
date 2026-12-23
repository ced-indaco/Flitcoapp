import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, FileText, Trash2 } from 'lucide-react';
import {
  Booking,
  ChecklistItem,
  ChecklistOutcome,
  Driver,
  EnergyLevelType,
  FuelLevel,
  HandoverPhase,
  HandoverRecord,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IncidentType,
  MediaRef,
  Vehicle,
} from '../types/fleet';
import { FAULT_SHEET_PDF_URL } from '../data/flitcoFleet';
import { createId, formatEuro, formatKm, nowDateTimeLocal } from '../lib/format';
import { formatBytes, removeMediaAsset, uploadCompressedMedia } from '../lib/mediaStorage';
import { Field, Modal, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

const QUICK_CHECKLIST_ITEMS = [
  'Gomme',
  'Spie e luci',
  'Pulizia',
  'Livelli',
  'Carrozzeria e documenti',
];

function pctToFuelLevel(pct: number): FuelLevel {
  if (pct <= 15) return 'Riserva';
  if (pct <= 37) return '1/4';
  if (pct <= 62) return '1/2';
  if (pct <= 87) return '3/4';
  return 'Pieno';
}

export function HandoverModal({
  open,
  fase,
  booking,
  vehicle,
  driver,
  ownerId,
  onClose,
  onComplete,
}: {
  open: boolean;
  fase: HandoverPhase;
  booking: Booking | null;
  vehicle?: Vehicle;
  driver?: Driver;
  ownerId: string;
  onClose: () => void;
  onComplete: (params: {
    handover: HandoverRecord;
    fuelLevelLegacy: FuelLevel;
    linkedIncident?: IncidentRecord;
    requestFuelLogPrompt?: { litri?: number; importo?: number };
    requestMaintenancePrompt?: boolean;
  }) => Promise<void> | void;
}) {
  const isElectric = vehicle?.alimentazione === 'Elettrica';
  const [timestamp, setTimestamp] = useState(nowDateTimeLocal());
  const [km, setKm] = useState('0');
  const [energyType, setEnergyType] = useState<EnergyLevelType>(isElectric ? 'batteria' : 'carburante');
  const [energyPct, setEnergyPct] = useState(fase === 'ritiro' ? 100 : 75);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [handoverConfirmed, setHandoverConfirmed] = useState(false);
  const [checkValues, setCheckValues] = useState<Record<string, ChecklistOutcome>>({});
  const [danniNote, setDanniNote] = useState('');
  const [anomalieNote, setAnomalieNote] = useState('');
  const [mediaRefs, setMediaRefs] = useState<MediaRef[]>([]);
  const [storageWarning, setStorageWarning] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Segnalazione opzionale alla riconsegna
  const [openIssue, setOpenIssue] = useState(false);
  const [issueType, setIssueType] = useState<IncidentType>('segnalazione');
  const [issueCat, setIssueCat] = useState<IncidentCategory>('Meccanico');
  const [issueSev, setIssueSev] = useState<IncidentSeverity>('bassa');
  const [issueLoc, setIssueLoc] = useState('');
  const [issueText, setIssueText] = useState('');

  // Ganci espliciti facoltativi verso Rifornimenti / Manutenzione
  const [promptFuelLog, setPromptFuelLog] = useState(false);
  const [promptMaintenance, setPromptMaintenance] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open || !booking) return;
    setTimestamp(nowDateTimeLocal());
    setKm(String(fase === 'ritiro' ? vehicle?.kmAttuali ?? 0 : booking.kmRitiro ?? vehicle?.kmAttuali ?? 0));
    setEnergyType(vehicle?.alimentazione === 'Elettrica' ? 'batteria' : 'carburante');
    setEnergyPct(fase === 'ritiro' ? 100 : 75);
    setIdentityConfirmed(false);
    setHandoverConfirmed(false);
    const init: Record<string, ChecklistOutcome> = {};
    QUICK_CHECKLIST_ITEMS.forEach((lbl) => {
      init[lbl] = 'ok';
    });
    setCheckValues(init);
    setDanniNote('');
    setAnomalieNote('');
    setMediaRefs([]);
    setStorageWarning('');
    setUploading(false);
    setSubmitting(false);
    setError('');
    setOpenIssue(false);
    setIssueType('segnalazione');
    setIssueCat('Meccanico');
    setIssueSev('bassa');
    setIssueLoc(booking.destinazione || '');
    setIssueText('');
    setPromptFuelLog(false);
    setPromptMaintenance(false);
  }, [open, booking, vehicle, fase]);

  if (!booking) return null;

  const minKm = fase === 'consegna' ? booking.kmRitiro ?? vehicle?.kmAttuali ?? 0 : 0;
  const kmNum = Number(km) || 0;
  const drivenKm = fase === 'consegna' ? Math.max(0, kmNum - minKm) : 0;
  const aciCost = vehicle ? drivenKm * (vehicle.costoKmAci || 0) : 0;

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    setError('');
    try {
      const next: MediaRef[] = [...mediaRefs];
      for (const file of files) {
        if (!file.type.startsWith('image/') || next.length >= 8) continue;
        const result = await uploadCompressedMedia(file, {
          folder: 'handovers',
          ownerId,
        });
        next.push(result.mediaRef);
        if (result.warning) setStorageWarning(result.warning);
      }
      setMediaRefs(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore nel caricamento delle foto.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveMedia = async (item: MediaRef) => {
    await removeMediaAsset(item);
    setMediaRefs((prev) => prev.filter((m) => m.id !== item.id));
  };

  const handleSubmit = async () => {
    if (fase === 'ritiro' && vehicle?.safetyLock?.active) {
      setError('Il veicolo ha un blocco sicurezza attivo: ritiro impedito.');
      return;
    }
    if (fase === 'ritiro' && !identityConfirmed) {
      setError('Conferma l’identità del conducente prima del ritiro.');
      return;
    }
    if (kmNum < minKm) {
      setError(`I km alla consegna non possono essere inferiori ai km di ritiro (${formatKm(minKm)}).`);
      return;
    }
    if (!handoverConfirmed) {
      setError(
        fase === 'ritiro'
          ? 'Spunta la conferma finale di presa in carico.'
          : 'Spunta la conferma finale di restituzione veicolo.',
      );
      return;
    }
    if (openIssue && !issueText.trim()) {
      setError('Inserisci una breve descrizione della segnalazione.');
      return;
    }

    const checklist: ChecklistItem[] = QUICK_CHECKLIST_ITEMS.map((label) => ({
      label,
      esito: checkValues[label] || 'ok',
    }));
    const driverNome = driver ? `${driver.nome} ${driver.cognome}` : 'Conducente';

    const handover: HandoverRecord = {
      id: createId('hnd'),
      bookingId: booking.id,
      vehicleId: booking.vehicleId,
      driverId: booking.driverId,
      ownerId,
      driverNome,
      fase,
      timestamp,
      km: Math.round(kmNum),
      livelloEnergiaTipo: energyType,
      livelloPercentuale: Math.round(Math.max(0, Math.min(100, energyPct))),
      confermaIdentita: fase === 'ritiro' ? identityConfirmed : true,
      checklist,
      danniNote: danniNote.trim() || undefined,
      anomalieNote: anomalieNote.trim() || (openIssue ? issueText.trim() : undefined),
      mediaRefs,
      confermato: true,
      createdAt: new Date().toISOString(),
    };

    const linkedIncident: IncidentRecord | undefined =
      fase === 'consegna' && openIssue
        ? {
            id: createId('inc'),
            vehicleId: booking.vehicleId,
            driverId: booking.driverId,
            bookingId: booking.id,
            data: timestamp.slice(0, 10),
            tipo: issueType,
            categoriaProblema: issueCat,
            gravita: issueSev,
            luogo: issueLoc.trim() || booking.destinazione,
            descrizione: issueText.trim(),
            fotoIds: mediaRefs.map((m) => m.id),
            stato: 'aperta',
          }
        : undefined;

    setSubmitting(true);
    try {
      await onComplete({
        handover,
        fuelLevelLegacy: pctToFuelLevel(energyPct),
        linkedIncident,
        requestFuelLogPrompt: promptFuelLog ? {} : undefined,
        requestMaintenancePrompt: promptMaintenance,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const koItems = QUICK_CHECKLIST_ITEMS.filter((l) => checkValues[l] === 'ko');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={fase === 'ritiro' ? 'Check-in digitale (Ritiro veicolo)' : 'Check-out digitale (Riconsegna)'}
      subtitle={
        vehicle
          ? `${vehicle.targa} · ${vehicle.marca} ${vehicle.modello} · Genera Scheda digitale immutabile`
          : undefined
      }
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || uploading}
            className={btnPrimaryClass}
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting
              ? 'Salvataggio...'
              : fase === 'ritiro'
                ? 'Conferma ritiro e crea scheda'
                : 'Completa riconsegna e archivia'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        {storageWarning ? (
          <div className="p-3 rounded-lg bg-[#fffbeb] border border-[#fde68a] text-xs text-[#92400e] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{storageWarning}</span>
          </div>
        ) : null}

        {fase === 'ritiro' ? (
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#eff4ff] border border-[#bfdbfe] text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={identityConfirmed}
              onChange={(e) => setIdentityConfirmed(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#0b63e5]"
            />
            <span>
              <strong className="text-[#0c1e35]">Conferma identità conducente:</strong>{' '}
              {driver ? `${driver.nome} ${driver.cognome} (Patente ${driver.numeroPatente})` : 'Conducente assegnato'} prende in carico personalmente il veicolo.
            </span>
          </label>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Data e ora" required>
            <input
              type="datetime-local"
              value={timestamp}
              onChange={(e) => setTimestamp(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label={fase === 'ritiro' ? 'Km iniziali' : `Km finali (min ${minKm.toLocaleString('it-IT')})`} required>
            <input
              type="number"
              min={minKm}
              value={km}
              onChange={(e) => setKm(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Tipo indicatore">
            <select
              value={energyType}
              onChange={(e) => setEnergyType(e.target.value as EnergyLevelType)}
              className={inputClass}
            >
              <option value="carburante">Carburante (%)</option>
              <option value="batteria">Batteria EV (%)</option>
            </select>
          </Field>
        </div>

        <div className="p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec] space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#0c1e35]">
            <span>Livello {energyType === 'batteria' ? 'batteria' : 'carburante'}</span>
            <span className="font-mono text-[#0b63e5]">{energyPct}% ({pctToFuelLevel(energyPct)})</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={energyPct}
            onChange={(e) => setEnergyPct(Number(e.target.value))}
            className="w-full accent-[#0b63e5]"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#667085]">
            <span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span>
          </div>
        </div>

        {fase === 'consegna' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#fafbfc] border border-[#e4e7ec] text-sm">
            <div>
              <span className="text-xs text-[#5b6472]">Km percorsi</span>
              <p className="font-mono font-bold text-[#0c1e35]">{formatKm(drivenKm)}</p>
            </div>
            <div className="text-right">
              <span className="text-xs text-[#5b6472]">Stima costo ACI</span>
              <p className="font-mono font-bold text-[#0b63e5]">{formatEuro(aciCost)}</p>
            </div>
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#0c1e35]">Checklist rapida (5 controlli)</p>
            {vehicle?.schedaPdfUrl ? (
              <a
                href={vehicle.schedaPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#0b63e5] hover:underline"
              >
                <FileText className="w-3 h-3" />
                PDF {vehicle.targa}
              </a>
            ) : null}
          </div>
          <div className="divide-y divide-[#e4e7ec] border border-[#e4e7ec] rounded-xl bg-white overflow-hidden">
            {QUICK_CHECKLIST_ITEMS.map((lbl) => {
              const cur = checkValues[lbl] || 'ok';
              return (
                <div key={lbl} className="flex items-center justify-between px-3.5 py-2">
                  <span className="text-sm text-[#0c1e35]">{lbl}</span>
                  <div className="inline-flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCheckValues({ ...checkValues, [lbl]: 'ok' })}
                      className={`min-h-[38px] min-w-[50px] text-xs font-semibold rounded-lg border ${
                        cur === 'ok' ? 'bg-[#15803d] border-[#15803d] text-white' : 'bg-white border-[#d0d5dd] text-[#344054]'
                      }`}
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckValues({ ...checkValues, [lbl]: 'ko' });
                        if (fase === 'consegna') setOpenIssue(true);
                      }}
                      className={`min-h-[38px] min-w-[50px] text-xs font-semibold rounded-lg border ${
                        cur === 'ko' ? 'bg-[#b91c1c] border-[#b91c1c] text-white' : 'bg-white border-[#d0d5dd] text-[#344054]'
                      }`}
                    >
                      KO
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {koItems.length > 0 ? (
            <p className="text-xs text-[#b91c1c] font-medium">
              Anomalie rilevate: {koItems.join(', ')}. Documenta con foto e note.
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={fase === 'ritiro' ? 'Danni preesistenti / carrozzeria' : 'Nuovi danni riscontrati'}>
            <textarea
              rows={2}
              value={danniNote}
              onChange={(e) => setDanniNote(e.target.value)}
              placeholder="Nessuno oppure descrivi posizione ed entità..."
              className={inputClass}
            />
          </Field>
          <Field label="Note generali / anomalie">
            <textarea
              rows={2}
              value={anomalieNote}
              onChange={(e) => setAnomalieNote(e.target.value)}
              placeholder="Spie, accessori, pulizia interna, ricarica..."
              className={inputClass}
            />
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#344054]">
              Foto stato veicolo (compresse su Storage)
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || mediaRefs.length >= 8}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0b63e5] hover:underline"
            >
              <Camera className="w-3.5 h-3.5" />
              {uploading ? 'Compressione e upload...' : 'Aggiungi foto'}
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFiles}
            className="hidden"
          />
          {mediaRefs.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {mediaRefs.map((m) => (
                <div key={m.id} className="relative rounded-lg border border-[#e4e7ec] bg-[#fafbfc] p-2 text-[11px]">
                  <p className="font-medium text-[#0c1e35] truncate pr-6">{m.fileName}</p>
                  <p className="text-[10px] text-[#667085] mt-0.5">
                    {formatBytes(m.sizeBytes)} · {m.localOnly ? 'Locale (Storage off)' : 'Storage'}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleRemoveMedia(m)}
                    aria-label={`Rimuovi ${m.fileName}`}
                    className="absolute top-1.5 right-1.5 p-1 rounded bg-white text-[#b91c1c] hover:bg-[#fef2f2]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-4 border border-dashed border-[#d0d5dd] rounded-lg bg-[#fafbfc] hover:bg-[#f2f4f7] text-xs text-[#5b6472]"
            >
              Clicca per caricare o scattare foto di carrozzeria e cruscotto (max 8)
            </button>
          )}
        </div>

        {fase === 'consegna' ? (
          <div className="pt-3 border-t border-[#e4e7ec] space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium text-[#0c1e35] cursor-pointer">
              <input
                type="checkbox"
                checked={openIssue}
                onChange={(e) => setOpenIssue(e.target.checked)}
                className="w-4 h-4 accent-[#0b63e5]"
              />
              Apri segnalazione/danno collegata alla consegna
            </label>
            {openIssue ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec]">
                <Field label="Tipo">
                  <select value={issueType} onChange={(e) => setIssueType(e.target.value as IncidentType)} className={inputClass}>
                    <option value="segnalazione">Segnalazione</option>
                    <option value="guasto">Guasto</option>
                    <option value="danno">Danno</option>
                    <option value="incidente">Incidente</option>
                  </select>
                </Field>
                <Field label="Gravità">
                  <select value={issueSev} onChange={(e) => setIssueSev(e.target.value as IncidentSeverity)} className={inputClass}>
                    <option value="bassa">Bassa</option>
                    <option value="media">Media</option>
                    <option value="alta">Alta (fermo veicolo)</option>
                  </select>
                </Field>
                <Field label="Categoria">
                  <select value={issueCat} onChange={(e) => setIssueCat(e.target.value as IncidentCategory)} className={inputClass}>
                    <option value="Meccanico">Meccanico</option>
                    <option value="Elettrico">Elettrico</option>
                    <option value="Carrozzeria">Carrozzeria</option>
                    <option value="Pneumatici">Pneumatici</option>
                    <option value="Altro">Altro</option>
                  </select>
                </Field>
                <Field label="Luogo">
                  <input value={issueLoc} onChange={(e) => setIssueLoc(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Descrizione" required className="sm:col-span-2">
                  <textarea rows={2} value={issueText} onChange={(e) => setIssueText(e.target.value)} className={inputClass} />
                </Field>
                <a
                  href={FAULT_SHEET_PDF_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sm:col-span-2 inline-flex items-center gap-1 text-xs text-[#0b63e5] hover:underline"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Apri modulo cartaceo segnalazione difetti (PDF)
                </a>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-4 text-xs text-[#475467]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promptFuelLog}
                  onChange={(e) => setPromptFuelLog(e.target.checked)}
                  className="accent-[#0b63e5]"
                />
                Segna promemoria rifornimento (nessun addebito automatico duplicato)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promptMaintenance}
                  onChange={(e) => setPromptMaintenance(e.target.checked)}
                  className="accent-[#0b63e5]"
                />
                Richiedi controllo manutenzione
              </label>
            </div>
          </div>
        ) : null}

        <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={handoverConfirmed}
            onChange={(e) => setHandoverConfirmed(e.target.checked)}
            className="w-4 h-4 mt-0.5 accent-[#15803d]"
          />
          <span className="text-[#166534]">
            Confermo che i dati e le foto inseriti sono corretti e autorizzo la registrazione della{' '}
            <strong>Scheda digitale di utilizzo immutabile</strong>.
          </span>
        </label>
      </div>
    </Modal>
  );
}
