import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Booking, Driver } from '../../types/fleet';
import {
  createId,
  downloadCsv,
  formatDate,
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

export function DriversView({
  drivers,
  bookings,
  canEdit,
  onSave,
  onDelete,
  openNewTrigger,
  onConsumeNewTrigger,
}: {
  drivers: Driver[];
  bookings: Booking[];
  canEdit: boolean;
  onSave: (driver: Driver) => void;
  onDelete: (id: string) => void;
  openNewTrigger?: boolean;
  onConsumeNewTrigger?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Driver | null>(null);

  React.useEffect(() => {
    if (openNewTrigger) {
      setEditing(null);
      setFormOpen(true);
      onConsumeNewTrigger?.();
    }
  }, [openNewTrigger, onConsumeNewTrigger]);

  const bookingCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bookings) {
      map.set(b.driverId, (map.get(b.driverId) || 0) + 1);
    }
    return map;
  }, [bookings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...drivers]
      .filter((d) => {
        if (!q) return true;
        return (
          d.nome.toLowerCase().includes(q) ||
          d.cognome.toLowerCase().includes(q) ||
          d.numeroPatente.toLowerCase().includes(q) ||
          d.email.toLowerCase().includes(q) ||
          d.cellulare.toLowerCase().includes(q) ||
          d.reparto.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${a.cognome} ${a.nome}`.localeCompare(`${b.cognome} ${b.nome}`));
  }, [drivers, search]);

  const handleExport = () => {
    downloadCsv(
      `flitco-autisti-${todayISO()}.csv`,
      ['Nome', 'Cognome', 'Numero patente', 'Categoria', 'Scadenza patente', 'Scadenza CQC', 'Cellulare', 'Email', 'Reparto', 'Prenotazioni'],
      filtered.map((d) => [
        d.nome,
        d.cognome,
        d.numeroPatente,
        d.categoriaPatente,
        d.scadenzaPatente,
        d.scadenzaCqc || '',
        d.cellulare,
        d.email,
        d.reparto,
        bookingCountMap.get(d.id) || 0,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Autisti</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Anagrafica completa di chi utilizza e prenota i veicoli aziendali ({drivers.length} registrati).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={handleExport} className={btnSecondaryClass}>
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
              Nuovo autista
            </button>
          ) : null}
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cerca nome, patente, email o reparto..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#1d4ed8]"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessun autista trovato"
          description="Gli utenti registrati in fase di prenotazione vengono salvati automaticamente in questa sezione."
          actionLabel={canEdit ? 'Aggiungi autista' : undefined}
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
            <table className="w-full text-left border-collapse min-w-[840px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Nome e cognome</th>
                  <th className="py-3 px-4">Numero patente</th>
                  <th className="py-3 px-4">Scadenza patente</th>
                  <th className="py-3 px-4">Cellulare</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4 text-right">Prenotazioni</th>
                  {canEdit ? <th className="py-3 px-4 text-right">Azioni</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((d) => {
                  const exp = d.scadenzaPatente ? getExpiryTone(d.scadenzaPatente) : null;
                  const count = bookingCountMap.get(d.id) || 0;
                  return (
                    <tr key={d.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">
                          {d.nome} {d.cognome}
                        </p>
                        <p className="text-xs text-[#667085]">{d.reparto}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="plate-text font-semibold text-[#111827]">{d.numeroPatente}</span>
                        <span className="text-xs text-[#667085] ml-1.5">Cat. {d.categoriaPatente}</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {d.scadenzaPatente && exp ? (
                          <div>
                            <span className="font-mono tabular-nums text-[#111827]">
                              {formatDate(d.scadenzaPatente)}
                            </span>
                            <StatusText label={exp.label} tone={exp.tone} className="block" />
                          </div>
                        ) : (
                          <span className="text-[#667085]">Non indicata</span>
                        )}
                        {d.scadenzaCqc ? (
                          <div className="mt-1 pt-1 border-t border-[#f2f4f7] text-xs">
                            <span className="text-[#667085]">CQC: </span>
                            <span className="font-mono tabular-nums text-[#344054]">
                              {formatDate(d.scadenzaCqc)}
                            </span>
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {d.cellulare}
                      </td>
                      <td className="py-3 px-4 text-[#344054]">{d.email}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                        {count}
                      </td>
                      {canEdit ? (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(d);
                                setFormOpen(true);
                              }}
                              title="Modifica autista"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(d)}
                              title="Elimina autista"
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

      <DriverModal
        open={formOpen}
        initial={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(drv) => {
          onSave(drv);
          setFormOpen(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina autista"
        description={
          deleteTarget
            ? `Vuoi rimuovere ${deleteTarget.nome} ${deleteTarget.cognome} dall'anagrafica autisti?`
            : ''
        }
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

function DriverModal({
  open,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: Driver | null;
  onClose: () => void;
  onSave: (driver: Driver) => void;
}) {
  const [nome, setNome] = useState('');
  const [cognome, setCognome] = useState('');
  const [numeroPatente, setNumeroPatente] = useState('');
  const [categoriaPatente, setCategoriaPatente] = useState('B');
  const [scadenzaPatente, setScadenzaPatente] = useState('');
  const [scadenzaCqc, setScadenzaCqc] = useState('');
  const [cellulare, setCellulare] = useState('');
  const [email, setEmail] = useState('');
  const [reparto, setReparto] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setNome(initial.nome);
      setCognome(initial.cognome);
      setNumeroPatente(initial.numeroPatente);
      setCategoriaPatente(initial.categoriaPatente);
      setScadenzaPatente(initial.scadenzaPatente);
      setScadenzaCqc(initial.scadenzaCqc || '');
      setCellulare(initial.cellulare);
      setEmail(initial.email);
      setReparto(initial.reparto);
      setNote(initial.note || '');
    } else {
      setNome('');
      setCognome('');
      setNumeroPatente('');
      setCategoriaPatente('B');
      setScadenzaPatente('');
      setScadenzaCqc('');
      setCellulare('');
      setEmail('');
      setReparto('');
      setNote('');
    }
    setError('');
  }, [open, initial]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica autista' : 'Nuovo autista'}
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="driver-form" className={btnPrimaryClass}>
            Salva autista
          </button>
        </>
      }
    >
      <form
        id="driver-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nome.trim() || !cognome.trim() || !numeroPatente.trim() || !cellulare.trim() || !email.trim()) {
            setError('Nome, cognome, numero patente, cellulare ed email sono obbligatori.');
            return;
          }
          onSave({
            id: initial?.id || createId('drv'),
            nome: nome.trim(),
            cognome: cognome.trim(),
            numeroPatente: numeroPatente.trim().toUpperCase(),
            categoriaPatente: categoriaPatente.trim() || 'B',
            scadenzaPatente,
            scadenzaCqc: scadenzaCqc || undefined,
            cellulare: cellulare.trim(),
            email: email.trim().toLowerCase(),
            reparto: reparto.trim() || 'Aziendale',
            note: note.trim() || undefined,
            createdAt: initial?.createdAt || todayISO(),
          });
        }}
        className="space-y-4"
      >
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              className={`${inputClass} plate-text`}
            />
          </Field>
          <Field label="Categoria patente">
            <input
              value={categoriaPatente}
              onChange={(e) => setCategoriaPatente(e.target.value)}
              className={inputClass}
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
          <Field label="Scadenza CQC (opzionale)">
            <input
              type="date"
              value={scadenzaCqc}
              onChange={(e) => setScadenzaCqc(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Reparto / Azienda">
            <input value={reparto} onChange={(e) => setReparto(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Cellulare" required>
            <input type="tel" value={cellulare} onChange={(e) => setCellulare(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Email" required>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Note">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
      </form>
    </Modal>
  );
}
