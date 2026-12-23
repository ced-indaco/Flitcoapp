import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Camera,
  Clock,
  Download,
  Eye,
  FileCheck2,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  Booking,
  BookingStatus,
  Driver,
  HandoverRecord,
  OperatingSite,
  Vehicle,
} from '../../types/fleet';
import {
  downloadCsv,
  formatDateTime,
  formatEuro,
  formatKm,
  todayISO,
} from '../../lib/format';
import {
  EmptyState,
  Modal,
  PhotoGallery,
  StatusText,
  btnSecondaryClass,
} from '../ui';
import { UsageSheetModal } from '../UsageSheetModal';

type RegistryTab = 'in_corso' | 'chiuse';
type ClosedSubFilter = 'completata' | 'annullata' | 'tutte';

const IN_CORSO_STATUSES = new Set<BookingStatus>([
  'prenotata',
  'in_attesa_approvazione',
  'in_corso',
  'in_revisione',
]);

const STATUS_META: Record<
  BookingStatus,
  { label: string; tone: 'ok' | 'info' | 'warn' | 'danger' | 'neutral' }
> = {
  prenotata: { label: 'Prenotata', tone: 'info' },
  in_attesa_approvazione: { label: 'In attesa approvazione', tone: 'warn' },
  in_corso: { label: 'In corso', tone: 'ok' },
  in_revisione: { label: 'In revisione (Blocco sicurezza)', tone: 'danger' },
  completata: { label: 'Completata', tone: 'ok' },
  annullata: { label: 'Annullata', tone: 'neutral' },
};

const FUEL_LEVEL_PCT: Record<string, number> = {
  Riserva: 10,
  '1/4': 25,
  '1/2': 50,
  '3/4': 75,
  Pieno: 100,
};

interface EnrichedAuditRow {
  booking: Booking;
  vehicle?: Vehicle;
  driver?: Driver;
  siteKey: string;
  siteLabel: string;
  driverLabel: string;
  startIso: string;
  endIso: string;
  kmStart?: number;
  kmEnd?: number;
  deltaKm?: number;
  aciEstimate?: number;
  energyStartText: string;
  energyEndText: string;
  energyDeltaText: string;
  energyDeltaNumeric?: number;
  hasHandover: boolean;
  pickupHandover?: HandoverRecord;
  returnHandover?: HandoverRecord;
  photoCount: number;
}

