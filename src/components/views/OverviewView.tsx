import React, { useMemo } from 'react';
import { ArrowRight, FileSpreadsheet } from 'lucide-react';
import { AccessRole, AppSection, FleetData } from '../../types/fleet';
import {
  DEADLINE_CATEGORY_LABELS,
  DeadlineRules,
  buildUnifiedDeadlines,
} from '../../lib/compliance';
import { formatDate, formatDateTime, formatKm } from '../../lib/format';
import { StatusText, VehicleThumb, btnPrimaryClass, btnSecondaryClass } from '../ui';

export function OverviewView({
  data,
  accessRole,
  canEdit,
  deadlineRules,
  onNavigate,
  onOpenNewBooking,
  onOpenExport,
}: {
  data: FleetData;
  accessRole: AccessRole;
  canEdit: boolean;
  deadlineRules: DeadlineRules;
  onNavigate: (section: AppSection) => void;
  onOpenNewBooking: () => void;
  onOpenExport?: () => void;
}) {
  const activeVehicles = useMemo(
    () => data.vehicles.filter((v) => v.stato !== 'dismesso'),
    [data.vehicles],
  );
  const availableCount = activeVehicles.filter((v) => v.stato === 'disponibile').length;
  const inUseCount = activeVehicles.filter((v) => v.stato === 'in_uso').length;
  const inWorkshopCount = activeVehicles.filter((v) => v.stato === 'manutenzione').length;
  const activeBookings = useMemo(
    () =>
      data.bookings
        .filter((b) => b.stato === 'prenotata' || b.stato === 'in_corso')
        .sort((a, b) => a.dataInizio.localeCompare(b.dataInizio)),
    [data.bookings],
  );
  const openIncidents = useMemo(
    () => data.incidents.filter((i) => i.stato !== 'chiusa'),
    [data.incidents],
  );

  const vehicleMap = useMemo(() => new Map(data.vehicles.map((v) => [v.id, v])), [data.vehicles]);
  const driverMap = useMemo(() => new Map(data.drivers.map((d) => [d.id, d])), [data.drivers]);

  const urgentDeadlines = useMemo(
    () => buildUnifiedDeadlines(data, deadlineRules).filter((d) => d.stato !== 'ok'),
    [data, deadlineRules],
  );

  const overdueCount = urgentDeadlines.filter((d) => d.stato === 'scaduto').length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
            Quadro operativo della flotta
          </h2>
          <p className="text-sm text-[#5b6472] mt-1">
            {accessRole === 'base'
              ? 'Modalità consultazione (sola lettura): stato dei veicoli, prenotazioni, scadenze e segnalazioni.'
              : 'Stato dei veicoli aziendali, prenotazioni attive, scadenze di ufficio e segnalazioni aperte.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenExport ? (
            <button type="button" onClick={onOpenExport} className={btnSecondaryClass}>
              <FileSpreadsheet className="w-4 h-4" />
              Export contabile
            </button>
          ) : null}
          <button type="button" onClick={() => onNavigate('veicoli')} className={btnSecondaryClass}>
            Vedi veicoli
          </button>
          {canEdit ? (
            <button type="button" onClick={onOpenNewBooking} className={btnPrimaryClass}>
              Nuova prenotazione
            </button>
          ) : null}
        </div>
      </div>

      {/* Single-elevation clean 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#e4e7ec] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#e4e7ec]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Veicoli operativi</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {activeVehicles.length}
          </p>
          <p className="text-xs text-[#667085] mt-1.5">
            {availableCount} disponibili · {inUseCount} in uso
            {inWorkshopCount > 0 ? ` · ${inWorkshopCount} in officina` : ''}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Prenotazioni attive</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {activeBookings.length}
          </p>
          <p className="text-xs text-[#667085] mt-1.5">
            {activeBookings.filter((b) => b.stato === 'in_corso').length} in corso ·{' '}
            {activeBookings.filter((b) => b.stato === 'prenotata').length} programmate
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('scadenziario')}
          className="p-5 text-left hover:bg-[#fafbfc] transition-colors"
        >
          <p className="text-xs font-medium text-[#5b6472]">Scadenze semaforo</p>
          <p
            className={`text-3xl font-bold font-mono tabular-nums mt-1.5 ${
              overdueCount > 0
                ? 'text-[#b91c1c]'
                : urgentDeadlines.length > 0
                  ? 'text-[#b45309]'
                  : 'text-[#15803d]'
            }`}
          >
            {urgentDeadlines.length}
          </p>
          <p className="text-xs text-[#667085] mt-1.5">
            {overdueCount > 0 ? `${overdueCount} scadute da gestire` : 'Nessuna scadenza arretrata'}
          </p>
        </button>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Incidenti e segnalazioni</p>
          <p
            className={`text-3xl font-bold font-mono tabular-nums mt-1.5 ${
              openIncidents.length > 0 ? 'text-[#b45309]' : 'text-[#111827]'
            }`}
          >
            {openIncidents.length}
          </p>
          <p className="text-xs text-[#667085] mt-1.5">
            {openIncidents.length === 1 ? 'Pratica aperta' : 'Pratiche aperte o in gestione'}
          </p>
        </div>
      </div>

      {/* Main 2-column operational grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#e4e7ec]">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Prenotazioni in corso e prossime</h3>
              <p className="text-xs text-[#5b6472] mt-0.5">Flusso dal ritiro alla consegna con checklist e foto</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('prenotazioni')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af] whitespace-nowrap shrink-0"
            >
              Gestisci
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {activeBookings.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-[#344054]">Nessuna prenotazione attiva al momento</p>
              {canEdit ? (
                <button
                  type="button"
                  onClick={onOpenNewBooking}
                  className="mt-3 text-sm font-semibold text-[#1d4ed8] hover:underline"
                >
                  Prenota ora un veicolo
                </button>
              ) : null}
            </div>
          ) : (
            <div className="divide-y divide-[#e4e7ec]">
              {activeBookings.slice(0, 5).map((booking) => {
                const v = vehicleMap.get(booking.vehicleId);
                const d = driverMap.get(booking.driverId);
                return (
                  <div
                    key={booking.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#fafbfc] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <VehicleThumb
                        src={v?.immagineUrl}
                        alt={v ? `${v.marca} ${v.modello}` : 'Veicolo'}
                        plate={v?.targa}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#111827] truncate">
                            {v ? `${v.marca} ${v.modello}` : 'Veicolo rimosso'}
                          </span>
                          <span className="plate-text text-xs text-[#5b6472]">{v?.targa}</span>
                        </div>
                        <p className="text-xs text-[#5b6472] mt-0.5 truncate">
                          {d ? `${d.nome} ${d.cognome}` : 'Autista non trovato'} · {booking.destinazione}
                        </p>
                      </div>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <StatusText
                        label={booking.stato === 'in_corso' ? 'In uso' : 'Prenotata'}
                        tone={booking.stato === 'in_corso' ? 'warn' : 'info'}
                      />
                      <p className="text-xs font-mono tabular-nums text-[#667085] mt-0.5">
                        {formatDateTime(booking.dataInizio)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#e4e7ec]">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Scadenze imminenti</h3>
              <p className="text-xs text-[#5b6472] mt-0.5">Revisioni, polizze, bollo, tagliandi, patenti e CQC</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('scadenziario')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af] whitespace-nowrap shrink-0"
            >
              Apri
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {urgentDeadlines.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-[#5b6472]">Nessuna scadenza urgente rispetto alle soglie impostate.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#e4e7ec]">
              {urgentDeadlines.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.targetSection)}
                  className="w-full text-left flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-[#fafbfc] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#5b6472] truncate">
                      {DEADLINE_CATEGORY_LABELS[item.categoria]} · {item.sottotitolo}
                    </p>
                    <p className="text-sm font-semibold text-[#111827] mt-0.5 truncate">
                      {item.titolo}
                      {item.targa ? ` · ${item.targa}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusText
                      label={
                        item.days < 0
                          ? `Scaduta (${Math.abs(item.days)}g)`
                          : item.days === 0
                            ? 'Oggi'
                            : `Tra ${item.days} gg`
                      }
                      tone={item.stato === 'scaduto' ? 'danger' : 'warn'}
                    />
                    <p className="text-xs font-mono tabular-nums text-[#667085] mt-0.5">
                      {formatDate(item.dataScadenza)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Fleet snapshot strip */}
      <section className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#e4e7ec]">
          <div>
            <h3 className="text-base font-semibold text-[#111827]">Veicoli pronti all’uso</h3>
            <p className="text-xs text-[#5b6472] mt-0.5">
              Disponibilità immediata presso le sedi aziendali
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('veicoli')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af] whitespace-nowrap shrink-0"
          >
            Elenco completo
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-[#e4e7ec]">
          {activeVehicles
            .filter((v) => v.stato === 'disponibile')
            .slice(0, 3)
            .map((v) => (
              <div key={v.id} className="bg-white p-5 flex items-center gap-4">
                <VehicleThumb
                  src={v.immagineUrl}
                  alt={`${v.marca} ${v.modello}`}
                  plate={v.targa}
                  className="w-24 h-18"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#111827] truncate">
                    {v.marca} {v.modello}
                  </p>
                  <p className="plate-text text-xs text-[#5b6472] mt-0.5">{v.targa}</p>
                  <p className="text-xs text-[#667085] mt-1 font-mono tabular-nums">
                    {v.sede} · {formatKm(v.kmAttuali)}
                  </p>
                </div>
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}
