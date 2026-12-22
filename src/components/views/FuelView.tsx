import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Driver, FuelLogRecord, Vehicle } from '../../types/fleet';
import {
  DEFAULT_FUEL_THRESHOLDS,
  FuelThresholds,
  analyzeFuelLogs,
  loadFuelThresholds,
  saveFuelThresholds,
} from '../../lib/compliance';
import {
  createId,
  downloadCsv,
  formatDate,
  formatEuro,
  formatKm,
  todayISO,
} from '../../lib/format';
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

type ConsumptionUnit = 'l100' | 'kml';

export function FuelView({
  records,
  vehicles,
  drivers,
  canEdit,
  onSave,
  onDelete,
}: {
  records: FuelLogRecord[];
  vehicles: Vehicle[];
  drivers: Driver[];
  canEdit: boolean;
  onSave: (record: FuelLogRecord) => void;
  onDelete: (id: string) => void;
}) {
  const [unit, setUnit] = useState<ConsumptionUnit>('l100');
  const [vehicleFilter, setVehicleFilter] = useState('tutti');
  const [monthFilter, setMonthFilter] = useState('tutti');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [thresholds, setThresholds] = useState<FuelThresholds>(() => loadFuelThresholds());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FuelLogRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FuelLogRecord | null>(null);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.data?.length >= 7) set.add(r.data.slice(0, 7));
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [records]);

  const { entries } = useMemo(
    () => analyzeFuelLogs(records, thresholds),
    [records, thresholds],
  );

  const filtered = useMemo(
    () =>
      entries.filter((entry) => {
        if (vehicleFilter !== 'tutti' && entry.record.vehicleId !== vehicleFilter) return false;
        if (monthFilter !== 'tutti' && !entry.record.data.startsWith(monthFilter)) return false;
        if (onlyAnomalies && !entry.hasAnyFlag) return false;
        return true;
      }),
    [entries, vehicleFilter, monthFilter, onlyAnomalies],
  );

  const kpis = useMemo(() => {
    const totalEuro = filtered.reduce((acc, e) => acc + (e.record.importoTotale || 0), 0);
    const totalLitri = filtered.reduce((acc, e) => acc + (e.record.litri || 0), 0);
    const withCons = filtered.filter((e) => e.lPer100Km !== null && e.kmPerL !== null);
    const avgL100 =
      withCons.length > 0
        ? withCons.reduce((acc, e) => acc + (e.lPer100Km || 0), 0) / withCons.length
        : null;
    const avgKmL =
      withCons.length > 0
        ? withCons.reduce((acc, e) => acc + (e.kmPerL || 0), 0) / withCons.length
        : null;
    const anomalies = filtered.filter((e) => e.hasAnyFlag).length;
    return { totalEuro, totalLitri, avgL100, avgKmL, anomalies };
  }, [filtered]);

  const handleExportCsv = () => {
    downloadCsv(
      `flitco-rifornimenti-${todayISO()}.csv`,
      [
        'Data',
        'Targa',
        'Veicolo',
        'Autista',
        'Km',
        'Litri',
        'Euro/L',
        'Totale EUR',
        'Pieno completo',
        'Delta km',
        'L/100 km',
        'km/L',
        'Carta carburante',
        'Centro di costo',
        'Stazione',
        'Anomalia',
      ],
      filtered.map((e) => {
        const v = vehicleMap.get(e.record.vehicleId);
        const d = e.record.driverId ? driverMap.get(e.record.driverId) : undefined;
        const flags = [
          e.isConsumptionAnomaly ? `Consumo +${Math.round(e.deviationPct || 0)}%` : '',
          e.isAmountOutOfRange ? 'Importo fuori fascia' : '',
          e.isPriceOutOfRange ? 'Prezzo/L fuori fascia' : '',
        ]
          .filter(Boolean)
          .join(' | ');
        return [
          e.record.data,
          v?.targa || '',
          v ? `${v.marca} ${v.modello}` : '',
          d ? `${d.nome} ${d.cognome}` : '',
          e.record.km,
          e.record.litri.toFixed(2),
          e.record.prezzoAlLitro.toFixed(3),
          e.record.importoTotale.toFixed(2),
          e.record.pienoCompleto ? 'Si' : 'No',
          e.deltaKm ?? '',
          e.lPer100Km ? e.lPer100Km.toFixed(2) : '',
          e.kmPerL ? e.kmPerL.toFixed(2) : '',
          e.record.cartaCarburante || '',
          e.record.centroCosto || '',
          e.record.stazione || '',
          flags,
        ];
      }),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
            Rifornimenti e consumi
          </h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Confronto automatico tra pieni consecutivi per rilevare scostamenti anomali e spese carta carburante fuori fascia.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className={btnSecondaryClass}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Soglie controllo
          </button>
          <button type="button" onClick={handleExportCsv} className={btnSecondaryClass}>
            <Download className="w-4 h-4" />
            Esporta CSV
          </button>
          {canEdit ? (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
              className={btnPrimaryClass}
            >
              <Plus className="w-4 h-4" />
              Nuovo rifornimento
            </button>
          ) : null}
        </div>
      </div>

      {settingsOpen ? (
        <section className="bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0c1e35]">
                Parametri di segnalazione automatica
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                I rifornimenti che superano queste soglie vengono evidenziati nella tabella.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const defaults = { ...DEFAULT_FUEL_THRESHOLDS };
                saveFuelThresholds(defaults);
                setThresholds(defaults);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5b6472] hover:text-[#111827]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Predefinite
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Scostamento consumo anomalo (+%)">
              <input
                type="number"
                min={5}
                max={200}
                value={thresholds.anomalyPct}
                onChange={(e) => {
                  const next = {
                    ...thresholds,
                    anomalyPct: Math.max(5, Math.min(200, Number(e.target.value) || 25)),
                  };
                  saveFuelThresholds(next);
                  setThresholds(next);
                }}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Massimale carta per rifornimento (€)">
              <input
                type="number"
                min={10}
                step={5}
                value={thresholds.maxAmountEuro}
                onChange={(e) => {
                  const next = {
                    ...thresholds,
                    maxAmountEuro: Math.max(10, Number(e.target.value) || 150),
                  };
                  saveFuelThresholds(next);
                  setThresholds(next);
                }}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Soglia prezzo carburante (€/L)">
              <input
                type="number"
                min={0.5}
                step={0.05}
                value={thresholds.maxPricePerLiter}
                onChange={(e) => {
                  const next = {
                    ...thresholds,
                    maxPricePerLiter: Math.max(0.5, Number(e.target.value) || 2.2),
                  };
                  saveFuelThresholds(next);
                  setThresholds(next);
                }}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
          </div>
        </section>
      ) : null}

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#e4e7ec] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#e4e7ec]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Spesa carburante</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {formatEuro(kpis.totalEuro)}
          </p>
          <p className="text-xs text-[#667085] mt-1">{filtered.length} rifornimenti</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Litri erogati</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {kpis.totalLitri.toLocaleString('it-IT', { maximumFractionDigits: 1 })} L
          </p>
          <p className="text-xs text-[#667085] mt-1">
            Media{' '}
            {kpis.totalLitri > 0
              ? `${(kpis.totalEuro / kpis.totalLitri).toFixed(3)} €/L`
              : '—'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">
            Consumo medio ({unit === 'l100' ? 'L/100 km' : 'km/L'})
          </p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {unit === 'l100'
              ? kpis.avgL100 !== null
                ? kpis.avgL100.toFixed(1)
                : '—'
              : kpis.avgKmL !== null
                ? kpis.avgKmL.toFixed(1)
                : '—'}
          </p>
          <p className="text-xs text-[#667085] mt-1">Calcolato tra pieni completi</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Anomalie rilevate</p>
          <p
            className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums mt-1.5 ${
              kpis.anomalies > 0 ? 'text-[#b91c1c]' : 'text-[#15803d]'
            }`}
          >
            {kpis.anomalies}
          </p>
          <p className="text-xs text-[#667085] mt-1">
            +{thresholds.anomalyPct}% o oltre {formatEuro(thresholds.maxAmountEuro, 0)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
          <button
            type="button"
            onClick={() => setUnit('l100')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              unit === 'l100' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            L/100 km
          </button>
          <button
            type="button"
            onClick={() => setUnit('kml')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              unit === 'kml' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            km/L
          </button>
        </div>

        <select
          value={vehicleFilter}
          onChange={(e) => setVehicleFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Tutti i veicoli</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.targa} — {v.marca} {v.modello}
            </option>
          ))}
        </select>

        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Tutti i mesi</option>
          {monthOptions.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#344054] bg-white border border-[#d0d5dd] rounded-lg cursor-pointer">
          <input
            type="checkbox"
            checked={onlyAnomalies}
            onChange={(e) => setOnlyAnomalies(e.target.checked)}
            className="w-3.5 h-3.5 accent-[#b91c1c]"
          />
          Solo anomalie
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessun rifornimento registrato"
          description="Inserisci almeno due pieni completi dello stesso veicolo per calcolare automaticamente il consumo medio e gli scostamenti."
          actionLabel={canEdit ? 'Registra rifornimento' : undefined}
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
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Autista / Carta</th>
                  <th className="py-3 px-4 text-right">Km</th>
                  <th className="py-3 px-4 text-right">Litri</th>
                  <th className="py-3 px-4 text-right">€/L</th>
                  <th className="py-3 px-4 text-right">Totale</th>
                  <th className="py-3 px-4 text-right">
                    Consumo ({unit === 'l100' ? 'L/100km' : 'km/L'})
                  </th>
                  <th className="py-3 px-4">Controllo</th>
                  {canEdit ? <th className="py-3 px-4 text-right">Azioni</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((entry) => {
                  const r = entry.record;
                  const v = vehicleMap.get(r.vehicleId);
                  const d = r.driverId ? driverMap.get(r.driverId) : undefined;
                  return (
                    <tr
                      key={r.id}
                      className={
                        entry.hasAnyFlag
                          ? 'bg-[#fef2f2]/40 hover:bg-[#fef2f2]/70'
                          : 'hover:bg-[#fafbfc]'
                      }
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {formatDate(r.data)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">
                          {v ? `${v.marca} ${v.modello}` : '—'}
                        </p>
                        <p className="plate-text text-xs text-[#667085]">
                          {v?.targa}
                          {r.centroCosto ? ` · ${r.centroCosto}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 max-w-[190px]">
                        <p className="text-[#344054] truncate">
                          {d ? `${d.nome} ${d.cognome}` : '—'}
                        </p>
                        <p className="text-xs text-[#667085] truncate">
                          {r.cartaCarburante || r.stazione || (r.pienoCompleto ? 'Pieno completo' : 'Parziale')}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        <div>{formatKm(r.km)}</div>
                        {entry.deltaKm ? (
                          <div className="text-[11px] text-[#667085]">
                            +{entry.deltaKm.toLocaleString('it-IT')} km
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {r.litri.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} L
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                          entry.isPriceOutOfRange ? 'text-[#b91c1c] font-semibold' : 'text-[#5b6472]'
                        }`}
                      >
                        {r.prezzoAlLitro.toFixed(3)} €
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          entry.isAmountOutOfRange ? 'text-[#b91c1c]' : 'text-[#111827]'
                        }`}
                      >
                        {formatEuro(r.importoTotale)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {entry.lPer100Km !== null && entry.kmPerL !== null ? (
                          <div>
                            <span
                              className={
                                entry.isConsumptionAnomaly
                                  ? 'text-[#b91c1c] font-bold'
                                  : 'text-[#111827] font-semibold'
                              }
                            >
                              {unit === 'l100'
                                ? entry.lPer100Km.toFixed(1)
                                : entry.kmPerL.toFixed(1)}
                            </span>
                            {entry.deviationPct !== null ? (
                              <span
                                className={`block text-[11px] ${
                                  entry.isConsumptionAnomaly
                                    ? 'text-[#b91c1c] font-medium'
                                    : 'text-[#667085]'
                                }`}
                              >
                                {entry.deviationPct >= 0 ? '+' : ''}
                                {Math.round(entry.deviationPct)}% vs media
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-[#667085]">
                            {r.pienoCompleto ? '1° pieno' : 'Parziale'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {entry.hasAnyFlag ? (
                          <div className="space-y-0.5">
                            {entry.isConsumptionAnomaly ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#b91c1c]">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Consumo anomalo
                              </span>
                            ) : null}
                            {entry.isAmountOutOfRange ? (
                              <StatusText label="Carta oltre soglia" tone="danger" className="block" />
                            ) : null}
                            {entry.isPriceOutOfRange ? (
                              <StatusText label="€/L fuori fascia" tone="warn" className="block" />
                            ) : null}
                          </div>
                        ) : (
                          <StatusText label="Regolare" tone="ok" />
                        )}
                      </td>
                      {canEdit ? (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(r);
                                setFormOpen(true);
                              }}
                              title="Modifica rifornimento"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Elimina rifornimento"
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

      <FuelLogModal
        open={formOpen}
        initial={editing}
        vehicles={vehicles}
        drivers={drivers}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(rec) => {
          onSave(rec);
          setFormOpen(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina rifornimento"
        description="Vuoi rimuovere definitivamente questa registrazione carburante?"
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

function FuelLogModal({
  open,
  initial,
  vehicles,
  drivers,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: FuelLogRecord | null;
  vehicles: Vehicle[];
  drivers: Driver[];
  onClose: () => void;
  onSave: (record: FuelLogRecord) => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [data, setData] = useState(todayISO());
  const [km, setKm] = useState('');
  const [litri, setLitri] = useState('');
  const [importoTotale, setImportoTotale] = useState('');
  const [pienoCompleto, setPienoCompleto] = useState(true);
  const [cartaCarburante, setCartaCarburante] = useState('');
  const [stazione, setStazione] = useState('');
  const [centroCosto, setCentroCosto] = useState('');
  const [note, setNote] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setVehicleId(initial.vehicleId);
      setDriverId(initial.driverId || '');
      setData(initial.data);
      setKm(String(initial.km));
      setLitri(String(initial.litri));
      setImportoTotale(String(initial.importoTotale));
      setPienoCompleto(initial.pienoCompleto);
      setCartaCarburante(initial.cartaCarburante || '');
      setStazione(initial.stazione || '');
      setCentroCosto(initial.centroCosto || '');
      setNote(initial.note || '');
    } else {
      const firstVeh = vehicles.find((v) => v.stato !== 'dismesso') || vehicles[0];
      setVehicleId(firstVeh?.id || '');
      setDriverId('');
      setData(todayISO());
      setKm(String(firstVeh?.kmAttuali ?? 0));
      setLitri('');
      setImportoTotale('');
      setPienoCompleto(true);
      setCartaCarburante('');
      setStazione('');
      setCentroCosto(firstVeh?.sede || '');
      setNote('');
    }
  }, [open, initial, vehicles]);

  const parsedLitri = Number(litri.replace(',', '.')) || 0;
  const parsedTotale = Number(importoTotale.replace(',', '.')) || 0;
  const computedPrice = parsedLitri > 0 ? parsedTotale / parsedLitri : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica rifornimento' : 'Nuovo rifornimento'}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="fuel-form" className={btnPrimaryClass}>
            Salva rifornimento
          </button>
        </>
      }
    >
      <form
        id="fuel-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId || !data || parsedLitri <= 0 || parsedTotale <= 0) return;
          onSave({
            id: initial?.id || createId('ful'),
            vehicleId,
            driverId: driverId || undefined,
            data,
            km: Number(km) || 0,
            litri: Number(parsedLitri.toFixed(2)),
            importoTotale: Number(parsedTotale.toFixed(2)),
            prezzoAlLitro: Number(computedPrice.toFixed(3)),
            pienoCompleto,
            cartaCarburante: cartaCarburante.trim() || undefined,
            stazione: stazione.trim() || undefined,
            centroCosto: centroCosto.trim() || undefined,
            note: note.trim() || undefined,
          });
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Veicolo" required>
            <select
              value={vehicleId}
              onChange={(e) => {
                const nextId = e.target.value;
                setVehicleId(nextId);
                if (!initial) {
                  const v = vehicles.find((item) => item.id === nextId);
                  if (v) {
                    setKm(String(v.kmAttuali));
                    if (!centroCosto) setCentroCosto(v.sede);
                  }
                }
              }}
              className={inputClass}
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Autista">
            <select
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              className={inputClass}
            >
              <option value="">Non specificato</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome} {d.cognome} ({d.reparto})
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Data" required>
            <input
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Km odometro" required>
            <input
              type="number"
              min={0}
              value={km}
              onChange={(e) => setKm(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Litri erogati" required>
            <input
              type="text"
              inputMode="decimal"
              value={litri}
              onChange={(e) => setLitri(e.target.value)}
              placeholder="es. 48,5"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Importo totale (€)" required>
            <input
              type="text"
              inputMode="decimal"
              value={importoTotale}
              onChange={(e) => setImportoTotale(e.target.value)}
              placeholder="es. 89,90"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 rounded-lg bg-[#fafbfc] border border-[#e4e7ec]">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-[#111827] cursor-pointer">
            <input
              type="checkbox"
              checked={pienoCompleto}
              onChange={(e) => setPienoCompleto(e.target.checked)}
              className="w-4 h-4 accent-[#0b63e5]"
            />
            Pieno completo (usato per calcolo consumi)
          </label>
          <div className="text-right">
            <span className="text-xs text-[#5b6472] block">Prezzo calcolato</span>
            <span className="font-mono tabular-nums font-bold text-[#0c1e35]">
              {computedPrice > 0 ? `${computedPrice.toFixed(3)} €/L` : '—'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Carta carburante">
            <input
              value={cartaCarburante}
              onChange={(e) => setCartaCarburante(e.target.value)}
              placeholder="es. IP Plus ****4812"
              className={inputClass}
            />
          </Field>
          <Field label="Centro di costo / Azienda">
            <input
              value={centroCosto}
              onChange={(e) => setCentroCosto(e.target.value)}
              placeholder="es. Sede centrale"
              className={inputClass}
            />
          </Field>
          <Field label="Stazione / Gestore">
            <input
              value={stazione}
              onChange={(e) => setStazione(e.target.value)}
              placeholder="es. Eni A4 Brescia"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Note">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Eventuali anomalie, ricevuta..."
            className={inputClass}
          />
        </Field>
      </form>
    </Modal>
  );
}
