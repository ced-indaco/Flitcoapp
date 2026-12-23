import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Plus,
  ScanLine,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { OcrDocumentRecord, OcrDocumentStatus, OcrDocumentType, Vehicle } from '../../types/fleet';
import { formatDate, formatEuro } from '../../lib/format';
import { getPhotosByIds } from '../../lib/photoStore';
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

const STATUS_META: Record<OcrDocumentStatus, { label: string; tone: 'warn' | 'ok' | 'danger' }> = {
  pending_review: { label: 'In revisione', tone: 'warn' },
  approved: { label: 'Approvato', tone: 'ok' },
  rejected: { label: 'Scartato', tone: 'danger' },
};

export function OcrDocumentsView({
  documents,
  vehicles,
  canEdit,
  onOpenUpload,
  onApprove,
  onReject,
  onDelete,
}: {
  documents: OcrDocumentRecord[];
  vehicles: Vehicle[];
  canEdit: boolean;
  onOpenUpload: () => void;
  onApprove: (doc: OcrDocumentRecord) => Promise<void> | void;
  onReject: (doc: OcrDocumentRecord) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
}) {
  const [statusFilter, setStatusFilter] = useState<'tutti' | OcrDocumentStatus>('tutti');
  const [search, setSearch] = useState('');
  const [reviewTarget, setReviewTarget] = useState<OcrDocumentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OcrDocumentRecord | null>(null);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...documents]
      .filter((d) => {
        if (statusFilter !== 'tutti' && d.stato !== statusFilter) return false;
        if (!q) return true;
        return (
          (d.targa || '').toLowerCase().includes(q) ||
          (d.fornitore || '').toLowerCase().includes(q) ||
          (d.ownerEmail || '').toLowerCase().includes(q) ||
          (d.note || '').toLowerCase().includes(q) ||
          d.tipoDocumento.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.stato === 'pending_review' && b.stato !== 'pending_review') return -1;
        if (b.stato === 'pending_review' && a.stato !== 'pending_review') return 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [documents, statusFilter, search]);

  const pendingCount = documents.filter((d) => d.stato === 'pending_review').length;
  const approvedCount = documents.filter((d) => d.stato === 'approved').length;
  const approvedTotal = documents
    .filter((d) => d.stato === 'approved' && typeof d.importo === 'number')
    .reduce((acc, d) => acc + (d.importo || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0c1e35]">Documenti OCR</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Scontrini rifornimento e fatture officina estratti automaticamente: revisiona e conferma in un clic per contabilizzare.
          </p>
        </div>
        {canEdit ? (
          <button type="button" onClick={onOpenUpload} className={btnPrimaryClass}>
            <Plus className="w-4 h-4" />
            Scansiona documento
          </button>
        ) : null}
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-[#e4e7ec] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#e4e7ec]">
        <div className="p-4">
          <p className="text-xs text-[#667085]">In attesa di conferma</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#b45309] mt-1">
            {pendingCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#667085]">Approvati</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#15803d] mt-1">
            {approvedCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-[#667085]">Totale contabilizzato</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0c1e35] mt-1">
            {formatEuro(approvedTotal)}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg w-fit">
          {(
            [
              ['tutti', `Tutti (${documents.length})`],
              ['pending_review', `In revisione (${pendingCount})`],
              ['approved', `Approvati (${approvedCount})`],
              ['rejected', 'Scartati'],
            ] as Array<[typeof statusFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-[#0c1e35] shadow-sm'
                  : 'text-[#5b6472] hover:text-[#0c1e35]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative max-w-xs flex-1">
          <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca targa, fornitore o email..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#0b63e5]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nessun documento OCR presente"
          description="Carica uno scontrino carburante o una fattura officina per estrarre automaticamente data, importo, litri, targa e IVA."
          actionLabel={canEdit ? 'Scansiona primo documento' : undefined}
          onAction={canEdit ? onOpenUpload : undefined}
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Tipo / Data</th>
                  <th className="py-3 px-4">Targa / Veicolo</th>
                  <th className="py-3 px-4">Fornitore</th>
                  <th className="py-3 px-4 text-right">Importo</th>
                  <th className="py-3 px-4 text-right">Litri</th>
                  <th className="py-3 px-4 text-right">IVA</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((d) => {
                  const veh = d.vehicleId ? vehicleMap.get(d.vehicleId) : undefined;
                  const meta = STATUS_META[d.stato];
                  return (
                    <tr key={d.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <ScanLine className="w-4 h-4 text-[#0b63e5] shrink-0" />
                          <div>
                            <p className="font-semibold text-[#0c1e35] text-xs">
                              {d.tipoDocumento === 'officina' ? 'Fattura officina' : 'Rifornimento'}
                            </p>
                            <p className="text-[11px] font-mono text-[#667085]">
                              {d.data ? formatDate(d.data) : 'Data n/d'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="plate-text text-xs font-semibold text-[#0c1e35]">
                          {d.targa || veh?.targa || '—'}
                        </p>
                        {veh ? (
                          <p className="text-[11px] text-[#667085]">
                            {veh.marca} {veh.modello}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#344054] max-w-[190px] truncate">
                        {d.fornitore || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0c1e35] whitespace-nowrap">
                        {typeof d.importo === 'number' ? formatEuro(d.importo) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#344054] whitespace-nowrap">
                        {typeof d.litri === 'number' ? `${d.litri.toFixed(2)} L` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#344054] whitespace-nowrap">
                        {typeof d.iva === 'number'
                          ? formatEuro(d.iva)
                          : typeof d.aliquotaIva === 'number'
                            ? `${d.aliquotaIva}%`
                            : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={meta.label} tone={meta.tone} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setReviewTarget(d)}
                            title={canEdit && d.stato === 'pending_review' ? 'Revisiona e conferma' : 'Dettagli'}
                            className="p-1.5 text-[#5b6472] hover:text-[#0b63e5] hover:bg-[#eff4ff] rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit ? (
                            <>
                              {d.stato === 'pending_review' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onApprove(d)}
                                    title="Conferma e contabilizza"
                                    className="p-1.5 text-[#15803d] hover:bg-[#f0fdf4] rounded-md"
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onReject(d)}
                                    title="Scarta documento"
                                    className="p-1.5 text-[#b45309] hover:bg-[#fffbeb] rounded-md"
                                  >
                                    <XCircle className="w-4 h-4" />
                                  </button>
                                </>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(d)}
                                title="Elimina"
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

      <OcrReviewModal
        doc={reviewTarget}
        vehicles={vehicles}
        canEdit={canEdit}
        onClose={() => setReviewTarget(null)}
        onApprove={async (updated) => {
          await onApprove(updated);
          setReviewTarget(null);
        }}
        onReject={async (updated) => {
          await onReject(updated);
          setReviewTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina documento OCR"
        description="Vuoi eliminare questo record OCR dalla coda? Eventuali rifornimenti o interventi già contabilizzati resteranno nei rispettivi registri."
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

function OcrReviewModal({
  doc,
  vehicles,
  canEdit,
  onClose,
  onApprove,
  onReject,
}: {
  doc: OcrDocumentRecord | null;
  vehicles: Vehicle[];
  canEdit: boolean;
  onClose: () => void;
  onApprove: (doc: OcrDocumentRecord) => Promise<void>;
  onReject: (doc: OcrDocumentRecord) => Promise<void>;
}) {
  const [tipo, setTipo] = useState<OcrDocumentType>('rifornimento');
  const [dataDoc, setDataDoc] = useState('');
  const [importo, setImporto] = useState('');
  const [litri, setLitri] = useState('');
  const [iva, setIva] = useState('');
  const [aliquotaIva, setAliquotaIva] = useState('');
  const [targa, setTarga] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [fornitore, setFornitore] = useState('');
  const [km, setKm] = useState('');
  const [note, setNote] = useState('');
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!doc) return;
    setTipo(doc.tipoDocumento);
    setDataDoc(doc.data || '');
    setImporto(typeof doc.importo === 'number' ? String(doc.importo) : '');
    setLitri(typeof doc.litri === 'number' ? String(doc.litri) : '');
    setIva(typeof doc.iva === 'number' ? String(doc.iva) : '');
    setAliquotaIva(typeof doc.aliquotaIva === 'number' ? String(doc.aliquotaIva) : '');
    setTarga(doc.targa || '');
    setVehicleId(doc.vehicleId || '');
    setFornitore(doc.fornitore || '');
    setKm(typeof doc.km === 'number' ? String(doc.km) : '');
    setNote(doc.note || '');
    setLocalPhotoUrl(null);
    if (doc.fotoId) {
      getPhotosByIds([doc.fotoId]).then((res) => {
        if (res[0]?.dataUrl) setLocalPhotoUrl(res[0].dataUrl);
      });
    }
  }, [doc]);

  if (!doc) return null;

  const parseOptNum = (raw: string): number | null => {
    const clean = raw.trim().replace(',', '.');
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
  };

  const buildUpdated = (): OcrDocumentRecord => {
    const kmNum = parseOptNum(km);
    return {
      ...doc,
      tipoDocumento: tipo,
      data: dataDoc.trim() || null,
      importo: parseOptNum(importo),
      litri: parseOptNum(litri),
      iva: parseOptNum(iva),
      aliquotaIva: parseOptNum(aliquotaIva),
      targa: targa.trim().toUpperCase() || null,
      vehicleId: vehicleId || undefined,
      fornitore: fornitore.trim() || null,
      km: kmNum !== null ? Math.round(kmNum) : null,
      note: note.trim() || null,
    };
  };

  const isEditable = canEdit && doc.stato === 'pending_review';

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      title="Revisione documento OCR"
      subtitle={`Caricato da ${doc.ownerEmail || 'utente'} · stato: ${STATUS_META[doc.stato].label}`}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          {isEditable ? (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onReject(buildUpdated());
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3 py-2 text-xs font-medium text-[#b91c1c] hover:bg-[#fef2f2] rounded-lg transition-colors"
            >
              Scarta documento
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={btnSecondaryClass} disabled={busy}>
              Chiudi
            </button>
            {isEditable ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onApprove(buildUpdated());
                  } finally {
                    setBusy(false);
                  }
                }}
                className={btnPrimaryClass}
              >
                <CheckCircle2 className="w-4 h-4" />
                {busy ? 'Salvataggio...' : 'Conferma e salva'}
              </button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <div className="md:col-span-5">
          {localPhotoUrl ? (
            <img
              src={localPhotoUrl}
              alt="Anteprima scontrino o fattura"
              className="w-full max-h-72 object-contain rounded-xl border border-[#e4e7ec] bg-[#fafbfc]"
            />
          ) : (
            <div className="h-44 rounded-xl border border-[#e4e7ec] bg-[#fafbfc] flex flex-col items-center justify-center text-center p-4 text-xs text-[#667085]">
              <ScanLine className="w-6 h-6 text-[#98a2b3] mb-2" />
              Anteprima immagine salvata sul dispositivo di origine (non archiviata su Firestore per contenere i metadati).
            </div>
          )}
        </div>

        <div className="md:col-span-7 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">
              <select
                value={tipo}
                disabled={!isEditable}
                onChange={(e) => setTipo(e.target.value as OcrDocumentType)}
                className={inputClass}
              >
                <option value="rifornimento">Rifornimento</option>
                <option value="officina">Fattura officina</option>
              </select>
            </Field>
            <Field label="Data">
              <input
                type="date"
                disabled={!isEditable}
                value={dataDoc}
                onChange={(e) => setDataDoc(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Importo (€)">
              <input
                disabled={!isEditable}
                value={importo}
                onChange={(e) => setImporto(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Litri">
              <input
                disabled={!isEditable}
                value={litri}
                onChange={(e) => setLitri(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="IVA (€)">
              <input
                disabled={!isEditable}
                value={iva}
                onChange={(e) => setIva(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Targa">
              <input
                disabled={!isEditable}
                value={targa}
                onChange={(e) => setTarga(e.target.value.toUpperCase())}
                className={`${inputClass} plate-text`}
              />
            </Field>
            <Field label="Veicolo flotta">
              <select
                disabled={!isEditable}
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className={inputClass}
              >
                <option value="">Non abbinato</option>
                {vehicles
                  .filter((v) => v.stato !== 'dismesso')
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.targa} · {v.marca} {v.modello}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fornitore / officina">
              <input
                disabled={!isEditable}
                value={fornitore}
                onChange={(e) => setFornitore(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Km">
              <input
                disabled={!isEditable}
                value={km}
                onChange={(e) => setKm(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
          </div>
          <Field label="Note">
            <textarea
              rows={2}
              disabled={!isEditable}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
