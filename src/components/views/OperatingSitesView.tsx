import React, { useMemo, useState } from 'react';
import { Building2, ChevronRight, MapPin, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { OperatingSite, Vehicle } from '../../types/fleet';
import { createId, todayISO } from '../../lib/format';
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

const COUNTRY_SUGGESTIONS = [
  'Italia',
  'Svizzera',
  'Francia',
  'Germania',
  'Austria',
  'Spagna',
];

export function OperatingSitesView({
  sites,
  vehicles,
  canEdit,
  onSaveSite,
  onDeleteSite,
  onSelectSite,
}: {
  sites: OperatingSite[];
  vehicles: Vehicle[];
  canEdit: boolean;
  onSaveSite: (site: OperatingSite, isCreate: boolean) => void;
  onDeleteSite: (id: string) => void;
  onSelectSite?: (site: OperatingSite) => void;
}) {
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<OperatingSite | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OperatingSite | null>(null);

  const vehicleCountBySite = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of vehicles) {
      if (v.stato === 'dismesso') continue;
      if (v.sedeId) {
        map.set(v.sedeId, (map.get(v.sedeId) || 0) + 1);
      } else {
        const match = sites.find(
          (s) => s.nome.trim().toLowerCase() === (v.sede || '').trim().toLowerCase(),
        );
        if (match) {
          map.set(match.id, (map.get(match.id) || 0) + 1);
        }
      }
    }
    return map;
  }, [vehicles, sites]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...sites]
      .filter((s) => {
        if (!showInactive && !s.attiva) return false;
        if (!q) return true;
        return (
          s.nome.toLowerCase().includes(q) ||
          (s.citta || '').toLowerCase().includes(q) ||
          (s.indirizzo || '').toLowerCase().includes(q) ||
          (s.paese || '').toLowerCase().includes(q) ||
          (s.referente || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.attiva !== b.attiva) return a.attiva ? -1 : 1;
        return a.nome.localeCompare(b.nome);
      });
  }, [sites, search, showInactive]);

  const activeCount = sites.filter((s) => s.attiva).length;
  const inactiveCount = sites.length - activeCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0c1e35]">Sedi operative</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Anagrafica sedi assegnabili ai veicoli della flotta con paese di riferimento per regole e sinistri.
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
            Nuova sede operativa
          </button>
        ) : null}
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-[#e4e7ec] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#e4e7ec]">
        <div className="p-4">
          <p className="text-xs text-[#667085]">Sedi totali</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0c1e35] mt-1">
            {sites.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#667085]">Attive</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#15803d] mt-1">
            {activeCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#667085]">Disattive</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#5b6472] mt-1">
            {inactiveCount}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca sede, città, paese o referente..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#0b63e5]"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-[#475467] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="w-4 h-4 rounded border-[#d0d5dd] accent-[#0b63e5]"
          />
          Mostra anche sedi disattive
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessuna sede operativa registrata"
          description="Crea le sedi aziendali (es. Sede Milano, Filiale Svizzera) per poterle assegnare ai veicoli e adattare automaticamente l’assistente Regole & Sinistri."
          actionLabel={canEdit ? 'Crea prima sede' : undefined}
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
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Sede operativa</th>
                  <th className="py-3 px-4">Indirizzo / Città</th>
                  <th className="py-3 px-4">Paese</th>
                  <th className="py-3 px-4">Referente</th>
                  <th className="py-3 px-4 text-right">Veicoli</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((s) => {
                  const vehCount = vehicleCountBySite.get(s.id) || 0;
                  return (
                    <tr
                      key={s.id}
                      onClick={() => onSelectSite?.(s)}
                      className={`hover:bg-[#f4f7fc] transition-colors ${
                        onSelectSite ? 'cursor-pointer group' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-2.5">
                          <Building2 className="w-4 h-4 text-[#0b63e5] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0c1e35] group-hover:text-[#0b63e5] transition-colors inline-flex items-center gap-1">
                              {s.nome}
                              {onSelectSite ? (
                                <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[#0b63e5]" />
                              ) : null}
                            </p>
                            {s.note ? (
                              <p className="text-xs text-[#667085] truncate max-w-[240px]">
                                {s.note}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#344054]">
                        {[s.indirizzo, s.citta].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#344054] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#667085]" />
                          {s.paese}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#344054]">{s.referente || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        <span
                          title={onSelectSite ? `Vedi i veicoli di ${s.nome}` : undefined}
                          className={onSelectSite ? 'text-[#0b63e5] group-hover:underline' : 'text-[#0c1e35]'}
                        >
                          {vehCount}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={s.attiva ? 'Attiva' : 'Disattiva'}
                          tone={s.attiva ? 'ok' : 'neutral'}
                        />
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(s);
                                setFormOpen(true);
                              }}
                              title="Modifica sede"
                              className="p-1.5 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              title="Elimina sede"
                              className="p-1.5 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#98a2b3]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SiteFormModal
        open={formOpen}
        initial={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(site, isCreate) => {
          onSaveSite(site, isCreate);
          setFormOpen(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina sede operativa"
        description={
          deleteTarget
            ? `Vuoi eliminare la sede "${deleteTarget.nome}"? I veicoli già assegnati manterranno comunque il nome testuale storico della sede.`
            : ''
        }
        confirmLabel="Elimina sede"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteSite(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

function SiteFormModal({
  open,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: OperatingSite | null;
  onClose: () => void;
  onSave: (site: OperatingSite, isCreate: boolean) => void;
}) {
  const [nome, setNome] = useState('');
  const [indirizzo, setIndirizzo] = useState('');
  const [citta, setCitta] = useState('');
  const [paese, setPaese] = useState('Italia');
  const [referente, setReferente] = useState('');
  const [note, setNote] = useState('');
  const [attiva, setAttiva] = useState(true);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setNome(initial.nome);
      setIndirizzo(initial.indirizzo || '');
      setCitta(initial.citta || '');
      setPaese(initial.paese || 'Italia');
      setReferente(initial.referente || '');
      setNote(initial.note || '');
      setAttiva(initial.attiva);
    } else {
      setNome('');
      setIndirizzo('');
      setCitta('');
      setPaese('Italia');
      setReferente('');
      setNote('');
      setAttiva(true);
    }
    setError('');
  }, [open, initial]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim() || !paese.trim()) {
      setError('Nome sede e paese sono obbligatori.');
      return;
    }
    onSave(
      {
        id: initial?.id || createId('site'),
        nome: nome.trim(),
        indirizzo: indirizzo.trim() || undefined,
        citta: citta.trim() || undefined,
        paese: paese.trim(),
        referente: referente.trim() || undefined,
        note: note.trim() || undefined,
        attiva,
        createdAt: initial?.createdAt || todayISO(),
      },
      !initial,
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica sede operativa' : 'Nuova sede operativa'}
      subtitle="Il paese configurato guida automaticamente l’assistente Regole & Sinistri dei veicoli assegnati."
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="operating-site-form" className={btnPrimaryClass}>
            {initial ? 'Salva modifiche' : 'Crea sede'}
          </button>
        </>
      }
    >
      <form id="operating-site-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <Field label="Nome sede" required>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="es. Sede principale Milano"
            className={inputClass}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Città">
            <input
              value={citta}
              onChange={(e) => setCitta(e.target.value)}
              placeholder="es. Milano"
              className={inputClass}
            />
          </Field>
          <Field label="Paese" required>
            <input
              list="flitco-countries"
              value={paese}
              onChange={(e) => setPaese(e.target.value)}
              placeholder="es. Italia"
              className={inputClass}
            />
            <datalist id="flitco-countries">
              {COUNTRY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field label="Indirizzo">
          <input
            value={indirizzo}
            onChange={(e) => setIndirizzo(e.target.value)}
            placeholder="es. Via Roma 12"
            className={inputClass}
          />
        </Field>

        <Field label="Referente sede">
          <input
            value={referente}
            onChange={(e) => setReferente(e.target.value)}
            placeholder="es. Nome Cognome / interno"
            className={inputClass}
          />
        </Field>

        <label className="flex items-center gap-2.5 text-sm text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={attiva}
            onChange={(e) => setAttiva(e.target.checked)}
            className="w-4 h-4 rounded border-[#d0d5dd] accent-[#0b63e5]"
          />
          Sede attiva (selezionabile per i veicoli)
        </label>

        <Field label="Note">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Orari ritiro chiavi, parcheggio o riferimenti interni..."
            className={inputClass}
          />
        </Field>
      </form>
    </Modal>
  );
}
