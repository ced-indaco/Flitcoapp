import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ShieldAlert, Wrench } from 'lucide-react';
import { Booking, Driver, Vehicle } from '../types/fleet';
import { ACTIVE_BOOKING_STATUSES, slotsOverlap, toLocalDateTimeString } from '../lib/smartBooking';
import { btnSecondaryClass } from './ui';

type CalendarMode = 'giorno' | 'settimana' | 'mese';

const WEEKDAYS_IT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d.getTime());
  next.setDate(next.getDate() + n);
  return next;
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonday(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return startOfDay(addDays(d, diff));
}

function bookingColorClass(stato: Booking['stato']): string {
  switch (stato) {
    case 'in_corso':
      return 'bg-[#fef3c7] border-[#f59e0b]/50 text-[#92400e]';
    case 'in_attesa_approvazione':
      return 'bg-[#f3e8ff] border-[#9333ea]/40 text-[#6b21a8]';
    case 'in_revisione':
      return 'bg-[#fee2e2] border-[#dc2626]/50 text-[#991b1b]';
    case 'prenotata':
      return 'bg-[#eff4ff] border-[#0b63e5]/40 text-[#0c4a6e]';
    default:
      return 'bg-[#f2f4f7] border-[#d0d5dd] text-[#475467]';
  }
}

