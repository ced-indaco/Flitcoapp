import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { InsuranceRecord, InsuranceType, Vehicle } from '../../types/fleet';
import { createId, formatDate, formatEuro, getExpiryTone, todayISO } from '../../lib/format';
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
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            className={btnPrimaryClass}
          >
            <Plus className="w-4 h-4" />
            Nuova polizza
          </button>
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
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(r);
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
  onClose,
  onSave,
}: {
  open: boolean;
  initial: InsuranceRecord | null;
  vehicles: Vehicle[];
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
  const [note, setNote] = useState('');

  React.useEffect(() => {
    if (!open) return;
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
      setNote(initial.note || '');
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
      setNote('');
    }
  }, [open, initial, vehicles]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica polizza' : 'Nuova polizza assicurativa'}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="ins-form" className={btnPrimaryClass}>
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
            note: note.trim() || undefined,
          });
        }}
        className="space-y-4"
      >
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
