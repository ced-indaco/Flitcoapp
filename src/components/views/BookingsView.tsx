import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  List,
  Lock,
  Play,
  Plus,
  ScanLine,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Booking,
  BookingPolicy,
  BookingWaitlistEntry,
  ChecklistItem,
  ChecklistOutcome,
  Driver,
  FuelLevel,
  FuelType,
  HandoverPhase,
  HandoverRecord,
  IncidentCategory,
  IncidentRecord,
  IncidentReportRecord,
  IncidentSeverity,
  IncidentType,
  OperatingSite,
  Vehicle,
  VehicleCategory,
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
  ACTIVE_BOOKING_STATUSES,
  DEFAULT_BOOKING_POLICY,
  RecurrenceFrequency,
  generateRecurringSlots,
  isVehicleAvailableForSlot,
  rankVehiclesForSmartMatch,
  shouldRequireApproval,
  toLocalDateTimeString,
} from '../../lib/smartBooking';
import { BookingCalendarView } from '../BookingCalendarView';
import { HandoverModal } from '../HandoverModal';
import { UsageSheetModal } from '../UsageSheetModal';
import { NewIncidentReportModal } from './IncidentReportsView';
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
const ALL_CATEGORIES: VehicleCategory[] = ['City Car', 'Berlina', 'Station Wagon', 'SUV', 'Furgone'];
const ALL_FUELS: FuelType[] = ['Benzina', 'Diesel', 'Ibrida', 'Plug-in Hybrid', 'Elettrica', 'GPL', 'Metano'];