export function BookingRegistryView({
  bookings,
  vehicles,
  drivers,
  operatingSites,
  handovers = [],
  onOpenBookings,
}: {
  bookings: Booking[];
  vehicles: Vehicle[];
  drivers: Driver[];
  operatingSites: OperatingSite[];
  handovers?: HandoverRecord[];
  onOpenBookings?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<RegistryTab>('in_corso');
  const [closedFilter, setClosedFilter] = useState<ClosedSubFilter>('completata');
  const [onlyInRevisione, setOnlyInRevisione] = useState(false);

  const [search, setSearch] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('tutti');
  const [siteFilter, setSiteFilter] = useState('tutti');
  const [driverFilter, setDriverFilter] = useState('tutti');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selected, setSelected] = useState<EnrichedAuditRow | null>(null);
  const [sheetTarget, setSheetTarget] = useState<Booking | null>(null);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);
  const siteById = useMemo(() => new Map(operatingSites.map((s) => [s.id, s])), [operatingSites]);

  const handoversByBooking = useMemo(() => {
    const map = new Map<string, HandoverRecord[]>();
    for (const h of handovers) {
      const list = map.get(h.bookingId) || [];
      list.push(h);
      map.set(h.bookingId, list);
    }
    return map;
  }, [handovers]);

  // Fonte dati unica: join read-only in memoria sulle collezioni esistenti (nessuna duplicazione)
  const enrichedRows = useMemo<EnrichedAuditRow[]>(() => {
    return bookings.map((b) => {
      const vehicle = vehicleMap.get(b.vehicleId);
      const driver = driverMap.get(b.driverId);

      // Risoluzione sede rispettando `sedeId` e retrocompatibilità `sede`
      const resolvedSite = vehicle?.sedeId ? siteById.get(vehicle.sedeId) : undefined;
      const siteLabel = resolvedSite?.nome || vehicle?.sede || 'Sede non assegnata';
      const siteKey = vehicle?.sedeId || `name:${siteLabel.toLowerCase()}`;

      const driverLabel = driver
        ? `${driver.nome} ${driver.cognome}`.trim()
        : b.perContoDi || '—';

      const bHandovers = handoversByBooking.get(b.id) || [];
      const pickupHandover = bHandovers
        .filter((h) => h.fase === 'ritiro')
        .sort((a, z) => z.timestamp.localeCompare(a.timestamp))[0];
      const returnHandover = bHandovers
        .filter((h) => h.fase === 'consegna')
        .sort((a, z) => z.timestamp.localeCompare(a.timestamp))[0];

      const kmStart = pickupHandover?.km ?? b.kmRitiro;
      const kmEnd = returnHandover?.km ?? b.kmConsegna;
      const deltaKm =
        kmStart !== undefined && kmEnd !== undefined && kmEnd >= kmStart
          ? Math.round(kmEnd - kmStart)
          : undefined;
      const aciEstimate =
        b.stato === 'completata' && deltaKm !== undefined && vehicle
          ? Math.round(deltaKm * (vehicle.costoKmAci || 0) * 100) / 100
          : undefined;

      // Calcolo Δ carburante / batteria (preferendo % da handovers immutabili, fallback su livelli legacy)
      let energyStartText = b.carburanteRitiro || '—';
      let energyEndText = b.carburanteConsegna || '—';
      let energyDeltaText = '—';
      let energyDeltaNumeric: number | undefined;

      if (pickupHandover || returnHandover) {
        const unitLabel =
          (returnHandover?.livelloEnergiaTipo || pickupHandover?.livelloEnergiaTipo) === 'batteria'
            ? 'batt.'
            : 'carb.';
        if (pickupHandover) {
          energyStartText = `${pickupHandover.livelloPercentuale}% ${unitLabel}`;
        }
        if (returnHandover) {
          energyEndText = `${returnHandover.livelloPercentuale}% ${unitLabel}`;
        }
        if (pickupHandover && returnHandover) {
          const diff = returnHandover.livelloPercentuale - pickupHandover.livelloPercentuale;
          energyDeltaNumeric = diff;
          energyDeltaText = `${diff > 0 ? '+' : ''}${diff}%`;
        }
      } else if (b.carburanteRitiro && b.carburanteConsegna) {
        const pStart = FUEL_LEVEL_PCT[b.carburanteRitiro];
        const pEnd = FUEL_LEVEL_PCT[b.carburanteConsegna];
        if (pStart !== undefined && pEnd !== undefined) {
          const diff = pEnd - pStart;
          energyDeltaNumeric = diff;
          energyDeltaText = `${diff > 0 ? '+' : ''}${diff}% (stima)`;
        }
      }

      const mediaCount =
        (pickupHandover?.mediaRefs.length || 0) + (returnHandover?.mediaRefs.length || 0);
      const photoCount =
        (b.fotoRitiroIds?.length || 0) + (b.fotoConsegnaIds?.length || 0) + mediaCount;

      return {
        booking: b,
        vehicle,
        driver,
        siteKey,
        siteLabel,
        driverLabel,
        startIso: b.dataRitiroEffettiva || b.dataInizio,
        endIso: b.dataConsegnaEffettiva || b.dataFine,
        kmStart,
        kmEnd,
        deltaKm,
        aciEstimate,
        energyStartText,
        energyEndText,
        energyDeltaText,
        energyDeltaNumeric,
        hasHandover: bHandovers.length > 0,
        pickupHandover,
        returnHandover,
        photoCount,
      };
    });
  }, [bookings, vehicleMap, driverMap, siteById, handoversByBooking]);

  const tabCounts = useMemo(() => {
    let inCorso = 0;
    let inRevisione = 0;
    let completate = 0;
    let annullate = 0;
    for (const r of enrichedRows) {
      if (IN_CORSO_STATUSES.has(r.booking.stato)) {
        inCorso += 1;
        if (r.booking.stato === 'in_revisione' || r.booking.conflittoSicurezza) {
          inRevisione += 1;
        }
      } else if (r.booking.stato === 'completata') {
        completate += 1;
      } else if (r.booking.stato === 'annullata') {
        annullate += 1;
      }
    }
    return {
      inCorso,
      inRevisione,
      completate,
      annullate,
      chiuseTotali: completate + annullate,
    };
  }, [enrichedRows]);

  const siteOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of operatingSites) {
      map.set(s.id, s.nome);
    }
    for (const r of enrichedRows) {
      if (!map.has(r.siteKey)) {
        map.set(r.siteKey, r.siteLabel);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [operatingSites, enrichedRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRows
      .filter((r) => {
        if (activeTab === 'in_corso') {
          if (!IN_CORSO_STATUSES.has(r.booking.stato)) return false;
          if (onlyInRevisione && r.booking.stato !== 'in_revisione' && !r.booking.conflittoSicurezza) {
            return false;
          }
          return true;
        }
        if (r.booking.stato !== 'completata' && r.booking.stato !== 'annullata') return false;
        if (closedFilter === 'tutte') return true;
        return r.booking.stato === closedFilter;
      })
      .filter((r) => (vehicleFilter === 'tutti' ? true : r.booking.vehicleId === vehicleFilter))
      .filter((r) => (siteFilter === 'tutti' ? true : r.siteKey === siteFilter))
      .filter((r) => (driverFilter === 'tutti' ? true : r.booking.driverId === driverFilter))
      .filter((r) => {
        const startDay = (r.startIso || '').slice(0, 10);
        const endDay = (r.endIso || '').slice(0, 10);
        if (dateFrom && endDay && endDay < dateFrom) return false;
        if (dateTo && startDay && startDay > dateTo) return false;
        return true;
      })
      .filter((r) => {
        if (!q) return true;
        return (
          (r.vehicle?.targa || '').toLowerCase().includes(q) ||
          (r.vehicle?.marca || '').toLowerCase().includes(q) ||
          (r.vehicle?.modello || '').toLowerCase().includes(q) ||
          r.siteLabel.toLowerCase().includes(q) ||
          r.driverLabel.toLowerCase().includes(q) ||
          (r.driver?.reparto || '').toLowerCase().includes(q) ||
          r.booking.destinazione.toLowerCase().includes(q) ||
          r.booking.motivo.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (activeTab === 'in_corso') {
          return (a.startIso || '').localeCompare(b.startIso || '');
        }
        return (b.endIso || '').localeCompare(a.endIso || '');
      });
  }, [
    enrichedRows,
    activeTab,
    onlyInRevisione,
    closedFilter,
    vehicleFilter,
    siteFilter,
    driverFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  const summary = useMemo(() => {
    let totalKm = 0;
    let totalAci = 0;
    let withHandover = 0;
    let flaggedSafety = 0;
    for (const r of filtered) {
      if (r.hasHandover) withHandover += 1;
      if (r.booking.stato === 'in_revisione' || r.booking.conflittoSicurezza) flaggedSafety += 1;
      if (r.booking.stato === 'completata' && r.deltaKm !== undefined) {
        totalKm += r.deltaKm;
        totalAci += r.aciEstimate || 0;
      }
    }
    return { totalKm, totalAci, withHandover, flaggedSafety };
  }, [filtered]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    vehicleFilter !== 'tutti' ||
    siteFilter !== 'tutti' ||
    driverFilter !== 'tutti' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    onlyInRevisione;

  const resetFilters = () => {
    setSearch('');
    setVehicleFilter('tutti');
    setSiteFilter('tutti');
    setDriverFilter('tutti');
    setDateFrom('');
    setDateTo('');
    setOnlyInRevisione(false);
  };

  const handleExport = () => {
    const scopeLabel =
      activeTab === 'in_corso'
        ? onlyInRevisione
          ? 'in-revisione'
          : 'in-corso'
        : `chiuse-${closedFilter}`;
    downloadCsv(
      `flitco-registro-prenotazioni-${scopeLabel}-${todayISO()}.csv`,
      [
        'ID Prenotazione',
        'Stato',
        'Blocco sicurezza',
        'Targa',
        'Veicolo',
        'Sede',
        'Conducente',
        'Azienda',
        'Inizio',
        'Fine',
        'Destinazione',
        'Km iniziali',
        'Km finali',
        'Delta km',
        'Livello ritiro',
        'Livello consegna',
        'Delta energia',
        'Stima ACI (€)',
        'Scheda digitale immutabile',
        'Segnalazione consegna',
        'Creata da',
        'Approvata da',
      ],
      filtered.map((r) => [
        r.booking.id,
        STATUS_META[r.booking.stato]?.label || r.booking.stato,
        r.booking.conflittoSicurezza || r.booking.stato === 'in_revisione' ? 'Sì' : 'No',
        r.vehicle?.targa || '',
        r.vehicle ? `${r.vehicle.marca} ${r.vehicle.modello}` : '',
        r.siteLabel,
        r.driverLabel,
        r.driver?.reparto || '',
        r.startIso,
        r.endIso,
        r.booking.destinazione,
        r.kmStart ?? '',
        r.kmEnd ?? '',
        r.deltaKm ?? '',
        r.energyStartText,
        r.energyEndText,
        r.energyDeltaText,
        r.aciEstimate !== undefined ? r.aciEstimate.toFixed(2) : '',
        r.hasHandover ? 'Sì' : 'No',
        r.booking.segnalazioneTesto || '',
        r.booking.creataDaEmail || '',
        r.booking.approvatoDa || '',
      ]),
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0c1e35]">
            Registro prenotazioni
          </h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Vista di audit in sola lettura sulle prenotazioni e schede digitali esistenti (riservata a Gestione e Admin).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {onOpenBookings ? (
            <button type="button" onClick={onOpenBookings} className={btnSecondaryClass}>
              <ArrowUpRight className="w-4 h-4" />
              Vai a Prenotazioni
            </button>
          ) : null}
          <button type="button" onClick={handlePrint} className={btnSecondaryClass}>
            <Printer className="w-4 h-4" />
            Stampa
          </button>
          <button type="button" onClick={handleExport} className={btnSecondaryClass}>
            <Download className="w-4 h-4" />
            Esporta CSV
          </button>
        </div>
      </div>

      {/* Due schede principali con cambio a singolo clic */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div
          role="tablist"
          aria-label="Schede registro prenotazioni"
          className="inline-flex p-1 bg-[#e9edf2] rounded-xl gap-1 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'in_corso'}
            onClick={() => setActiveTab('in_corso')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
              activeTab === 'in_corso'
                ? 'bg-white text-[#0b63e5] shadow-sm'
                : 'text-[#475467] hover:text-[#0c1e35]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            Prenotazioni in corso
            <span
              className={`px-2 py-0.5 text-xs font-mono tabular-nums rounded-full ${
                activeTab === 'in_corso'
                  ? 'bg-[#eff4ff] text-[#0b63e5]'
                  : 'bg-[#dde3ec] text-[#344054]'
              }`}
            >
              {tabCounts.inCorso}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chiuse'}
            onClick={() => {
              setActiveTab('chiuse');
              setOnlyInRevisione(false);
            }}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
              activeTab === 'chiuse'
                ? 'bg-white text-[#0b63e5] shadow-sm'
                : 'text-[#475467] hover:text-[#0c1e35]'
            }`}
          >
            <Archive className="w-4 h-4 shrink-0" />
            Prenotazioni chiuse
            <span
              className={`px-2 py-0.5 text-xs font-mono tabular-nums rounded-full ${
                activeTab === 'chiuse'
                  ? 'bg-[#eff4ff] text-[#0b63e5]'
                  : 'bg-[#dde3ec] text-[#344054]'
              }`}
            >
              {tabCounts.completate}
            </span>
          </button>
        </div>

        {/* Sotto-filtro esplicito per distinguere `in_revisione` o `annullata` */}
        {activeTab === 'in_corso' && tabCounts.inRevisione > 0 ? (
          <button
            type="button"
            onClick={() => setOnlyInRevisione((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              onlyInRevisione
                ? 'bg-[#fef2f2] border-[#dc2626] text-[#991b1b]'
                : 'bg-white border-[#fecaca] text-[#b91c1c] hover:bg-[#fef2f2]'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            {onlyInRevisione
              ? `Mostrando solo in_revisione (${tabCounts.inRevisione})`
              : `In revisione / Blocco sicurezza (${tabCounts.inRevisione})`}
          </button>
        ) : null}

        {activeTab === 'chiuse' ? (
          <div className="inline-flex items-center gap-1 bg-white border border-[#e4e7ec] rounded-lg p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setClosedFilter('completata')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                closedFilter === 'completata'
                  ? 'bg-[#ecfdf3] text-[#027a48] font-semibold'
                  : 'text-[#475467] hover:bg-[#f6f7f9]'
              }`}
            >
              Completate ({tabCounts.completate})
            </button>
            <button
              type="button"
              onClick={() => setClosedFilter('annullata')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                closedFilter === 'annullata'
                  ? 'bg-[#f2f4f7] text-[#111827] font-semibold'
                  : 'text-[#475467] hover:bg-[#f6f7f9]'
              }`}
            >
              Annullate ({tabCounts.annullate})
            </button>
            <button
              type="button"
              onClick={() => setClosedFilter('tutte')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                closedFilter === 'tutte'
                  ? 'bg-[#eff4ff] text-[#0b63e5] font-semibold'
                  : 'text-[#475467] hover:bg-[#f6f7f9]'
              }`}
            >
              Tutte ({tabCounts.chiuseTotali})
            </button>
          </div>
        ) : null}
      </div>

      {/* Contesto stampa */}
      <div className="hidden print:block text-xs text-[#475467] border-b border-[#e4e7ec] pb-2">
        Vista: <strong>{activeTab === 'in_corso' ? 'Prenotazioni in corso' : `Prenotazioni chiuse (${closedFilter})`}</strong>
        {dateFrom || dateTo ? ` · Periodo: ${dateFrom || '—'} → ${dateTo || '—'}` : ''} · Generato il {todayISO()} · {filtered.length} righe
      </div>

      {/* KPI audit */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs font-medium text-[#667085]">
            {activeTab === 'in_corso'
              ? 'Prenotazioni attive filtrate'
              : closedFilter === 'annullata'
                ? 'Prenotazioni annullate'
                : 'Utilizzi filtrati'}
          </p>
          <p className="text-2xl font-bold tabular-nums text-[#0c1e35] mt-1">{filtered.length}</p>
        </div>

        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs font-medium text-[#667085]">Schede digitali collegate</p>
          <p className="text-2xl font-bold tabular-nums text-[#0c1e35] mt-1 flex items-baseline gap-1.5">
            {summary.withHandover}
            <span className="text-xs font-medium text-[#667085]">/ {filtered.length}</span>
          </p>
        </div>

        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs font-medium text-[#667085]">
            {activeTab === 'in_corso' ? 'In revisione sicurezza' : 'Delta km (solo completate)'}
          </p>
          <p
            className={`text-2xl font-bold tabular-nums mt-1 ${
              activeTab === 'in_corso' && summary.flaggedSafety > 0
                ? 'text-[#b91c1c]'
                : 'text-[#0c1e35]'
            }`}
          >
            {activeTab === 'in_corso' ? summary.flaggedSafety : formatKm(summary.totalKm)}
          </p>
        </div>

        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs font-medium text-[#667085]">
            {activeTab === 'in_corso' ? 'In svolgimento ora' : 'Stima ACI (solo completate)'}
          </p>
          <p className="text-2xl font-bold tabular-nums text-[#0c1e35] mt-1">
            {activeTab === 'in_corso'
              ? filtered.filter((r) => r.booking.stato === 'in_corso').length
              : formatEuro(summary.totalAci)}
          </p>
        </div>
      </div>

      {/* Filtri rapidi */}
      <div className="bg-white border border-[#e4e7ec] rounded-xl p-3.5 flex flex-wrap items-end gap-2.5 print:hidden">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11px] font-medium text-[#667085] mb-1">Ricerca</label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Targa, sede, conducente, destinazione..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#0b63e5]"
            />
          </div>
        </div>

        <div className="min-w-[160px]">
          <label className="block text-[11px] font-medium text-[#667085] mb-1">Veicolo</label>
          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
          >
            <option value="tutti">Tutti i veicoli</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.targa} — {v.marca} {v.modello}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[150px]">
          <label className="block text-[11px] font-medium text-[#667085] mb-1">Sede</label>
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
          >
            <option value="tutti">Tutte le sedi</option>
            {siteOptions.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[160px]">
          <label className="block text-[11px] font-medium text-[#667085] mb-1">Conducente</label>
          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
          >
            <option value="tutti">Tutti i conducenti</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome} {d.cognome}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#667085] mb-1">Dal</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#667085] mb-1">Al</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
          />
        </div>

        {hasActiveFilters ? (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#475467] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-lg transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Azzera
          </button>
        ) : null}
      </div>

      {/* Tabella di audit */}
      {filtered.length === 0 ? (
        <EmptyState
          title={
            activeTab === 'in_corso'
              ? 'Nessuna prenotazione in corso'
              : closedFilter === 'annullata'
                ? 'Nessuna prenotazione annullata'
                : 'Nessuna prenotazione chiusa'
          }
          description="Modifica o azzera i filtri per consultare altre prenotazioni."
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Targa e veicolo</th>
                  <th className="py-3 px-4">Sede</th>
                  <th className="py-3 px-4">Conducente</th>
                  <th className="py-3 px-4">Intervallo data/ora</th>
                  <th className="py-3 px-4 text-right">Km iniz / fin (Δ)</th>
                  <th className="py-3 px-4 text-right">Δ carb. / batt.</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4 text-right print:hidden">Consultazione</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((row) => {
                  const statusMeta = STATUS_META[row.booking.stato] || {
                    label: row.booking.stato,
                    tone: 'neutral' as const,
                  };
                  const isSafetyRevision =
                    row.booking.stato === 'in_revisione' || row.booking.conflittoSicurezza;
                  const isCanceled = row.booking.stato === 'annullata';

                  return (
                    <tr
                      key={row.booking.id}
                      onClick={() => setSelected(row)}
                      className={`cursor-pointer transition-colors ${
                        isSafetyRevision
                          ? 'bg-[#fef2f2]/40 hover:bg-[#fef2f2]/80'
                          : 'hover:bg-[#f4f7fc]'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="plate-text text-sm font-bold text-[#0c1e35]">
                          {row.vehicle?.targa || 'ND'}
                        </p>
                        <p className="text-xs text-[#667085]">
                          {row.vehicle ? `${row.vehicle.marca} ${row.vehicle.modello}` : '—'}
                        </p>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-xs text-[#344054]">
                        {row.siteLabel}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-medium text-[#0c1e35]">{row.driverLabel}</p>
                        <p className="text-xs text-[#667085] truncate max-w-[160px]">
                          {row.driver?.reparto || row.driver?.email || '—'}
                        </p>
                      </td>

                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        <div>{formatDateTime(row.startIso)}</div>
                        <div className="text-[#667085]">{formatDateTime(row.endIso)}</div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {isCanceled ? (
                          <span className="text-[#667085]">—</span>
                        ) : row.kmStart !== undefined || row.kmEnd !== undefined ? (
                          <div>
                            <div className="text-[#475467]">
                              {row.kmStart !== undefined ? formatKm(row.kmStart) : '—'} →{' '}
                              {row.kmEnd !== undefined ? formatKm(row.kmEnd) : '—'}
                            </div>
                            {row.deltaKm !== undefined ? (
                              <div className="font-semibold text-[#0c1e35]">
                                Δ {formatKm(row.deltaKm)}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[#667085]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        {isCanceled ? (
                          <span className="text-[#667085]">—</span>
                        ) : (
                          <div>
                            <div className="text-[#475467]">
                              {row.energyStartText} → {row.energyEndText}
                            </div>
                            {row.energyDeltaText !== '—' ? (
                              <div
                                className={`font-semibold ${
                                  (row.energyDeltaNumeric ?? 0) < -20
                                    ? 'text-[#b45309]'
                                    : 'text-[#0c1e35]'
                                }`}
                              >
                                Δ {row.energyDeltaText}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {isSafetyRevision ? (
                          <div className="inline-flex flex-col items-start gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-xs font-semibold">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              in_revisione
                            </span>
                            <span className="text-[11px] text-[#b91c1c]">Blocco sicurezza</span>
                          </div>
                        ) : (
                          <div>
                            <StatusText label={statusMeta.label} tone={statusMeta.tone} />
                            {isCanceled ? (
                              <span className="block text-[11px] text-[#667085] mt-0.5">
                                Non eseguita
                              </span>
                            ) : row.booking.segnalazioneTesto ? (
                              <span className="block text-[11px] text-[#b45309] font-medium mt-0.5">
                                Con segnalazione
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>

                      <td
                        className="py-3 px-4 text-right whitespace-nowrap print:hidden"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-3">
                          {row.hasHandover ? (
                            <button
                              type="button"
                              onClick={() => setSheetTarget(row.booking)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803d] hover:underline"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              Scheda digitale
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setSelected(row)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0b63e5] hover:underline"
                          >
                            {row.photoCount > 0 ? (
                              <Camera className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            Dettaglio
                          </button>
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

      {/* Modal di sola consultazione (audit) */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Dettaglio audit prenotazione"
        subtitle={
          selected
            ? `${selected.vehicle?.targa || 'ND'} · ${selected.siteLabel} · ${selected.booking.destinazione}`
            : undefined
        }
        size="lg"
      >
        {selected ? (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e4e7ec]">
              <StatusText
                label={STATUS_META[selected.booking.stato]?.label || selected.booking.stato}
                tone={STATUS_META[selected.booking.stato]?.tone || 'neutral'}
              />
              <span className="text-xs font-mono text-[#667085]">ID: {selected.booking.id}</span>
            </div>

            {selected.booking.stato === 'in_revisione' || selected.booking.conflittoSicurezza ? (
              <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
                <strong className="font-semibold">Blocco sicurezza (in_revisione):</strong>{' '}
                {selected.booking.motivoConflitto || 'Verifica richiesta nella sezione Prenotazioni / Incidenti.'}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#fafbfc] p-4 rounded-xl border border-[#e4e7ec] space-y-1">
                <p className="text-xs font-semibold text-[#5b6472]">Veicolo e sede</p>
                <p className="font-semibold text-[#0c1e35]">
                  {selected.vehicle ? `${selected.vehicle.marca} ${selected.vehicle.modello}` : '—'}{' '}
                  <span className="plate-text text-xs text-[#475467] ml-1">
                    {selected.vehicle?.targa || 'ND'}
                  </span>
                </p>
                <p className="text-xs text-[#475467]">Sede: {selected.siteLabel}</p>
                <p className="text-xs text-[#475467]">
                  Destinazione: {selected.booking.destinazione} ({selected.booking.motivo})
                </p>
              </div>

              <div className="bg-[#fafbfc] p-4 rounded-xl border border-[#e4e7ec] space-y-1">
                <p className="text-xs font-semibold text-[#5b6472]">Conducente e workflow</p>
                <p className="font-semibold text-[#0c1e35]">{selected.driverLabel}</p>
                <p className="text-xs text-[#475467]">
                  Azienda: {selected.driver?.reparto || '—'} · Patente:{' '}
                  {selected.driver?.numeroPatente || '—'}
                </p>
                <p className="text-xs text-[#475467]">
                  Creata da: {selected.booking.creataDaEmail || '—'}
                  {selected.booking.approvatoDa ? ` · Approvata da: ${selected.booking.approvatoDa}` : ''}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#fafbfc] p-4 rounded-xl border border-[#e4e7ec] text-xs">
              <div>
                <p className="text-[#667085]">Chilometri (iniz → fin)</p>
                <p className="font-mono font-semibold text-[#0c1e35] mt-1">
                  {selected.kmStart !== undefined ? formatKm(selected.kmStart) : '—'} →{' '}
                  {selected.kmEnd !== undefined ? formatKm(selected.kmEnd) : '—'}
                  {selected.deltaKm !== undefined ? ` (Δ ${formatKm(selected.deltaKm)})` : ''}
                </p>
              </div>
              <div>
                <p className="text-[#667085]">Carburante / batteria</p>
                <p className="font-mono font-semibold text-[#0c1e35] mt-1">
                  {selected.energyStartText} → {selected.energyEndText}
                  {selected.energyDeltaText !== '—' ? ` (Δ ${selected.energyDeltaText})` : ''}
                </p>
              </div>
              <div>
                <p className="text-[#667085]">Stima ACI</p>
                <p className="font-mono font-semibold text-[#0c1e35] mt-1">
                  {selected.aciEstimate !== undefined ? formatEuro(selected.aciEstimate) : '—'}
                </p>
              </div>
            </div>

            {selected.booking.segnalazioneTesto ? (
              <div className="p-3.5 rounded-lg bg-[#fffbeb] border border-[#fde68a] text-sm text-[#92400e]">
                <strong className="font-semibold">Segnalazione alla consegna:</strong>{' '}
                {selected.booking.segnalazioneTesto}
              </div>
            ) : null}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#344054]">Foto del ritiro</h4>
              <PhotoGallery photoIds={selected.booking.fotoRitiroIds} />
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#344054]">Foto della consegna</h4>
              <PhotoGallery photoIds={selected.booking.fotoConsegnaIds} />
            </div>

            <div className="pt-3 border-t border-[#e4e7ec] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#667085]">
                Modalità consultazione: per modifiche, approvazioni o check-in/out usa la sezione Prenotazioni.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {selected.hasHandover ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selected.booking;
                      setSelected(null);
                      setSheetTarget(target);
                    }}
                    className={btnSecondaryClass}
                  >
                    <FileCheck2 className="w-4 h-4 text-[#15803d]" />
                    Scheda digitale immutabile
                  </button>
                ) : null}
                {onOpenBookings ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      onOpenBookings();
                    }}
                    className={btnSecondaryClass}
                  >
                    <ArrowUpRight className="w-4 h-4 text-[#0b63e5]" />
                    Apri in Prenotazioni
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <UsageSheetModal
        open={Boolean(sheetTarget)}
        booking={sheetTarget}
        vehicle={sheetTarget ? vehicleMap.get(sheetTarget.vehicleId) : undefined}
        driver={sheetTarget ? driverMap.get(sheetTarget.driverId) : undefined}
        handovers={handovers}
        onClose={() => setSheetTarget(null)}
      />
    </div>
  );
}
