import React, { useMemo, useState } from 'react';
import {
  Archive,
  Ban,
  Camera,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  AciCostInfo,
  FuelType,
  OperatingSite,
  Vehicle,
  VehicleCategory,
  VehicleStatus,
} from '../../types/fleet';
import { MASTER_PDF_URL } from '../../data/flitcoFleet';
import {
  createId,
  downloadCsv,
  formatAciRate,
  formatDate,
  formatDateTime,
  formatKm,
  todayISO,
} from '../../lib/format';
import {
  EmptyState,
  Field,
  Modal,
  StatusText,
  StatusTone,
  VehicleThumb,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '../ui';
import { AciLookupModal } from '../AciLookupModal';
import { compressVehicleThumbnail } from '../../lib/photoStore';

const FUEL_TYPES: FuelType[] = [
  'Benzina',
  'Diesel',
  'Ibrida',
  'Plug-in Hybrid',
  'Elettrica',
  'GPL',
  'Metano',
];

const CATEGORIES: VehicleCategory[] = ['Auto', 'Furgoncino', 'Van', 'Furgone'];

function statusMeta(stato: VehicleStatus): { label: string; tone: StatusTone } {
  switch (stato) {
    case 'disponibile':
      return { label: 'Disponibile', tone: 'ok' };
    case 'prenotato':
      return { label: 'Prenotato', tone: 'info' };
    case 'in_uso':
      return { label: 'In uso', tone: 'warn' };
    case 'manutenzione':
      return { label: 'In officina', tone: 'danger' };
    case 'dismesso':
      return { label: 'Dismesso', tone: 'neutral' };
  }
}

export function VehiclesView({
  vehicles,
  operatingSites = [],
  canEdit,
  onSaveVehicle,
  onUpdateVehicleSite,
  onUpdateAci,
  onDecommission,
  onQuickBook,
  onOpenRules,
  onUnlockVehicle,
  initialSiteFilter,
  onConsumeSiteFilter,
  openNewTrigger,
  onConsumeNewTrigger,
}: {
  vehicles: Vehicle[];
  operatingSites?: OperatingSite[];
  canEdit: boolean;
  onSaveVehicle: (vehicle: Vehicle) => void;
  onUpdateVehicleSite?: (vehicleId: string, sedeNome: string, sedeId?: string) => void;
  onUpdateAci: (vehicleId: string, costoKm: number, info?: AciCostInfo) => void;
  onDecommission: (vehicleId: string, data: string, motivo: string) => void;
  onQuickBook: (vehicleId: string) => void;
  onOpenRules?: (vehicleId: string) => void;
  onUnlockVehicle?: (vehicle: Vehicle, reason: string) => Promise<void> | void;
  initialSiteFilter?: { id: string; nome: string } | null;
  onConsumeSiteFilter?: () => void;
  openNewTrigger?: boolean;
  onConsumeNewTrigger?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('tutti');
  const [fuelFilter, setFuelFilter] = useState<string>('tutte');
  const [siteFilter, setSiteFilter] = useState<string>('tutte');
  const [viewMode, setViewMode] = useState<'tabella' | 'schede'>('tabella');

  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [detailTarget, setDetailTarget] = useState<Vehicle | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [aciTarget, setAciTarget] = useState<Vehicle | null>(null);
  const [decommTarget, setDecommTarget] = useState<Vehicle | null>(null);
  const [decommDate, setDecommDate] = useState(todayISO());
  const [decommReason, setDecommReason] = useState('Fine leasing / dismissione programmata');
  const [unlockTarget, setUnlockTarget] = useState<Vehicle | null>(null);
  const [unlockReason, setUnlockReason] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [batchLoading, setBatchLoading] = useState(false);
  const [batchMessage, setBatchMessage] = useState<{ text: string; tone: 'ok' | 'danger' } | null>(null);

  React.useEffect(() => {
    if (openNewTrigger) {
      setEditing(null);
      setFormOpen(true);
      onConsumeNewTrigger?.();
    }
  }, [openNewTrigger, onConsumeNewTrigger]);

  React.useEffect(() => {
    if (initialSiteFilter) {
      setSiteFilter(initialSiteFilter.id);
      setStatusFilter('tutti');
      setFuelFilter('tutte');
      setSearch('');
      onConsumeSiteFilter?.();
    }
  }, [initialSiteFilter, onConsumeSiteFilter]);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.stato !== 'dismesso'),
    [vehicles],
  );

  const selectedSiteObj = useMemo(
    () => (siteFilter !== 'tutte' ? operatingSites.find((s) => s.id === siteFilter) : undefined),
    [siteFilter, operatingSites],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeVehicles.filter((v) => {
      if (statusFilter !== 'tutti' && v.stato !== statusFilter) return false;
      if (fuelFilter !== 'tutte' && v.alimentazione !== fuelFilter) return false;
      if (siteFilter !== 'tutte') {
        const matchesId = v.sedeId === siteFilter;
        const matchesName =
          Boolean(selectedSiteObj) &&
          !v.sedeId &&
          (v.sede || '').trim().toLowerCase() === selectedSiteObj!.nome.trim().toLowerCase();
        if (!matchesId && !matchesName) return false;
      }
      if (!q) return true;
      return (
        v.targa.toLowerCase().includes(q) ||
        v.marca.toLowerCase().includes(q) ||
        v.modello.toLowerCase().includes(q) ||
        (v.allestimento || '').toLowerCase().includes(q) ||
        (v.numeroTelaio || '').toLowerCase().includes(q) ||
        v.sede.toLowerCase().includes(q)
      );
    });
  }, [activeVehicles, search, statusFilter, fuelFilter, siteFilter, selectedSiteObj]);

  const avgAciCost = useMemo(() => {
    const withRate = activeVehicles.filter((v) => v.costoKmAci > 0);
    if (!withRate.length) return 0;
    return withRate.reduce((acc, v) => acc + v.costoKmAci, 0) / withRate.length;
  }, [activeVehicles]);

  const handleBatchAciUpdate = async () => {
    if (!filtered.length) return;
    setBatchLoading(true);
    setBatchMessage(null);
    let updated = 0;
    let firstError = '';
    for (const v of filtered) {
      try {
        const resp = await fetch('/api/aci-cost', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            marca: v.marca,
            modello: v.modello,
            allestimento: v.allestimento,
            alimentazione: v.alimentazione,
            anno: v.anno,
            kmAnnui: v.aciInfo?.fasciaKm || 15000,
            cilindrata: v.cilindrata,
            potenzaCv: v.potenzaCv,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Errore API ACI');
        }
        if (typeof data.costoPerKm === 'number' && data.costoPerKm > 0) {
          onUpdateAci(v.id, data.costoPerKm, data as AciCostInfo);
          updated += 1;
        }
      } catch (err) {
        if (!firstError) {
          firstError = err instanceof Error ? err.message : String(err);
        }
      }
    }
    setBatchLoading(false);
    if (updated > 0) {
      setBatchMessage({
        text: `Aggiornati ${updated} veicoli su ${filtered.length} dalle tabelle ACI online.${firstError ? ` Alcuni errori: ${firstError}` : ''}`,
        tone: 'ok',
      });
    } else {
      setBatchMessage({
        text: firstError || 'Nessun costo ACI aggiornato. Verifica la connessione al servizio.',
        tone: 'danger',
      });
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `flitco-veicoli-${todayISO()}.csv`,
      [
        'Targa',
        'Marca',
        'Modello',
        'Allestimento',
        'Data immatricolazione',
        'Telaio',
        'Motorizzazione',
        'Pneumatici omologati',
        'Anno',
        'Alimentazione',
        'Categoria',
        'Posti',
        'Km attuali',
        'Costo ACI (€/km)',
        'Stato',
        'Sede',
      ],
      filtered.map((v) => [
        v.targa,
        v.marca,
        v.modello,
        v.allestimento,
        v.dataImmatricolazione,
        v.numeroTelaio,
        v.motorizzazione,
        v.pneumaticiOmologati,
        v.anno,
        v.alimentazione,
        v.categoria,
        v.posti,
        v.kmAttuali,
        v.costoKmAci.toFixed(4),
        statusMeta(v.stato).label,
        v.sede,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Elenco veicoli</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            {activeVehicles.length} veicoli attivi · Costo medio ACI{' '}
            <span className="font-mono tabular-nums font-semibold text-[#111827]">
              {formatAciRate(avgAciCost)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={MASTER_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={btnSecondaryClass}
          >
            <FileText className="w-4 h-4" />
            Schede PDF flotta
          </a>
          <button type="button" onClick={handleExportCsv} className={btnSecondaryClass}>
            <Download className="w-4 h-4" />
            Esporta CSV
          </button>
          {canEdit ? (
            <>
              <button
                type="button"
                onClick={handleBatchAciUpdate}
                disabled={batchLoading || filtered.length === 0}
                className={btnSecondaryClass}
              >
                <RefreshCw className={`w-4 h-4 ${batchLoading ? 'animate-spin' : ''}`} />
                {batchLoading ? 'Aggiornamento ACI...' : 'Aggiorna costi ACI'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
                className={btnPrimaryClass}
              >
                <Plus className="w-4 h-4" />
                Nuovo veicolo
              </button>
            </>
          ) : null}
        </div>
      </div>

      {batchMessage ? (
        <div
          className={`px-4 py-3 rounded-lg text-sm border ${
            batchMessage.tone === 'ok'
              ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
              : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
          }`}
        >
          {batchMessage.text}
        </div>
      ) : null}

      {/* Toolbar: search, filters, view toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca targa, marca, modello o sede..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/20 focus:border-[#1d4ed8]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtra per stato"
            className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#1d4ed8]"
          >
            <option value="tutti">Tutti gli stati</option>
            <option value="disponibile">Disponibile</option>
            <option value="prenotato">Prenotato</option>
            <option value="in_uso">In uso</option>
            <option value="manutenzione">In officina</option>
          </select>
          <select
            value={fuelFilter}
            onChange={(e) => setFuelFilter(e.target.value)}
            aria-label="Filtra per alimentazione"
            className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#1d4ed8]"
          >
            <option value="tutte">Tutte le alimentazioni</option>
            {FUEL_TYPES.map((ft) => (
              <option key={ft} value={ft}>
                {ft}
              </option>
            ))}
          </select>
          {operatingSites.length > 0 ? (
            <select
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              aria-label="Filtra per sede operativa"
              className={`px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:border-[#1d4ed8] ${
                siteFilter !== 'tutte'
                  ? 'border-[#0b63e5] text-[#0c1e35] font-medium'
                  : 'border-[#d0d5dd]'
              }`}
            >
              <option value="tutte">Tutte le sedi</option>
              {operatingSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                  {!s.attiva ? ' (disattiva)' : ''}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg self-start md:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('tabella')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              viewMode === 'tabella'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-[#5b6472] hover:text-[#111827]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Tabella
          </button>
          <button
            type="button"
            onClick={() => setViewMode('schede')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              viewMode === 'schede'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-[#5b6472] hover:text-[#111827]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Schede
          </button>
        </div>
      </div>

      {/* Data display */}
      {filtered.length === 0 ? (
        <EmptyState
          title="Nessun veicolo trovato"
          description="Modifica i filtri di ricerca oppure aggiungi un nuovo veicolo al parco aziendale."
          actionLabel={canEdit ? 'Aggiungi veicolo' : undefined}
          onAction={
            canEdit
              ? () => {
                  setEditing(null);
                  setFormOpen(true);
                }
              : undefined
          }
        />
      ) : viewMode === 'tabella' ? (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Targa</th>
                  <th className="py-3 px-4">Alimentazione</th>
                  <th className="py-3 px-4">Sede</th>
                  <th className="py-3 px-4 text-right">Chilometri</th>
                  <th className="py-3 px-4 text-right">Costo ACI</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-4 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filtered.map((v) => {
                  const st = statusMeta(v.stato);
                  const isUnavailable = v.stato !== 'disponibile' || Boolean(v.safetyLock?.active);
                  return (
                    <tr key={v.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative shrink-0">
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(v);
                                  setFormOpen(true);
                                }}
                                title={v.immagineUrl ? 'Cambia foto veicolo' : 'Aggiungi foto veicolo'}
                                aria-label={v.immagineUrl ? `Cambia foto ${v.targa}` : `Aggiungi foto ${v.targa}`}
                                className="group relative rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] block"
                              >
                                <VehicleThumb
                                  src={v.immagineUrl}
                                  alt={`${v.marca} ${v.modello}`}
                                  plate={v.targa}
                                />
                                <span className="absolute inset-0 rounded-md bg-[#0c1e35]/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                  <Camera className="w-3.5 h-3.5" />
                                </span>
                              </button>
                            ) : (
                              <VehicleThumb
                                src={v.immagineUrl}
                                alt={`${v.marca} ${v.modello}`}
                                plate={v.targa}
                              />
                            )}
                            {isUnavailable ? (
                              <span
                                title={`Non disponibile — ${st.label}${v.safetyLock?.active ? ' (Blocco sicurezza)' : ''}`}
                                aria-label={`Veicolo ${v.targa} non disponibile`}
                                className="pointer-events-none absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#dc2626] text-white ring-2 ring-white flex items-center justify-center shadow-sm"
                              >
                                <Ban className="w-3 h-3" strokeWidth={2.5} />
                              </span>
                            ) : null}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111827] truncate">
                              {v.marca} {v.modello}
                            </p>
                            <p className="text-xs text-[#667085] truncate">
                              {v.motorizzazione || v.allestimento || v.categoria} · {v.anno} · {v.posti} posti
                            </p>
                            {v.numeroTelaio ? (
                              <p className="text-[11px] font-mono text-[#667085] truncate">
                                Telaio: {v.numeroTelaio}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 plate-text font-semibold text-[#111827] whitespace-nowrap">
                        {v.targa}
                      </td>
                      <td className="py-3 px-4 text-[#344054] whitespace-nowrap">{v.alimentazione}</td>
                      <td className="py-3 px-4 text-[#344054] whitespace-nowrap">{v.sede}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatKm(v.kmAttuali)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => setAciTarget(v)}
                            className="group inline-flex flex-col items-end hover:text-[#1d4ed8]"
                            title="Verifica o aggiorna dalle tabelle ACI"
                          >
                            <span className="font-mono tabular-nums font-semibold text-[#111827] group-hover:text-[#1d4ed8]">
                              {formatAciRate(v.costoKmAci)}
                            </span>
                            <span className="text-[11px] text-[#667085] group-hover:text-[#1d4ed8]">
                              {v.aciInfo ? `ACI ${v.aciInfo.annoTabella}` : 'Aggiorna ACI'}
                            </span>
                          </button>
                        ) : (
                          <div className="inline-flex flex-col items-end">
                            <span className="font-mono tabular-nums font-semibold text-[#111827]">
                              {v.costoKmAci > 0 ? formatAciRate(v.costoKmAci) : '—'}
                            </span>
                            {v.aciInfo ? (
                              <span className="text-[11px] text-[#667085]">
                                ACI {v.aciInfo.annoTabella}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          {isUnavailable ? (
                            <Ban
                              className="w-3.5 h-3.5 text-[#dc2626] shrink-0"
                              strokeWidth={2.4}
                              aria-label="Non disponibile"
                            />
                          ) : null}
                          <StatusText label={st.label} tone={st.tone} />
                        </div>
                        {v.safetyLock?.active ? (
                          <span className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-[#b91c1c]">
                            <Lock className="w-3 h-3" />
                            Blocco sicurezza
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(v)}
                            title="Dettagli libretto e scheda"
                            className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {onOpenRules ? (
                            <button
                              type="button"
                              onClick={() => onOpenRules(v.id)}
                              title="Regole & Sinistri"
                              className="p-1.5 text-[#5b6472] hover:text-[#0b63e5] hover:bg-[#eff4ff] rounded-md transition-colors"
                            >
                              <ShieldAlert className="w-4 h-4" />
                            </button>
                          ) : null}
                          {v.schedaPdfUrl ? (
                            <a
                              href={v.schedaPdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Apri scheda verifica PDF"
                              className="p-1.5 text-[#5b6472] hover:text-[#0b63e5] hover:bg-[#eff4ff] rounded-md transition-colors"
                            >
                              <FileText className="w-4 h-4" />
                            </a>
                          ) : null}
                          {canEdit && v.safetyLock?.active && onUnlockVehicle ? (
                            <button
                              type="button"
                              onClick={() => {
                                setUnlockTarget(v);
                                setUnlockReason('');
                              }}
                              title="Sblocca sicurezza veicolo"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#b91c1c] bg-[#fef2f2] hover:bg-[#fee2e2] rounded-md transition-colors"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              Sblocca
                            </button>
                          ) : null}
                          {canEdit && v.stato === 'disponibile' && !v.safetyLock?.active ? (
                            <button
                              type="button"
                              onClick={() => onQuickBook(v.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-[#eff4ff] rounded-md transition-colors"
                            >
                              Prenota
                            </button>
                          ) : null}
                          {canEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setAciTarget(v)}
                                aria-label={`Aggiorna costo ACI ${v.targa}`}
                                title="Consulta tabella ACI"
                                className="p-1.5 text-[#5b6472] hover:text-[#1d4ed8] hover:bg-[#eff4ff] rounded-md transition-colors"
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(v);
                                  setFormOpen(true);
                                }}
                                aria-label={`Modifica ${v.targa}`}
                                title="Modifica veicolo"
                                className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md transition-colors"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDecommTarget(v);
                                  setDecommDate(todayISO());
                                  setDecommReason('Fine leasing / dismissione programmata');
                                }}
                                aria-label={`Dismetti ${v.targa}`}
                                title="Sposta in veicoli dismessi"
                                className="p-1.5 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-md transition-colors"
                              >
                                <Archive className="w-4 h-4" />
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
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((v) => {
            const st = statusMeta(v.stato);
            const isUnavailable = v.stato !== 'disponibile' || Boolean(v.safetyLock?.active);
            return (
              <article
                key={v.id}
                className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[4/3] w-full bg-[#eef0f4] overflow-hidden border-b border-[#e4e7ec]">
                  {v.immagineUrl ? (
                    <img
                      src={v.immagineUrl}
                      alt={`${v.marca} ${v.modello}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#667085]">
                      <span className="plate-text text-sm">{v.targa}</span>
                    </div>
                  )}
                  {isUnavailable ? (
                    <span
                      title={`Non disponibile — ${st.label}${v.safetyLock?.active ? ' (Blocco sicurezza)' : ''}`}
                      aria-label={`Veicolo ${v.targa} non disponibile`}
                      className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#dc2626] text-white ring-2 ring-white flex items-center justify-center shadow-md"
                    >
                      <Ban className="w-4 h-4" strokeWidth={2.5} />
                    </span>
                  ) : null}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-[#111827] truncate">
                          {v.marca} {v.modello}
                        </h3>
                        <p className="text-xs text-[#5b6472] mt-0.5 truncate">
                          {v.allestimento || v.categoria} · {v.anno} · {v.alimentazione}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <div className="inline-flex items-center gap-1.5">
                          {isUnavailable ? (
                            <Ban
                              className="w-3.5 h-3.5 text-[#dc2626] shrink-0"
                              strokeWidth={2.4}
                              aria-label="Non disponibile"
                            />
                          ) : null}
                          <StatusText label={st.label} tone={st.tone} />
                        </div>
                        {v.safetyLock?.active ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b91c1c]">
                            <Lock className="w-3 h-3" />
                            Blocco sicurezza
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-[#e4e7ec] text-xs">
                      <div>
                        <span className="text-[#667085]">Targa</span>
                        <p className="plate-text font-semibold text-[#111827] mt-0.5">{v.targa}</p>
                      </div>
                      <div>
                        <span className="text-[#667085]">Chilometri</span>
                        <p className="font-mono tabular-nums font-semibold text-[#111827] mt-0.5">
                          {v.kmAttuali.toLocaleString('it-IT')}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[#667085]">Costo ACI</span>
                        <p className="font-mono tabular-nums font-semibold text-[#111827] mt-0.5">
                          {v.costoKmAci > 0 ? `${v.costoKmAci.toFixed(3)} €` : '—'}
                        </p>
                      </div>
                    </div>
                    {v.numeroTelaio ? (
                      <p className="mt-2.5 text-[11px] font-mono text-[#667085] truncate">
                        Telaio: {v.numeroTelaio}
                      </p>
                    ) : null}
                    {v.schedaPdfUrl ? (
                      <a
                        href={v.schedaPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#0b63e5] hover:underline"
                      >
                        <FileText className="w-3 h-3" />
                        Scheda verifica PDF
                      </a>
                    ) : null}
                    {v.aciInfo?.fonteUrl ? (
                      <a
                        href={v.aciInfo.fonteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#1d4ed8] hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        ACI {v.aciInfo.annoTabella} · aggiornato {formatDateTime(v.aciInfo.aggiornatoIl)}
                      </a>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e4e7ec]">
                    {canEdit && v.safetyLock?.active && onUnlockVehicle ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUnlockTarget(v);
                          setUnlockReason('');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-lg flex-1"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Sblocca sicurezza
                      </button>
                    ) : canEdit && v.stato === 'disponibile' && !v.safetyLock?.active ? (
                      <button
                        type="button"
                        onClick={() => onQuickBook(v.id)}
                        className={`${btnPrimaryClass} flex-1 py-2 text-xs`}
                      >
                        Prenota veicolo
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDetailTarget(v)}
                      className={`${btnSecondaryClass} py-2 px-3 text-xs`}
                    >
                      Dettagli
                    </button>
                    {onOpenRules ? (
                      <button
                        type="button"
                        onClick={() => onOpenRules(v.id)}
                        className={`${btnSecondaryClass} py-2 px-3 text-xs`}
                      >
                        Regole
                      </button>
                    ) : null}
                    {canEdit ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setAciTarget(v)}
                          className={`${btnSecondaryClass} py-2 px-3 text-xs`}
                        >
                          ACI
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(v);
                            setFormOpen(true);
                          }}
                          className={`${btnSecondaryClass} py-2 px-3 text-xs`}
                        >
                          Modifica
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Vehicle libretto detail modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `${detailTarget.marca} ${detailTarget.modello}` : ''}
        subtitle={detailTarget ? `Targa ${detailTarget.targa} · ${detailTarget.categoria}` : undefined}
        size="lg"
        footer={
          detailTarget ? (
            <div className="flex items-center justify-between w-full gap-2">
              {detailTarget.schedaPdfUrl ? (
                <a
                  href={detailTarget.schedaPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={btnSecondaryClass}
                >
                  <FileText className="w-4 h-4" />
                  Apri scheda verifica PDF
                </a>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {onOpenRules ? (
                  <button
                    type="button"
                    onClick={() => onOpenRules(detailTarget.id)}
                    className={btnSecondaryClass}
                  >
                    <ShieldAlert className="w-4 h-4" />
                    Regole &amp; Sinistri
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailTarget;
                      setDetailTarget(null);
                      setEditing(target);
                      setFormOpen(true);
                    }}
                    className={btnPrimaryClass}
                  >
                    Modifica scheda
                  </button>
                ) : null}
                <button type="button" onClick={() => setDetailTarget(null)} className={btnSecondaryClass}>
                  Chiudi
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {detailTarget ? (
          <div className="space-y-4 text-sm">
            {detailTarget.safetyLock?.active ? (
              <div className="p-4 rounded-xl bg-[#fef2f2] border border-[#fecaca] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-sm text-[#991b1b]">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Veicolo in blocco sicurezza</p>
                    <p className="text-xs mt-0.5">{detailTarget.safetyLock.reason}</p>
                    <p className="text-[11px] opacity-80 mt-1">
                      Bloccato il {formatDateTime(detailTarget.safetyLock.lockedAt)} da {detailTarget.safetyLock.lockedBy}
                    </p>
                  </div>
                </div>
                {canEdit && onUnlockVehicle ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockTarget(detailTarget);
                      setUnlockReason('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-lg"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Sblocca veicolo
                  </button>
                ) : null}
              </div>
            ) : null}
            {detailTarget.immagineUrl ? (
              <div className="rounded-xl overflow-hidden border border-[#e4e7ec] bg-[#eef0f4] aspect-[16/9] max-h-60 w-full flex items-center justify-center">
                <img
                  src={detailTarget.immagineUrl}
                  alt={`${detailTarget.marca} ${detailTarget.modello}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#fafbfc] p-4 rounded-xl border border-[#e4e7ec]">
              <div>
                <p className="text-xs text-[#667085]">Targa</p>
                <p className="plate-text font-semibold text-[#0c1e35] mt-0.5">{detailTarget.targa}</p>
              </div>
              <div>
                <p className="text-xs text-[#667085]">Data immatricolazione</p>
                <p className="font-mono tabular-nums text-[#0c1e35] mt-0.5">
                  {detailTarget.dataImmatricolazione
                    ? formatDate(detailTarget.dataImmatricolazione)
                    : detailTarget.anno}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#667085]">Numero telaio</p>
                <p className="font-mono text-[#0c1e35] mt-0.5 break-all">
                  {detailTarget.numeroTelaio || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#667085]">Motorizzazione (da libretto)</p>
                <p className="text-[#0c1e35] mt-0.5">
                  {detailTarget.motorizzazione || detailTarget.allestimento || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#667085]">Pneumatici omologati</p>
                <p className="font-mono text-xs text-[#0c1e35] mt-0.5">
                  {detailTarget.pneumaticiOmologati || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#667085]">Chilometri rilevati</p>
                <p className="font-mono tabular-nums font-semibold text-[#0c1e35] mt-0.5">
                  {formatKm(detailTarget.kmAttuali)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#667085]">Costo chilometrico ACI</p>
                <p className="font-mono tabular-nums font-semibold text-[#0c1e35] mt-0.5">
                  {detailTarget.costoKmAci > 0 ? formatAciRate(detailTarget.costoKmAci) : 'Da verificare'}
                </p>
              </div>
              {detailTarget.scadenzaLocazione ? (
                <div>
                  <p className="text-xs text-[#667085]">Scadenza locazione</p>
                  <p className="font-mono tabular-nums text-[#0c1e35] mt-0.5">
                    {formatDate(detailTarget.scadenzaLocazione)}
                  </p>
                </div>
              ) : null}
              <div>
                <p className="text-xs text-[#667085]">Stato operativo</p>
                <div className="mt-0.5 inline-flex items-center gap-1.5">
                  {detailTarget.stato !== 'disponibile' || detailTarget.safetyLock?.active ? (
                    <Ban
                      className="w-3.5 h-3.5 text-[#dc2626] shrink-0"
                      strokeWidth={2.4}
                      aria-label="Non disponibile"
                    />
                  ) : null}
                  <StatusText
                    label={statusMeta(detailTarget.stato).label}
                    tone={statusMeta(detailTarget.stato).tone}
                  />
                </div>
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-[#e4e7ec]">
                <p className="text-xs text-[#667085] mb-1">Sede operativa assegnata</p>
                {canEdit && onUpdateVehicleSite && operatingSites.length > 0 ? (
                  <select
                    value={detailTarget.sedeId || ''}
                    onChange={(e) => {
                      const chosenId = e.target.value;
                      const site = operatingSites.find((s) => s.id === chosenId);
                      if (site) {
                        onUpdateVehicleSite(detailTarget.id, site.nome, site.id);
                        setDetailTarget({ ...detailTarget, sede: site.nome, sedeId: site.id });
                      }
                    }}
                    className={`${inputClass} py-1.5 text-xs max-w-sm`}
                  >
                    {!detailTarget.sedeId ? (
                      <option value="">{detailTarget.sede} (testo storico)</option>
                    ) : null}
                    {operatingSites
                      .filter((s) => s.attiva || s.id === detailTarget.sedeId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome} — {s.paese}
                          {!s.attiva ? ' (disattiva)' : ''}
                        </option>
                      ))}
                  </select>
                ) : (
                  <p className="text-[#0c1e35] font-medium">{detailTarget.sede}</p>
                )}
              </div>
            </div>
            {detailTarget.note ? (
              <div>
                <p className="text-xs font-semibold text-[#5b6472] mb-1">Note operative</p>
                <p className="text-[#344054] bg-[#fafbfc] p-3 rounded-lg border border-[#e4e7ec] leading-relaxed">
                  {detailTarget.note}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Vehicle create/edit modal */}
      <VehicleFormModal
        open={formOpen}
        initial={editing}
        operatingSites={operatingSites}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(veh) => {
          onSaveVehicle(veh);
          setFormOpen(false);
          setEditing(null);
        }}
      />

      {/* ACI lookup modal */}
      <AciLookupModal
        open={Boolean(aciTarget)}
        vehicle={aciTarget}
        onClose={() => setAciTarget(null)}
        onApply={onUpdateAci}
      />

      {/* Decommission modal */}
      <Modal
        open={Boolean(decommTarget)}
        onClose={() => setDecommTarget(null)}
        title="Dismetti veicolo"
        subtitle={decommTarget ? `${decommTarget.targa} · ${decommTarget.marca} ${decommTarget.modello}` : undefined}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setDecommTarget(null)} className={btnSecondaryClass}>
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                if (decommTarget) {
                  onDecommission(decommTarget.id, decommDate, decommReason.trim() || 'Dismissione veicolo');
                  setDecommTarget(null);
                }
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-[#b91c1c] hover:bg-[#991b1b] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sposta nei dismessi
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[#475467]">
            Il veicolo verrà rimosso dall’elenco attivo e archiviato nella sezione{' '}
            <strong className="text-[#111827]">Veicoli dismessi</strong> mantenendo lo storico.
          </p>
          <Field label="Data dismissione" required>
            <input
              type="date"
              value={decommDate}
              onChange={(e) => setDecommDate(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Motivo dismissione" required>
            <textarea
              rows={3}
              value={decommReason}
              onChange={(e) => setDecommReason(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
      </Modal>

      {/* Safety lock unlock modal (admin/gestione only) */}
      <Modal
        open={Boolean(unlockTarget)}
        onClose={() => setUnlockTarget(null)}
        title="Sblocca sicurezza veicolo"
        subtitle={
          unlockTarget
            ? `${unlockTarget.targa} · ${unlockTarget.marca} ${unlockTarget.modello}`
            : undefined
        }
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setUnlockTarget(null)} className={btnSecondaryClass}>
              Annulla
            </button>
            <button
              type="button"
              disabled={!unlockReason.trim() || unlocking}
              onClick={async () => {
                if (!unlockTarget || !onUnlockVehicle || !unlockReason.trim()) return;
                setUnlocking(true);
                try {
                  await onUnlockVehicle(unlockTarget, unlockReason.trim());
                  if (detailTarget?.id === unlockTarget.id) {
                    setDetailTarget(null);
                  }
                  setUnlockTarget(null);
                  setUnlockReason('');
                } finally {
                  setUnlocking(false);
                }
              }}
              className={btnPrimaryClass}
            >
              {unlocking ? 'Sblocco...' : 'Conferma sblocco'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[#475467]">
            Lo sblocco riabilita il veicolo alle prenotazioni e registra l’operazione con motivazione obbligatoria.
          </p>
          {unlockTarget?.safetyLock?.reason ? (
            <p className="text-xs text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] p-2.5 rounded-lg">
              Motivo blocco: {unlockTarget.safetyLock.reason}
            </p>
          ) : null}
          <Field label="Motivazione sblocco" required>
            <textarea
              rows={3}
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              placeholder="es. Riparazione completata e verifica tecnica superata"
              className={inputClass}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function VehicleFormModal({
  open,
  initial,
  operatingSites = [],
  onClose,
  onSave,
}: {
  open: boolean;
  initial: Vehicle | null;
  operatingSites?: OperatingSite[];
  onClose: () => void;
  onSave: (vehicle: Vehicle) => void;
}) {
  const [targa, setTarga] = useState('');
  const [marca, setMarca] = useState('');
  const [modello, setModello] = useState('');
  const [allestimento, setAllestimento] = useState('');
  const [anno, setAnno] = useState(String(new Date().getFullYear()));
  const [dataImmatricolazione, setDataImmatricolazione] = useState('');
  const [numeroTelaio, setNumeroTelaio] = useState('');
  const [motorizzazione, setMotorizzazione] = useState('');
  const [potenzaKw, setPotenzaKw] = useState('');
  const [pneumaticiOmologati, setPneumaticiOmologati] = useState('');
  const [scadenzaLocazione, setScadenzaLocazione] = useState('');
  const [alimentazione, setAlimentazione] = useState<FuelType>('Benzina');
  const [categoria, setCategoria] = useState<VehicleCategory>('Auto');
  const [cilindrata, setCilindrata] = useState('');
  const [potenzaCv, setPotenzaCv] = useState('');
  const [posti, setPosti] = useState('5');
  const [kmAttuali, setKmAttuali] = useState('0');
  const [costoKmAci, setCostoKmAci] = useState('0.50');
  const [stato, setStato] = useState<VehicleStatus>('disponibile');
  const [sede, setSede] = useState('Sede operativa');
  const [sedeId, setSedeId] = useState<string>('');
  const [immagineUrl, setImmagineUrl] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setTarga(initial.targa);
      setMarca(initial.marca);
      setModello(initial.modello);
      setAllestimento(initial.allestimento || '');
      setAnno(String(initial.anno));
      setDataImmatricolazione(initial.dataImmatricolazione || '');
      setNumeroTelaio(initial.numeroTelaio || '');
      setMotorizzazione(initial.motorizzazione || '');
      setPotenzaKw(initial.potenzaKw ? String(initial.potenzaKw) : '');
      setPneumaticiOmologati(initial.pneumaticiOmologati || '');
      setScadenzaLocazione(initial.scadenzaLocazione || '');
      setAlimentazione(initial.alimentazione);
      setCategoria(initial.categoria);
      setCilindrata(initial.cilindrata ? String(initial.cilindrata) : '');
      setPotenzaCv(initial.potenzaCv ? String(initial.potenzaCv) : '');
      setPosti(String(initial.posti));
      setKmAttuali(String(initial.kmAttuali));
      setCostoKmAci(initial.costoKmAci ? String(initial.costoKmAci) : '');
      setStato(initial.stato);
      setSede(initial.sede);
      setSedeId(initial.sedeId || '');
      setImmagineUrl(initial.immagineUrl || '');
      setNote(initial.note || '');
    } else {
      setTarga('');
      setMarca('');
      setModello('');
      setAllestimento('');
      setAnno(String(new Date().getFullYear()));
      setDataImmatricolazione('');
      setNumeroTelaio('');
      setMotorizzazione('');
      setPotenzaKw('');
      setPneumaticiOmologati('');
      setScadenzaLocazione('');
      setAlimentazione('Diesel');
      setCategoria('Furgone');
      setCilindrata('');
      setPotenzaCv('');
      setPosti('3');
      setKmAttuali('0');
      setCostoKmAci('');
      setStato('disponibile');
      const defaultSite = operatingSites.find((s) => s.attiva);
      setSede(defaultSite?.nome || 'Sede operativa');
      setSedeId(defaultSite?.id || '');
      setImmagineUrl('');
      setNote('');
    }
    setImageUploading(false);
    setError('');
  }, [open, initial, operatingSites]);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Seleziona un file immagine valido (JPG, PNG o WebP).');
      return;
    }
    setError('');
    setImageUploading(true);
    try {
      const compressed = await compressVehicleThumbnail(file);
      setImmagineUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore nel caricamento della foto.');
    } finally {
      setImageUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targa.trim() || !marca.trim() || !modello.trim()) {
      setError('Targa, marca e modello sono obbligatori.');
      return;
    }
    const trimmedImg = immagineUrl.trim();
    if (
      trimmedImg &&
      !trimmedImg.startsWith('data:image/') &&
      !/^(https?:\/\/|\/)/.test(trimmedImg)
    ) {
      setError('Inserisci un URL immagine valido (https://...) oppure carica una foto dal dispositivo.');
      return;
    }
    if (trimmedImg && !trimmedImg.startsWith('data:image/') && trimmedImg.length > 500) {
      setError('L’URL dell’immagine è troppo lungo (massimo 500 caratteri).');
      return;
    }
    const parsedAci = Number((costoKmAci || '0').replace(',', '.'));
    onSave({
      id: initial?.id || createId('veh'),
      targa: targa.trim().toUpperCase(),
      marca: marca.trim(),
      modello: modello.trim(),
      allestimento: allestimento.trim() || undefined,
      anno: Number(anno) || new Date().getFullYear(),
      dataImmatricolazione: dataImmatricolazione || undefined,
      numeroTelaio: numeroTelaio.trim() || undefined,
      motorizzazione: motorizzazione.trim() || undefined,
      potenzaKw: potenzaKw ? Number(potenzaKw) : undefined,
      pneumaticiOmologati: pneumaticiOmologati.trim() || undefined,
      scadenzaLocazione: scadenzaLocazione || undefined,
      schedaPdfUrl: initial?.schedaPdfUrl,
      alimentazione,
      categoria,
      cilindrata: cilindrata ? Number(cilindrata) : undefined,
      potenzaCv: potenzaCv ? Number(potenzaCv) : undefined,
      posti: Number(posti) || 5,
      kmAttuali: Number(kmAttuali) || 0,
      costoKmAci: Number.isFinite(parsedAci) && parsedAci > 0 ? parsedAci : 0,
      aciInfo: initial?.aciInfo,
      stato,
      sede: sede.trim() || 'Sede operativa',
      sedeId: sedeId || undefined,
      immagineUrl: trimmedImg,
      note: note.trim() || undefined,
      safetyLock: initial?.safetyLock,
      createdAt: initial?.createdAt || todayISO(),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica veicolo' : 'Nuovo veicolo'}
      subtitle="Dopo il salvataggio puoi aggiornare automaticamente il costo €/km dalle tabelle ACI."
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="vehicle-form" className={btnPrimaryClass}>
            {initial ? 'Salva modifiche' : 'Aggiungi veicolo'}
          </button>
        </>
      }
    >
      <form id="vehicle-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <div className="p-4 rounded-xl bg-[#fafbfc] border border-[#e4e7ec] flex flex-col sm:flex-row sm:items-center gap-4">
          <VehicleThumb
            src={immagineUrl}
            alt={marca && modello ? `${marca} ${modello}` : 'Anteprima veicolo'}
            plate={targa || 'VE'}
            className="w-28 h-21"
          />
          <div className="flex-1 min-w-0 space-y-2">
            <div>
              <p className="text-xs font-semibold text-[#344054]">Foto o miniatura del veicolo</p>
              <p className="text-[11px] text-[#667085] mt-0.5">
                Visibile nell’elenco, nelle schede e nelle prenotazioni su tutti i dispositivi. Viene ridimensionata automaticamente.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={imageUploading}
                className={btnSecondaryClass}
              >
                <Camera className="w-3.5 h-3.5" />
                {imageUploading ? 'Ottimizzazione...' : immagineUrl ? 'Cambia foto' : 'Carica foto'}
              </button>
              {immagineUrl ? (
                <button
                  type="button"
                  onClick={() => setImmagineUrl('')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#b91c1c] hover:bg-[#fef2f2] rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Rimuovi
                </button>
              ) : null}
            </div>
            <input
              type="url"
              value={immagineUrl.startsWith('data:image/') ? '' : immagineUrl}
              onChange={(e) => setImmagineUrl(e.target.value)}
              placeholder={
                immagineUrl.startsWith('data:image/')
                  ? 'Foto caricata — incolla un URL https:// se vuoi sostituirla'
                  : 'Oppure incolla un link immagine (https://...)'
              }
              className={`${inputClass} text-xs py-1.5`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Targa" required>
            <input
              value={targa}
              onChange={(e) => setTarga(e.target.value.toUpperCase())}
              placeholder="ES. GP 123 AB"
              className={`${inputClass} plate-text`}
            />
          </Field>
          <Field label="Marca" required>
            <input value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Fiat" className={inputClass} />
          </Field>
          <Field label="Modello" required>
            <input
              value={modello}
              onChange={(e) => setModello(e.target.value)}
              placeholder="Panda Hybrid"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Allestimento / Versione" className="sm:col-span-2">
            <input
              value={allestimento}
              onChange={(e) => setAllestimento(e.target.value)}
              placeholder="es. 1.0 FireFly 70 CV"
              className={inputClass}
            />
          </Field>
          <Field label="Anno">
            <input
              type="number"
              value={anno}
              onChange={(e) => setAnno(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Alimentazione">
            <select
              value={alimentazione}
              onChange={(e) => setAlimentazione(e.target.value as FuelType)}
              className={inputClass}
            >
              {FUEL_TYPES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Categoria">
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as VehicleCategory)}
              className={inputClass}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cilindrata (cc)">
            <input
              type="number"
              value={cilindrata}
              onChange={(e) => setCilindrata(e.target.value)}
              placeholder="1498"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Potenza (CV)">
            <input
              type="number"
              value={potenzaCv}
              onChange={(e) => setPotenzaCv(e.target.value)}
              placeholder="150"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Posti">
            <input
              type="number"
              min={1}
              max={9}
              value={posti}
              onChange={(e) => setPosti(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Km attuali">
            <input
              type="number"
              min={0}
              value={kmAttuali}
              onChange={(e) => setKmAttuali(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Costo ACI (€/km)">
            <input
              type="text"
              inputMode="decimal"
              value={costoKmAci}
              onChange={(e) => setCostoKmAci(e.target.value)}
              placeholder="0.5420"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Stato">
            <select
              value={stato}
              onChange={(e) => setStato(e.target.value as VehicleStatus)}
              className={inputClass}
            >
              <option value="disponibile">Disponibile</option>
              <option value="prenotato">Prenotato</option>
              <option value="in_uso">In uso</option>
              <option value="manutenzione">In officina</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Data immatricolazione">
            <input
              type="date"
              value={dataImmatricolazione}
              onChange={(e) => setDataImmatricolazione(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Scadenza locazione (se applicabile)">
            <input
              type="date"
              value={scadenzaLocazione}
              onChange={(e) => setScadenzaLocazione(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Numero telaio">
            <input
              value={numeroTelaio}
              onChange={(e) => setNumeroTelaio(e.target.value)}
              placeholder="ZFA..."
              className={`${inputClass} font-mono`}
            />
          </Field>
          <Field label="Potenza (kW)">
            <input
              type="number"
              value={potenzaKw}
              onChange={(e) => setPotenzaKw(e.target.value)}
              placeholder="75"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Motorizzazione (da libretto)" className="sm:col-span-2">
            <input
              value={motorizzazione}
              onChange={(e) => setMotorizzazione(e.target.value)}
              placeholder="es. 1499 cc / 75 kW (102 CV) - Euro 6E-bis"
              className={inputClass}
            />
          </Field>
          <Field label="Pneumatici omologati" className="sm:col-span-2">
            <input
              value={pneumaticiOmologati}
              onChange={(e) => setPneumaticiOmologati(e.target.value)}
              placeholder="es. 205/55 R17 95U | 205/60 R16 95U"
              className={`${inputClass} font-mono`}
            />
          </Field>
        </div>
        <Field
          label="Sede operativa assegnata"
          hint={
            operatingSites.length > 0
              ? 'Seleziona da una delle sedi operative configurate (mantiene compatibilità col nome sede storico).'
              : 'Puoi creare e gestire le sedi dalla sezione Sedi operative.'
          }
        >
          {operatingSites.length > 0 ? (
            <select
              value={sedeId}
              onChange={(e) => {
                const chosen = e.target.value;
                setSedeId(chosen);
                const found = operatingSites.find((s) => s.id === chosen);
                if (found) setSede(found.nome);
              }}
              className={inputClass}
            >
              <option value="">{sede ? `${sede} (testo attuale)` : 'Seleziona sede...'}</option>
              {operatingSites
                .filter((s) => s.attiva || s.id === sedeId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome} — {s.paese}
                    {!s.attiva ? ' (disattiva)' : ''}
                  </option>
                ))}
            </select>
          ) : (
            <input value={sede} onChange={(e) => setSede(e.target.value)} className={inputClass} />
          )}
        </Field>
        <Field label="Note operative">
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
      </form>
    </Modal>
  );
}
