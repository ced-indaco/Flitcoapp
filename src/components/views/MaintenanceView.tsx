import React, { useMemo, useState } from 'react';
import { Check, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  MaintenanceRecord,
  MaintenanceStatus,
  MaintenanceType,
  Vehicle,
  VehicleStatus,
} from '../../types/fleet';
import { SCADENZIARIO_PDF_URL } from '../../data/flitcoFleet';
import { createId, formatDate, formatEuro, formatKm, todayISO } from '../../lib/format';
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

const VEHICLE_STATUS_META: Record<
  VehicleStatus,
  { label: string; tone: 'ok' | 'info' | 'warn' | 'danger' | 'neutral' }
> = {
  disponibile: { label: 'Disponibile', tone: 'ok' },
  prenotato: { label: 'Assegnato', tone: 'info' },
  in_uso: { label: 'In uso', tone: 'warn' },
  manutenzione: { label: 'In officina', tone: 'danger' },
  dismesso: { label: 'Dismesso', tone: 'neutral' },
};

function calcDowntimeDays(start?: string, end?: string): number | null {
  if (!start || !end) return null;
  const s = new Date(`${start}T12:00:00`);
  const e = new Date(`${end}T12:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return null;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
}

export function MaintenanceView({
  records,
  vehicles,
  canEdit,
  onSave,
  onDelete,
  openNewTrigger,
  onConsumeNewTrigger,
}: {
  records: MaintenanceRecord[];
  vehicles: Vehicle[];
  canEdit: boolean;
  onSave: (record: MaintenanceRecord, syncWorkshopStatus?: 'manutenzione' | 'disponibile') => void;
  onDelete: (id: string) => void;
  openNewTrigger?: boolean;
  onConsumeNewTrigger?: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'tutti' | MaintenanceStatus>('tutti');
  const [typeFilter, setTypeFilter] = useState<'tutti' | MaintenanceType>('tutti');
  const [vehicleFilter, setVehicleFilter] = useState('tutti');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceRecord | null>(null);

  React.useEffect(() => {
    if (openNewTrigger) {
      setEditing(null);
      setFormOpen(true);
      onConsumeNewTrigger?.();
    }
  }, [openNewTrigger, onConsumeNewTrigger]);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const filtered = useMemo(
    () =>
      records
        .filter((r) => (statusFilter === 'tutti' ? true : r.stato === statusFilter))
        .filter((r) => {
          if (typeFilter === 'tutti') return true;
          const kind: MaintenanceType = r.tipoIntervento || 'ordinaria';
          return kind === typeFilter;
        })
        .filter((r) => (vehicleFilter === 'tutti' ? true : r.vehicleId === vehicleFilter))
        .sort((a, b) => {
          const cmp = (a.data || '9999-12-31').localeCompare(b.data || '9999-12-31');
          if (cmp !== 0) return cmp;
          const plateA = vehicleMap.get(a.vehicleId)?.targa || '';
          const plateB = vehicleMap.get(b.vehicleId)?.targa || '';
          return plateA.localeCompare(plateB);
        }),
    [records, statusFilter, typeFilter, vehicleFilter, vehicleMap],
  );

  const kpis = useMemo(() => {
    let totalSpent = 0;
    let ordinaria = 0;
    let straordinaria = 0;
    let downtimeDays = 0;
    for (const r of filtered) {
      const c = r.costo || 0;
      totalSpent += c;
      if (r.tipoIntervento === 'straordinaria') straordinaria += c;
      else ordinaria += c;
      downtimeDays += r.giorniFermo || 0;
    }
    const inWorkshop = vehicles.filter((v) => v.stato === 'manutenzione').length;
    return { totalSpent, ordinaria, straordinaria, downtimeDays, inWorkshop };
  }, [filtered, vehicles]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
            Tagliandi e manutenzioni
          </h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Storico interventi ordinari e straordinari, officina, costi e giorni di fermo macchina con blocco prenotazioni automatico.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={SCADENZIARIO_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={btnSecondaryClass}
          >
            <FileText className="w-4 h-4" />
            Scadenziario PDF
          </a>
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
              Nuovo intervento
            </button>
          ) : null}
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#e4e7ec] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#e4e7ec]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Spesa totale filtrata</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {formatEuro(kpis.totalSpent)}
          </p>
          <p className="text-xs text-[#667085] mt-1">{filtered.length} interventi</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Ordinaria</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {formatEuro(kpis.ordinaria)}
          </p>
          <p className="text-xs text-[#667085] mt-1">Tagliandi programmati</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Straordinaria</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#b45309] mt-1.5">
            {formatEuro(kpis.straordinaria)}
          </p>
          <p className="text-xs text-[#667085] mt-1">Guasti e riparazioni</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#5b6472]">Fermo macchina</p>
          <p
            className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums mt-1.5 ${
              kpis.inWorkshop > 0 ? 'text-[#b91c1c]' : 'text-[#111827]'
            }`}
          >
            {kpis.downtimeDays} gg
          </p>
          <p className="text-xs text-[#667085] mt-1">
            {kpis.inWorkshop} {kpis.inWorkshop === 1 ? 'veicolo in officina' : 'veicoli in officina'} ora
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
          {(['tutti', 'programmato', 'completato'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              {st === 'tutti' ? 'Tutti' : st === 'programmato' ? 'Programmati' : 'Completati'}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
          {(['tutti', 'ordinaria', 'straordinaria'] as const).map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => setTypeFilter(tp)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                typeFilter === tp ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              {tp === 'tutti' ? 'Tutte' : tp === 'ordinaria' ? 'Ordinaria' : 'Straordinaria'}
            </button>
          ))}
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
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessun intervento registrato"
          description="Pianifica un tagliando ordinario oppure registra una riparazione straordinaria con giorni di fermo macchina."
          actionLabel={canEdit ? 'Aggiungi intervento' : undefined}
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
            <table className="w-full text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th
                    className="py-3 px-4"
                    title="Ordinato dalla data più imminente alla più lontana"
                  >
                    Data ↑
                  </th>
                  <th className="py-3 px-4">Veicolo e stato mezzo</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4">Intervento e officina</th>
                  <th className="py-3 px-4 text-right">Km</th>
                  <th className="py-3 px-4 text-right">Fermo</th>
                  <th className="py-3 px-4 text-right">Costo</th>
                  <th className="py-3 px-4">Esito</th>
                  {canEdit ? <th className="py-3 px-4 text-right">Azioni</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((r) => {
                  const v = vehicleMap.get(r.vehicleId);
                  const vMeta = v ? VEHICLE_STATUS_META[v.stato] : null;
                  const isExtra = r.tipoIntervento === 'straordinaria';
                  return (
                    <tr key={r.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {formatDate(r.data)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">
                          {v ? `${v.marca} ${v.modello}` : '—'}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="plate-text text-xs text-[#667085]">{v?.targa}</span>
                          {vMeta ? <StatusText label={vMeta.label} tone={vMeta.tone} /> : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={isExtra ? 'Straordinaria' : 'Ordinaria'}
                          tone={isExtra ? 'warn' : 'info'}
                        />
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <p className="text-[#111827] font-medium truncate">{r.descrizione}</p>
                        <p className="text-xs text-[#667085] truncate">
                          {r.officina}
                          {r.centroCosto ? ` · ${r.centroCosto}` : ''}
                          {r.fatturaRef ? ` · Rif. ${r.fatturaRef}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        <div>{formatKm(r.km)}</div>
                        {r.prossimoKm ? (
                          <div className="text-[11px] text-[#667085]">
                            Prox {formatKm(r.prossimoKm)}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {r.giorniFermo ? `${r.giorniFermo} gg` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatEuro(r.costo)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={r.stato === 'completato' ? 'Completato' : 'Programmato'}
                          tone={r.stato === 'completato' ? 'ok' : 'warn'}
                        />
                      </td>
                      {canEdit ? (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {r.stato === 'programmato' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onSave(
                                    { ...r, stato: 'completato' },
                                    v?.stato === 'manutenzione' ? 'disponibile' : undefined,
                                  )
                                }
                                title="Segna come completato (riporta mezzo disponibile)"
                                className="p-1.5 text-[#15803d] hover:bg-[#f0fdf4] rounded-md"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(r);
                                setFormOpen(true);
                              }}
                              title="Modifica intervento"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Elimina intervento"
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

      <MaintenanceModal
        open={formOpen}
        initial={editing}
        vehicles={vehicles}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(rec, syncWorkshopStatus) => {
          onSave(rec, syncWorkshopStatus);
          setFormOpen(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina intervento"
        description="Vuoi rimuovere definitivamente questa registrazione di manutenzione?"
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

function MaintenanceModal({
  open,
  initial,
  vehicles,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: MaintenanceRecord | null;
  vehicles: Vehicle[];
  onClose: () => void;
  onSave: (record: MaintenanceRecord, syncWorkshopStatus?: 'manutenzione' | 'disponibile') => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [data, setData] = useState(todayISO());
  const [km, setKm] = useState('0');
  const [prossimoKm, setProssimoKm] = useState('');
  const [prossimaData, setProssimaData] = useState('');
  const [officina, setOfficina] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [costo, setCosto] = useState('0');
  const [stato, setStato] = useState<MaintenanceStatus>('programmato');
  const [tipoIntervento, setTipoIntervento] = useState<MaintenanceType>('ordinaria');
  const [dataInizioFermo, setDataInizioFermo] = useState('');
  const [dataFineFermo, setDataFineFermo] = useState('');
  const [giorniFermo, setGiorniFermo] = useState('');
  const [centroCosto, setCentroCosto] = useState('');
  const [fatturaRef, setFatturaRef] = useState('');
  const [note, setNote] = useState('');
  const [syncWorkshop, setSyncWorkshop] = useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setVehicleId(initial.vehicleId);
      setData(initial.data);
      setKm(String(initial.km));
      setProssimoKm(initial.prossimoKm ? String(initial.prossimoKm) : '');
      setProssimaData(initial.prossimaData || '');
      setOfficina(initial.officina);
      setDescrizione(initial.descrizione);
      setCosto(String(initial.costo));
      setStato(initial.stato);
      setTipoIntervento(initial.tipoIntervento || 'ordinaria');
      setDataInizioFermo(initial.dataInizioFermo || '');
      setDataFineFermo(initial.dataFineFermo || '');
      setGiorniFermo(initial.giorniFermo ? String(initial.giorniFermo) : '');
      setCentroCosto(initial.centroCosto || '');
      setFatturaRef(initial.fatturaRef || '');
      setNote(initial.note || '');
      setSyncWorkshop(false);
    } else {
      const firstVeh = vehicles.find((v) => v.stato !== 'dismesso') || vehicles[0];
      setVehicleId(firstVeh?.id || '');
      setData(todayISO());
      setKm(String(firstVeh?.kmAttuali ?? 0));
      setProssimoKm(firstVeh ? String(firstVeh.kmAttuali + 15000) : '');
      setProssimaData('');
      setOfficina('');
      setDescrizione('');
      setCosto('0');
      setStato('programmato');
      setTipoIntervento('ordinaria');
      setDataInizioFermo('');
      setDataFineFermo('');
      setGiorniFermo('');
      setCentroCosto(firstVeh?.sede || '');
      setFatturaRef('');
      setNote('');
      setSyncWorkshop(false);
    }
  }, [open, initial, vehicles]);

  const handleStartFermoChange = (val: string) => {
    setDataInizioFermo(val);
    const diff = calcDowntimeDays(val, dataFineFermo);
    if (diff !== null) setGiorniFermo(String(diff));
  };

  const handleEndFermoChange = (val: string) => {
    setDataFineFermo(val);
    const diff = calcDowntimeDays(dataInizioFermo, val);
    if (diff !== null) setGiorniFermo(String(diff));
  };

  const selectedVehicle = vehicles.find((v) => v.id === vehicleId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica intervento' : 'Nuovo intervento di manutenzione'}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="maint-form" className={btnPrimaryClass}>
            Salva intervento
          </button>
        </>
      }
    >
      <form
        id="maint-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId || !descrizione.trim()) return;
          const syncTarget: 'manutenzione' | 'disponibile' | undefined = syncWorkshop
            ? stato === 'completato'
              ? 'disponibile'
              : 'manutenzione'
            : undefined;
          onSave(
            {
              id: initial?.id || createId('mnt'),
              vehicleId,
              data,
              km: Number(km) || 0,
              prossimoKm: prossimoKm ? Number(prossimoKm) : undefined,
              prossimaData: prossimaData || undefined,
              officina: officina.trim() || 'Officina autorizzata',
              descrizione: descrizione.trim(),
              costo: Number(costo.replace(',', '.')) || 0,
              stato,
              tipoIntervento,
              dataInizioFermo: dataInizioFermo || undefined,
              dataFineFermo: dataFineFermo || undefined,
              giorniFermo: giorniFermo ? Math.max(0, Number(giorniFermo) || 0) : undefined,
              centroCosto: centroCosto.trim() || undefined,
              fatturaRef: fatturaRef.trim() || undefined,
              note: note.trim() || undefined,
            },
            syncTarget,
          );
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Veicolo" required className="sm:col-span-2">
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputClass}>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello} ({VEHICLE_STATUS_META[v.stato].label})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tipo intervento">
            <select
              value={tipoIntervento}
              onChange={(e) => setTipoIntervento(e.target.value as MaintenanceType)}
              className={inputClass}
            >
              <option value="ordinaria">Ordinaria</option>
              <option value="straordinaria">Straordinaria</option>
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Stato intervento">
            <select
              value={stato}
              onChange={(e) => setStato(e.target.value as MaintenanceStatus)}
              className={inputClass}
            >
              <option value="programmato">Programmato / In officina</option>
              <option value="completato">Completato</option>
            </select>
          </Field>
          <Field label="Data intervento" required>
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Officina">
            <input
              value={officina}
              onChange={(e) => setOfficina(e.target.value)}
              placeholder="Nome officina"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Descrizione intervento" required>
          <input
            value={descrizione}
            onChange={(e) => setDescrizione(e.target.value)}
            placeholder="es. Cambio olio, filtri o sostituzione frizione"
            className={inputClass}
          />
        </Field>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Km attuali">
            <input
              type="number"
              value={km}
              onChange={(e) => setKm(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Prossimo km">
            <input
              type="number"
              value={prossimoKm}
              onChange={(e) => setProssimoKm(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Prossima data">
            <input
              type="date"
              value={prossimaData}
              onChange={(e) => setProssimaData(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Costo (€)">
            <input
              type="text"
              inputMode="decimal"
              value={costo}
              onChange={(e) => setCosto(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>

        <div className="p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec] space-y-3">
          <p className="text-xs font-semibold text-[#0c1e35]">Fermo macchina e disponibilità veicolo</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Inizio fermo">
              <input
                type="date"
                value={dataInizioFermo}
                onChange={(e) => handleStartFermoChange(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Fine fermo">
              <input
                type="date"
                value={dataFineFermo}
                onChange={(e) => handleEndFermoChange(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Giorni di fermo">
              <input
                type="number"
                min={0}
                value={giorniFermo}
                onChange={(e) => setGiorniFermo(e.target.value)}
                placeholder="0"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
          </div>
          {selectedVehicle && selectedVehicle.stato !== 'dismesso' ? (
            <label className="flex items-start gap-2.5 text-xs text-[#344054] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={syncWorkshop}
                onChange={(e) => setSyncWorkshop(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#0b63e5]"
              />
              <span>
                {stato === 'completato'
                  ? `Ripristina lo stato di ${selectedVehicle.targa} a «Disponibile» (prenotabile)`
                  : `Imposta ${selectedVehicle.targa} su «In officina» per impedirne la prenotazione finché è fermo`}
              </span>
            </label>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Centro di costo / Azienda">
            <input value={centroCosto} onChange={(e) => setCentroCosto(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Rif. fattura / preventivo">
            <input value={fatturaRef} onChange={(e) => setFatturaRef(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Note">
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
