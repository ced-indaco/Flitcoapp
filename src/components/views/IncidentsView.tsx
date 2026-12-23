import React, { useMemo, useState } from 'react';
import { Camera, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Booking,
  Driver,
  IncidentCategory,
  IncidentRecord,
  IncidentReportRecord,
  IncidentSeverity,
  IncidentStatus,
  IncidentType,
  OperatingSite,
  Vehicle,
} from '../../types/fleet';
import { IncidentReportsView } from './IncidentReportsView';
import { FAULT_SHEET_PDF_URL } from '../../data/flitcoFleet';
import { createId, formatDate, formatEuro, todayISO } from '../../lib/format';
import {
  ConfirmDialog,
  EmptyState,
  Field,
  Modal,
  PhotoGallery,
  PhotoUploader,
  StatusText,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '../ui';

const INCIDENT_CATEGORIES: IncidentCategory[] = [
  'Meccanico',
  'Elettrico',
  'Carrozzeria',
  'Pneumatici',
  'Altro',
];

const TYPE_LABEL: Record<IncidentType, string> = {
  incidente: 'Incidente',
  danno: 'Danno',
  guasto: 'Guasto',
  segnalazione: 'Segnalazione',
};

const SEVERITY_META: Record<IncidentSeverity, { label: string; tone: 'ok' | 'warn' | 'danger' }> = {
  bassa: { label: 'Bassa', tone: 'ok' },
  media: { label: 'Media', tone: 'warn' },
  alta: { label: 'Alta', tone: 'danger' },
};

const STATUS_META: Record<IncidentStatus, { label: string; tone: 'ok' | 'warn' | 'danger' }> = {
  aperta: { label: 'Aperta', tone: 'danger' },
  in_gestione: { label: 'In gestione', tone: 'warn' },
  chiusa: { label: 'Chiusa', tone: 'ok' },
};

export function IncidentsView({
  records,
  incidentReports = [],
  vehicles,
  drivers,
  bookings = [],
  operatingSites = [],
  canEdit,
  isAdmin = false,
  ownerId = '',
  userEmail,
  onSave,
  onDelete,
  onSaveReport,
  onOpenRules,
  onUnlockVehicle,
  openNewTrigger,
  onConsumeNewTrigger,
}: {
  records: IncidentRecord[];
  incidentReports?: IncidentReportRecord[];
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings?: Booking[];
  operatingSites?: OperatingSite[];
  canEdit: boolean;
  isAdmin?: boolean;
  ownerId?: string;
  userEmail?: string | null;
  onSave: (record: IncidentRecord) => void;
  onDelete: (id: string) => void;
  onSaveReport?: (report: IncidentReportRecord, isCreate: boolean) => Promise<void> | void;
  onOpenRules?: (vehicleId?: string) => void;
  onUnlockVehicle?: (vehicle: Vehicle, reason: string) => Promise<void> | void;
  openNewTrigger?: boolean;
  onConsumeNewTrigger?: () => void;
}) {
  const [sectionTab, setSectionTab] = useState<'strutturate' | 'legacy'>(
    onSaveReport ? 'strutturate' : 'legacy',
  );
  const [statusFilter, setStatusFilter] = useState<'tutti' | IncidentStatus>('tutti');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<IncidentRecord | null>(null);
  const [viewing, setViewing] = useState<IncidentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IncidentRecord | null>(null);

  React.useEffect(() => {
    if (openNewTrigger) {
      setEditing(null);
      setFormOpen(true);
      onConsumeNewTrigger?.();
    }
  }, [openNewTrigger, onConsumeNewTrigger]);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const filtered = useMemo(
    () =>
      records
        .filter((r) => (statusFilter === 'tutti' ? true : r.stato === statusFilter))
        .sort((a, b) => b.data.localeCompare(a.data)),
    [records, statusFilter],
  );

  const totalCost = useMemo(
    () => filtered.reduce((acc, r) => acc + (r.costoRiparazione || 0), 0),
    [filtered],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Incidenti e segnalazioni</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Registro sinistri, danni, guasti e segnalazioni degli autisti con allegati fotografici · Totale riparazioni{' '}
            <span className="font-mono tabular-nums font-semibold text-[#111827]">
              {formatEuro(totalCost)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={FAULT_SHEET_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={btnSecondaryClass}
          >
            <FileText className="w-4 h-4" />
            Scheda difetti PDF
          </a>
          {canEdit && sectionTab === 'legacy' ? (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
              className={btnPrimaryClass}
            >
              <Plus className="w-4 h-4" />
              Nuova segnalazione
            </button>
          ) : null}
        </div>
      </div>

      {onSaveReport ? (
        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
          <button
            type="button"
            onClick={() => setSectionTab('strutturate')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sectionTab === 'strutturate' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            Segnalazioni strutturate ({incidentReports.length})
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('legacy')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              sectionTab === 'legacy' ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            Storico incidenti ({records.length})
          </button>
        </div>
      ) : null}

      {onSaveReport && sectionTab === 'strutturate' ? (
        <IncidentReportsView
          reports={incidentReports}
          vehicles={vehicles}
          drivers={drivers}
          bookings={bookings}
          operatingSites={operatingSites}
          canManage={canEdit}
          isAdmin={isAdmin}
          ownerId={ownerId}
          userEmail={userEmail}
          onSaveReport={onSaveReport}
          onOpenRules={onOpenRules}
          onUnlockVehicle={onUnlockVehicle}
        />
      ) : (
      <>
      <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg">
        {(['tutti', 'aperta', 'in_gestione', 'chiusa'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st ? 'bg-white text-[#111827] shadow-sm' : 'text-[#5b6472]'
            }`}
          >
            {st === 'tutti' ? 'Tutte' : STATUS_META[st].label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessuna segnalazione o incidente"
          description="Le segnalazioni inviate durante il ritiro/consegna e i sinistri aperti verranno raccolti qui."
          actionLabel={canEdit ? 'Registra segnalazione' : undefined}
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
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Tipo e gravità</th>
                  <th className="py-3 px-4">Descrizione e luogo</th>
                  <th className="py-3 px-4">Autista</th>
                  <th className="py-3 px-4 text-right">Riparazione</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((r) => {
                  const v = vehicleMap.get(r.vehicleId);
                  const d = r.driverId ? driverMap.get(r.driverId) : undefined;
                  const sev = SEVERITY_META[r.gravita];
                  const st = STATUS_META[r.stato];
                  return (
                    <tr key={r.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        {formatDate(r.data)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">{v ? `${v.marca} ${v.modello}` : '—'}</p>
                        <p className="plate-text text-xs text-[#667085]">{v?.targa}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-[#111827] font-medium">
                          {TYPE_LABEL[r.tipo]}
                          {r.categoriaProblema ? (
                            <span className="text-xs font-normal text-[#667085] ml-1.5">
                              · {r.categoriaProblema}
                            </span>
                          ) : null}
                        </div>
                        <StatusText label={`Gravità ${sev.label.toLowerCase()}`} tone={sev.tone} />
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => setViewing(r)}
                          className="text-left group"
                        >
                          <p className="text-[#111827] group-hover:text-[#1d4ed8] line-clamp-1">
                            {r.descrizione}
                          </p>
                          <p className="text-xs text-[#667085] truncate mt-0.5">
                            {r.luogo}
                            {r.fotoIds.length > 0 ? ` · ${r.fotoIds.length} foto` : ''}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-[#344054] whitespace-nowrap">
                        {d ? `${d.nome} ${d.cognome}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {r.costoRiparazione ? formatEuro(r.costoRiparazione) : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={st.label} tone={st.tone} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewing(r)}
                            title="Apri dettagli e foto"
                            className="p-1.5 text-[#5b6472] hover:text-[#1d4ed8] hover:bg-[#eff4ff] rounded-md"
                          >
                            <Camera className="w-4 h-4" />
                          </button>
                          {canEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(r);
                                  setFormOpen(true);
                                }}
                                title="Modifica pratica"
                                className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(r)}
                                title="Elimina pratica"
                                className="p-1.5 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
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
      </>
      )}

      {/* Detail + photo modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? `${TYPE_LABEL[viewing.tipo]} · ${vehicleMap.get(viewing.vehicleId)?.targa || ''}` : ''}
        subtitle={viewing ? `${formatDate(viewing.data)} · ${viewing.luogo}` : undefined}
        size="lg"
      >
        {viewing ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <StatusText label={STATUS_META[viewing.stato].label} tone={STATUS_META[viewing.stato].tone} />
              <span className="text-[#d0d5dd]">·</span>
              <StatusText
                label={`Gravità ${SEVERITY_META[viewing.gravita].label.toLowerCase()}`}
                tone={SEVERITY_META[viewing.gravita].tone}
              />
              {viewing.categoriaProblema ? (
                <>
                  <span className="text-[#d0d5dd]">·</span>
                  <span className="text-xs font-medium text-[#344054]">
                    Categoria: {viewing.categoriaProblema}
                  </span>
                </>
              ) : null}
              {viewing.constatazioneAmichevole ? (
                <>
                  <span className="text-[#d0d5dd]">·</span>
                  <span className="text-xs font-medium text-[#344054]">Constatazione amichevole (CAI) compilata</span>
                </>
              ) : null}
            </div>
            <p className="text-[#111827] bg-[#fafbfc] p-3.5 rounded-lg border border-[#e4e7ec] leading-relaxed">
              {viewing.descrizione}
            </p>
            {viewing.noteUfficio ? (
              <div>
                <p className="text-xs font-semibold text-[#5b6472] mb-1">Note ufficio</p>
                <p className="text-[#344054]">{viewing.noteUfficio}</p>
              </div>
            ) : null}
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold text-[#5b6472]">Foto allegate</p>
              <PhotoGallery photoIds={viewing.fotoIds} />
            </div>
          </div>
        ) : null}
      </Modal>

      <IncidentModal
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
        title="Elimina pratica"
        description="Vuoi eliminare definitivamente questo incidente o segnalazione?"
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

function IncidentModal({
  open,
  initial,
  vehicles,
  drivers,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: IncidentRecord | null;
  vehicles: Vehicle[];
  drivers: Driver[];
  onClose: () => void;
  onSave: (record: IncidentRecord) => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [data, setData] = useState(todayISO());
  const [tipo, setTipo] = useState<IncidentType>('segnalazione');
  const [categoriaProblema, setCategoriaProblema] = useState<IncidentCategory>('Meccanico');
  const [gravita, setGravita] = useState<IncidentSeverity>('bassa');
  const [stato, setStato] = useState<IncidentStatus>('aperta');
  const [luogo, setLuogo] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [costo, setCosto] = useState('');
  const [cai, setCai] = useState(false);
  const [noteUfficio, setNoteUfficio] = useState('');
  const [fotoIds, setFotoIds] = useState<string[]>([]);

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setVehicleId(initial.vehicleId);
      setDriverId(initial.driverId || '');
      setData(initial.data);
      setTipo(initial.tipo);
      setCategoriaProblema(initial.categoriaProblema || 'Altro');
      setGravita(initial.gravita);
      setStato(initial.stato);
      setLuogo(initial.luogo);
      setDescrizione(initial.descrizione);
      setCosto(initial.costoRiparazione ? String(initial.costoRiparazione) : '');
      setCai(Boolean(initial.constatazioneAmichevole));
      setNoteUfficio(initial.noteUfficio || '');
      setFotoIds(initial.fotoIds);
    } else {
      const firstVeh = vehicles.find((v) => v.stato !== 'dismesso') || vehicles[0];
      setVehicleId(firstVeh?.id || '');
      setDriverId('');
      setData(todayISO());
      setTipo('incidente');
      setCategoriaProblema('Meccanico');
      setGravita('media');
      setStato('aperta');
      setLuogo('');
      setDescrizione('');
      setCosto('');
      setCai(false);
      setNoteUfficio('');
      setFotoIds([]);
    }
  }, [open, initial, vehicles]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica pratica incidente' : 'Nuovo incidente o segnalazione'}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="incident-form" className={btnPrimaryClass}>
            Salva pratica
          </button>
        </>
      }
    >
      <form
        id="incident-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId || !descrizione.trim()) return;
          onSave({
            id: initial?.id || createId('inc'),
            vehicleId,
            driverId: driverId || undefined,
            bookingId: initial?.bookingId,
            data,
            tipo,
            categoriaProblema,
            gravita,
            stato,
            luogo: luogo.trim() || 'Non specificato',
            descrizione: descrizione.trim(),
            costoRiparazione: costo ? Number(costo.replace(',', '.')) || 0 : undefined,
            constatazioneAmichevole: cai,
            noteUfficio: noteUfficio.trim() || undefined,
            fotoIds,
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
          <Field label="Autista coinvolto">
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={inputClass}>
              <option value="">Non specificato</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome} {d.cognome}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data evento">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Tipo">
            <select value={tipo} onChange={(e) => setTipo(e.target.value as IncidentType)} className={inputClass}>
              <option value="incidente">Incidente</option>
              <option value="danno">Danno</option>
              <option value="guasto">Guasto</option>
              <option value="segnalazione">Segnalazione</option>
            </select>
          </Field>
          <Field label="Gravità">
            <select
              value={gravita}
              onChange={(e) => setGravita(e.target.value as IncidentSeverity)}
              className={inputClass}
            >
              <option value="bassa">Bassa</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
            </select>
          </Field>
          <Field label="Stato pratica">
            <select value={stato} onChange={(e) => setStato(e.target.value as IncidentStatus)} className={inputClass}>
              <option value="aperta">Aperta</option>
              <option value="in_gestione">In gestione</option>
              <option value="chiusa">Chiusa</option>
            </select>
          </Field>
          <Field label="Categoria problema (scheda difetti)" className="sm:col-span-2">
            <select
              value={categoriaProblema}
              onChange={(e) => setCategoriaProblema(e.target.value as IncidentCategory)}
              className={inputClass}
            >
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Luogo evento">
            <input value={luogo} onChange={(e) => setLuogo(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Costo riparazione (€)">
            <input
              type="text"
              inputMode="decimal"
              value={costo}
              onChange={(e) => setCosto(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>
        <Field label="Descrizione" required>
          <textarea
            rows={3}
            value={descrizione}
            onChange={(e) => setDescrizione(e.target.value)}
            className={inputClass}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={cai}
            onChange={(e) => setCai(e.target.checked)}
            className="w-4 h-4 rounded border-[#d0d5dd] accent-[#1d4ed8]"
          />
          Constatazione amichevole (modulo CAI) compilata
        </label>
        <Field label="Note ufficio / gestione sinistro">
          <textarea
            rows={2}
            value={noteUfficio}
            onChange={(e) => setNoteUfficio(e.target.value)}
            className={inputClass}
          />
        </Field>
        <PhotoUploader label="Fotografie dell'evento" photoIds={fotoIds} onChange={setFotoIds} />
      </form>
    </Modal>
  );
}
