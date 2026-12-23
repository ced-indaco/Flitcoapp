import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  Booking,
  Driver,
  IncidentReportCategory,
  IncidentReportRecord,
  IncidentReportSeverity,
  IncidentReportStatus,
  MediaRef,
  OperatingSite,
  PhotoRecord,
  Vehicle,
} from '../../types/fleet';
import {
  createId,
  formatDateTime,
  formatEuro,
  nowDateTimeLocal,
} from '../../lib/format';
import { formatBytes, removeMediaAsset, uploadCompressedMedia } from '../../lib/mediaStorage';
import { getPhotosByIds } from '../../lib/photoStore';
import {
  EmptyState,
  Field,
  Modal,
  StatusText,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '../ui';

export const INCIDENT_REPORT_CATEGORIES: {
  value: IncidentReportCategory;
  label: string;
}[] = [
  { value: 'incidente_stradale', label: 'Incidente stradale' },
  { value: 'danno_carrozzeria', label: 'Danno carrozzeria' },
  { value: 'problema_meccanico', label: 'Problema meccanico' },
  { value: 'spie_accese', label: 'Spie accese' },
  { value: 'pneumatici', label: 'Pneumatici' },
  { value: 'smarrimento_documenti', label: 'Smarrimento documenti' },
  { value: 'furto_tentato_furto', label: 'Furto / tentato furto' },
];

export const INCIDENT_REPORT_SEVERITY_META: Record<
  IncidentReportSeverity,
  { label: string; tone: 'ok' | 'warn' | 'danger' }
> = {
  bassa: { label: 'Bassa', tone: 'ok' },
  media: { label: 'Media', tone: 'warn' },
  alta: { label: 'Alta', tone: 'danger' },
  critica: { label: 'Critica (Blocco)', tone: 'danger' },
};

export const INCIDENT_REPORT_STATUS_META: Record<
  IncidentReportStatus,
  { label: string; tone: 'ok' | 'info' | 'warn' | 'danger' | 'neutral' }
> = {
  segnalata: { label: 'Segnalata', tone: 'danger' },
  in_verifica: { label: 'In verifica', tone: 'warn' },
  intervento: { label: 'Intervento', tone: 'info' },
  riparazione: { label: 'Riparazione', tone: 'warn' },
  chiusa: { label: 'Chiusa', tone: 'ok' },
};

const STATUS_SEQUENCE: IncidentReportStatus[] = [
  'segnalata',
  'in_verifica',
  'intervento',
  'riparazione',
  'chiusa',
];

export function shouldTriggerSafetyLock(
  categoria: IncidentReportCategory,
  gravita: IncidentReportSeverity,
  impattoSicurezza: boolean,
): boolean {
  return (
    impattoSicurezza ||
    gravita === 'critica' ||
    categoria === 'furto_tentato_furto' ||
    (categoria === 'incidente_stradale' && gravita === 'alta')
  );
}

function categoryLabel(cat: IncidentReportCategory): string {
  return INCIDENT_REPORT_CATEGORIES.find((c) => c.value === cat)?.label || cat;
}

function ReportMediaGrid({ refs }: { refs: MediaRef[] }) {
  const [localPhotos, setLocalPhotos] = useState<Map<string, PhotoRecord>>(new Map());

  useEffect(() => {
    const localIds = refs.filter((r) => r.localOnly && !r.downloadUrl).map((r) => r.id);
    if (!localIds.length) return;
    getPhotosByIds(localIds).then((loaded) => {
      setLocalPhotos(new Map(loaded.map((p) => [p.id, p])));
    });
  }, [refs]);

  if (!refs.length) {
    return <p className="text-xs text-[#667085]">Nessun allegato caricato.</p>;
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
      {refs.map((m) => {
        const src = m.downloadUrl || localPhotos.get(m.id)?.dataUrl;
        return (
          <div key={m.id} className="rounded-lg border border-[#e4e7ec] bg-white overflow-hidden">
            {src ? (
              <img
                src={src}
                alt={m.fileName}
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
            ) : (
              <div className="w-full aspect-[4/3] bg-[#f6f7f9] flex items-center justify-center text-[10px] text-[#667085] px-2 text-center">
                {m.localOnly ? 'Salvato localmente su altro dispositivo' : m.fileName}
              </div>
            )}
            <p className="px-2 py-1 text-[10px] text-[#5b6472] truncate">{m.fileName}</p>
          </div>
        );
      })}
    </div>
  );
}

export function NewIncidentReportModal({
  open,
  vehicles,
  drivers,
  bookings = [],
  operatingSites = [],
  ownerId,
  userEmail,
  defaultVehicleId,
  defaultDriverId,
  defaultBookingId,
  onClose,
  onSubmit,
  onOpenRules,
}: {
  open: boolean;
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings?: Booking[];
  operatingSites?: OperatingSite[];
  ownerId: string;
  userEmail?: string | null;
  defaultVehicleId?: string;
  defaultDriverId?: string;
  defaultBookingId?: string;
  onClose: () => void;
  onSubmit: (report: IncidentReportRecord) => Promise<void> | void;
  onOpenRules?: (vehicleId?: string) => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [dataOra, setDataOra] = useState(nowDateTimeLocal());
  const [categoria, setCategoria] = useState<IncidentReportCategory>('danno_carrozzeria');
  const [gravita, setGravita] = useState<IncidentReportSeverity>('media');
  const [impattoSicurezza, setImpattoSicurezza] = useState(false);
  const [indirizzo, setIndirizzo] = useState('');
  const [noteLuogo, setNoteLuogo] = useState('');
  const [lat, setLat] = useState<number | undefined>(undefined);
  const [lng, setLng] = useState<number | undefined>(undefined);
  const [gpsStatus, setGpsStatus] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [allegatiRefs, setAllegatiRefs] = useState<MediaRef[]>([]);
  const [uploading, setUploading] = useState(false);
  const [storageWarning, setStorageWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const firstVeh =
      (defaultVehicleId && vehicles.find((v) => v.id === defaultVehicleId)) ||
      vehicles.find((v) => v.stato !== 'dismesso') ||
      vehicles[0];
    setVehicleId(firstVeh?.id || '');
    setDriverId(defaultDriverId || '');
    setBookingId(defaultBookingId || '');
    setDataOra(nowDateTimeLocal());
    setCategoria('danno_carrozzeria');
    setGravita('media');
    setImpattoSicurezza(false);
    setIndirizzo('');
    setNoteLuogo('');
    setLat(undefined);
    setLng(undefined);
    setGpsStatus('');
    setDescrizione('');
    setAllegatiRefs([]);
    setUploading(false);
    setStorageWarning('');
    setSubmitting(false);
    setError('');
  }, [open, vehicles, defaultVehicleId, defaultDriverId, defaultBookingId]);

  const selectedVehicle = vehicles.find((v) => v.id === vehicleId);
  const selectedSite = selectedVehicle?.sedeId
    ? operatingSites.find((s) => s.id === selectedVehicle.sedeId)
    : operatingSites.find(
        (s) => s.nome.trim().toLowerCase() === (selectedVehicle?.sede || '').trim().toLowerCase(),
      );
  const willLock = shouldTriggerSafetyLock(categoria, gravita, impattoSicurezza);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !vehicleId) return;
    setError('');
    setUploading(true);
    try {
      const uploaded: MediaRef[] = [];
      let usedLocalFallback = false;
      for (const file of files.slice(0, Math.max(0, 8 - allegatiRefs.length))) {
        const res = await uploadCompressedMedia(file, {
          folder: 'incidents',
          ownerId: ownerId || vehicleId,
        });
        uploaded.push(res.mediaRef);
        if (res.warning) {
          usedLocalFallback = true;
          setStorageWarning(res.warning);
        }
      }
      setAllegatiRefs((prev) => [...prev, ...uploaded]);
      if (!usedLocalFallback) setStorageWarning('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore caricamento allegati.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRemoveMedia = async (ref: MediaRef) => {
    setAllegatiRefs((prev) => prev.filter((item) => item.id !== ref.id));
    await removeMediaAsset(ref);
  };

  const handleGeo = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocalizzazione non disponibile su questo browser.');
      return;
    }
    setGpsStatus('Rilevamento posizione...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setGpsStatus(`GPS acquisito (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`);
        if (!indirizzo.trim()) {
          setIndirizzo(`Coord. ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
        }
      },
      () => {
        setGpsStatus('Posizione non autorizzata: inserisci l’indirizzo manualmente.');
      },
      { timeout: 8000 },
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId) {
      setError('Seleziona il veicolo interessato.');
      return;
    }
    if (!descrizione.trim()) {
      setError('Inserisci una descrizione chiara dell’accaduto.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const author = (userEmail || 'operatore').trim().toLowerCase();
      const report: IncidentReportRecord = {
        id: createId('irr'),
        ownerId,
        ownerEmail: userEmail ? userEmail.trim().toLowerCase() : undefined,
        vehicleId,
        driverId: driverId || undefined,
        bookingId: bookingId || undefined,
        dataOra,
        categoria,
        gravita,
        impattoSicurezza,
        descrizione: descrizione.trim(),
        localizzazione: {
          indirizzo: indirizzo.trim() || 'Non specificato',
          lat,
          lng,
          note: noteLuogo.trim() || undefined,
        },
        stato: 'segnalata',
        allegatiRefs,
        workflowHistory: [
          {
            stato: 'segnalata',
            data: nowIso,
            autore: author,
            nota: willLock
              ? 'Segnalazione critica: attivato blocco di sicurezza immediato.'
              : 'Segnalazione aperta.',
          },
        ],
        safetyLockTriggered: willLock,
        createdAt: nowIso,
      };
      await onSubmit(report);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore invio segnalazione.');
    } finally {
      setSubmitting(false);
    }
  };

  const relatedBookings = bookings.filter(
    (b) => b.vehicleId === vehicleId && (b.stato === 'in_corso' || b.stato === 'prenotata'),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Segnalazione incidente, danno o anomalia"
      subtitle="Modulo strutturato con foto compresse e blocco di sicurezza automatico per eventi critici."
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between w-full gap-2">
          {onOpenRules && vehicleId ? (
            <button
              type="button"
              onClick={() => onOpenRules(vehicleId)}
              className={btnSecondaryClass}
            >
              <ShieldAlert className="w-4 h-4 text-[#b45309]" />
              Regole &amp; Sinistri {selectedSite?.paese ? `(${selectedSite.paese})` : ''}
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={btnSecondaryClass}>
              Annulla
            </button>
            <button
              type="submit"
              form="incident-report-form"
              disabled={submitting || uploading}
              className={
                willLock
                  ? 'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-lg transition-colors disabled:opacity-60'
                  : btnPrimaryClass
              }
            >
              {submitting
                ? 'Invio...'
                : willLock
                  ? 'Invia e blocca veicolo'
                  : 'Invia segnalazione'}
            </button>
          </div>
        </div>
      }
    >
      <form id="incident-report-form" onSubmit={handleFormSubmit} className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        {willLock ? (
          <div className="p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] flex items-start gap-2.5 text-sm text-[#991b1b]">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Blocco di sicurezza automatico attivo</p>
              <p className="text-xs mt-0.5">
                Il veicolo verrà subito bloccato per nuove prenotazioni e ritiri. Eventuali prenotazioni future confermate o in attesa saranno marcate <strong>in revisione</strong>; lo storico concluso resterà intatto.
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Veicolo" required>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className={inputClass}
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello}
                  {v.safetyLock?.active ? ' (BLOCCATO)' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data e ora evento" required>
            <input
              type="datetime-local"
              value={dataOra}
              onChange={(e) => setDataOra(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Categoria segnalazione" required>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as IncidentReportCategory)}
              className={inputClass}
            >
              {INCIDENT_REPORT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gravità" required>
            <select
              value={gravita}
              onChange={(e) => setGravita(e.target.value as IncidentReportSeverity)}
              className={inputClass}
            >
              <option value="bassa">Bassa (utilizzabile)</option>
              <option value="media">Media (verifica programmata)</option>
              <option value="alta">Alta (danno rilevante)</option>
              <option value="critica">Critica (fermo immediato)</option>
            </select>
          </Field>
          <Field label="Autista / segnalante">
            <select
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              className={inputClass}
            >
              <option value="">Non specificato</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome} {d.cognome}
                </option>
              ))}
            </select>
          </Field>
          {relatedBookings.length > 0 ? (
            <Field label="Prenotazione collegata">
              <select
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
                className={inputClass}
              >
                <option value="">Nessuna</option>
                {relatedBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.destinazione} ({b.dataInizio.slice(0, 10)})
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#e4e7ec] bg-[#fafbfc] cursor-pointer text-sm">
          <input
            type="checkbox"
            checked={impattoSicurezza}
            onChange={(e) => setImpattoSicurezza(e.target.checked)}
            className="w-4 h-4 mt-0.5 rounded border-[#d0d5dd] accent-[#b91c1c]"
          />
          <span>
            <strong className="text-[#0c1e35]">Compromette la sicurezza di marcia</strong>
            <span className="block text-xs text-[#5b6472]">
              Spunta se ci sono freni, sterzo, airbag, pneumatici danneggiati, fumo, perdite o spie rosse attive.
            </span>
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Luogo / indirizzo">
            <div className="flex gap-2">
              <input
                value={indirizzo}
                onChange={(e) => setIndirizzo(e.target.value)}
                placeholder="Via, città o autostrada (es. A4 km 182)"
                className={inputClass}
              />
              <button
                type="button"
                onClick={handleGeo}
                title="Usa posizione GPS"
                className={`${btnSecondaryClass} px-3 shrink-0`}
              >
                <MapPin className="w-4 h-4" />
              </button>
            </div>
            {gpsStatus ? <p className="text-[11px] text-[#5b6472] mt-1">{gpsStatus}</p> : null}
          </Field>
          <Field label="Note localizzazione">
            <input
              value={noteLuogo}
              onChange={(e) => setNoteLuogo(e.target.value)}
              placeholder="Parcheggio piano -1, CORSIA B..."
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Descrizione dettagliata" required>
          <textarea
            rows={3}
            value={descrizione}
            onChange={(e) => setDescrizione(e.target.value)}
            placeholder="Descrivi cosa è accaduto, eventuali terzi coinvolti, spie accese sul cruscotto..."
            className={inputClass}
          />
        </Field>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#344054]">
              Allegati fotografici (max 8, compressione automatica)
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              capture="environment"
              onChange={handleFiles}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading || allegatiRefs.length >= 8}
              onClick={() => fileRef.current?.click()}
              className={`${btnSecondaryClass} py-1.5 px-3 text-xs`}
            >
              <Camera className="w-3.5 h-3.5" />
              {uploading ? 'Caricamento...' : 'Aggiungi foto'}
            </button>
          </div>
          {storageWarning ? (
            <div className="p-2.5 rounded-lg bg-[#fffbeb] border border-[#fde68a] text-xs text-[#92400e]">
              {storageWarning}
            </div>
          ) : null}
          {allegatiRefs.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {allegatiRefs.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-[#e4e7ec] bg-[#fafbfc] p-2 text-[11px] flex flex-col justify-between gap-1"
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="font-medium text-[#0c1e35] truncate">{m.fileName}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMedia(m)}
                      className="text-[#b91c1c] hover:bg-[#fef2f2] rounded p-0.5 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-[10px] text-[#667085]">
                    {m.localOnly ? 'Locale (fallback)' : 'Cloud Storage'} · {formatBytes(m.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#667085]">Nessuna foto allegata. Le foto vengono archiviate senza appesantire Firestore.</p>
          )}
        </div>
      </form>
    </Modal>
  );
}

export function IncidentReportsView({
  reports,
  vehicles,
  drivers,
  bookings = [],
  operatingSites = [],
  canManage,
  isAdmin,
  ownerId,
  userEmail,
  onSaveReport,
  onOpenRules,
  onUnlockVehicle,
}: {
  reports: IncidentReportRecord[];
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings?: Booking[];
  operatingSites?: OperatingSite[];
  canManage: boolean;
  isAdmin: boolean;
  ownerId: string;
  userEmail?: string | null;
  onSaveReport: (report: IncidentReportRecord, isCreate: boolean) => Promise<void> | void;
  onOpenRules?: (vehicleId?: string) => void;
  onUnlockVehicle?: (vehicle: Vehicle, reason: string) => Promise<void> | void;
}) {
  const [statusFilter, setStatusFilter] = useState<'tutte' | IncidentReportStatus>('tutte');
  const [newOpen, setNewOpen] = useState(false);
  const [selected, setSelected] = useState<IncidentReportRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<IncidentReportStatus>('in_verifica');
  const [preventivo, setPreventivo] = useState('');
  const [noteResp, setNoteResp] = useState('');
  const [stepNota, setStepNota] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);

  const [unlockTarget, setUnlockTarget] = useState<Vehicle | null>(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const filtered = useMemo(
    () =>
      reports
        .filter((r) => (statusFilter === 'tutte' ? true : r.stato === statusFilter))
        .sort((a, b) => (b.dataOra || b.createdAt).localeCompare(a.dataOra || a.createdAt)),
    [reports, statusFilter],
  );

  const lockedCount = useMemo(
    () => vehicles.filter((v) => v.safetyLock?.active).length,
    [vehicles],
  );

  const openDetail = (r: IncidentReportRecord) => {
    setSelected(r);
    setNextStatus(r.stato);
    setPreventivo(r.preventivoCosto !== undefined ? String(r.preventivoCosto) : '');
    setNoteResp(r.noteResponsabile || '');
    setStepNota('');
  };

  const handleManagerUpdate = async () => {
    if (!selected) return;
    const isClosedLocked = selected.stato === 'chiusa' && !isAdmin;
    if (isClosedLocked) return;
    setSavingUpdate(true);
    try {
      const nowIso = new Date().toISOString();
      const author = (userEmail || 'responsabile').trim().toLowerCase();
      const changedStatus = nextStatus !== selected.stato;
      const nextHistory = [
        ...(selected.workflowHistory || []),
        {
          stato: nextStatus,
          data: nowIso,
          autore: author,
          nota:
            stepNota.trim() ||
            (changedStatus
              ? `Passaggio stato a ${INCIDENT_REPORT_STATUS_META[nextStatus].label}.`
              : 'Aggiornamento gestione pratica.'),
        },
      ];
      const updated: IncidentReportRecord = {
        ...selected,
        stato: nextStatus,
        preventivoCosto: preventivo.trim()
          ? Number(preventivo.replace(',', '.')) || 0
          : undefined,
        noteResponsabile: noteResp.trim() || undefined,
        workflowHistory: nextHistory,
        closedAt: nextStatus === 'chiusa' ? selected.closedAt || nowIso : selected.closedAt,
        closedBy: nextStatus === 'chiusa' ? selected.closedBy || author : selected.closedBy,
        updatedAt: nowIso,
      };
      await onSaveReport(updated, false);
      setSelected(updated);
      setStepNota('');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleConfirmUnlock = async () => {
    if (!unlockTarget || !onUnlockVehicle || !unlockReason.trim()) return;
    setUnlocking(true);
    try {
      await onUnlockVehicle(unlockTarget, unlockReason.trim());
      setUnlockTarget(null);
      setUnlockReason('');
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#5b6472]">
            Ciclo completo: segnalata → in verifica → intervento → riparazione → chiusa
            {lockedCount > 0 ? (
              <span className="ml-2 font-semibold text-[#b91c1c]">
                · {lockedCount} veicol{lockedCount === 1 ? 'o' : 'i'} in blocco sicurezza
              </span>
            ) : null}
          </p>
        </div>
        <button type="button" onClick={() => setNewOpen(true)} className={btnPrimaryClass}>
          <Plus className="w-4 h-4" />
          Nuova segnalazione strutturata
        </button>
      </div>

      <div className="inline-flex flex-wrap items-center p-1 bg-[#eceff3] rounded-lg gap-0.5">
        {(['tutte', ...STATUS_SEQUENCE] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            {st === 'tutte'
              ? `Tutte (${reports.length})`
              : `${INCIDENT_REPORT_STATUS_META[st].label} (${reports.filter((r) => r.stato === st).length})`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessuna segnalazione strutturata"
          description="Le segnalazioni con categorie avanzate, foto Cloud Storage e blocco di sicurezza automatico appariranno qui."
          actionLabel="Apri segnalazione"
          onAction={() => setNewOpen(true)}
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Data/Ora</th>
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Categoria e gravità</th>
                  <th className="py-3 px-4">Descrizione e luogo</th>
                  <th className="py-3 px-4">Autista</th>
                  <th className="py-3 px-4 text-right">Preventivo</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((r) => {
                  const v = vehicleMap.get(r.vehicleId);
                  const d = r.driverId ? driverMap.get(r.driverId) : undefined;
                  const sev = INCIDENT_REPORT_SEVERITY_META[r.gravita];
                  const st = INCIDENT_REPORT_STATUS_META[r.stato];
                  return (
                    <tr key={r.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#344054] whitespace-nowrap">
                        {formatDateTime(r.dataOra)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">
                          {v ? `${v.marca} ${v.modello}` : '—'}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <span className="plate-text text-xs text-[#667085]">{v?.targa}</span>
                          {v?.safetyLock?.active ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#b91c1c]">
                              <Lock className="w-3 h-3" />
                              Blocco
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-[#111827] font-medium">{categoryLabel(r.categoria)}</p>
                        <div className="flex items-center gap-2">
                          <StatusText label={sev.label} tone={sev.tone} />
                          {r.impattoSicurezza ? (
                            <span className="text-[11px] font-semibold text-[#b91c1c]">
                              · Sicurezza
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => openDetail(r)}
                          className="text-left group"
                        >
                          <p className="text-[#111827] group-hover:text-[#0b63e5] line-clamp-1">
                            {r.descrizione}
                          </p>
                          <p className="text-xs text-[#667085] truncate mt-0.5">
                            {r.localizzazione.indirizzo}
                            {r.allegatiRefs.length > 0 ? ` · ${r.allegatiRefs.length} foto` : ''}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-[#344054] whitespace-nowrap">
                        {d ? `${d.nome} ${d.cognome}` : r.ownerEmail || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {r.preventivoCosto !== undefined ? formatEuro(r.preventivoCosto) : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={st.label} tone={st.tone} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(r)}
                            title="Apri pratica"
                            className="p-1.5 text-[#5b6472] hover:text-[#0b63e5] hover:bg-[#eff4ff] rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {onOpenRules ? (
                            <button
                              type="button"
                              onClick={() => onOpenRules(r.vehicleId)}
                              title="Regole & Sinistri"
                              className="p-1.5 text-[#5b6472] hover:text-[#b45309] hover:bg-[#fffbeb] rounded-md"
                            >
                              <ShieldAlert className="w-4 h-4" />
                            </button>
                          ) : null}
                          {canManage && onUnlockVehicle && v?.safetyLock?.active ? (
                            <button
                              type="button"
                              onClick={() => {
                                setUnlockTarget(v);
                                setUnlockReason('');
                              }}
                              title="Sblocca veicolo"
                              className="p-1.5 text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                            >
                              <Unlock className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create structured report modal */}
      <NewIncidentReportModal
        open={newOpen}
        vehicles={vehicles}
        drivers={drivers}
        bookings={bookings}
        operatingSites={operatingSites}
        ownerId={ownerId}
        userEmail={userEmail}
        onClose={() => setNewOpen(false)}
        onSubmit={async (report) => {
          await onSaveReport(report, true);
        }}
        onOpenRules={onOpenRules}
      />

      {/* Detail + lifecycle modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={
          selected
            ? `${categoryLabel(selected.categoria)} · ${vehicleMap.get(selected.vehicleId)?.targa || ''}`
            : ''
        }
        subtitle={
          selected
            ? `${formatDateTime(selected.dataOra)} · ${selected.localizzazione.indirizzo}`
            : undefined
        }
        size="lg"
        footer={
          selected ? (
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              {onOpenRules ? (
                <button
                  type="button"
                  onClick={() => onOpenRules(selected.vehicleId)}
                  className={btnSecondaryClass}
                >
                  <ShieldAlert className="w-4 h-4 text-[#b45309]" />
                  Regole &amp; Sinistri
                </button>
              ) : (
                <span />
              )}
              <button type="button" onClick={() => setSelected(null)} className={btnSecondaryClass}>
                Chiudi
              </button>
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <StatusText
                label={INCIDENT_REPORT_STATUS_META[selected.stato].label}
                tone={INCIDENT_REPORT_STATUS_META[selected.stato].tone}
              />
              <span className="text-[#d0d5dd]">·</span>
              <StatusText
                label={`Gravità ${INCIDENT_REPORT_SEVERITY_META[selected.gravita].label}`}
                tone={INCIDENT_REPORT_SEVERITY_META[selected.gravita].tone}
              />
              {selected.safetyLockTriggered ? (
                <>
                  <span className="text-[#d0d5dd]">·</span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#b91c1c]">
                    <Lock className="w-3.5 h-3.5" />
                    Blocco sicurezza attivato
                  </span>
                </>
              ) : null}
            </div>

            {selected.stato === 'chiusa' && !isAdmin ? (
              <div className="p-3 rounded-lg bg-[#f0fdf4] border border-[#bbf7d0] text-xs text-[#166534] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Pratica chiusa e bloccata in sola lettura (solo un Admin può riaprirla).
              </div>
            ) : null}

            <div className="bg-[#fafbfc] p-3.5 rounded-xl border border-[#e4e7ec] space-y-2">
              <p className="text-[#111827] leading-relaxed">{selected.descrizione}</p>
              <p className="text-xs text-[#5b6472]">
                Localizzazione: {selected.localizzazione.indirizzo}
                {selected.localizzazione.lat !== undefined && selected.localizzazione.lng !== undefined
                  ? ` (${selected.localizzazione.lat}, ${selected.localizzazione.lng})`
                  : ''}
                {selected.localizzazione.note ? ` · ${selected.localizzazione.note}` : ''}
              </p>
            </div>

            {canManage && onUnlockVehicle && vehicleMap.get(selected.vehicleId)?.safetyLock?.active ? (
              <div className="p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#991b1b]">
                  <p className="font-semibold">Il veicolo è attualmente in blocco sicurezza</p>
                  <p className="mt-0.5">{vehicleMap.get(selected.vehicleId)?.safetyLock?.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const v = vehicleMap.get(selected.vehicleId);
                    if (v) {
                      setUnlockTarget(v);
                      setUnlockReason('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-lg"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Sblocca veicolo
                </button>
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5b6472]">Allegati</p>
              <ReportMediaGrid refs={selected.allegatiRefs} />
            </div>

            {canManage && (selected.stato !== 'chiusa' || isAdmin) ? (
              <div className="p-4 rounded-xl border border-[#e4e7ec] bg-[#fafbfc] space-y-3">
                <p className="text-xs font-semibold text-[#0c1e35]">Gestione stato e intervento</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Stato pratica">
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as IncidentReportStatus)}
                      className={inputClass}
                    >
                      {STATUS_SEQUENCE.map((st) => (
                        <option key={st} value={st}>
                          {INCIDENT_REPORT_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Preventivo / costo (€)">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={preventivo}
                      onChange={(e) => setPreventivo(e.target.value)}
                      placeholder="es. 450,00"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                  <Field label="Note responsabile" className="sm:col-span-2">
                    <textarea
                      rows={2}
                      value={noteResp}
                      onChange={(e) => setNoteResp(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Nota passaggio cronologia" className="sm:col-span-2">
                    <input
                      value={stepNota}
                      onChange={(e) => setStepNota(e.target.value)}
                      placeholder="es. Auto consegnata a carrozzeria Rossi"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingUpdate}
                    onClick={handleManagerUpdate}
                    className={btnPrimaryClass}
                  >
                    {savingUpdate ? 'Salvataggio...' : 'Aggiorna pratica'}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5b6472]">Cronologia lavorazione</p>
              <div className="divide-y divide-[#e4e7ec] border border-[#e4e7ec] rounded-xl bg-white">
                {(selected.workflowHistory || []).map((step, idx) => (
                  <div key={`${step.data}-${idx}`} className="p-3 text-xs flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0c1e35]">
                        {INCIDENT_REPORT_STATUS_META[step.stato]?.label || step.stato}
                      </span>
                      <span className="font-mono text-[#667085]">{formatDateTime(step.data)}</span>
                    </div>
                    <p className="text-[#475467]">{step.nota || '—'}</p>
                    <p className="text-[11px] text-[#667085]">{step.autore}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Tracked unlock modal (admin/gestione only) */}
      <Modal
        open={Boolean(unlockTarget)}
        onClose={() => setUnlockTarget(null)}
        title="Sblocca sicurezza veicolo"
        subtitle={
          unlockTarget
            ? `${unlockTarget.targa} · ${unlockTarget.marca} ${unlockTarget.modello}`
            : undefined
        }
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setUnlockTarget(null)} className={btnSecondaryClass}>
              Annulla
            </button>
            <button
              type="button"
              disabled={!unlockReason.trim() || unlocking}
              onClick={handleConfirmUnlock}
              className={btnPrimaryClass}
            >
              {unlocking ? 'Sblocco...' : 'Conferma sblocco'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[#475467]">
            Lo sblocco riabiliterà il veicolo alle prenotazioni. Inserisci una motivazione tracciata.
          </p>
          <Field label="Motivazione sblocco" required>
            <textarea
              rows={3}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              placeholder="es. Riparazione completata e collaudo officina superato"
              className={inputClass}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