function bookingStatusMeta(stato: Booking['stato']): {
  label: string;
  tone: 'ok' | 'info' | 'warn' | 'danger' | 'neutral';
} {
  switch (stato) {
    case 'in_corso':
      return { label: 'In uso', tone: 'warn' };
    case 'in_attesa_approvazione':
      return { label: 'In attesa approvazione', tone: 'warn' };
    case 'in_revisione':
      return { label: 'In revisione (sicurezza)', tone: 'danger' };
    case 'prenotata':
      return { label: 'Prenotata', tone: 'info' };
    case 'completata':
      return { label: 'Completata', tone: 'ok' };
    case 'annullata':
      return { label: 'Annullata', tone: 'neutral' };
  }
}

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
  operatingSites = [],
  handovers = [],
  waitlist = [],
  bookingPolicy = DEFAULT_BOOKING_POLICY,
  canEdit,
  isManagerOrAdmin = false,
  currentUserId = '',
  currentUserEmail,
  onCreateBooking,
  onCreateBookingsBatch,
  onPickup,
  onReturn,
  onHandoverComplete,
  onCancelBooking,
  onApproveBooking,
  onRejectBooking,
  onJoinWaitlist,
  onPromoteWaitlist,
  onDeleteWaitlist,
  onSavePolicy,
  onReportIncident,
  onSubmitIncidentReport,
  preselectedVehicleId,
  openNewTrigger,
  onConsumeTriggers,
  mobileMode = false,
  onOpenOcr,
  onOpenRules,
}: {
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  operatingSites?: OperatingSite[];
  handovers?: HandoverRecord[];
  waitlist?: BookingWaitlistEntry[];
  bookingPolicy?: BookingPolicy;
  canEdit: boolean;
  isManagerOrAdmin?: boolean;
  currentUserId?: string;
  currentUserEmail?: string | null;
  onCreateBooking: (booking: Booking, newDriver?: Driver) => void;
  onCreateBookingsBatch?: (bookings: Booking[], newDriver?: Driver) => Promise<void>;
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
  onHandoverComplete?: (params: {
    handover: HandoverRecord;
    fuelLevelLegacy: FuelLevel;
    linkedIncident?: IncidentRecord;
    requestFuelLogPrompt?: { litri?: number; importo?: number };
    requestMaintenancePrompt?: boolean;
  }) => Promise<void>;
  onCancelBooking: (bookingId: string) => void;
  onApproveBooking?: (booking: Booking) => Promise<void> | void;
  onRejectBooking?: (booking: Booking) => Promise<void> | void;
  onJoinWaitlist?: (entry: Omit<BookingWaitlistEntry, 'id' | 'createdAt' | 'stato'>) => Promise<void> | void;
  onPromoteWaitlist?: (entry: BookingWaitlistEntry) => Promise<void> | void;
  onDeleteWaitlist?: (id: string) => Promise<void> | void;
  onSavePolicy?: (policy: BookingPolicy) => Promise<void> | void;
  onReportIncident: (incident: IncidentRecord) => void;
  onSubmitIncidentReport?: (report: IncidentReportRecord) => Promise<void> | void;
  preselectedVehicleId?: string | null;
  openNewTrigger?: boolean;
  onConsumeTriggers?: () => void;
  mobileMode?: boolean;
  onOpenOcr?: () => void;
  onOpenRules?: (vehicleId?: string) => void;
}) {
  const [viewTab, setViewTab] = useState<'elenco' | 'calendario' | 'attesa'>('elenco');
  const [filter, setFilter] = useState<'tutte' | 'prenotata' | 'in_corso' | 'revisione'>('tutte');
  const [newOpen, setNewOpen] = useState(false);
  const [slotPrefill, setSlotPrefill] = useState<{
    vehicleId?: string;
    start?: string;
    end?: string;
    destinazione?: string;
    motivo?: string;
    waitlistConvertId?: string;
  } | null>(null);
  const [pickupTarget, setPickupTarget] = useState<Booking | null>(null);
  const [returnTarget, setReturnTarget] = useState<Booking | null>(null);
  const [handoverTarget, setHandoverTarget] = useState<{ booking: Booking; fase: HandoverPhase } | null>(null);
  const [sheetTarget, setSheetTarget] = useState<Booking | null>(null);
  const [reportTarget, setReportTarget] = useState<Booking | null>(null);
  const [structuredReportOpen, setStructuredReportOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [detailTarget, setDetailTarget] = useState<Booking | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);

  React.useEffect(() => {
    if (canEdit && (openNewTrigger || preselectedVehicleId)) {
      setSlotPrefill(preselectedVehicleId ? { vehicleId: preselectedVehicleId } : null);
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
          if (!ACTIVE_BOOKING_STATUSES.has(b.stato)) return false;
          if (filter === 'prenotata' && b.stato !== 'prenotata') return false;
          if (filter === 'in_corso' && b.stato !== 'in_corso') return false;
          if (
            filter === 'revisione' &&
            b.stato !== 'in_revisione' &&
            b.stato !== 'in_attesa_approvazione'
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => a.dataInizio.localeCompare(b.dataInizio)),
    [bookings, filter],
  );

  const countAllActive = bookings.filter((b) => ACTIVE_BOOKING_STATUSES.has(b.stato)).length;
  const countPrenotata = bookings.filter((b) => b.stato === 'prenotata').length;
  const countInCorso = bookings.filter((b) => b.stato === 'in_corso').length;
  const countRevisione = bookings.filter(
    (b) => b.stato === 'in_revisione' || b.stato === 'in_attesa_approvazione',
  ).length;
  const activeWaitlistCount = waitlist.filter(
    (w) => w.stato === 'in_attesa' || w.stato === 'promossa',
  ).length;

  const openStartHandover = (booking: Booking, fase: HandoverPhase) => {
    if (onHandoverComplete && currentUserId) {
      setHandoverTarget({ booking, fase });
    } else if (fase === 'ritiro') {
      setPickupTarget(booking);
    } else {
      setReturnTarget(booking);
    }
  };

  return (
    <div className={mobileMode ? 'space-y-4 pb-24' : 'space-y-6'}>
      {mobileMode ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 p-1 bg-[#eceff3] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setViewTab('elenco')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewTab === 'elenco' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Elenco ({countAllActive})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('calendario')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewTab === 'calendario' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Calendario
            </button>
            <button
              type="button"
              onClick={() => setViewTab('attesa')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                viewTab === 'attesa' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Attesa ({activeWaitlistCount})
            </button>
          </div>
          {viewTab === 'elenco' ? (
            <div className="grid grid-cols-3 p-1 bg-[#eceff3] rounded-xl gap-1">
              <button
                type="button"
                onClick={() => setFilter('tutte')}
                className={`py-2 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  filter === 'tutte' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                Tutte ({countAllActive})
              </button>
              <button
                type="button"
                onClick={() => setFilter('prenotata')}
                className={`py-2 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  filter === 'prenotata' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                Ritiri ({countPrenotata})
              </button>
              <button
                type="button"
                onClick={() => setFilter('in_corso')}
                className={`py-2 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  filter === 'in_corso' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                In corso ({countInCorso})
              </button>
            </div>
          ) : null}
          {onOpenOcr || onOpenRules || onSubmitIncidentReport ? (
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
              {onSubmitIncidentReport && canEdit ? (
                <button
                  type="button"
                  onClick={() => setStructuredReportOpen(true)}
                  className={`${btnSecondaryClass} min-h-[42px] text-xs justify-center`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[#b91c1c]" />
                  Segnala guasto
                </button>
              ) : null}
              {onOpenRules ? (
                <button
                  type="button"
                  onClick={() => onOpenRules()}
                  className={`${btnSecondaryClass} min-h-[42px] text-xs justify-center col-span-2`}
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
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Prenotazioni</h2>
              <p className="text-sm text-[#5b6472] mt-1">
                Prenotazione intelligente, calendario live, check-in/check-out digitale immutabile e lista d’attesa.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isManagerOrAdmin && onSavePolicy ? (
                <button type="button" onClick={() => setPolicyOpen(true)} className={btnSecondaryClass}>
                  <Settings2 className="w-4 h-4" />
                  Workflow
                </button>
              ) : null}
              {onSubmitIncidentReport && canEdit ? (
                <button
                  type="button"
                  onClick={() => setStructuredReportOpen(true)}
                  className={btnSecondaryClass}
                >
                  <AlertTriangle className="w-4 h-4 text-[#b91c1c]" />
                  Segnala guasto
                </button>
              ) : null}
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
                <button
                  type="button"
                  onClick={() => {
                    setSlotPrefill(null);
                    setNewOpen(true);
                  }}
                  className={btnPrimaryClass}
                >
                  <Plus className="w-4 h-4" />
                  Nuova prenotazione
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
              <button
                type="button"
                onClick={() => setViewTab('elenco')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewTab === 'elenco' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Elenco ({countAllActive})
              </button>
              <button
                type="button"
                onClick={() => setViewTab('calendario')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewTab === 'calendario' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Calendario
              </button>
              <button
                type="button"
                onClick={() => setViewTab('attesa')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewTab === 'attesa' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Lista d’attesa ({activeWaitlistCount})
              </button>
            </div>

            {viewTab === 'elenco' ? (
              <div className="inline-flex flex-wrap items-center p-1 bg-[#eceff3] rounded-lg">
                <button
                  type="button"
                  onClick={() => setFilter('tutte')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === 'tutte' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                  }`}
                >
                  Tutte ({countAllActive})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('prenotata')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === 'prenotata' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                  }`}
                >
                  Da ritirare ({countPrenotata})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('in_corso')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === 'in_corso' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
                  }`}
                >
                  In corso ({countInCorso})
                </button>
                {countRevisione > 0 ? (
                  <button
                    type="button"
                    onClick={() => setFilter('revisione')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      filter === 'revisione'
                        ? 'bg-white text-[#b91c1c] shadow-sm'
                        : 'text-[#b91c1c]'
                    }`}
                  >
                    Da approvare / revisione ({countRevisione})
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      )}

      {canEdit && matchedDriver && viewTab === 'elenco' ? (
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

      {viewTab === 'calendario' ? (
        <BookingCalendarView
          vehicles={vehicles}
          drivers={drivers}
          bookings={bookings}
          canEdit={canEdit}
          onSelectSlotForBooking={(vehicleId, start, end) => {
            setSlotPrefill({ vehicleId, start, end });
            setNewOpen(true);
          }}
        />
      ) : viewTab === 'attesa' ? (
        <div className="space-y-3">
          {waitlist.length === 0 ? (
            <EmptyState
              title="Lista d’attesa vuota"
              description="Quando uno slot non è disponibile durante una prenotazione, puoi inserirti in lista d’attesa e ricevere una notifica automatica se si libera."
            />
          ) : (
            <div className="space-y-3">
              {[...waitlist]
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .map((w) => {
                  const v = vehicleMap.get(w.vehicleId);
                  const tone =
                    w.stato === 'promossa'
                      ? 'ok'
                      : w.stato === 'in_attesa'
                        ? 'warn'
                        : 'neutral';
                  const lbl =
                    w.stato === 'promossa'
                      ? 'Promossa (Slot libero)'
                      : w.stato === 'in_attesa'
                        ? 'In attesa'
                        : w.stato === 'convertita'
                          ? 'Convertita'
                          : 'Annullata';
                  return (
                    <article
                      key={w.id}
                      className="bg-white border border-[#e4e7ec] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusText label={lbl} tone={tone} />
                          <span className="plate-text text-xs font-semibold text-[#0c1e35]">
                            {v?.targa || 'Veicolo'}
                          </span>
                          <span className="text-xs text-[#5b6472]">
                            {v ? `${v.marca} ${v.modello}` : ''}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-[#0c1e35]">
                          {w.requesterName} · <span className="font-mono text-xs text-[#667085]">{w.requesterEmail}</span>
                        </p>
                        <p className="text-xs text-[#5b6472]">
                          {formatDateTime(w.dataInizio)} → {formatDateTime(w.dataFine)} · {w.destinazione}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canEdit && (w.stato === 'promossa' || (isManagerOrAdmin && w.stato === 'in_attesa')) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSlotPrefill({
                                vehicleId: w.vehicleId,
                                start: w.dataInizio,
                                end: w.dataFine,
                                destinazione: w.destinazione,
                                motivo: w.motivo,
                                waitlistConvertId: w.id,
                              });
                              setNewOpen(true);
                            }}
                            className={`${btnPrimaryClass} py-1.5 px-3 text-xs`}
                          >
                            Converti in prenotazione
                          </button>
                        ) : null}
                        {isManagerOrAdmin && w.stato === 'in_attesa' && onPromoteWaitlist ? (
                          <button
                            type="button"
                            onClick={() => onPromoteWaitlist(w)}
                            className={`${btnSecondaryClass} py-1.5 px-3 text-xs`}
                          >
                            Promuovi
                          </button>
                        ) : null}
                        {(isManagerOrAdmin || w.ownerId === currentUserId) && onDeleteWaitlist ? (
                          <button
                            type="button"
                            onClick={() => onDeleteWaitlist(w.id)}
                            title="Rimuovi dalla lista d'attesa"
                            className="p-2 text-[#b91c1c] hover:bg-[#fef2f2] rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
            </div>
          )}
        </div>
      ) : activeBookings.length === 0 ? (
        <EmptyState
          title="Nessuna prenotazione attiva"
          description="Crea una nuova prenotazione classica o usa «Trova auto per me» per abbinare il mezzo migliore."
          actionLabel={canEdit ? 'Crea prenotazione' : undefined}
          onAction={canEdit ? () => setNewOpen(true) : undefined}
        />
      ) : (
        <div className={mobileMode ? 'space-y-3' : 'space-y-4'}>
          {activeBookings.map((b) => {
            const v = vehicleMap.get(b.vehicleId);
            const d = driverMap.get(b.driverId);
            const inCorso = b.stato === 'in_corso';
            const inAttesa = b.stato === 'in_attesa_approvazione';
            const inRevisione = b.stato === 'in_revisione';
            const statusMeta = bookingStatusMeta(b.stato);
            const isLocked = Boolean(v?.safetyLock?.active);
            const hasHandovers = handovers.some((h) => h.bookingId === b.id);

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
                      <StatusText label={statusMeta.label} tone={statusMeta.tone} />
                      <span className="text-[#d0d5dd]" aria-hidden="true">·</span>
                      <span className="plate-text text-xs font-semibold text-[#111827]">{v?.targa}</span>
                      {isLocked ? (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#b91c1c]">
                          <Lock className="w-3 h-3" />
                          Blocco sicurezza
                        </span>
                      ) : null}
                      {b.ricorrenzaId ? (
                        <span className="text-[11px] font-medium text-[#667085]">· Ricorrente</span>
                      ) : null}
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
                      {b.perContoDi ? (
                        <span className="text-xs text-[#667085] ml-2">
                          (per conto di {b.perContoDi})
                        </span>
                      ) : null}
                    </p>

                    <p className="text-xs text-[#5b6472] mt-1 line-clamp-2">
                      {b.destinazione} — {b.motivo}
                    </p>

                    {inRevisione && b.motivoConflitto ? (
                      <div className="mt-2 p-2.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
                        <strong>Conflitto sicurezza:</strong> {b.motivoConflitto}. Il responsabile può annullare o riassegnare la prenotazione.
                      </div>
                    ) : null}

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
                      {hasHandovers ? (
                        <button
                          type="button"
                          onClick={() => setSheetTarget(b)}
                          className="inline-flex items-center gap-1 text-[#15803d] hover:underline font-sans font-medium"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          Scheda digitale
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
                    {inAttesa ? (
                      <>
                        {isManagerOrAdmin && onApproveBooking ? (
                          <button
                            type="button"
                            onClick={() => onApproveBooking(b)}
                            className={`${btnPrimaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Approva
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            isManagerOrAdmin && onRejectBooking
                              ? onRejectBooking(b)
                              : setCancelTarget(b)
                          }
                          className={`${btnSecondaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                        >
                          <XCircle className="w-4 h-4 text-[#b91c1c]" />
                          {isManagerOrAdmin ? 'Rifiuta' : 'Annulla'}
                        </button>
                      </>
                    ) : inRevisione ? (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(b)}
                        className={`${btnSecondaryClass} ${mobileMode ? 'col-span-2 min-h-[44px] w-full justify-center' : ''}`}
                      >
                        Annulla prenotazione
                      </button>
                    ) : !inCorso ? (
                      <>
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => openStartHandover(b, 'ritiro')}
                          title={isLocked ? 'Veicolo bloccato per sicurezza' : 'Registra ritiro digitale'}
                          className={`${btnPrimaryClass} disabled:opacity-50 ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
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
                          onClick={() =>
                            onSubmitIncidentReport
                              ? setStructuredReportOpen(true)
                              : setReportTarget(b)
                          }
                          className={`${btnSecondaryClass} ${mobileMode ? 'min-h-[44px] w-full justify-center' : ''}`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-[#b45309]" />
                          Segnalazione
                        </button>
                        <button
                          type="button"
                          onClick={() => openStartHandover(b, 'consegna')}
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
            onClick={() => {
              setSlotPrefill(null);
              setNewOpen(true);
            }}
            className={`${btnPrimaryClass} w-full min-h-[48px] text-sm font-semibold justify-center rounded-xl`}
          >
            <Plus className="w-4 h-4" />
            Nuova prenotazione
          </button>
        </div>
      ) : null}

      {/* New Smart Booking Modal */}
      <NewBookingModal
        open={newOpen}
        vehicles={vehicles}
        drivers={drivers}
        bookings={bookings}
        operatingSites={operatingSites}
        bookingPolicy={bookingPolicy}
        isManagerOrAdmin={isManagerOrAdmin}
        prefill={slotPrefill}
        currentUserId={currentUserId}
        currentUserEmail={currentUserEmail}
        matchedDriver={matchedDriver}
        onClose={() => {
          setNewOpen(false);
          setSlotPrefill(null);
        }}
        onCreate={async (createdList, newDriver, waitlistConvertId) => {
          if (onCreateBookingsBatch) {
            await onCreateBookingsBatch(createdList, newDriver);
          } else {
            onCreateBooking(createdList[0], newDriver);
          }
          if (waitlistConvertId && onDeleteWaitlist) {
            // Best-effort mark converted is handled in App if desired, fallback quiet
          }
          setNewOpen(false);
          setSlotPrefill(null);
        }}
        onJoinWaitlist={onJoinWaitlist}
      />

      {/* Digital Check-in / Check-out Wizard */}
      {onHandoverComplete && currentUserId ? (
        <HandoverModal
          open={Boolean(handoverTarget)}
          fase={handoverTarget?.fase || 'ritiro'}
          booking={handoverTarget?.booking || null}
          vehicle={handoverTarget ? vehicleMap.get(handoverTarget.booking.vehicleId) : undefined}
          driver={handoverTarget ? driverMap.get(handoverTarget.booking.driverId) : undefined}
          ownerId={currentUserId}
          onClose={() => setHandoverTarget(null)}
          onComplete={async (params) => {
            await onHandoverComplete(params);
            setHandoverTarget(null);
          }}
        />
      ) : null}

      {/* Immutable Usage Sheet viewer */}
      <UsageSheetModal
        open={Boolean(sheetTarget)}
        booking={sheetTarget}
        vehicle={sheetTarget ? vehicleMap.get(sheetTarget.vehicleId) : undefined}
        driver={sheetTarget ? driverMap.get(sheetTarget.driverId) : undefined}
        handovers={handovers}
        onClose={() => setSheetTarget(null)}
      />

      {/* Structured Incident Report Modal (accessible from smartphone/bookings too) */}
      {onSubmitIncidentReport ? (
        <NewIncidentReportModal
          open={structuredReportOpen}
          vehicles={vehicles}
          drivers={drivers}
          bookings={bookings}
          operatingSites={operatingSites}
          ownerId={currentUserId}
          userEmail={currentUserEmail}
          defaultDriverId={matchedDriver?.id}
          onClose={() => setStructuredReportOpen(false)}
          onSubmit={onSubmitIncidentReport}
          onOpenRules={onOpenRules}
        />
      ) : null}

      {/* Legacy fallback Pickup modal */}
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

      {/* Legacy fallback Return modal */}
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

      {/* Booking Policy Config Modal */}
      {onSavePolicy ? (
        <BookingPolicyModal
          open={policyOpen}
          policy={bookingPolicy}
          onClose={() => setPolicyOpen(false)}
          onSave={async (next) => {
            await onSavePolicy(next);
            setPolicyOpen(false);
          }}
        />
      ) : null}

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
        description="La prenotazione verrà spostata nello storico con stato Annullata, gli slot verranno liberati e l'eventuale prima richiesta compatibile in lista d'attesa sarà promossa."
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
  bookings,
  operatingSites,
  bookingPolicy,
  isManagerOrAdmin,
  prefill,
  currentUserId,
  currentUserEmail,
  matchedDriver,
  onClose,
  onCreate,
  onJoinWaitlist,
}: {
  open: boolean;
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  operatingSites: OperatingSite[];
  bookingPolicy: BookingPolicy;
  isManagerOrAdmin: boolean;
  prefill?: {
    vehicleId?: string;
    start?: string;
    end?: string;
    destinazione?: string;
    motivo?: string;
    waitlistConvertId?: string;
  } | null;
  currentUserId: string;
  currentUserEmail?: string | null;
  matchedDriver?: Driver;
  onClose: () => void;
  onCreate: (
    bookings: Booking[],
    newDriver?: Driver,
    waitlistConvertId?: string,
  ) => Promise<void> | void;
  onJoinWaitlist?: (entry: Omit<BookingWaitlistEntry, 'id' | 'createdAt' | 'stato'>) => Promise<void> | void;
}) {
  const [bookingMode, setBookingMode] = useState<'classica' | 'smart'>('classica');
  const [vehicleId, setVehicleId] = useState('');
  const [driverMode, setDriverMode] = useState<'esistente' | 'nuovo'>('esistente');
  const [driverId, setDriverId] = useState('');

  // Campi autista
  const [nome, setNome] = useState('');
  const [cognome, setCognome] = useState('');
  const [numeroPatente, setNumeroPatente] = useState('');
  const [categoriaPatente, setCategoriaPatente] = useState('B');
  const [scadenzaPatente, setScadenzaPatente] = useState('');
  const [cellulare, setCellulare] = useState('');
  const [email, setEmail] = useState('');
  const [azienda, setAzienda] = useState('');

  // Slot & ricorrenza
  const [dataInizio, setDataInizio] = useState(nowDateTimeLocal());
  const [dataFine, setDataFine] = useState(nowDateTimeLocal());
  const [ricorrenza, setRicorrenza] = useState<RecurrenceFrequency>('nessuna');
  const [occorrenze, setOccorrenze] = useState(2);
  const [destinazione, setDestinazione] = useState('');
  const [motivo, setMotivo] = useState('');
  const [perContoDi, setPerContoDi] = useState('');

  // Filtri Smart Match
  const [passengers, setPassengers] = useState(2);
  const [cargoNeed, setCargoNeed] = useState<'nessuno' | 'bagagli' | 'attrezzature' | 'carico_ingombrante'>('bagagli');
  const [usageType, setUsageType] = useState<'urbano' | 'extraurbano' | 'lunga_distanza' | 'trasporto_merci'>('extraurbano');
  const [preferredSiteId, setPreferredSiteId] = useState('');
  const [preferredCategory, setPreferredCategory] = useState<VehicleCategory | 'tutte'>('tutte');
  const [preferredFuel, setPreferredFuel] = useState<FuelType | 'tutte'>('tutte');

  const [submitting, setSubmitting] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedDriver = useMemo(() => drivers.find((d) => d.id === driverId), [drivers, driverId]);
  const selectedVehicle = useMemo(() => vehicles.find((v) => v.id === vehicleId), [vehicles, vehicleId]);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.stato !== 'dismesso'),
    [vehicles],
  );

  React.useEffect(() => {
    if (!open) return;
    const start = new Date();
    start.setHours(start.getHours() + 1, 0, 0, 0);
    const end = new Date(start.getTime() + 4 * 60 * 60 * 1000);
    setDataInizio(prefill?.start || toLocalDateTimeString(start));
    setDataFine(prefill?.end || toLocalDateTimeString(end));
    setRicorrenza('nessuna');
    setOccorrenze(2);
    setDestinazione(prefill?.destinazione || '');
    setMotivo(prefill?.motivo || '');
    setPerContoDi('');
    setBookingMode('classica');

    const defaultVeh =
      (prefill?.vehicleId && activeVehicles.some((v) => v.id === prefill.vehicleId)
        ? prefill.vehicleId
        : activeVehicles.find((v) => v.stato === 'disponibile' && !v.safetyLock?.active)?.id) ||
      activeVehicles[0]?.id ||
      '';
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
    setError('');
    setSubmitting(false);
    setWaitlistBusy(false);
  }, [open, prefill, activeVehicles, drivers, matchedDriver, currentUserEmail]);

  const smartResults = useMemo(() => {
    if (bookingMode !== 'smart') return [];
    return rankVehiclesForSmartMatch(vehicles, bookings, operatingSites, {
      start: dataInizio,
      end: dataFine,
      passengers,
      cargoNeed,
      usageType,
      preferredSiteId: preferredSiteId || undefined,
      preferredCategory,
      preferredFuel,
    });
  }, [
    bookingMode,
    vehicles,
    bookings,
    operatingSites,
    dataInizio,
    dataFine,
    passengers,
    cargoNeed,
    usageType,
    preferredSiteId,
    preferredCategory,
    preferredFuel,
  ]);

  const plannedSlots = useMemo(
    () => generateRecurringSlots(dataInizio, dataFine, ricorrenza, occorrenze),
    [dataInizio, dataFine, ricorrenza, occorrenze],
  );

  const slotConflictInfo = useMemo(() => {
    if (!selectedVehicle || dataFine <= dataInizio) return null;
    for (const s of plannedSlots) {
      const check = isVehicleAvailableForSlot(selectedVehicle, s.start, s.end, bookings);
      if (!check.available) {
        return { slot: s, reason: check.reason || 'Slot occupato' };
      }
    }
    return null;
  }, [selectedVehicle, plannedSlots, bookings, dataInizio, dataFine]);

  const approvalCheck = useMemo(() => {
    if (!selectedVehicle) return { requiresApproval: false };
    return shouldRequireApproval(
      selectedVehicle,
      dataInizio,
      dataFine,
      bookingPolicy,
      isManagerOrAdmin,
    );
  }, [selectedVehicle, dataInizio, dataFine, bookingPolicy, isManagerOrAdmin]);

  const handleWaitlistClick = async () => {
    if (!onJoinWaitlist || !vehicleId) return;
    setError('');
    setWaitlistBusy(true);
    try {
      await onJoinWaitlist({
        ownerId: currentUserId,
        requesterEmail: (selectedDriver?.email || currentUserEmail || '').trim().toLowerCase(),
        requesterName: selectedDriver
          ? `${selectedDriver.nome} ${selectedDriver.cognome}`
          : currentUserEmail || 'Utente',
        vehicleId,
        driverId: selectedDriver?.id,
        dataInizio,
        dataFine,
        destinazione: destinazione.trim() || 'Destinazione',
        motivo: motivo.trim() || 'Richiesta da lista d’attesa',
        passeggeri: passengers,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore inserimento lista d’attesa.');
    } finally {
      setWaitlistBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId || !selectedVehicle) {
      setError('Nessun veicolo selezionato.');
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

    const ricorrenzaId = plannedSlots.length > 1 ? createId('rec') : undefined;
    const statusToSet: Booking['stato'] = approvalCheck.requiresApproval
      ? 'in_attesa_approvazione'
      : 'prenotata';
    const nowIso = new Date().toISOString();

    const list: Booking[] = plannedSlots.map((slot) => ({
      id: createId('bkg'),
      ownerId: currentUserId,
      vehicleId,
      driverId: finalDriverId,
      dataInizio: slot.start,
      dataFine: slot.end,
      destinazione: destinazione.trim(),
      motivo: motivo.trim() || 'Trasferta aziendale',
      stato: statusToSet,
      fotoRitiroIds: [],
      fotoConsegnaIds: [],
      ricorrenzaId,
      creataDaEmail: currentUserEmail?.toLowerCase(),
      perContoDi: isManagerOrAdmin && perContoDi.trim() ? perContoDi.trim() : undefined,
      motivoApprovazione: approvalCheck.reason,
      passeggeri: passengers,
      createdAt: nowIso,
    }));

    setError('');
    setSubmitting(true);
    try {
      await onCreate(list, newDriver, prefill?.waitlistConvertId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore creazione prenotazione.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuova prenotazione veicolo"
      subtitle="Scegli un mezzo dalla lista classica oppure usa «Trova auto per me» per trovare la soluzione migliore."
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          {slotConflictInfo && onJoinWaitlist && !selectedVehicle?.safetyLock?.active ? (
            <button
              type="button"
              disabled={waitlistBusy}
              onClick={handleWaitlistClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#b45309] hover:bg-[#92400e] rounded-lg"
            >
              <Clock className="w-4 h-4" />
              {waitlistBusy ? 'Invio...' : 'Entra in lista d’attesa'}
            </button>
          ) : (
            <button
              type="submit"
              form="new-booking-form"
              disabled={submitting || !vehicleId || Boolean(slotConflictInfo)}
              className={btnPrimaryClass}
            >
              {submitting
                ? 'Salvataggio...'
                : approvalCheck.requiresApproval
                  ? 'Invia richiesta approvazione'
                  : plannedSlots.length > 1
                    ? `Conferma ${plannedSlots.length} prenotazioni`
                    : 'Conferma prenotazione'}
            </button>
          )}
        </>
      }
    >
      <form id="new-booking-form" onSubmit={handleSubmit} className="space-y-5">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        {/* Mode toggle */}
        <div className="grid grid-cols-2 p-1 bg-[#eceff3] rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setBookingMode('classica')}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
              bookingMode === 'classica' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            Prenotazione classica
          </button>
          <button
            type="button"
            onClick={() => setBookingMode('smart')}
            className={`py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors ${
              bookingMode === 'smart' ? 'bg-white text-[#0b63e5] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Trova auto per me
          </button>
        </div>

        {/* Date/time & recurrence */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          <Field label="Ricorrenza">
            <select
              value={ricorrenza}
              onChange={(e) => setRicorrenza(e.target.value as RecurrenceFrequency)}
              className={inputClass}
            >
              <option value="nessuna">Singola (non ricorrente)</option>
              <option value="giornaliera">Giornaliera</option>
              <option value="settimanale">Settimanale</option>
              <option value="bisettimanale">Bisettimanale</option>
            </select>
          </Field>
          {ricorrenza !== 'nessuna' ? (
            <Field label="Numero occorrenze (max 12)">
              <input
                type="number"
                min={2}
                max={12}
                value={occorrenze}
                onChange={(e) => setOccorrenze(Math.max(2, Math.min(12, Number(e.target.value) || 2)))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
          ) : null}
        </div>

        {bookingMode === 'smart' ? (
          <div className="space-y-4 p-4 rounded-xl bg-[#fafbfc] border border-[#e4e7ec]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Passeggeri">
                <input
                  type="number"
                  min={1}
                  max={9}
                  value={passengers}
                  onChange={(e) => setPassengers(Math.max(1, Math.min(9, Number(e.target.value) || 1)))}
                  className={inputClass}
                />
              </Field>
              <Field label="Esigenza carico">
                <select
                  value={cargoNeed}
                  onChange={(e) =>
                    setCargoNeed(
                      e.target.value as 'nessuno' | 'bagagli' | 'attrezzature' | 'carico_ingombrante',
                    )
                  }
                  className={inputClass}
                >
                  <option value="nessuno">Solo persone</option>
                  <option value="bagagli">Bagagli standard</option>
                  <option value="attrezzature">Attrezzature lavoro</option>
                  <option value="carico_ingombrante">Carico ingombrante</option>
                </select>
              </Field>
              <Field label="Tipo utilizzo">
                <select
                  value={usageType}
                  onChange={(e) =>
                    setUsageType(
                      e.target.value as 'urbano' | 'extraurbano' | 'lunga_distanza' | 'trasporto_merci',
                    )
                  }
                  className={inputClass}
                >
                  <option value="urbano">Urbano / ZTL</option>
                  <option value="extraurbano">Extraurbano</option>
                  <option value="lunga_distanza">Lunga distanza</option>
                  <option value="trasporto_merci">Trasporto merci</option>
                </select>
              </Field>
              <Field label="Sede operativa">
                <select
                  value={preferredSiteId}
                  onChange={(e) => setPreferredSiteId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Qualsiasi sede</option>
                  {operatingSites
                    .filter((s) => s.attiva)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome} ({s.paese})
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Categoria">
                <select
                  value={preferredCategory}
                  onChange={(e) => setPreferredCategory(e.target.value as VehicleCategory | 'tutte')}
                  className={inputClass}
                >
                  <option value="tutte">Tutte</option>
                  {ALL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Alimentazione">
                <select
                  value={preferredFuel}
                  onChange={(e) => setPreferredFuel(e.target.value as FuelType | 'tutte')}
                  className={inputClass}
                >
                  <option value="tutte">Tutte</option>
                  {ALL_FUELS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {smartResults.map((res) => {
                const isSelected = vehicleId === res.vehicle.id;
                return (
                  <button
                    key={res.vehicle.id}
                    type="button"
                    onClick={() => setVehicleId(res.vehicle.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-[#0b63e5] bg-[#eff4ff]'
                        : 'border-[#e4e7ec] bg-white hover:border-[#cbd5e1]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#0c1e35]">
                        {res.vehicle.marca} {res.vehicle.modello}{' '}
                        <span className="plate-text text-xs text-[#667085]">{res.vehicle.targa}</span>
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          res.available ? 'text-[#15803d]' : 'text-[#b91c1c]'
                        }`}
                      >
                        {res.available ? `Idoneo · ${res.score}/100` : res.unavailableReason}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5b6472] mt-1">
                      {res.siteLabel} · {res.vehicle.categoria} · {res.vehicle.alimentazione} · {res.vehicle.posti} posti
                      {res.reasons.length ? ` · ${res.reasons.join(' · ')}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <Field label="Veicolo" required>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className={inputClass}
            >
              {activeVehicles.map((v) => {
                const check = isVehicleAvailableForSlot(v, dataInizio, dataFine, bookings);
                return (
                  <option key={v.id} value={v.id}>
                    {v.targa} — {v.marca} {v.modello} ({v.alimentazione}, {v.sede})
                    {check.available ? '' : ` · [NON DISP: ${check.reason}]`}
                  </option>
                );
              })}
            </select>
          </Field>
        )}

        {slotConflictInfo ? (
          <div className="p-3 rounded-lg bg-[#fffbeb] border border-[#fde68a] text-xs text-[#92400e]">
            <strong>Attenzione disponibilità:</strong> {slotConflictInfo.reason} sul periodo{' '}
            {formatDateTime(slotConflictInfo.slot.start)} – {formatDateTime(slotConflictInfo.slot.end)}.
            {onJoinWaitlist && !selectedVehicle?.safetyLock?.active
              ? ' Puoi inserirti in lista d’attesa con il pulsante qui sotto.'
              : ' Scegli un altro veicolo o un altro orario.'}
          </div>
        ) : null}

        {approvalCheck.requiresApproval ? (
          <div className="p-3 rounded-lg bg-[#f3e8ff] border border-[#d8b4fe] text-xs text-[#6b21a8]">
            <strong>Approvazione richiesta:</strong> {approvalCheck.reason}. La richiesta verrà inviata al responsabile.
          </div>
        ) : null}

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

        {isManagerOrAdmin ? (
          <Field label="Prenotazione per conto di (opzionale)">
            <div className="relative">
              <Users className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={perContoDi}
                onChange={(e) => setPerContoDi(e.target.value)}
                placeholder="Nome o email collega delegante"
                className={`${inputClass} pl-9`}
              />
            </div>
          </Field>
        ) : null}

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

function BookingPolicyModal({
  open,
  policy,
  onClose,
  onSave,
}: {
  open: boolean;
  policy: BookingPolicy;
  onClose: () => void;
  onSave: (policy: BookingPolicy) => Promise<void> | void;
}) {
  const [mode, setMode] = useState<'auto' | 'manual'>(policy.mode);
  const [maxHours, setMaxHours] = useState(String(policy.maxAutoDurationHours));
  const [cats, setCats] = useState<VehicleCategory[]>(policy.requireApprovalForCategories || []);
  const [onConflict, setOnConflict] = useState(policy.requireApprovalOnConflict);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (!open) return;
    setMode(policy.mode);
    setMaxHours(String(policy.maxAutoDurationHours));
    setCats(policy.requireApprovalForCategories || []);
    setOnConflict(policy.requireApprovalOnConflict);
    setSaving(false);
  }, [open, policy]);

  const toggleCat = (c: VehicleCategory) => {
    setCats((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Workflow di approvazione prenotazioni"
      subtitle="Configura le regole aziendali salvate su Firestore per le prenotazioni dei dipendenti."
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave({
                  ...policy,
                  mode,
                  maxAutoDurationHours: Math.max(1, Number(maxHours) || 48),
                  requireApprovalForCategories: cats,
                  requireApprovalOnConflict: onConflict,
                });
              } finally {
                setSaving(false);
              }
            }}
            className={btnPrimaryClass}
          >
            {saving ? 'Salvataggio...' : 'Salva regole'}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <Field label="Modalità approvazione predefinita">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'auto' | 'manual')}
            className={inputClass}
          >
            <option value="auto">Automatica (salvo eccezioni sotto)</option>
            <option value="manual">Manuale obbligatoria (tutti gli utenti Prenotazioni)</option>
          </select>
        </Field>
        <Field label="Soglia durata massima automatica (ore)">
          <input
            type="number"
            min={1}
            max={720}
            value={maxHours}
            onChange={(e) => setMaxHours(e.target.value)}
            className={`${inputClass} font-mono tabular-nums`}
          />
        </Field>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#344054]">
            Categorie soggette sempre ad approvazione responsabile
          </p>
          <div className="flex flex-wrap gap-2">
            {ALL_CATEGORIES.map((c) => {
              const active = cats.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleCat(c)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#eff4ff] border-[#0b63e5] text-[#0b63e5]'
                      : 'bg-white border-[#d0d5dd] text-[#344054]'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={onConflict}
            onChange={(e) => setOnConflict(e.target.checked)}
            className="w-4 h-4 rounded border-[#d0d5dd] accent-[#0b63e5]"
          />
          Richiedi verifica responsabile in caso di conflitti operativi o di sicurezza
        </label>
      </div>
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
              onConfirm({
                dataRitiroEffettiva: dataRitiro,
                kmRitiro: Number(kmRitiro) || 0,
                carburanteRitiro: carburante,
                noteRitiro: note.trim(),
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
        <ChecklistToggleGroup values={checkValues} onChange={setCheckValues} />
        <Field label="Note di partenza">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        <PhotoUploader label="Foto al ritiro" photoIds={fotoIds} onChange={setFotoIds} />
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
  const [issueText, setIssueText] = useState('');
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
    setIssueText('');
    setError('');
  }, [open, booking, vehicle]);

  if (!booking) return null;
  const kmStart = booking.kmRitiro ?? vehicle?.kmAttuali ?? 0;
  const kmEnd = Number(kmConsegna) || 0;
  const kmDriven = Math.max(0, kmEnd - kmStart);
  const aciCost = vehicle ? kmDriven * (vehicle.costoKmAci || 0) : 0;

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
          <button
            type="button"
            onClick={() => {
              if (kmEnd < kmStart) {
                setError(`I km consegna non possono essere inferiori a ${formatKm(kmStart)}.`);
                return;
              }
              onConfirm(
                {
                  dataConsegnaEffettiva: dataConsegna,
                  kmConsegna: kmEnd,
                  carburanteConsegna: carburante,
                  noteConsegna: note.trim(),
                  checklistConsegna: QUICK_CHECKLIST_ITEMS.map((label) => ({
                    label,
                    esito: checkValues[label] || 'ok',
                  })),
                  fotoConsegnaIds: fotoIds,
                  segnalazioneTesto: hasIssue ? issueText.trim() : undefined,
                },
                hasIssue && issueText.trim()
                  ? {
                      id: createId('inc'),
                      vehicleId: booking.vehicleId,
                      driverId: booking.driverId,
                      bookingId: booking.id,
                      data: dataConsegna.slice(0, 10),
                      tipo: 'segnalazione',
                      gravita: 'media',
                      luogo: booking.destinazione,
                      descrizione: issueText.trim(),
                      fotoIds,
                      stato: 'aperta',
                    }
                  : undefined,
              );
            }}
            className={btnPrimaryClass}
          >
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
          <Field label={`Km consegna (ritiro ${kmStart.toLocaleString('it-IT')})`} required>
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
        <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-[#fafbfc] border border-[#e4e7ec] text-sm">
          <span className="font-mono font-bold">{formatKm(kmDriven)}</span>
          <span className="font-mono font-bold text-[#1d4ed8]">{formatEuro(aciCost)}</span>
        </div>
        <ChecklistToggleGroup values={checkValues} onChange={setCheckValues} />
        <Field label="Note alla consegna">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        <PhotoUploader label="Foto alla riconsegna" photoIds={fotoIds} onChange={setFotoIds} />
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={hasIssue}
            onChange={(e) => setHasIssue(e.target.checked)}
            className="w-4 h-4 accent-[#1d4ed8]"
          />
          Segnala problema alla consegna
        </label>
        {hasIssue ? (
          <textarea
            rows={2}
            value={issueText}
            onChange={(e) => setIssueText(e.target.value)}
            className={inputClass}
          />
        ) : null}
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
