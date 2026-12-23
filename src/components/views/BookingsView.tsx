import React, { useMemo, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, FileText, Play, Plus, ScanLine, ShieldAlert } from 'lucide-react';
import {
  Booking,
  ChecklistItem,
  ChecklistOutcome,
  Driver,
  FuelLevel,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IncidentType,
  Vehicle,
} from '../../types/fleet';
import { FAULT_SHEET_PDF_URL } from '../../data/flitcoFleet';
import {
  createId,
  formatDateTime,
  formatEuro,
  formatKm,
  nowDateTimeLocal,
  todayISO,
} from '../../lib/format';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PhotoGallery,
  PhotoUploader,
  StatusText,
  VehicleThumb,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '../ui';

const FUEL_LEVELS: FuelLevel[] = ['Riserva', '1/4', '1/2', '3/4', 'Pieno'];
const INCIDENT_CATEGORIES: IncidentCategory[] = [
  'Meccanico',
  'Elettrico',
  'Carrozzeria',
  'Pneumatici',
  'Altro',
];
const QUICK_CHECKLIST_ITEMS = [
  'Gomme',
  'Spie e luci',
  'Pulizia',
  'Livelli',
  'Carrozzeria e documenti',
];

function ChecklistToggleGroup({
  values,
  onChange,
}: {
  values: Record<string, ChecklistOutcome>;
  onChange: (next: Record<string, ChecklistOutcome>) => void;
}) {
  return (
    <div className="divide-y divide-[#e4e7ec] border border-[#e4e7ec] rounded-xl bg-white overflow-hidden">
      {QUICK_CHECKLIST_ITEMS.map((label) => {
        const current = values[label] || 'ok';
        return (
          <div
            key={label}
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
          >
            <span className="text-sm font-medium text-[#0c1e35] min-w-0">{label}</span>
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onChange({ ...values, [label]: 'ok' })}
                className={`min-h-[44px] min-w-[56px] px-3 text-xs font-semibold rounded-lg border transition-colors ${
                  current === 'ok'
                    ? 'bg-[#15803d] border-[#15803d] text-white'
                    : 'bg-white border-[#d0d5dd] text-[#344054] hover:bg-[#f6f7f9]'
                }`}
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...values, [label]: 'ko' })}
                className={`min-h-[44px] min-w-[56px] px-3 text-xs font-semibold rounded-lg border transition-colors ${
                  current === 'ko'
                    ? 'bg-[#b91c1c] border-[#b91c1c] text-white'
                    : 'bg-white border-[#d0d5dd] text-[#344054] hover:bg-[#f6f7f9]'
                }`}
              >
                KO
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function BookingsView({
  vehicles,
  drivers,
  bookings,
  canEdit,
  onCreateBooking,
  onPickup,
  onReturn,
  onCancelBooking,
  onReportIncident,
  preselectedVehicleId,
  openNewTrigger,
  onConsumeTriggers,
  mobileMode = false,
  currentUserEmail,
  onOpenOcr,
  onOpenRules,
}: {
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  canEdit: boolean;
  onCreateBooking: (booking: Booking, newDriver?: Driver) => void;
  onPickup: (
    bookingId: string,
    payload: {
      dataRitiroEffettiva: string;
      kmRitiro: number;
      carburanteRitiro: FuelLevel;
      noteRitiro: string;
      checklistRitiro?: ChecklistItem[];
      fotoRitiroIds: string[];
    },
  ) => void;
  onReturn: (
    bookingId: string,
    payload: {
      dataConsegnaEffettiva: string;
      kmConsegna: number;
      carburanteConsegna: FuelLevel;
      noteConsegna: string;
      checklistConsegna?: ChecklistItem[];
      fotoConsegnaIds: string[];
      segnalazioneTesto?: string;
    },
    linkedIncident?: IncidentRecord,
  ) => void;
  onCancelBooking: (bookingId: string) => void;
  onReportIncident: (incident: IncidentRecord) => void;
  preselectedVehicleId?: string | null;
  openNewTrigger?: boolean;
  onConsumeTriggers?: () => void;
  mobileMode?: boolean;
  currentUserEmail?: string | null;
  onOpenOcr?: () => void;
  onOpenRules?: (vehicleId?: string) => void;
}) {
  const [filter, setFilter] = useState<'tutte' | 'prenotata' | 'in_corso'>('tutte');
  const [newOpen, setNewOpen] = useState(false);
  const [pickupTarget, setPickupTarget] = useState<Booking | null>(null);
  const [returnTarget, setReturnTarget] = useState<Booking | null>(null);
  const [reportTarget, setReportTarget] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [detailTarget, setDetailTarget] = useState<Booking | null>(null);

  React.useEffect(() => {
    if (canEdit && (openNewTrigger || preselectedVehicleId)) {
      setNewOpen(true);
      onConsumeTriggers?.();
    }
  }, [canEdit, openNewTrigger, preselectedVehicleId, onConsumeTriggers]);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const matchedDriver = useMemo(() => {
    const normalized = (currentUserEmail || '').trim().toLowerCase();
    if (!normalized) return undefined;
    return drivers.find((d) => d.email.trim().toLowerCase() === normalized);
  }, [drivers, currentUserEmail]);

  const activeBookings = useMemo(
    () =>
      bookings
        .filter((b) => {
          if (b.stato !== 'prenotata' && b.stato !== 'in_corso') return false;
          if (filter !== 'tutte' && b.stato !== filter) return false;
          return true;
        })
        .sort((a, b) => a.dataInizio.localeCompare(b.dataInizio)),
    [bookings, filter],
  );

  const countPrenotata = bookings.filter((b) => b.stato === 'prenotata').length;
  const countInCorso = bookings.filter((b) => b.stato === 'in_corso').length;

  return (
    <div className={mobileMode ? 'space-y-4 pb-24' : 'space-y-6'}>
      {mobileMode ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 p-1 bg-[#eceff3] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setFilter('tutte')}
              className={`py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filter === 'tutte' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Tutte ({countPrenotata + countInCorso})
            </button>
            <button
              type="button"
              onClick={() => setFilter('prenotata')}
              className={`py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filter === 'prenotata' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Ritiri ({countPrenotata})
            </button>
            <button
              type="button"
              onClick={() => setFilter('in_corso')}
              className={`py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filter === 'in_corso' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              In corso ({countInCorso})
            </button>
          </div>
          {onOpenOcr || onOpenRules ? (
            <div className="grid grid-cols-2 gap-2">
              {onOpenOcr && canEdit ? (
                <button
                  type="button"
                  onClick={onOpenOcr}
                  className={`${btnSecondaryClass} min-h-[42px] text-xs justify-center`}
                >
                  <ScanLine className="w-3.5 h-3.5 text-[#0b63e5]" />
                  Scansiona ricevuta
                </button>
              ) : null}
              {onOpenRules ? (
                <button
                  type="button"
                  onClick={() => onOpenRules()}
                  className={`${btnSecondaryClass} min-h-[42px] text-xs justify-center`}
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-[#b45309]" />
                  Regole &amp; Sinistri
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Prenotazioni</h2>
              <p className="text-sm text-[#5b6472] mt-1">
                Ciclo completo: prenotazione, ritiro con foto, segnalazioni in corso e consegna con calcolo km ACI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenRules ? (
                <button type="button" onClick={() => onOpenRules()} className={btnSecondaryClass}>
                  <ShieldAlert className="w-4 h-4 text-[#b45309]" />
                  Regole &amp; Sinistri
                </button>
              ) : null}
              {onOpenOcr && canEdit ? (
                <button type="button" onClick={onOpenOcr} className={btnSecondaryClass}>
                  <ScanLine className="w-4 h-4 text-[#0b63e5]" />
                  Scansiona ricevuta
                </button>
              ) : null}
              {canEdit ? (
                <button type="button" onClick={() => setNewOpen(true)} className={btnPrimaryClass}>
                  <Plus className="w-4 h-4" />
                  Nuova prenotazione
                </button>
              ) : null}
            </div>
          </div>

          {/* Filter segmented control */}
          <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('tutte')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === 'tutte' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472] hover:text-[#111827]'
              }`}
            >
              Tutte ({countPrenotata + countInCorso})
            </button>
            <button
              type="button"
              onClick={() => setFilter('prenotata')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === 'prenotata' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472] hover:text-[#111827]'
              }`}
            >
              Da ritirare ({countPrenotata})
            </button>
            <button
              type="button"
              onClick={() => setFilter('in_corso')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === 'in_corso' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472] hover:text-[#111827]'
              }`}
            >
              In corso ({countInCorso})
            </button>
          </div>
        </>
      )}

      {canEdit && matchedDriver ? (
        <div className="bg-white border border-[#e4e7ec] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-[#0c1e35]">
              Profilo autista collegato: {matchedDriver.nome} {matchedDriver.cognome}
            </span>
            <span className="text-[#667085] ml-2">
              Patente {matchedDriver.numeroPatente} ({matchedDriver.categoriaPatente || 'B'}) · {matchedDriver.cellulare} · {matchedDriver.reparto || '—'}
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#15803d] shrink-0">
            Compilazione automatica attiva
          </span>
        </div>
      ) : null}

      {activeBookings.length === 0 ? (
        <EmptyState
          title="Nessuna prenotazione attiva"
          description="Crea una nuova prenotazione scegliendo un veicolo disponibile e un autista (verrà salvato automaticamente nell’anagrafica autisti)."
          actionLabel={canEdit ? 'Crea prenotazione' : undefined}
          onAction={canEdit ? () => setNewOpen(true) : undefined}
        />
      ) : (
        <div className={mobileMode ? 'space-y-3' : 'space-y-4'}>
          {activeBookings.map((b) => {
            const v = vehicleMap.get(b.vehicleId);
            const d = driverMap.get(b.driverId);
            const inCorso = b.stato === 'in_corso';
            return (
              <article
                key={b.id}
                className={
                  mobileMode
                    ? 'bg-white border border-[#e4e7ec] rounded-2xl p-4 flex flex-col gap-3.5'
                    : 'bg-white border border-[#e4e7ec] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5'
                }
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <VehicleThumb
                    src={v?.immagineUrl}
                    alt={v ? `${v.marca} ${v.modello}` : 'Veicolo'}
                    plate={v?.targa}
                    className={mobileMode ? 'w-18 h-14 shrink-0' : 'w-24 h-18'}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <StatusText
                        label={inCorso ? 'In uso' : 'Prenotata'}
                        tone={inCorso ? 'warn' : 'info'}
                      />
                      <span className="text-[#d0d5dd]" aria-hidden="true">·</span>
                      <span className="plate-text text-xs font-semibold text-[#111827]">{v?.targa}</span>
                    </div>

                    <p className="text-sm font-semibold text-[#0c1e35] mt-0.5 truncate">
                      {v ? `${v.marca} ${v.modello}` : 'Veicolo'}
                    </p>

                    <p className="text-sm text-[#344054] mt-1">
                      <span className="font-medium text-[#111827]">
                        {d ? `${d.nome} ${d.cognome}` : 'Autista'}
                      </span>
                      {d && !mobileMode ? (
                        <span className="text-xs text-[#667085] ml-2">
                          Patente {d.numeroPatente} · {d.cellulare}
                        </span>
                      ) : null}
                    </p>

                    <p className="text-xs text-[#5b6472] mt-1 line-clamp-2">
                      {b.destinazione} — {b.motivo}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-[#667085] font-mono tabular-nums">
                      <span>Dal {formatDateTime(b.dataInizio)}</span>
                      <span>Al {formatDateTime(b.dataFine)}</span>
                      {inCorso && b.kmRitiro !== undefined ? (
                        <span className="text-[#344054]">
                          Ritiro: {formatKm(b.kmRitiro)} ({b.carburanteRitiro || '—'})
                        </span>
                      ) : null}
                      {b.fotoRitiroIds.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setDetailTarget(b)}
                          className="inline-flex items-center gap-1 text-[#1d4ed8] hover:underline font-sans"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          {b.fotoRitiroIds.length} foto ritiro
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {canEdit ? (
                  <div
                    className={
                      mobileMode
                        ? 'grid grid-cols-2 gap-2 pt-3 border-t border-[#e4e7ec]'
                        : 'flex flex-wrap items-center gap-2 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-[#e4e7ec]'
                    }
                  >
                    {!inCorso ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setPickupTarget(b)}
                          className={`${btnPrimaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                        >
                          <Play className="w-3.5 h-3.5" />
                          Registra ritiro
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelTarget(b)}
                          className={`${btnSecondaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                        >
                          Annulla
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setReportTarget(b)}
                          className={`${btnSecondaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-[#b45309]" />
                          Segnalazione
                        </button>
                        <button
                          type="button"
                          onClick={() => setReturnTarget(b)}
                          className={`${btnPrimaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Consegna
                        </button>
                      </>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {mobileMode && canEdit ? (
        <div className="fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-[#e4e7ec] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className={`${btnPrimaryClass} w-full min-h-[48px] text-sm font-semibold justify-center rounded-xl`}
          >
            <Plus className="w-4 h-4" />
            Nuova prenotazione
          </button>
        </div>
      ) : null}

      {/* New booking modal */}
      <NewBookingModal
        open={newOpen}
        vehicles={vehicles}
        drivers={drivers}
        preselectedVehicleId={preselectedVehicleId}
        currentUserEmail={currentUserEmail}
        matchedDriver={matchedDriver}
        onClose={() => setNewOpen(false)}
        onCreate={(booking, newDriver) => {
          onCreateBooking(booking, newDriver);
          setNewOpen(false);
        }}
      />

      {/* Pickup modal */}
      <PickupModal
        open={Boolean(pickupTarget)}
        booking={pickupTarget}
        vehicle={pickupTarget ? vehicleMap.get(pickupTarget.vehicleId) : undefined}
        onClose={() => setPickupTarget(null)}
        onConfirm={(payload) => {
          if (pickupTarget) {
            onPickup(pickupTarget.id, payload);
            setPickupTarget(null);
          }
        }}
      />

      {/* Return modal */}
      <ReturnModal
        open={Boolean(returnTarget)}
        booking={returnTarget}
        vehicle={returnTarget ? vehicleMap.get(returnTarget.vehicleId) : undefined}
        onClose={() => setReturnTarget(null)}
        onConfirm={(payload, linkedIncident) => {
          if (returnTarget) {
            onReturn(returnTarget.id, payload, linkedIncident);
            setReturnTarget(null);
          }
        }}
      />

      {/* Mid-trip report modal */}
      <QuickReportModal
        open={Boolean(reportTarget)}
        booking={reportTarget}
        vehicle={reportTarget ? vehicleMap.get(reportTarget.vehicleId) : undefined}
        onClose={() => setReportTarget(null)}
        onSubmit={(incident) => {
          onReportIncident(incident);
          setReportTarget(null);
        }}
      />

      {/* Photos detail modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title="Foto e note del ritiro"
        subtitle={
          detailTarget
            ? `${vehicleMap.get(detailTarget.vehicleId)?.targa || ''} · ${detailTarget.destinazione}`
            : undefined
        }
        size="lg"
      >
        {detailTarget ? (
          <div className="space-y-4">
            {detailTarget.checklistRitiro && detailTarget.checklistRitiro.length > 0 ? (
              <div className="p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec] space-y-2">
                <p className="text-xs font-semibold text-[#0c1e35]">Checklist pre-partenza</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {detailTarget.checklistRitiro.map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-2">
                      <span className="text-[#344054]">{item.label}</span>
                      <StatusText
                        label={item.esito === 'ko' ? 'KO' : item.esito === 'ok' ? 'OK' : 'N/D'}
                        tone={item.esito === 'ko' ? 'danger' : item.esito === 'ok' ? 'ok' : 'neutral'}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {detailTarget.noteRitiro ? (
              <p className="text-sm text-[#344054] bg-[#fafbfc] p-3 rounded-lg border border-[#e4e7ec]">
                {detailTarget.noteRitiro}
              </p>
            ) : null}
            <PhotoGallery photoIds={detailTarget.fotoRitiroIds} />
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Annulla prenotazione"
        description="La prenotazione verrà spostata nello storico con stato Annullata e il veicolo tornerà subito disponibile."
        confirmLabel="Annulla prenotazione"
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget) {
            onCancelBooking(cancelTarget.id);
            setCancelTarget(null);
          }
        }}
      />
    </div>
  );
}

function NewBookingModal({
  open,
  vehicles,
  drivers,
  preselectedVehicleId,
  currentUserEmail,
  matchedDriver,
  onClose,
  onCreate,
}: {
  open: boolean;
  vehicles: Vehicle[];
  drivers: Driver[];
  preselectedVehicleId?: string | null;
  currentUserEmail?: string | null;
  matchedDriver?: Driver;
  onClose: () => void;
  onCreate: (booking: Booking, newDriver?: Driver) => void;
}) {
  const availableVehicles = useMemo(
    () => vehicles.filter((v) => v.stato === 'disponibile'),
    [vehicles],
  );
  const workshopVehicles = useMemo(
    () => vehicles.filter((v) => v.stato === 'manutenzione'),
    [vehicles],
  );

  const [vehicleId, setVehicleId] = useState('');
  const [driverMode, setDriverMode] = useState<'esistente' | 'nuovo'>('esistente');
  const [driverId, setDriverId] = useState('');

  // Campi autista (precompilati automaticamente se l'account esiste in Autisti)
  const [nome, setNome] = useState('');
  const [cognome, setCognome] = useState('');
  const [numeroPatente, setNumeroPatente] = useState('');
  const [categoriaPatente, setCategoriaPatente] = useState('B');
  const [scadenzaPatente, setScadenzaPatente] = useState('');
  const [cellulare, setCellulare] = useState('');
  const [email, setEmail] = useState('');
  const [azienda, setAzienda] = useState('');

  const [dataInizio, setDataInizio] = useState(nowDateTimeLocal());
  const [dataFine, setDataFine] = useState(nowDateTimeLocal());
  const [destinazione, setDestinazione] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');

  const selectedDriver = useMemo(
    () => drivers.find((d) => d.id === driverId),
    [drivers, driverId],
  );

  React.useEffect(() => {
    if (!open) return;
    const defaultVeh =
      preselectedVehicleId && availableVehicles.some((v) => v.id === preselectedVehicleId)
        ? preselectedVehicleId
        : availableVehicles[0]?.id || '';
    setVehicleId(defaultVeh);
    if (matchedDriver) {
      setDriverMode('esistente');
      setDriverId(matchedDriver.id);
      setNome(matchedDriver.nome);
      setCognome(matchedDriver.cognome);
      setNumeroPatente(matchedDriver.numeroPatente);
      setCategoriaPatente(matchedDriver.categoriaPatente || 'B');
      setScadenzaPatente(matchedDriver.scadenzaPatente || '');
      setCellulare(matchedDriver.cellulare);
      setEmail(matchedDriver.email);
      setAzienda(matchedDriver.reparto || '');
    } else {
      setDriverMode(drivers.length > 0 ? 'esistente' : 'nuovo');
      setDriverId(drivers[0]?.id || '');
      setNome('');
      setCognome('');
      setNumeroPatente('');
      setCategoriaPatente('B');
      setScadenzaPatente('');
      setCellulare('');
      setEmail((currentUserEmail || '').trim().toLowerCase());
      setAzienda('');
    }
    const start = new Date();
    start.setHours(start.getHours() + 1, 0, 0, 0);
    const end = new Date(start.getTime() + 4 * 60 * 60 * 1000);
    const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setDataInizio(toLocal(start));
    setDataFine(toLocal(end));
    setDestinazione('');
    setMotivo('');
    setError('');
  }, [open, preselectedVehicleId, availableVehicles, drivers, matchedDriver, currentUserEmail]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId) {
      setError('Nessun veicolo disponibile selezionato.');
      return;
    }
    if (!destinazione.trim()) {
      setError('Inserisci la destinazione prevista.');
      return;
    }
    if (dataFine <= dataInizio) {
      setError('La data di rientro deve essere successiva a quella di partenza.');
      return;
    }

    let finalDriverId = driverId;
    let newDriver: Driver | undefined;

    if (driverMode === 'nuovo') {
      if (!nome.trim() || !cognome.trim() || !numeroPatente.trim() || !cellulare.trim() || !email.trim()) {
        setError('Per un nuovo autista compila nome, cognome, numero patente, cellulare ed email.');
        return;
      }
      newDriver = {
        id: createId('drv'),
        nome: nome.trim(),
        cognome: cognome.trim(),
        numeroPatente: numeroPatente.trim().toUpperCase(),
        categoriaPatente: categoriaPatente.trim() || 'B',
        scadenzaPatente: scadenzaPatente || '',
        cellulare: cellulare.trim(),
        email: email.trim().toLowerCase(),
        reparto: azienda.trim() || 'Aziendale',
        createdAt: todayISO(),
      };
      finalDriverId = newDriver.id;
    } else if (!finalDriverId) {
      setError('Seleziona un autista oppure registrane uno nuovo.');
      return;
    }

    onCreate(
      {
        id: createId('bkg'),
        vehicleId,
        driverId: finalDriverId,
        dataInizio,
        dataFine,
        destinazione: destinazione.trim(),
        motivo: motivo.trim() || 'Trasferta aziendale',
        stato: 'prenotata',
        fotoRitiroIds: [],
        fotoConsegnaIds: [],
        createdAt: new Date().toISOString(),
      },
      newDriver,
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuova prenotazione veicolo"
      subtitle="I nuovi autisti inseriti qui vengono salvati automaticamente nella sezione Autisti."
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button
            type="submit"
            form="new-booking-form"
            disabled={availableVehicles.length === 0}
            className={btnPrimaryClass}
          >
            Conferma prenotazione
          </button>
        </>
      }
    >
      <form id="new-booking-form" onSubmit={handleSubmit} className="space-y-5">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <Field label="Veicolo disponibile" required>
          {availableVehicles.length === 0 ? (
            <p className="text-sm text-[#b91c1c]">
              Al momento non ci sono veicoli con stato Disponibile.
            </p>
          ) : (
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputClass}>
              {availableVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello} ({v.alimentazione}, {v.sede})
                </option>
              ))}
            </select>
          )}
          {workshopVehicles.length > 0 ? (
            <p className="text-[11px] text-[#b45309] mt-1.5">
              Non prenotabili (in officina / fermo macchina):{' '}
              {workshopVehicles.map((v) => `${v.targa} (${v.marca} ${v.modello})`).join(', ')}.
            </p>
          ) : null}
        </Field>

        <div className="space-y-3 pt-2 border-t border-[#e4e7ec]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#344054]">Autista assegnato</span>
            <div className="inline-flex items-center p-0.5 bg-[#eceff3] rounded-lg">
              <button
                type="button"
                onClick={() => setDriverMode('esistente')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  driverMode === 'esistente' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                Già registrato
              </button>
              <button
                type="button"
                onClick={() => setDriverMode('nuovo')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  driverMode === 'nuovo' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                Nuovo autista
              </button>
            </div>
          </div>

          {driverMode === 'esistente' ? (
            <div className="space-y-3">
              <Field label="Seleziona autista" required>
                <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={inputClass}>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome} {d.cognome} — Patente {d.numeroPatente} ({d.email})
                      {matchedDriver && d.id === matchedDriver.id ? ' · Tuo profilo' : ''}
                    </option>
                  ))}
                </select>
              </Field>
              {selectedDriver ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 bg-[#fafbfc] p-3.5 rounded-xl border border-[#e4e7ec] text-xs">
                  <div>
                    <span className="text-[#667085]">Nome</span>
                    <p className="font-medium text-[#0c1e35]">{selectedDriver.nome}</p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Cognome</span>
                    <p className="font-medium text-[#0c1e35]">{selectedDriver.cognome}</p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Numero patente</span>
                    <p className="font-mono font-medium text-[#0c1e35]">{selectedDriver.numeroPatente}</p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Categoria patente</span>
                    <p className="font-medium text-[#0c1e35]">{selectedDriver.categoriaPatente || 'B'}</p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Cellulare</span>
                    <p className="font-mono font-medium text-[#0c1e35]">{selectedDriver.cellulare}</p>
                  </div>
                  <div>
                    <span className="text-[#667085]">Email</span>
                    <p className="font-mono font-medium text-[#0c1e35] truncate">{selectedDriver.email}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[#667085]">Azienda</span>
                    <p className="font-medium text-[#0c1e35]">{selectedDriver.reparto || '—'}</p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#fafbfc] p-4 rounded-xl border border-[#e4e7ec]">
              <Field label="Nome" required>
                <input value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} />
              </Field>
              <Field label="Cognome" required>
                <input value={cognome} onChange={(e) => setCognome(e.target.value)} className={inputClass} />
              </Field>
              <Field label="Numero patente" required>
                <input
                  value={numeroPatente}
                  onChange={(e) => setNumeroPatente(e.target.value.toUpperCase())}
                  placeholder="es. U1A492817X"
                  className={`${inputClass} plate-text`}
                />
              </Field>
              <Field label="Scadenza patente">
                <input
                  type="date"
                  value={scadenzaPatente}
                  onChange={(e) => setScadenzaPatente(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Cellulare" required>
                <input
                  type="tel"
                  value={cellulare}
                  onChange={(e) => setCellulare(e.target.value)}
                  placeholder="+39 340 000 0000"
                  className={inputClass}
                />
              </Field>
              <Field label="Email" required>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome.cognome@azienda.it"
                  className={inputClass}
                />
              </Field>
              <Field label="Categoria patente">
                <input
                  value={categoriaPatente}
                  onChange={(e) => setCategoriaPatente(e.target.value)}
                  placeholder="B"
                  className={inputClass}
                />
              </Field>
              <Field label="Azienda">
                <input
                  value={azienda}
                  onChange={(e) => setAzienda(e.target.value)}
                  placeholder="es. Indaco Servizi"
                  className={inputClass}
                />
              </Field>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#e4e7ec]">
          <Field label="Ritiro previsto" required>
            <input
              type="datetime-local"
              value={dataInizio}
              onChange={(e) => setDataInizio(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Consegna prevista" required>
            <input
              type="datetime-local"
              value={dataFine}
              onChange={(e) => setDataFine(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>

        <Field label="Destinazione" required>
          <input
            value={destinazione}
            onChange={(e) => setDestinazione(e.target.value)}
            placeholder="es. Brescia — Sede cliente"
            className={inputClass}
          />
        </Field>
        <Field label="Motivo utilizzo">
          <input
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="es. Sopralluogo tecnico / riunione"
            className={inputClass}
          />
        </Field>
      </form>
    </Modal>
  );
}

function PickupModal({
  open,
  booking,
  vehicle,
  onClose,
  onConfirm,
}: {
  open: boolean;
  booking: Booking | null;
  vehicle?: Vehicle;
  onClose: () => void;
  onConfirm: (payload: {
    dataRitiroEffettiva: string;
    kmRitiro: number;
    carburanteRitiro: FuelLevel;
    noteRitiro: string;
    checklistRitiro?: ChecklistItem[];
    fotoRitiroIds: string[];
  }) => void;
}) {
  const [dataRitiro, setDataRitiro] = useState(nowDateTimeLocal());
  const [kmRitiro, setKmRitiro] = useState('0');
  const [carburante, setCarburante] = useState<FuelLevel>('Pieno');
  const [note, setNote] = useState('');
  const [fotoIds, setFotoIds] = useState<string[]>([]);
  const [checkValues, setCheckValues] = useState<Record<string, ChecklistOutcome>>({});

  React.useEffect(() => {
    if (!open || !booking) return;
    setDataRitiro(nowDateTimeLocal());
    setKmRitiro(String(vehicle?.kmAttuali ?? 0));
    setCarburante('Pieno');
    setNote('');
    setFotoIds([]);
    const init: Record<string, ChecklistOutcome> = {};
    for (const label of QUICK_CHECKLIST_ITEMS) init[label] = 'ok';
    setCheckValues(init);
  }, [open, booking, vehicle]);

  if (!booking) return null;

  const koItems = QUICK_CHECKLIST_ITEMS.filter((label) => checkValues[label] === 'ko');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registra ritiro veicolo"
      subtitle={vehicle ? `${vehicle.targa} · ${vehicle.marca} ${vehicle.modello}` : undefined}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button
            type="button"
            onClick={() => {
              const checklistRitiro: ChecklistItem[] = QUICK_CHECKLIST_ITEMS.map((label) => ({
                label,
                esito: checkValues[label] || 'ok',
              }));
              const okCount = checklistRitiro.filter((c) => c.esito === 'ok').length;
              const koList = checklistRitiro
                .filter((c) => c.esito === 'ko')
                .map((c) => c.label);
              const summary =
                koList.length > 0
                  ? `Checklist ritiro: ${okCount}/${QUICK_CHECKLIST_ITEMS.length} OK · KO: ${koList.join(', ')}.`
                  : `Checklist ritiro: ${okCount}/${QUICK_CHECKLIST_ITEMS.length} OK.`;
              const combinedNotes = [summary, note.trim()].filter(Boolean).join(' ');
              onConfirm({
                dataRitiroEffettiva: dataRitiro,
                kmRitiro: Number(kmRitiro) || 0,
                carburanteRitiro: carburante,
                noteRitiro: combinedNotes,
                checklistRitiro,
                fotoRitiroIds: fotoIds,
              });
            }}
            className={btnPrimaryClass}
          >
            Conferma ritiro
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Data e ora ritiro" required>
            <input
              type="datetime-local"
              value={dataRitiro}
              onChange={(e) => setDataRitiro(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Km al ritiro" required>
            <input
              type="number"
              min={0}
              value={kmRitiro}
              onChange={(e) => setKmRitiro(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Livello carburante / batteria">
            <select
              value={carburante}
              onChange={(e) => setCarburante(e.target.value as FuelLevel)}
              className={inputClass}
            >
              {FUEL_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0c1e35]">
              Checklist rapida pre-partenza (5 spunte)
            </p>
            {vehicle?.schedaPdfUrl ? (
              <a
                href={vehicle.schedaPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0b63e5] hover:underline"
              >
                <FileText className="w-3 h-3" />
                Modulo PDF {vehicle.targa}
              </a>
            ) : null}
          </div>
          <ChecklistToggleGroup values={checkValues} onChange={setCheckValues} />
          {koItems.length > 0 ? (
            <p className="text-xs text-[#b91c1c] font-medium">
              Anomalie segnalate alla partenza: {koItems.join(', ')}. Allega una foto qui sotto per documentarle.
            </p>
          ) : null}
        </div>

        <Field label="Condizioni e note di partenza">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Eventuali graffi preesistenti, pulizia interni, accessori presenti..."
            className={inputClass}
          />
        </Field>

        <PhotoUploader
          label="Foto al ritiro (carrozzeria e cruscotto)"
          photoIds={fotoIds}
          onChange={setFotoIds}
        />
      </div>
    </Modal>
  );
}

function ReturnModal({
  open,
  booking,
  vehicle,
  onClose,
  onConfirm,
}: {
  open: boolean;
  booking: Booking | null;
  vehicle?: Vehicle;
  onClose: () => void;
  onConfirm: (
    payload: {
      dataConsegnaEffettiva: string;
      kmConsegna: number;
      carburanteConsegna: FuelLevel;
      noteConsegna: string;
      checklistConsegna?: ChecklistItem[];
      fotoConsegnaIds: string[];
      segnalazioneTesto?: string;
    },
    linkedIncident?: IncidentRecord,
  ) => void;
}) {
  const [dataConsegna, setDataConsegna] = useState(nowDateTimeLocal());
  const [kmConsegna, setKmConsegna] = useState('0');
  const [carburante, setCarburante] = useState<FuelLevel>('3/4');
  const [note, setNote] = useState('');
  const [fotoIds, setFotoIds] = useState<string[]>([]);
  const [checkValues, setCheckValues] = useState<Record<string, ChecklistOutcome>>({});
  const [hasIssue, setHasIssue] = useState(false);
  const [issueType, setIssueType] = useState<IncidentType>('segnalazione');
  const [issueCategory, setIssueCategory] = useState<IncidentCategory>('Meccanico');
  const [issueSeverity, setIssueSeverity] = useState<IncidentSeverity>('bassa');
  const [issueText, setIssueText] = useState('');
  const [issueLocation, setIssueLocation] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!open || !booking) return;
    setDataConsegna(nowDateTimeLocal());
    setKmConsegna(String(booking.kmRitiro ?? vehicle?.kmAttuali ?? 0));
    setCarburante('3/4');
    setNote('');
    setFotoIds([]);
    const init: Record<string, ChecklistOutcome> = {};
    for (const label of QUICK_CHECKLIST_ITEMS) init[label] = 'ok';
    setCheckValues(init);
    setHasIssue(false);
    setIssueType('segnalazione');
    setIssueCategory('Meccanico');
    setIssueSeverity('bassa');
    setIssueText('');
    setIssueLocation('');
    setError('');
  }, [open, booking, vehicle]);

  if (!booking) return null;

  const kmStart = booking.kmRitiro ?? vehicle?.kmAttuali ?? 0;
  const kmEnd = Number(kmConsegna) || 0;
  const kmDriven = Math.max(0, kmEnd - kmStart);
  const aciCost = vehicle ? kmDriven * (vehicle.costoKmAci || 0) : 0;
  const koItems = QUICK_CHECKLIST_ITEMS.filter((label) => checkValues[label] === 'ko');

  const handleReturnChecklistChange = (next: Record<string, ChecklistOutcome>) => {
    setCheckValues(next);
    const anyKo = QUICK_CHECKLIST_ITEMS.some((label) => next[label] === 'ko');
    if (anyKo && !hasIssue) {
      setHasIssue(true);
    }
  };

  const handleSubmit = () => {
    if (kmEnd < kmStart) {
      setError(`I km alla consegna non possono essere inferiori ai km al ritiro (${formatKm(kmStart)}).`);
      return;
    }
    if (hasIssue && !issueText.trim()) {
      setError('Descrivi brevemente la segnalazione o il danno riscontrato.');
      return;
    }

    const checklistConsegna: ChecklistItem[] = QUICK_CHECKLIST_ITEMS.map((label) => ({
      label,
      esito: checkValues[label] || 'ok',
    }));

    const linkedIncident: IncidentRecord | undefined = hasIssue
      ? {
          id: createId('inc'),
          vehicleId: booking.vehicleId,
          driverId: booking.driverId,
          bookingId: booking.id,
          data: dataConsegna.slice(0, 10),
          tipo: issueType,
          categoriaProblema: issueCategory,
          gravita: issueSeverity,
          luogo: issueLocation.trim() || booking.destinazione,
          descrizione: issueText.trim(),
          fotoIds,
          stato: 'aperta',
        }
      : undefined;

    onConfirm(
      {
        dataConsegnaEffettiva: dataConsegna,
        kmConsegna: kmEnd,
        carburanteConsegna: carburante,
        noteConsegna: note.trim(),
        checklistConsegna,
        fotoConsegnaIds: fotoIds,
        segnalazioneTesto: hasIssue ? issueText.trim() : undefined,
      },
      linkedIncident,
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registra consegna veicolo"
      subtitle={vehicle ? `${vehicle.targa} · ${vehicle.marca} ${vehicle.modello}` : undefined}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="button" onClick={handleSubmit} className={btnPrimaryClass}>
            Completa consegna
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Data e ora consegna" required>
            <input
              type="datetime-local"
              value={dataConsegna}
              onChange={(e) => setDataConsegna(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label={`Km alla consegna (ritiro ${kmStart.toLocaleString('it-IT')})`} required>
            <input
              type="number"
              min={kmStart}
              value={kmConsegna}
              onChange={(e) => setKmConsegna(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Livello carburante / batteria">
            <select
              value={carburante}
              onChange={(e) => setCarburante(e.target.value as FuelLevel)}
              className={inputClass}
            >
              {FUEL_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 rounded-lg bg-[#fafbfc] border border-[#e4e7ec] text-sm">
          <div>
            <span className="text-xs text-[#5b6472]">Percorrenza viaggio</span>
            <p className="font-mono tabular-nums font-bold text-[#111827]">{formatKm(kmDriven)}</p>
          </div>
          <div className="text-right">
            <span className="text-xs text-[#5b6472]">Stima costo chilometrico ACI</span>
            <p className="font-mono tabular-nums font-bold text-[#1d4ed8]">{formatEuro(aciCost)}</p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#0c1e35]">
            Checklist rapida riconsegna (5 spunte)
          </p>
          <ChecklistToggleGroup values={checkValues} onChange={handleReturnChecklistChange} />
          {koItems.length > 0 ? (
            <p className="text-xs text-[#b91c1c] font-medium">
              Hai segnato KO su: {koItems.join(', ')}. Descrivi il problema nella segnalazione qui sotto e allega una foto.
            </p>
          ) : null}
        </div>

        <Field label="Note alla consegna">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Stato pulizia, posteggio/colonnina, eventuali comunicazioni per l'ufficio..."
            className={inputClass}
          />
        </Field>

        <PhotoUploader
          label="Foto alla riconsegna"
          photoIds={fotoIds}
          onChange={setFotoIds}
        />

        <div className="pt-3 border-t border-[#e4e7ec] space-y-3">
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#111827] cursor-pointer">
            <input
              type="checkbox"
              checked={hasIssue}
              onChange={(e) => setHasIssue(e.target.checked)}
              className="w-4 h-4 rounded border-[#d0d5dd] accent-[#1d4ed8]"
            />
            Apri una segnalazione o un incidente collegato alla riconsegna
          </label>

          {hasIssue ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-[#fafbfc] border border-[#e4e7ec]">
              <Field label="Tipo segnalazione">
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value as IncidentType)}
                  className={inputClass}
                >
                  <option value="segnalazione">Segnalazione varia</option>
                  <option value="guasto">Guasto / anomalia</option>
                  <option value="danno">Danno carrozzeria / interni</option>
                  <option value="incidente">Incidente stradale</option>
                </select>
              </Field>
              <Field label="Gravità">
                <select
                  value={issueSeverity}
                  onChange={(e) => setIssueSeverity(e.target.value as IncidentSeverity)}
                  className={inputClass}
                >
                  <option value="bassa">Bassa</option>
                  <option value="media">Media</option>
                  <option value="alta">Alta (fermo veicolo)</option>
                </select>
              </Field>
              <Field label="Categoria problema">
                <select
                  value={issueCategory}
                  onChange={(e) => setIssueCategory(e.target.value as IncidentCategory)}
                  className={inputClass}
                >
                  {INCIDENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Luogo evento">
                <input
                  value={issueLocation}
                  onChange={(e) => setIssueLocation(e.target.value)}
                  placeholder="es. Parcheggio sede / Autostrada A4"
                  className={inputClass}
                />
              </Field>
              <div className="sm:col-span-2">
                <a
                  href={FAULT_SHEET_PDF_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0b63e5] hover:underline"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Apri modulo cartaceo segnalazione difetti (PDF)
                </a>
              </div>
              <Field label="Descrizione" required className="sm:col-span-2">
                <textarea
                  rows={2}
                  value={issueText}
                  onChange={(e) => setIssueText(e.target.value)}
                  placeholder="Descrivi il problema riscontrato. Le foto caricate sopra saranno allegate alla pratica."
                  className={inputClass}
                />
              </Field>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function QuickReportModal({
  open,
  booking,
  vehicle,
  onClose,
  onSubmit,
}: {
  open: boolean;
  booking: Booking | null;
  vehicle?: Vehicle;
  onClose: () => void;
  onSubmit: (incident: IncidentRecord) => void;
}) {
  const [tipo, setTipo] = useState<IncidentType>('segnalazione');
  const [categoriaProblema, setCategoriaProblema] = useState<IncidentCategory>('Meccanico');
  const [gravita, setGravita] = useState<IncidentSeverity>('bassa');
  const [luogo, setLuogo] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [fotoIds, setFotoIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!open || !booking) return;
    setTipo('segnalazione');
    setCategoriaProblema('Meccanico');
    setGravita('bassa');
    setLuogo(booking.destinazione);
    setDescrizione('');
    setFotoIds([]);
    setError('');
  }, [open, booking]);

  if (!booking) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invia segnalazione durante l'utilizzo"
      subtitle={vehicle ? `${vehicle.targa} · ${vehicle.marca} ${vehicle.modello}` : undefined}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button
            type="button"
            onClick={() => {
              if (!descrizione.trim()) {
                setError('Inserisci una descrizione della segnalazione.');
                return;
              }
              onSubmit({
                id: createId('inc'),
                vehicleId: booking.vehicleId,
                driverId: booking.driverId,
                bookingId: booking.id,
                data: todayISO(),
                tipo,
                categoriaProblema,
                gravita,
                luogo: luogo.trim() || booking.destinazione,
                descrizione: descrizione.trim(),
                fotoIds,
                stato: 'aperta',
              });
            }}
            className={btnPrimaryClass}
          >
            Salva segnalazione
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Tipo">
            <select value={tipo} onChange={(e) => setTipo(e.target.value as IncidentType)} className={inputClass}>
              <option value="segnalazione">Segnalazione varia</option>
              <option value="guasto">Guasto / spia accesa</option>
              <option value="danno">Danno</option>
              <option value="incidente">Incidente</option>
            </select>
          </Field>
          <Field label="Gravità">
            <select
              value={gravita}
              onChange={(e) => setGravita(e.target.value as IncidentSeverity)}
              className={inputClass}
            >
              <option value="bassa">Bassa</option>
              <option value="media">Media</option>
              <option value="alta">Alta (fermo veicolo)</option>
            </select>
          </Field>
          <Field label="Categoria problema">
            <select
              value={categoriaProblema}
              onChange={(e) => setCategoriaProblema(e.target.value as IncidentCategory)}
              className={inputClass}
            >
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Luogo">
            <input value={luogo} onChange={(e) => setLuogo(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <div>
          <a
            href={FAULT_SHEET_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0b63e5] hover:underline"
          >
            <FileText className="w-3.5 h-3.5" />
            Apri modulo cartaceo segnalazione difetti (PDF)
          </a>
        </div>
        <Field label="Descrizione" required>
          <textarea
            rows={3}
            value={descrizione}
            onChange={(e) => setDescrizione(e.target.value)}
            placeholder="Descrivi l'anomalia, il danno o l'incidente riscontrato..."
            className={inputClass}
          />
        </Field>
        <PhotoUploader label="Foto segnalazione" photoIds={fotoIds} onChange={setFotoIds} />
      </div>
    </Modal>
  );
}
