import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileUp,
  History,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Booking,
  Driver,
  FineAutoMatchSource,
  FineNotificationStatus,
  FinePaymentStatus,
  FineRecord,
  FineRecourseStatus,
  HandoverRecord,
  MediaRef,
  Vehicle,
} from '../../types/fleet';
import {
  FINE_MATCH_SOURCE_LABELS,
  FINE_NOTIFICATION_LABELS,
  FINE_PAYMENT_LABELS,
  FINE_RECOURSE_LABELS,
  buildFineAuditDiff,
  matchFineToDriver,
} from '../../lib/fines';
import {
  createId,
  downloadCsv,
  formatDate,
  formatDateTime,
  formatEuro,
  getExpiryTone,
  nowDateTimeLocal,
  todayISO,
} from '../../lib/format';
import { formatBytes, uploadCompressedMedia } from '../../lib/mediaStorage';
import {
  EmptyState,
  Field,
  Modal,
  StatusText,
  StatusTone,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '../ui';

const NOTIF_TONE: Record<FineNotificationStatus, StatusTone> = {
  da_notificare: 'warn',
  notificata: 'info',
  contestata: 'danger',
  chiusa: 'ok',
};

const PAY_TONE: Record<FinePaymentStatus, StatusTone> = {
  da_pagare: 'danger',
  pagata: 'ok',
  rateizzata: 'info',
  prescritta: 'neutral',
};

const RECOURSE_TONE: Record<FineRecourseStatus, StatusTone> = {
  non_applicabile: 'neutral',
  in_corso: 'warn',
  recuperata: 'ok',
  assorbita_azienda: 'info',
};

export function FinesView({
  fines,
  vehicles,
  drivers,
  bookings,
  handovers,
  canEdit,
  isAdmin,
  currentUserId,
  currentUserEmail,
  onSaveFine,
  onDeleteFine,
}: {
  fines: FineRecord[];
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  handovers: HandoverRecord[];
  canEdit: boolean;
  isAdmin: boolean;
  currentUserId: string;
  currentUserEmail?: string | null;
  onSaveFine: (fine: FineRecord, isCreate: boolean) => Promise<void> | void;
  onDeleteFine?: (fineId: string) => Promise<void> | void;
}) {
  const [search, setSearch] = useState('');
  const [notifFilter, setNotifFilter] = useState<string>('tutti');
  const [payFilter, setPayFilter] = useState<string>('tutti');
  const [recourseFilter, setRecourseFilter] = useState<string>('tutti');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FineRecord | null>(null);
  const [detailTarget, setDetailTarget] = useState<FineRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FineRecord | null>(null);

  const normalizedUserEmail = (currentUserEmail || '').trim().toLowerCase();

  // Ulteriore difesa lato UI (la sicurezza reale è garantita dalle Firestore Security Rules)
  const visibleFines = useMemo(() => {
    const base = canEdit
      ? fines
      : fines.filter(
          (f) =>
            normalizedUserEmail &&
            (f.driverEmail || '').trim().toLowerCase() === normalizedUserEmail,
        );
    return [...base].sort((a, b) =>
      (b.dataOraInfrazione || b.createdAt).localeCompare(a.dataOraInfrazione || a.createdAt),
    );
  }, [fines, canEdit, normalizedUserEmail]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleFines.filter((f) => {
      if (notifFilter !== 'tutti' && f.statoNotifica !== notifFilter) return false;
      if (payFilter !== 'tutti' && f.statoPagamento !== payFilter) return false;
      if (recourseFilter !== 'tutti' && f.statoRivalsa !== recourseFilter) return false;
      if (!q) return true;
      return (
        f.targa.toLowerCase().includes(q) ||
        f.verbaleNumero.toLowerCase().includes(q) ||
        (f.driverNome || '').toLowerCase().includes(q) ||
        (f.driverEmail || '').toLowerCase().includes(q) ||
        (f.luogo || '').toLowerCase().includes(q) ||
        (f.descrizione || '').toLowerCase().includes(q)
      );
    });
  }, [visibleFines, search, notifFilter, payFilter, recourseFilter]);

  const summary = useMemo(() => {
    const totalAmount = visibleFines.reduce((s, f) => s + (Number(f.importo) || 0), 0);
    const toNotifyOrPay = visibleFines.filter(
      (f) => f.statoNotifica === 'da_notificare' || f.statoPagamento === 'da_pagare',
    ).length;
    const recourseOpen = visibleFines
      .filter((f) => f.statoRivalsa === 'in_corso')
      .reduce((s, f) => s + (Number(f.importoRivalsa ?? f.importo) || 0), 0);
    const recourseRecovered = visibleFines
      .filter((f) => f.statoRivalsa === 'recuperata')
      .reduce((s, f) => s + (Number(f.importoRivalsa ?? f.importo) || 0), 0);
    return { totalAmount, toNotifyOrPay, recourseOpen, recourseRecovered };
  }, [visibleFines]);

  const handleExportCsv = () => {
    downloadCsv(
      `flitco-multe-rivalse-${todayISO()}.csv`,
      [
        'Verbale / Protocollo',
        'Targa',
        'Data/ora infrazione',
        'Luogo',
        'Conducente',
        'Email conducente',
        'Fonte abbinamento',
        'Motivazione cambio',
        'Importo (€)',
        'Scadenza notifica/ricorso',
        'Stato notifica',
        'Stato pagamento',
        'Stato rivalsa',
        'Importo rivalsa (€)',
        'Riferimento allegato',
      ],
      filtered.map((f) => [
        f.verbaleNumero,
        f.targa,
        f.dataOraInfrazione,
        f.luogo,
        f.driverNome,
        f.driverEmail,
        f.autoMatchSource ? FINE_MATCH_SOURCE_LABELS[f.autoMatchSource] : '',
        f.motivoCambioConducente,
        f.importo.toFixed(2),
        f.scadenzaNotificaRicorso,
        FINE_NOTIFICATION_LABELS[f.statoNotifica],
        FINE_PAYMENT_LABELS[f.statoPagamento],
        FINE_RECOURSE_LABELS[f.statoRivalsa],
        f.importoRivalsa !== undefined ? f.importoRivalsa.toFixed(2) : '',
        f.allegatoUrl || f.allegatoRef?.fileName || f.allegatoNota || '',
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Multe e rivalse</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            {canEdit
              ? 'Gestione verbali con abbinamento automatico infrazione → conducente, stato pagamento, rivalsa e log audit.'
              : 'Le tue notifiche di infrazione in modalità sola lettura.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && filtered.length > 0 ? (
            <button type="button" onClick={handleExportCsv} className={btnSecondaryClass}>
              <Download className="w-4 h-4" />
              Esporta CSV
            </button>
          ) : null}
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
              Registra multa
            </button>
          ) : null}
        </div>
      </div>

      {!canEdit ? (
        <div className="p-4 rounded-xl bg-[#eff4ff] border border-[#bfdbfe] flex items-start gap-3 text-sm text-[#1e3a8a]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#1d4ed8]" />
          <div>
            <p className="font-semibold">Accesso in sola lettura ai tuoi verbali</p>
            <p className="text-xs mt-0.5 opacity-90">
              Per motivi di riservatezza puoi consultare solo le multe assegnate al tuo indirizzo ({currentUserEmail || '—'}). Importi, pagamenti e stati di rivalsa sono modificabili esclusivamente da Gestione o Admin.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs text-[#667085] font-medium">Verbali visibili</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#111827] mt-1">
            {visibleFines.length}
          </p>
          <p className="text-xs text-[#5b6472] mt-0.5 font-mono tabular-nums">
            Totale {formatEuro(summary.totalAmount)}
          </p>
        </div>
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs text-[#667085] font-medium">Da notificare / pagare</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.toNotifyOrPay > 0 ? 'text-[#b91c1c]' : 'text-[#111827]'
            }`}
          >
            {summary.toNotifyOrPay}
          </p>
          <p className="text-xs text-[#5b6472] mt-0.5">Pratiche aperte</p>
        </div>
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs text-[#667085] font-medium">Rivalsa in corso</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#b45309] mt-1">
            {formatEuro(summary.recourseOpen)}
          </p>
          <p className="text-xs text-[#5b6472] mt-0.5">In recupero dal conducente</p>
        </div>
        <div className="bg-white border border-[#e4e7ec] rounded-xl p-4">
          <p className="text-xs text-[#667085] font-medium">Rivalsa recuperata</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#15803d] mt-1">
            {formatEuro(summary.recourseRecovered)}
          </p>
          <p className="text-xs text-[#5b6472] mt-0.5">Importi rimborsati</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca targa, verbale, luogo o conducente..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/20 focus:border-[#1d4ed8]"
          />
        </div>
        <select
          value={notifFilter}
          onChange={(e) => setNotifFilter(e.target.value)}
          aria-label="Filtra per stato notifica"
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Notifica: tutti</option>
          {(Object.keys(FINE_NOTIFICATION_LABELS) as FineNotificationStatus[]).map((k) => (
            <option key={k} value={k}>
              {FINE_NOTIFICATION_LABELS[k]}
            </option>
          ))}
        </select>
        <select
          value={payFilter}
          onChange={(e) => setPayFilter(e.target.value)}
          aria-label="Filtra per stato pagamento"
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Pagamento: tutti</option>
          {(Object.keys(FINE_PAYMENT_LABELS) as FinePaymentStatus[]).map((k) => (
            <option key={k} value={k}>
              {FINE_PAYMENT_LABELS[k]}
            </option>
          ))}
        </select>
        <select
          value={recourseFilter}
          onChange={(e) => setRecourseFilter(e.target.value)}
          aria-label="Filtra per rivalsa"
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Rivalsa: tutti</option>
          {(Object.keys(FINE_RECOURSE_LABELS) as FineRecourseStatus[]).map((k) => (
            <option key={k} value={k}>
              {FINE_RECOURSE_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={canEdit ? 'Nessuna multa registrata' : 'Nessuna multa assegnata al tuo account'}
          description={
            canEdit
              ? 'Registra un verbale inserendo targa e data/ora dell’infrazione: il sistema proporrà automaticamente il conducente assegnato.'
              : 'Quando un verbale sarà associato al tuo indirizzo email comparirà in questa schermata.'
          }
          actionLabel={canEdit ? 'Registra prima multa' : undefined}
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
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-left text-xs font-medium text-[#5b6472]">
                  <th className="py-3 px-4">Verbale / Infrazione</th>
                  <th className="py-3 px-4">Targa</th>
                  <th className="py-3 px-4">Conducente</th>
                  <th className="py-3 px-4 text-right">Importo</th>
                  <th className="py-3 px-4">Scadenza</th>
                  <th className="py-3 px-4">Notifica</th>
                  <th className="py-3 px-4">Pagamento</th>
                  <th className="py-3 px-4">Rivalsa</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0f4]">
                {filtered.map((f) => {
                  const expiry = getExpiryTone(f.scadenzaNotificaRicorso);
                  const isSettled =
                    f.statoNotifica === 'chiusa' &&
                    (f.statoPagamento === 'pagata' || f.statoPagamento === 'prescritta');
                  return (
                    <tr key={f.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] font-mono text-xs">
                          {f.verbaleNumero}
                        </p>
                        <p className="text-xs text-[#667085] mt-0.5">
                          {formatDateTime(f.dataOraInfrazione)}
                          {f.luogo ? ` · ${f.luogo}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 plate-text font-semibold text-[#111827] whitespace-nowrap">
                        {f.targa}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#111827]">
                          {f.driverNome || (f.driverEmail ? f.driverEmail : 'Non assegnato')}
                        </p>
                        {f.autoMatchSource && f.autoMatchSource !== 'nessuna' ? (
                          <p className="text-[11px] text-[#667085]">
                            {FINE_MATCH_SOURCE_LABELS[f.autoMatchSource]}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatEuro(f.importo)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono text-xs text-[#111827]">
                          {formatDate(f.scadenzaNotificaRicorso)}
                        </p>
                        {!isSettled ? (
                          <p
                            className={`text-[11px] ${
                              expiry.tone === 'danger'
                                ? 'text-[#b91c1c] font-semibold'
                                : expiry.tone === 'warn'
                                  ? 'text-[#b45309] font-medium'
                                  : 'text-[#667085]'
                            }`}
                          >
                            {expiry.label}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={FINE_NOTIFICATION_LABELS[f.statoNotifica]}
                          tone={NOTIF_TONE[f.statoNotifica]}
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={FINE_PAYMENT_LABELS[f.statoPagamento]}
                          tone={PAY_TONE[f.statoPagamento]}
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={FINE_RECOURSE_LABELS[f.statoRivalsa]}
                          tone={RECOURSE_TONE[f.statoRivalsa]}
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(f)}
                            title="Dettagli e log audit"
                            className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(f);
                                setFormOpen(true);
                              }}
                              title="Modifica multa"
                              className="p-1.5 text-[#5b6472] hover:text-[#0b63e5] hover:bg-[#eff4ff] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          ) : null}
                          {isAdmin && onDeleteFine ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(f)}
                              title="Elimina verbale (solo Admin)"
                              className="p-1.5 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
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

      {/* Modale creazione / modifica */}
      {canEdit ? (
        <FineFormModal
          open={formOpen}
          initial={editing}
          vehicles={vehicles}
          drivers={drivers}
          bookings={bookings}
          handovers={handovers}
          currentUserId={currentUserId}
          currentUserEmail={normalizedUserEmail || 'admin'}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSave={async (record, isCreate) => {
            await onSaveFine(record, isCreate);
            setFormOpen(false);
            setEditing(null);
          }}
        />
      ) : null}

      {/* Modale dettaglio + log audit */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `Verbale ${detailTarget.verbaleNumero}` : ''}
        subtitle={
          detailTarget
            ? `${detailTarget.targa} · Infrazione del ${formatDateTime(detailTarget.dataOraInfrazione)}`
            : undefined
        }
        size="lg"
        footer={
          detailTarget ? (
            <>
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    const t = detailTarget;
                    setDetailTarget(null);
                    setEditing(t);
                    setFormOpen(true);
                  }}
                  className={btnPrimaryClass}
                >
                  <Pencil className="w-4 h-4" />
                  Modifica pratica
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className={btnSecondaryClass}
              >
                Chiudi
              </button>
            </>
          ) : null
        }
      >
        {detailTarget ? (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#fafbfc] border border-[#e4e7ec]">
              <div>
                <p className="text-xs text-[#667085]">Importo verbale</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#111827] mt-0.5">
                  {formatEuro(detailTarget.importo)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#667085]">Scadenza notifica / ricorso</p>
                <p className="font-mono font-semibold text-[#111827] mt-1">
                  {formatDate(detailTarget.scadenzaNotificaRicorso)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#667085]">Importo rivalsa</p>
                <p className="font-mono font-semibold text-[#111827] mt-1">
                  {detailTarget.importoRivalsa !== undefined
                    ? formatEuro(detailTarget.importoRivalsa)
                    : detailTarget.statoRivalsa === 'in_corso' || detailTarget.statoRivalsa === 'recuperata'
                      ? formatEuro(detailTarget.importo)
                      : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#667085] mb-1">Stato notifica</p>
                <StatusText
                  label={FINE_NOTIFICATION_LABELS[detailTarget.statoNotifica]}
                  tone={NOTIF_TONE[detailTarget.statoNotifica]}
                />
              </div>
              <div>
                <p className="text-xs text-[#667085] mb-1">Stato pagamento</p>
                <StatusText
                  label={FINE_PAYMENT_LABELS[detailTarget.statoPagamento]}
                  tone={PAY_TONE[detailTarget.statoPagamento]}
                />
              </div>
              <div>
                <p className="text-xs text-[#667085] mb-1">Rivalsa guidatore</p>
                <StatusText
                  label={FINE_RECOURSE_LABELS[detailTarget.statoRivalsa]}
                  tone={RECOURSE_TONE[detailTarget.statoRivalsa]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-lg border border-[#e4e7ec]">
                <p className="text-[#667085] font-medium">Conducente coinvolto</p>
                <p className="text-sm font-semibold text-[#111827] mt-1">
                  {detailTarget.driverNome || 'Non assegnato'}
                </p>
                {detailTarget.driverEmail ? (
                  <p className="text-[#5b6472] mt-0.5">{detailTarget.driverEmail}</p>
                ) : null}
                {detailTarget.autoMatchSource ? (
                  <p className="text-[#667085] mt-1">
                    Origine abbinamento: {FINE_MATCH_SOURCE_LABELS[detailTarget.autoMatchSource]}
                  </p>
                ) : null}
                {detailTarget.motivoCambioConducente ? (
                  <p className="mt-1.5 text-[#b45309] bg-[#fffbeb] border border-[#fde68a] rounded-md px-2 py-1">
                    Motivazione modifica conducente: {detailTarget.motivoCambioConducente}
                  </p>
                ) : null}
              </div>

              <div className="p-3.5 rounded-lg border border-[#e4e7ec]">
                <p className="text-[#667085] font-medium">Luogo e descrizione</p>
                <p className="text-sm font-medium text-[#111827] mt-1">
                  {detailTarget.luogo || 'Luogo non indicato'}
                </p>
                <p className="text-[#475467] mt-1 leading-relaxed">
                  {detailTarget.descrizione || detailTarget.note || 'Nessuna descrizione aggiuntiva.'}
                </p>
              </div>
            </div>

            {(detailTarget.allegatoRef || detailTarget.allegatoUrl || detailTarget.allegatoNota) ? (
              <div className="p-3.5 rounded-lg border border-[#e4e7ec] bg-[#fafbfc] space-y-1.5">
                <p className="text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5" />
                  Documento / Allegato verbale
                </p>
                {detailTarget.allegatoNota ? (
                  <p className="text-xs text-[#475467]">Riferimento: {detailTarget.allegatoNota}</p>
                ) : null}
                {detailTarget.allegatoRef ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-[#111827]">
                      {detailTarget.allegatoRef.fileName}
                    </span>
                    {detailTarget.allegatoRef.sizeBytes ? (
                      <span className="text-[#667085]">
                        ({formatBytes(detailTarget.allegatoRef.sizeBytes)})
                      </span>
                    ) : null}
                    {detailTarget.allegatoRef.downloadUrl ? (
                      <a
                        href={detailTarget.allegatoRef.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0b63e5] hover:underline font-medium"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Apri allegato
                      </a>
                    ) : (
                      <span className="text-[#b45309]">
                        Conservato solo localmente su questo dispositivo
                      </span>
                    )}
                  </div>
                ) : null}
                {detailTarget.allegatoUrl ? (
                  <a
                    href={detailTarget.allegatoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-[#0b63e5] hover:underline font-medium break-all"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    {detailTarget.allegatoUrl}
                  </a>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                Log audit modifiche ({detailTarget.auditLog.length})
              </p>
              <div className="border border-[#e4e7ec] rounded-lg divide-y divide-[#eef0f4] max-h-56 overflow-y-auto">
                {[...detailTarget.auditLog].reverse().map((entry, idx) => (
                  <div key={`${entry.data}-${idx}`} className="p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#111827]">{entry.azione}</span>
                      <span className="font-mono text-[11px] text-[#667085]">
                        {formatDateTime(entry.data)} · {entry.autore}
                      </span>
                    </div>
                    <p className="text-[#475467] mt-0.5">{entry.dettaglio}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Conferma eliminazione (solo Admin) */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Elimina verbale"
        subtitle={deleteTarget ? `${deleteTarget.verbaleNumero} · ${deleteTarget.targa}` : undefined}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className={btnSecondaryClass}
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteTarget || !onDeleteFine) return;
                await onDeleteFine(deleteTarget.id);
                setDeleteTarget(null);
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-lg"
            >
              Elimina definitivamente
            </button>
          </>
        }
      >
        <p className="text-sm text-[#344054]">
          Confermi l’eliminazione definitiva del verbale{' '}
          <strong className="font-mono">{deleteTarget?.verbaleNumero}</strong>? Questa azione è
          riservata agli Admin e non è reversibile.
        </p>
      </Modal>
    </div>
  );
}

function FineFormModal({
  open,
  initial,
  vehicles,
  drivers,
  bookings,
  handovers,
  currentUserId,
  currentUserEmail,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: FineRecord | null;
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  handovers: HandoverRecord[];
  currentUserId: string;
  currentUserEmail: string;
  onClose: () => void;
  onSave: (fine: FineRecord, isCreate: boolean) => Promise<void> | void;
}) {
  const [targa, setTarga] = useState('');
  const [dataOraInfrazione, setDataOraInfrazione] = useState(nowDateTimeLocal());
  const [verbaleNumero, setVerbaleNumero] = useState('');
  const [importo, setImporto] = useState('');
  const [scadenza, setScadenza] = useState(todayISO());
  const [luogo, setLuogo] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [statoNotifica, setStatoNotifica] = useState<FineNotificationStatus>('da_notificare');
  const [statoPagamento, setStatoPagamento] = useState<FinePaymentStatus>('da_pagare');
  const [statoRivalsa, setStatoRivalsa] = useState<FineRecourseStatus>('non_applicabile');
  const [importoRivalsa, setImportoRivalsa] = useState('');

  const [driverId, setDriverId] = useState('');
  const [driverNome, setDriverNome] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [handoverId, setHandoverId] = useState('');
  const [autoMatchedDriverId, setAutoMatchedDriverId] = useState<string | undefined>(undefined);
  const [autoMatchSource, setAutoMatchSource] = useState<FineAutoMatchSource>('nessuna');
  const [matchBanner, setMatchBanner] = useState<{
    tone: 'ok' | 'warn' | 'neutral';
    title: string;
    detail: string;
    windowLabel?: string;
  } | null>(null);
  const [motivoCambio, setMotivoCambio] = useState('');

  const [allegatoRef, setAllegatoRef] = useState<MediaRef | undefined>(undefined);
  const [allegatoNota, setAllegatoNota] = useState('');
  const [allegatoUrl, setAllegatoUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadWarning, setUploadWarning] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const runAutoMatch = (plateValue: string, dateValue: string, applySuggestion: boolean) => {
    const match = matchFineToDriver({
      targa: plateValue,
      dataOraInfrazione: dateValue,
      vehicles,
      drivers,
      bookings,
      handovers,
    });
    setAutoMatchSource(match.source);
    setAutoMatchedDriverId(match.driverId);

    if (match.source === 'handover' || match.source === 'booking') {
      setMatchBanner({
        tone: 'ok',
        title: `Suggerito: ${match.driverNome} (${FINE_MATCH_SOURCE_LABELS[match.source]})`,
        detail: match.detail,
        windowLabel: match.windowLabel,
      });
    } else if (match.source === 'ravvicinata') {
      setMatchBanner({
        tone: 'warn',
        title: `Corrispondenza ravvicinata: ${match.driverNome}`,
        detail: match.detail,
        windowLabel: match.windowLabel,
      });
    } else {
      setMatchBanner({
        tone: 'neutral',
        title: match.vehicle ? `Veicolo ${match.vehicle.targa} trovato` : 'Nessun abbinamento',
        detail: match.detail,
      });
    }

    if (applySuggestion && match.driverId) {
      setDriverId(match.driverId);
      setDriverNome(match.driverNome || '');
      setDriverEmail(match.driverEmail || '');
      setBookingId(match.bookingId || '');
      setHandoverId(match.handoverId || '');
    } else if (applySuggestion && match.source === 'nessuna') {
      setBookingId('');
      setHandoverId('');
    }
  };

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setTarga(initial.targa);
      setDataOraInfrazione(initial.dataOraInfrazione.slice(0, 16));
      setVerbaleNumero(initial.verbaleNumero);
      setImporto(String(initial.importo));
      setScadenza(initial.scadenzaNotificaRicorso);
      setLuogo(initial.luogo || '');
      setDescrizione(initial.descrizione || '');
      setStatoNotifica(initial.statoNotifica);
      setStatoPagamento(initial.statoPagamento);
      setStatoRivalsa(initial.statoRivalsa);
      setImportoRivalsa(initial.importoRivalsa !== undefined ? String(initial.importoRivalsa) : '');
      setDriverId(initial.driverId || '');
      setDriverNome(initial.driverNome || '');
      setDriverEmail(initial.driverEmail || '');
      setBookingId(initial.bookingId || '');
      setHandoverId(initial.handoverId || '');
      setAutoMatchedDriverId(initial.autoMatchedDriverId);
      setAutoMatchSource(initial.autoMatchSource || 'nessuna');
      setMotivoCambio(initial.motivoCambioConducente || '');
      setAllegatoRef(initial.allegatoRef);
      setAllegatoNota(initial.allegatoNota || '');
      setAllegatoUrl(initial.allegatoUrl || '');
      setNote(initial.note || '');
      setMatchBanner(
        initial.autoMatchSource && initial.autoMatchSource !== 'nessuna'
          ? {
              tone: initial.autoMatchSource === 'ravvicinata' ? 'warn' : 'ok',
              title: `Origine abbinamento salvata: ${FINE_MATCH_SOURCE_LABELS[initial.autoMatchSource]}`,
              detail: 'Puoi cliccare "Ricalcola abbinamento" per rieseguire il controllo sulle assegnazioni.',
            }
          : null,
      );
    } else {
      setTarga('');
      setDataOraInfrazione(nowDateTimeLocal());
      setVerbaleNumero('');
      setImporto('');
      const d = new Date();
      d.setDate(d.getDate() + 30);
      setScadenza(d.toISOString().slice(0, 10));
      setLuogo('');
      setDescrizione('');
      setStatoNotifica('da_notificare');
      setStatoPagamento('da_pagare');
      setStatoRivalsa('non_applicabile');
      setImportoRivalsa('');
      setDriverId('');
      setDriverNome('');
      setDriverEmail('');
      setBookingId('');
      setHandoverId('');
      setAutoMatchedDriverId(undefined);
      setAutoMatchSource('nessuna');
      setMotivoCambio('');
      setAllegatoRef(undefined);
      setAllegatoNota('');
      setAllegatoUrl('');
      setNote('');
      setMatchBanner(null);
    }
    setUploadWarning('');
    setError('');
    setSaving(false);
  }, [open, initial]);

  const driverChangedFromAuto = Boolean(
    autoMatchedDriverId && driverId !== autoMatchedDriverId,
  );

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Per il caricamento diretto seleziona una foto/scansione JPG, PNG o WebP. Per un PDF inserisci il link nel campo URL.');
      return;
    }
    setError('');
    setUploadWarning('');
    setUploading(true);
    try {
      const res = await uploadCompressedMedia(file, {
        folder: 'fines',
        ownerId: currentUserId,
      });
      setAllegatoRef(res.mediaRef);
      if (res.warning) setUploadWarning(res.warning);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore caricamento allegato.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const matchedVehicle = matchFineToDriver({
      targa,
      dataOraInfrazione,
      vehicles,
      drivers,
      bookings,
      handovers,
    }).vehicle;

    if (!matchedVehicle) {
      setError('Inserisci una targa esistente nel parco veicoli.');
      return;
    }
    if (!verbaleNumero.trim()) {
      setError('Inserisci il numero di verbale o protocollo.');
      return;
    }
    const parsedImporto = Number(importo.replace(',', '.'));
    if (!Number.isFinite(parsedImporto) || parsedImporto < 0 || parsedImporto > 50000) {
      setError('Inserisci un importo valido (0 – 50.000 €).');
      return;
    }
    if (!scadenza) {
      setError('Indica la data di scadenza notifica o ricorso.');
      return;
    }
    if (driverChangedFromAuto && !motivoCambio.trim()) {
      setError('Hai modificato il conducente suggerito automaticamente: indica la motivazione.');
      return;
    }
    const cleanUrl = allegatoUrl.trim();
    if (cleanUrl && !/^https?:\/\//.test(cleanUrl)) {
      setError('Il link del verbale deve iniziare con https:// oppure http://.');
      return;
    }
    const parsedRivalsa = importoRivalsa.trim()
      ? Number(importoRivalsa.replace(',', '.'))
      : undefined;
    if (
      parsedRivalsa !== undefined &&
      (!Number.isFinite(parsedRivalsa) || parsedRivalsa < 0 || parsedRivalsa > 50000)
    ) {
      setError('Importo rivalsa non valido.');
      return;
    }

    const basePayload: Omit<FineRecord, 'auditLog' | 'createdAt' | 'updatedAt'> = {
      id: initial?.id || createId('fine'),
      vehicleId: matchedVehicle.id,
      targa: matchedVehicle.targa,
      dataOraInfrazione,
      luogo: luogo.trim() || undefined,
      descrizione: descrizione.trim() || undefined,
      verbaleNumero: verbaleNumero.trim().toUpperCase(),
      importo: Math.round(parsedImporto * 100) / 100,
      scadenzaNotificaRicorso: scadenza,
      statoNotifica,
      statoPagamento,
      statoRivalsa,
      importoRivalsa:
        parsedRivalsa !== undefined ? Math.round(parsedRivalsa * 100) / 100 : undefined,
      driverId: driverId || undefined,
      driverNome: driverNome.trim() || undefined,
      driverEmail: driverEmail.trim().toLowerCase(),
      bookingId: bookingId || undefined,
      handoverId: handoverId || undefined,
      autoMatchedDriverId,
      autoMatchSource,
      motivoCambioConducente: driverChangedFromAuto ? motivoCambio.trim() : initial?.motivoCambioConducente,
      allegatoRef,
      allegatoNota: allegatoNota.trim() || undefined,
      allegatoUrl: cleanUrl || undefined,
      note: note.trim() || undefined,
    };

    const auditLog = buildFineAuditDiff(initial, basePayload, currentUserEmail);

    setSaving(true);
    try {
      await onSave(
        {
          ...basePayload,
          auditLog,
          createdAt: initial?.createdAt || new Date().toISOString(),
        },
        !initial,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica multa e rivalsa' : 'Registra nuova multa'}
      subtitle="Inserisci targa e data/ora dell’infrazione per suggerire automaticamente il conducente assegnato."
      size="xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="fine-form" disabled={saving} className={btnPrimaryClass}>
            {saving ? 'Salvataggio...' : initial ? 'Salva modifiche' : 'Salva verbale'}
          </button>
        </>
      }
    >
      <form id="fine-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <Field label="Targa veicolo" required>
            <input
              list="fines-plates-list"
              value={targa}
              onChange={(e) => {
                const nextPlate = e.target.value.toUpperCase();
                setTarga(nextPlate);
                if (!initial) runAutoMatch(nextPlate, dataOraInfrazione, true);
              }}
              placeholder="es. FM809YF"
              className={`${inputClass} plate-text`}
            />
            <datalist id="fines-plates-list">
              {vehicles.map((v) => (
                <option key={v.id} value={v.targa}>
                  {v.marca} {v.modello}
                </option>
              ))}
            </datalist>
          </Field>

          <Field label="Data e ora infrazione" required>
            <input
              type="datetime-local"
              value={dataOraInfrazione}
              onChange={(e) => {
                const nextDt = e.target.value;
                setDataOraInfrazione(nextDt);
                if (!initial) runAutoMatch(targa, nextDt, true);
              }}
              className={`${inputClass} font-mono`}
            />
          </Field>

          <button
            type="button"
            onClick={() => runAutoMatch(targa, dataOraInfrazione, true)}
            className={`${btnSecondaryClass} justify-center`}
          >
            <Sparkles className="w-4 h-4 text-[#0b63e5]" />
            Cerca conducente
          </button>
        </div>

        {matchBanner ? (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              matchBanner.tone === 'ok'
                ? 'bg-[#eff4ff] border-[#bfdbfe] text-[#1e3a8a]'
                : matchBanner.tone === 'warn'
                  ? 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]'
                  : 'bg-[#fafbfc] border-[#e4e7ec] text-[#475467]'
            }`}
          >
            {matchBanner.tone === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0b63e5]" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">{matchBanner.title}</p>
              <p className="mt-0.5">{matchBanner.detail}</p>
              {matchBanner.windowLabel ? (
                <p className="font-mono mt-0.5 opacity-80">Finestra: {matchBanner.windowLabel}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec]">
          <Field label="Conducente assegnato">
            <select
              value={driverId}
              onChange={(e) => {
                const chosen = e.target.value;
                setDriverId(chosen);
                const found = drivers.find((d) => d.id === chosen);
                if (found) {
                  setDriverNome(`${found.nome} ${found.cognome}`);
                  setDriverEmail((found.email || '').trim().toLowerCase());
                } else if (!chosen) {
                  setDriverNome('');
                  setDriverEmail('');
                }
              }}
              className={inputClass}
            >
              <option value="">— Non assegnato / selezione manuale —</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome} {d.cognome} ({d.email})
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Email conducente (visibilità sola lettura)"
            hint="Solo questo account potrà visualizzare la propria multa in sola lettura."
          >
            <input
              type="email"
              value={driverEmail}
              onChange={(e) => setDriverEmail(e.target.value.toLowerCase())}
              placeholder="nome.cognome@itco-italia.it"
              className={inputClass}
            />
          </Field>
          {driverChangedFromAuto ? (
            <Field
              label="Motivazione modifica conducente"
              required
              className="sm:col-span-2"
              hint="Obbligatoria perché hai modificato il conducente suggerito automaticamente."
            >
              <input
                value={motivoCambio}
                onChange={(e) => setMotivoCambio(e.target.value)}
                placeholder="es. Cambio turno comunicato via email / conducente effettivo diverso"
                className={inputClass}
              />
            </Field>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Numero verbale / protocollo" required>
            <input
              value={verbaleNumero}
              onChange={(e) => setVerbaleNumero(e.target.value.toUpperCase())}
              placeholder="es. V-2026-00482"
              className={`${inputClass} font-mono`}
            />
          </Field>
          <Field label="Importo (€)" required>
            <input
              type="text"
              inputMode="decimal"
              value={importo}
              onChange={(e) => setImporto(e.target.value)}
              placeholder="es. 173.00"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Scadenza notifica / ricorso" required>
            <input
              type="date"
              value={scadenza}
              onChange={(e) => setScadenza(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Luogo infrazione">
            <input
              value={luogo}
              onChange={(e) => setLuogo(e.target.value)}
              placeholder="es. A1 km 182 dir. Nord, Bologna"
              className={inputClass}
            />
          </Field>
          <Field label="Descrizione / Articolo CdS">
            <input
              value={descrizione}
              onChange={(e) => setDescrizione(e.target.value)}
              placeholder="es. Art. 142 c.7 — Superamento limite velocità"
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Field label="Stato notifica">
            <select
              value={statoNotifica}
              onChange={(e) => setStatoNotifica(e.target.value as FineNotificationStatus)}
              className={inputClass}
            >
              {(Object.keys(FINE_NOTIFICATION_LABELS) as FineNotificationStatus[]).map((k) => (
                <option key={k} value={k}>
                  {FINE_NOTIFICATION_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stato pagamento">
            <select
              value={statoPagamento}
              onChange={(e) => setStatoPagamento(e.target.value as FinePaymentStatus)}
              className={inputClass}
            >
              {(Object.keys(FINE_PAYMENT_LABELS) as FinePaymentStatus[]).map((k) => (
                <option key={k} value={k}>
                  {FINE_PAYMENT_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Rivalsa guidatore">
            <select
              value={statoRivalsa}
              onChange={(e) => setStatoRivalsa(e.target.value as FineRecourseStatus)}
              className={inputClass}
            >
              {(Object.keys(FINE_RECOURSE_LABELS) as FineRecourseStatus[]).map((k) => (
                <option key={k} value={k}>
                  {FINE_RECOURSE_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Importo rivalsa (€)">
            <input
              type="text"
              inputMode="decimal"
              value={importoRivalsa}
              onChange={(e) => setImportoRivalsa(e.target.value)}
              placeholder={importo || 'Uguale a verbale'}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>

        <div className="p-3.5 rounded-xl border border-[#e4e7ec] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#344054]">Allegato / riferimento documento</p>
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleUploadFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className={`${btnSecondaryClass} py-1.5 px-3 text-xs`}
              >
                <FileUp className="w-3.5 h-3.5" />
                {uploading ? 'Caricamento...' : allegatoRef ? 'Sostituisci foto verbale' : 'Carica foto verbale'}
              </button>
              {allegatoRef ? (
                <button
                  type="button"
                  onClick={() => setAllegatoRef(undefined)}
                  className="text-xs text-[#b91c1c] hover:underline"
                >
                  Rimuovi
                </button>
              ) : null}
            </div>
          </div>
          {allegatoRef ? (
            <p className="text-xs font-mono text-[#0c1e35]">
              Allegato: {allegatoRef.fileName}{' '}
              {allegatoRef.sizeBytes ? `(${formatBytes(allegatoRef.sizeBytes)})` : ''}
            </p>
          ) : null}
          {uploadWarning ? (
            <p className="text-xs text-[#b45309] bg-[#fffbeb] border border-[#fde68a] rounded-md px-2.5 py-1.5">
              {uploadWarning}
            </p>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Riferimento protocollo / archivio">
              <input
                value={allegatoNota}
                onChange={(e) => setAllegatoNota(e.target.value)}
                placeholder="es. Cartella Multe 2026 / PEC 14-05"
                className={`${inputClass} text-xs py-1.5`}
              />
            </Field>
            <Field label="Link PDF / documento esterno (https://...)">
              <input
                type="url"
                value={allegatoUrl}
                onChange={(e) => setAllegatoUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className={`${inputClass} text-xs py-1.5`}
              />
            </Field>
          </div>
        </div>

        <Field label="Note interne">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        </Field>
      </form>
    </Modal>
  );
}
