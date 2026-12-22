import React, { useMemo, useState } from 'react';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { InspectionOutcome, InspectionRecord, Vehicle } from '../../types/fleet';
import { SCADENZIARIO_PDF_URL } from '../../data/flitcoFleet';
import {
  createId,
  formatDate,
  formatEuro,
  formatKm,
  getExpiryTone,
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

const OUTCOME_LABEL: Record<InspectionOutcome, string> = {
  regolare: 'Regolare',
  ripetere: 'Da ripetere',
  sospeso: 'Sospeso',
  in_attesa: 'In attesa',
};

export function InspectionsView({
  records,
  vehicles,
  canEdit,
  onSave,
  onDelete,
  openNewTrigger,
  onConsumeNewTrigger,
}: {
  records: InspectionRecord[];
  vehicles: Vehicle[];
  canEdit: boolean;
  onSave: (record: InspectionRecord) => void;
  onDelete: (id: string) => void;
  openNewTrigger?: boolean;
  onConsumeNewTrigger?: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InspectionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InspectionRecord | null>(null);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Revisioni</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Scadenziario revisioni ministeriali, esiti e centri autorizzati.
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
              Nuova revisione
            </button>
          ) : null}
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          title="Nessuna revisione registrata"
          description="Inserisci le scadenze delle revisioni per ricevere avvisi nella panoramica."
          actionLabel={canEdit ? 'Registra revisione' : undefined}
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
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Centro revisioni</th>
                  <th className="py-3 px-4">Ultima esecuzione</th>
                  <th className="py-3 px-4">Scadenza</th>
                  <th className="py-3 px-4">Stato scadenza</th>
                  <th className="py-3 px-4">Esito</th>
                  <th className="py-3 px-4 text-right">Costo</th>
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
                      <td className="py-3 px-4 text-[#344054] max-w-[220px]">
                        <p className="truncate">{r.centro}</p>
                        <p className="text-xs font-mono tabular-nums text-[#667085]">{formatKm(r.km)}</p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {formatDate(r.dataEsecuzione)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatDate(r.dataScadenza)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={exp.label} tone={exp.tone} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={OUTCOME_LABEL[r.esito]}
                          tone={
                            r.esito === 'regolare'
                              ? 'ok'
                              : r.esito === 'in_attesa'
                                ? 'warn'
                                : 'danger'
                          }
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatEuro(r.costo)}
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
                              title="Modifica revisione"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Elimina revisione"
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

      <InspectionModal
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
        title="Elimina revisione"
        description="Vuoi eliminare questa registrazione di revisione?"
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

function InspectionModal({
  open,
  initial,
  vehicles,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: InspectionRecord | null;
  vehicles: Vehicle[];
  onClose: () => void;
  onSave: (record: InspectionRecord) => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [dataEsecuzione, setDataEsecuzione] = useState(todayISO());
  const [dataScadenza, setDataScadenza] = useState('');
  const [centro, setCentro] = useState('');
  const [esito, setEsito] = useState<InspectionOutcome>('regolare');
  const [costo, setCosto] = useState('79.02');
  const [km, setKm] = useState('0');
  const [note, setNote] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setVehicleId(initial.vehicleId);
      setDataEsecuzione(initial.dataEsecuzione);
      setDataScadenza(initial.dataScadenza);
      setCentro(initial.centro);
      setEsito(initial.esito);
      setCosto(String(initial.costo));
      setKm(String(initial.km));
      setNote(initial.note || '');
    } else {
      const firstVeh = vehicles.find((v) => v.stato !== 'dismesso') || vehicles[0];
      const next = new Date();
      next.setFullYear(next.getFullYear() + 2);
      setVehicleId(firstVeh?.id || '');
      setDataEsecuzione(todayISO());
      setDataScadenza(next.toISOString().slice(0, 10));
      setCentro('');
      setEsito('regolare');
      setCosto('79.02');
      setKm(String(firstVeh?.kmAttuali ?? 0));
      setNote('');
    }
  }, [open, initial, vehicles]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica revisione' : 'Nuova revisione'}
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="insp-form" className={btnPrimaryClass}>
            Salva revisione
          </button>
        </>
      }
    >
      <form
        id="insp-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId || !dataScadenza) return;
          onSave({
            id: initial?.id || createId('rev'),
            vehicleId,
            dataEsecuzione,
            dataScadenza,
            centro: centro.trim() || 'Centro revisioni autorizzato',
            esito,
            costo: Number(costo.replace(',', '.')) || 0,
            km: Number(km) || 0,
            note: note.trim() || undefined,
          });
        }}
        className="space-y-4"
      >
        <Field label="Veicolo" required>
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputClass}>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.targa} — {v.marca} {v.modello}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Data esecuzione">
            <input
              type="date"
              value={dataEsecuzione}
              onChange={(e) => setDataEsecuzione(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Prossima scadenza" required>
            <input
              type="date"
              value={dataScadenza}
              onChange={(e) => setDataScadenza(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field label="Centro revisioni / Motorizzazione">
          <input value={centro} onChange={(e) => setCentro(e.target.value)} className={inputClass} />
        </Field>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Esito">
            <select
              value={esito}
              onChange={(e) => setEsito(e.target.value as InspectionOutcome)}
              className={inputClass}
            >
              <option value="regolare">Regolare</option>
              <option value="ripetere">Da ripetere</option>
              <option value="sospeso">Sospeso</option>
              <option value="in_attesa">In attesa</option>
            </select>
          </Field>
          <Field label="Km">
            <input
              type="number"
              value={km}
              onChange={(e) => setKm(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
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
        <Field label="Note">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
      </form>
    </Modal>
  );
}