export function BookingCalendarView({
  vehicles,
  drivers,
  bookings,
  canEdit,
  onSelectSlotForBooking,
}: {
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  canEdit: boolean;
  onSelectSlotForBooking: (vehicleId: string, start: string, end: string) => void;
}) {
  const [mode, setMode] = useState<CalendarMode>('settimana');
  const [anchorDate, setAnchorDate] = useState<Date>(() => startOfDay(new Date()));
  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('tutti');

  const activeVehicles = useMemo(
    () =>
      vehicles
        .filter((v) => v.stato !== 'dismesso')
        .filter((v) => (selectedVehicleFilter === 'tutti' ? true : v.id === selectedVehicleFilter)),
    [vehicles, selectedVehicleFilter],
  );
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const activeBookings = useMemo(
    () => bookings.filter((b) => ACTIVE_BOOKING_STATUSES.has(b.stato)),
    [bookings],
  );

  const navigate = (direction: -1 | 1) => {
    if (mode === 'giorno') setAnchorDate((d) => addDays(d, direction));
    else if (mode === 'settimana') setAnchorDate((d) => addDays(d, direction * 7));
    else setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + direction, 1));
  };

  const titleLabel = useMemo(() => {
    if (mode === 'giorno') {
      return new Intl.DateTimeFormat('it-IT', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(anchorDate);
    }
    if (mode === 'settimana') {
      const start = getMonday(anchorDate);
      const end = addDays(start, 6);
      return `${start.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' })} — ${end.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' })}`;
    }
    return new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(anchorDate);
  }, [mode, anchorDate]);

  const weekDays = useMemo(() => {
    const start = getMonday(anchorDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchorDate]);

  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const gridStart = getMonday(firstOfMonth);
    return Array.from({ length: 35 }, (_, i) => addDays(gridStart, i));
  }, [anchorDate]);

  const dayHours = useMemo(() => Array.from({ length: 13 }, (_, i) => 7 + i), []); // 07..19

  const todayKey = toYmd(new Date());

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-[#e4e7ec] rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
            {(['giorno', 'settimana', 'mese'] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                  mode === m ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472] hover:text-[#0c1e35]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Periodo precedente"
              className="p-2 rounded-lg border border-[#d0d5dd] bg-white hover:bg-[#f6f7f9] text-[#344054]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(startOfDay(new Date()))}
              className={`${btnSecondaryClass} py-1.5 px-3 text-xs`}
            >
              Oggi
            </button>
            <button
              type="button"
              onClick={() => navigate(1)}
              aria-label="Periodo successivo"
              className="p-2 rounded-lg border border-[#d0d5dd] bg-white hover:bg-[#f6f7f9] text-[#344054]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <h3 className="text-sm font-semibold text-[#0c1e35] capitalize ml-1">{titleLabel}</h3>
        </div>

        <select
          value={selectedVehicleFilter}
          onChange={(e) => setSelectedVehicleFilter(e.target.value)}
          aria-label="Filtra calendario per veicolo"
          className="px-3 py-2 text-xs bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Tutti i veicoli ({vehicles.filter((v) => v.stato !== 'dismesso').length})</option>
          {vehicles
            .filter((v) => v.stato !== 'dismesso')
            .map((v) => (
              <option key={v.id} value={v.id}>
                {v.targa} — {v.marca} {v.modello}
              </option>
            ))}
        </select>
      </div>

      {/* Legenda stati */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5b6472]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#eff4ff] border border-[#0b63e5]/50" /> Confermata
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#fef3c7] border border-[#f59e0b]/60" /> In uso
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#f3e8ff] border border-[#9333ea]/50" /> In attesa approvazione
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#fee2e2] border border-[#dc2626]/60" /> Revisione / Blocco sicurezza
        </span>
      </div>

      {mode === 'settimana' ? (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#fafbfc] border-b border-[#e4e7ec] text-xs">
                  <th className="py-2.5 px-3 text-left font-semibold text-[#5b6472] w-48">Veicolo</th>
                  {weekDays.map((day, idx) => {
                    const ymd = toYmd(day);
                    const isToday = ymd === todayKey;
                    return (
                      <th
                        key={ymd}
                        className={`py-2.5 px-2 text-center font-semibold border-l border-[#e4e7ec] ${
                          isToday ? 'text-[#0b63e5] bg-[#eff4ff]/60' : 'text-[#5b6472]'
                        }`}
                      >
                        <div>{WEEKDAYS_IT[idx]}</div>
                        <div className="font-mono text-[11px] mt-0.5">{day.getDate()}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec]">
                {activeVehicles.map((v) => {
                  const locked = Boolean(v.safetyLock?.active);
                  const inMaintenance = v.stato === 'manutenzione';
                  return (
                    <tr key={v.id} className="align-top">
                      <td className="py-2.5 px-3 bg-[#fafbfc]/50">
                        <div className="flex items-center gap-1.5">
                          <span className="plate-text text-xs font-bold text-[#0c1e35]">{v.targa}</span>
                          {locked ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-[#b91c1c] shrink-0" />
                          ) : inMaintenance ? (
                            <Wrench className="w-3.5 h-3.5 text-[#b45309] shrink-0" />
                          ) : null}
                        </div>
                        <p className="text-[11px] text-[#5b6472] truncate">{v.marca} {v.modello}</p>
                        <p className="text-[10px] text-[#667085] truncate">{v.sede}</p>
                      </td>
                      {weekDays.map((day) => {
                        const ymd = toYmd(day);
                        const dayStart = `${ymd}T00:00`;
                        const dayEnd = `${ymd}T23:59`;
                        const matching = activeBookings.filter(
                          (b) =>
                            b.vehicleId === v.id &&
                            slotsOverlap(dayStart, dayEnd, b.dataInizio, b.dataFine),
                        );
                        return (
                          <td
                            key={ymd}
                            className={`p-1.5 border-l border-[#e4e7ec] min-h-[68px] ${
                              locked
                                ? 'bg-[#fef2f2]/40'
                                : inMaintenance
                                  ? 'bg-[#fffbeb]/40'
                                  : ''
                            }`}
                          >
                            <div className="space-y-1">
                              {matching.map((b) => {
                                const drv = driverMap.get(b.driverId);
                                return (
                                  <div
                                    key={b.id}
                                    className={`px-1.5 py-1 rounded border text-[10px] leading-tight ${bookingColorClass(b.stato)}`}
                                    title={`${b.destinazione} (${b.dataInizio.slice(11, 16)}–${b.dataFine.slice(11, 16)})`}
                                  >
                                    <p className="font-semibold truncate">
                                      {drv ? `${drv.nome} ${drv.cognome.slice(0, 1)}.` : 'Autista'}
                                    </p>
                                    <p className="font-mono opacity-80 truncate">
                                      {b.dataInizio.slice(11, 16)}–{b.dataFine.slice(11, 16)}
                                    </p>
                                  </div>
                                );
                              })}
                              {locked && matching.length === 0 ? (
                                <p className="text-[10px] text-[#b91c1c] font-medium px-1">Bloccato</p>
                              ) : inMaintenance && matching.length === 0 ? (
                                <p className="text-[10px] text-[#b45309] font-medium px-1">Officina</p>
                              ) : canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const s = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0);
                                    const e = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 18, 0);
                                    onSelectSlotForBooking(
                                      v.id,
                                      toLocalDateTimeString(s),
                                      toLocalDateTimeString(e),
                                    );
                                  }}
                                  className="w-full py-1 text-[10px] text-[#667085] hover:text-[#0b63e5] hover:bg-[#eff4ff] rounded transition-colors"
                                >
                                  + Prenota
                                </button>
                              ) : null}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {mode === 'giorno' ? (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#fafbfc] border-b border-[#e4e7ec] text-[11px] font-semibold text-[#5b6472]">
                  <th className="py-2 px-3 text-left w-44">Veicolo</th>
                  {dayHours.map((h) => (
                    <th key={h} className="py-2 px-1 text-center border-l border-[#e4e7ec] font-mono">
                      {String(h).padStart(2, '0')}:00
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec]">
                {activeVehicles.map((v) => {
                  const ymd = toYmd(anchorDate);
                  const locked = Boolean(v.safetyLock?.active);
                  return (
                    <tr key={v.id}>
                      <td className="py-2 px-3 bg-[#fafbfc]/50">
                        <span className="plate-text text-xs font-bold text-[#0c1e35]">{v.targa}</span>
                        <p className="text-[11px] text-[#5b6472] truncate">{v.marca} {v.modello}</p>
                      </td>
                      {dayHours.map((h) => {
                        const slotStart = `${ymd}T${String(h).padStart(2, '0')}:00`;
                        const slotEnd = `${ymd}T${String(h + 1).padStart(2, '0')}:00`;
                        const hit = activeBookings.find(
                          (b) => b.vehicleId === v.id && slotsOverlap(slotStart, slotEnd, b.dataInizio, b.dataFine),
                        );
                        return (
                          <td key={h} className="p-0.5 border-l border-[#e4e7ec] h-11">
                            {hit ? (
                              <div
                                className={`h-full rounded border px-1 flex items-center justify-center text-[10px] font-medium truncate ${bookingColorClass(hit.stato)}`}
                                title={`${hit.destinazione} (${hit.dataInizio.slice(11, 16)}–${hit.dataFine.slice(11, 16)})`}
                              >
                                {driverMap.get(hit.driverId)?.cognome.slice(0, 5) || 'Occ.'}
                              </div>
                            ) : locked || v.stato === 'manutenzione' ? (
                              <div className="h-full rounded bg-[#fef2f2]/50" />
                            ) : canEdit ? (
                              <button
                                type="button"
                                aria-label={`Prenota ${v.targa} alle ${h}:00`}
                                onClick={() => {
                                  const s = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate(), h, 0);
                                  const e = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate(), Math.min(22, h + 2), 0);
                                  onSelectSlotForBooking(v.id, toLocalDateTimeString(s), toLocalDateTimeString(e));
                                }}
                                className="w-full h-full rounded hover:bg-[#eff4ff] transition-colors"
                              />
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {mode === 'mese' ? (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 bg-[#fafbfc] border-b border-[#e4e7ec] text-center text-xs font-semibold text-[#5b6472]">
            {WEEKDAYS_IT.map((wd) => (
              <div key={wd} className="py-2 border-l first:border-l-0 border-[#e4e7ec]">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((cell) => {
              const ymd = toYmd(cell);
              const inCurrentMonth = cell.getMonth() === anchorDate.getMonth();
              const isToday = ymd === todayKey;
              const hits = activeBookings.filter(
                (b) =>
                  (selectedVehicleFilter === 'tutti' || b.vehicleId === selectedVehicleFilter) &&
                  slotsOverlap(`${ymd}T00:00`, `${ymd}T23:59`, b.dataInizio, b.dataFine),
              );
              return (
                <div
                  key={ymd}
                  className={`min-h-[82px] sm:min-h-[94px] p-1.5 border-t border-l border-[#e4e7ec] ${
                    !inCurrentMonth ? 'bg-[#fafbfc] text-[#98a2b3]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-[11px] font-mono font-semibold w-5 h-5 rounded-full flex items-center justify-center ${
                        isToday ? 'bg-[#0b63e5] text-white' : ''
                      }`}
                    >
                      {cell.getDate()}
                    </span>
                    {hits.length > 0 ? (
                      <span className="text-[10px] font-mono text-[#5b6472]">{hits.length}</span>
                    ) : null}
                  </div>
                  <div className="space-y-0.5">
                    {hits.slice(0, 3).map((b) => {
                      const v = vehicles.find((veh) => veh.id === b.vehicleId);
                      return (
                        <div
                          key={b.id}
                          className={`px-1 py-0.5 rounded border text-[10px] truncate ${bookingColorClass(b.stato)}`}
                        >
                          {v?.targa || '—'}
                        </div>
                      );
                    })}
                    {hits.length > 3 ? (
                      <p className="text-[10px] text-[#667085] pl-1">+{hits.length - 3} altre</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
