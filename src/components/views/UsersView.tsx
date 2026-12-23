import React, { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { AccessRole, AppUser } from '../../types/fleet';
import { ADMIN_EMAIL, ADMIN_EMAILS, isAdminEmail } from '../../lib/firebase';
import { todayISO } from '../../lib/format';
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

const ROLE_META: Record<AccessRole, { label: string; description: string; tone: 'ok' | 'info' | 'warn' | 'neutral' }> = {
  admin: {
    label: 'Admin',
    description: 'Accesso completo e gestione utenti (CED e Raniero Romagnoli)',
    tone: 'info',
  },
  gestione: {
    label: 'Gestione',
    description: 'Accesso completo con creazione, modifica ed eliminazione schede',
    tone: 'ok',
  },
  prenotazioni: {
    label: 'Prenotazioni',
    description: 'Accesso limitato alla sola sezione Prenotazioni (desktop e smartphone)',
    tone: 'warn',
  },
  base: {
    label: 'Base',
    description: 'Consultazione in sola lettura senza possibilità di modifica',
    tone: 'neutral',
  },
};

export function UsersView({
  users,
  isAdmin,
  onSaveUser,
  onDeleteUser,
}: {
  users: AppUser[];
  isAdmin: boolean;
  onSaveUser: (user: AppUser, isCreate: boolean) => void;
  onDeleteUser: (email: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);

  // Garantisce che entrambi gli account Admin protetti siano sempre visualizzati in cima
  const combinedUsers = useMemo(() => {
    const protectedSeeds: AppUser[] = [
      {
        id: ADMIN_EMAIL,
        email: ADMIN_EMAIL,
        nome: 'CED',
        reparto: 'IT / Amministrazione',
        ruolo: 'admin',
        attivo: true,
        note: 'Account amministratore di FLITCO',
        createdAt: todayISO(),
      },
      {
        id: 'r.romagnoli@itco-italia.it',
        email: 'r.romagnoli@itco-italia.it',
        nome: 'Raniero Romagnoli',
        reparto: 'Direzione / Amministrazione',
        ruolo: 'admin',
        attivo: true,
        note: 'Account amministratore di FLITCO',
        createdAt: todayISO(),
      },
    ];
    const existingSet = new Set(users.map((u) => u.email.toLowerCase()));
    const missingSeeds = protectedSeeds.filter((s) => !existingSet.has(s.email.toLowerCase()));
    const baseList = [...missingSeeds, ...users];
    const q = search.trim().toLowerCase();
    return [...baseList]
      .filter((u) => {
        if (!q) return true;
        return (
          u.nome.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.reparto || '').toLowerCase().includes(q) ||
          u.ruolo.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aIdx = (ADMIN_EMAILS as readonly string[]).indexOf(a.email.toLowerCase());
        const bIdx = (ADMIN_EMAILS as readonly string[]).indexOf(b.email.toLowerCase());
        if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
        if (aIdx !== -1) return -1;
        if (bIdx !== -1) return 1;
        return a.nome.localeCompare(b.nome);
      });
  }, [users, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0c1e35]">Utenti</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Elenco degli account abilitati all’accesso a FLITCO e relative modalità operative.
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            className={btnPrimaryClass}
          >
            <Plus className="w-4 h-4" />
            Nuovo utente
          </button>
        ) : null}
      </div>

      {/* Legenda livelli accesso — pulita, senza pillole */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-[#e4e7ec] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#e4e7ec]">
        {(['base', 'prenotazioni', 'gestione', 'admin'] as AccessRole[]).map((roleKey) => {
          const meta = ROLE_META[roleKey];
          return (
            <div key={roleKey} className="p-4">
              <StatusText label={meta.label} tone={meta.tone} />
              <p className="text-xs text-[#5b6472] mt-1 leading-relaxed">{meta.description}</p>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca nome, email, reparto o ruolo..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#0b63e5]"
          />
        </div>
        {!isAdmin ? (
          <p className="text-xs text-[#667085]">
            Solo gli account <span className="font-mono text-[#0c1e35]">Admin</span> ({ADMIN_EMAILS.join(', ')}) possono aggiungere o modificare utenti.
          </p>
        ) : null}
      </div>

      {combinedUsers.length === 0 ? (
        <EmptyState
          title="Nessun utente trovato"
          description="Modifica i criteri di ricerca oppure aggiungi un nuovo utente abilitato."
          actionLabel={isAdmin ? 'Aggiungi utente' : undefined}
          onAction={
            isAdmin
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
                  <th className="py-3 px-4">Utente</th>
                  <th className="py-3 px-4">Email Google</th>
                  <th className="py-3 px-4">Modalità accesso</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {combinedUsers.map((u) => {
                  const isProtectedAdmin = isAdminEmail(u.email);
                  const meta = ROLE_META[isProtectedAdmin ? 'admin' : u.ruolo];
                  return (
                    <tr key={u.email} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#0c1e35]">{u.nome}</p>
                        <p className="text-xs text-[#667085]">{u.reparto || '—'}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#344054] whitespace-nowrap">
                        {u.email}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={meta.label} tone={meta.tone} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={isProtectedAdmin || u.attivo ? 'Attivo' : 'Disabilitato'}
                          tone={isProtectedAdmin || u.attivo ? 'ok' : 'danger'}
                        />
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5b6472] max-w-[240px] truncate">
                        {u.note || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isProtectedAdmin ? (
                          <span
                            className="inline-flex items-center gap-1 text-xs text-[#667085]"
                            title="Account Admin protetto dalle regole Firestore"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Protetto
                          </span>
                        ) : isAdmin ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(u);
                                setFormOpen(true);
                              }}
                              title="Modifica utente"
                              className="p-1.5 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(u)}
                              title="Rimuovi accesso"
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

      <UserFormModal
        open={formOpen}
        initial={editing}
        existingEmails={combinedUsers.map((u) => u.email.toLowerCase())}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(user, isCreate) => {
          onSaveUser(user, isCreate);
          setFormOpen(false);
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Rimuovi utente"
        description={
          deleteTarget
            ? `Vuoi revocare l’accesso a FLITCO per ${deleteTarget.nome} (${deleteTarget.email})?`
            : ''
        }
        confirmLabel="Rimuovi accesso"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteUser(deleteTarget.email);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

function UserFormModal({
  open,
  initial,
  existingEmails,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: AppUser | null;
  existingEmails: string[];
  onClose: () => void;
  onSave: (user: AppUser, isCreate: boolean) => void;
}) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [reparto, setReparto] = useState('');
  const [ruolo, setRuolo] = useState<'base' | 'prenotazioni' | 'gestione'>('base');
  const [attivo, setAttivo] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setNome(initial.nome);
      setEmail(initial.email);
      setReparto(initial.reparto || '');
      setRuolo(
        initial.ruolo === 'gestione'
          ? 'gestione'
          : initial.ruolo === 'prenotazioni'
            ? 'prenotazioni'
            : 'base',
      );
      setAttivo(initial.attivo);
      setNote(initial.note || '');
    } else {
      setNome('');
      setEmail('');
      setReparto('');
      setRuolo('base');
      setAttivo(true);
      setNote('');
    }
    setError('');
  }, [open, initial]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!nome.trim() || !normalized) {
      setError('Nome ed email sono obbligatori.');
      return;
    }
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(normalized)) {
      setError('Inserisci un indirizzo email valido.');
      return;
    }
    if (isAdminEmail(normalized)) {
      setError('Questo account è già configurato come Admin protetto.');
      return;
    }
    if (!initial && existingEmails.includes(normalized)) {
      setError('Esiste già un utente registrato con questa email.');
      return;
    }

    onSave(
      {
        id: normalized,
        email: normalized,
        nome: nome.trim(),
        reparto: reparto.trim() || undefined,
        ruolo,
        attivo,
        note: note.trim() || undefined,
        createdAt: initial?.createdAt || new Date().toISOString(),
      },
      !initial,
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica utente' : 'Nuovo utente abilitato'}
      subtitle="Il ruolo Admin è riservato agli account autorizzati (CED e Raniero Romagnoli) e verificato nelle regole Firestore."
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="app-user-form" className={btnPrimaryClass}>
            {initial ? 'Salva modifiche' : 'Abilita utente'}
          </button>
        </>
      }
    >
      <form id="app-user-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Nome e cognome" required>
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="es. Mario Rossi"
              className={inputClass}
            />
          </Field>
          <Field label="Reparto / Ufficio">
            <input
              value={reparto}
              onChange={(e) => setReparto(e.target.value)}
              placeholder="es. Logistica"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Email account Google" required hint="Deve corrispondere all’email usata per accedere con Google.">
          <input
            type="email"
            value={email}
            disabled={Boolean(initial)}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome.cognome@indaco-servizi.eu"
            className={`${inputClass} font-mono ${initial ? 'bg-[#f6f7f9] text-[#667085]' : ''}`}
          />
        </Field>

        <Field label="Modalità di accesso" required>
          <select
            value={ruolo}
            onChange={(e) => setRuolo(e.target.value as 'base' | 'prenotazioni' | 'gestione')}
            className={inputClass}
          >
            <option value="base">Base — solo accesso e consultazione (nessuna modifica)</option>
            <option value="prenotazioni">Prenotazioni — solo sezione Prenotazioni (ritiro, consegna e segnalazioni)</option>
            <option value="gestione">Gestione — accesso completo con creazione, modifica ed eliminazione schede</option>
          </select>
        </Field>

        <label className="flex items-center gap-2.5 text-sm text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={attivo}
            onChange={(e) => setAttivo(e.target.checked)}
            className="w-4 h-4 rounded border-[#d0d5dd] accent-[#0b63e5]"
          />
          Account attivo (può accedere all’applicazione)
        </label>

        <Field label="Note">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note interne opzionali..."
            className={inputClass}
          />
        </Field>
      </form>
    </Modal>
  );
}
