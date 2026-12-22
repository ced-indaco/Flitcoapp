import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  AppSection,
  FleetData,
  RoadTaxRecord,
  RoadTaxStatus,
} from '../../types/fleet';
import {
  DEADLINE_CATEGORY_LABELS,
  DEFAULT_DEADLINE_RULES,
  DeadlineCategory,
  DeadlineRules,
  TrafficLightStatus,
  buildUnifiedDeadlines,
  saveDeadlineRules,
} from '../../lib/compliance';
import { createId, formatDate, formatEuro, todayISO } from '../../lib/format';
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

const CATEGORY_ORDER: DeadlineCategory[] = [
  'revisione',
  'tagliando',
  'assicurazione',
  'bollo',
  'patente',
  'cqc',
];

export function DeadlinesView({
  data,
  rules,
  onRulesChange,
  canEdit,
  onNavigate,
  onSaveRoadTax,
  onDeleteRoadTax,
}: {
  data: FleetData;
  rules: DeadlineRules;
  onRulesChange: (next: DeadlineRules) => void;
  canEdit: boolean;
  onNavigate: (section: AppSection) => void;
  onSaveRoadTax: (record: RoadTaxRecord) => void;
  onDeleteRoadTax: (id: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'tutti' | TrafficLightStatus>('tutti');
  const [categoryFilter, setCategoryFilter] = useState<'tutte' | DeadlineCategory>('tutte');
  const [search, setSearch] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [taxFormOpen, setTaxFormOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<RoadTaxRecord | null>(null);
  const [deleteTaxTarget, setDeleteTaxTarget] = useState<RoadTaxRecord | null>(null);

  const vehicleMap = useMemo(
    () => new Map(data.vehicles.map((v) => [v.id, v])),
    [data.vehicles],
  );

  const allItems = useMemo(() => buildUnifiedDeadlines(data, rules), [data, rules]);

  const counts = useMemo(() => {
    let scaduti = 0;
    let inScadenza = 0;
    let ok = 0;
    for (const item of allItems) {
      if (item.stato === 'scaduto') scaduti += 1;
      else if (item.stato === 'in_scadenza') inScadenza += 1;
      else ok += 1;
    }
    return { scaduti, inScadenza, ok, totale: allItems.length };
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (statusFilter !== 'tutti' && item.stato !== statusFilter) return false;
      if (categoryFilter !== 'tutte' && item.categoria !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.titolo.toLowerCase().includes(q) ||
        item.sottotitolo.toLowerCase().includes(q) ||
        (item.targa || '').toLowerCase().includes(q) ||
        DEADLINE_CATEGORY_LABELS[item.categoria].toLowerCase().includes(q)
      );
    });
  }, [allItems, statusFilter, categoryFilter, search]);

  const sortedRoadTaxes = useMemo(
    () =>
      [...data.roadTaxes].sort((a, b) => {
        if (a.stato !== b.stato) return a.stato === 'da_pagare' ? -1 : 1;
        return a.dataScadenza.localeCompare(b.dataScadenza);
      }),
    [data.roadTaxes],
  );

  const handleMarkTaxPaid = (tax: RoadTaxRecord) => {
    onSaveRoadTax({
      ...tax,
      stato: 'pagato',
      dataPagamento: tax.dataPagamento || todayISO(),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
            Scadenziario semaforo
          </h2>
          <p className="text-sm text-[#5b6472] mt-1">
            Monitoraggio unificato di revisioni, tagliandi, polizze, bollo, patenti e CQC con regole di anticipo personalizzabili.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setRulesOpen((v) => !v)}
            className={btnSecondaryClass}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Regole anticipo
          </button>
          {canEdit ? (
            <button
              type="button"
              onClick={() => {
                setEditingTax(null);
                setTaxFormOpen(true);
              }}
              className={btnPrimaryClass}
            >
              <Plus className="w-4 h-4" />
              Nuovo bollo
            </button>
          ) : null}
        </div>
      </div>

      {/* Regole di anticipo configurabili */}
      {rulesOpen ? (
        <section className="bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0c1e35]">
                Soglie di preavviso (giorni prima della scadenza)
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Entro questa soglia la scadenza passa a stato semaforo giallo «In scadenza».
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const defaults = { ...DEFAULT_DEADLINE_RULES };
                saveDeadlineRules(defaults);
                onRulesChange(defaults);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5b6472] hover:text-[#111827]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Ripristina predefinite
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {CATEGORY_ORDER.map((cat) => (
              <Field key={cat} label={DEADLINE_CATEGORY_LABELS[cat]}>
                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={rules[cat]}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(365, Number(e.target.value) || 1));
                      const next = { ...rules, [cat]: val };
                      saveDeadlineRules(next);
                      onRulesChange(next);
                    }}
                    className={`${inputClass} pr-8 font-mono tabular-nums`}
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#667085] pointer-events-none">
                    gg
                  </span>
                </div>
              </Field>
            ))}
          </div>
        </section>
      ) : null}

      {/* Single-elevation 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#e4e7ec] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#e4e7ec]">
        <button
          type="button"
          onClick={() => setStatusFilter('scaduto')}
          className="p-5 text-left hover:bg-[#fafbfc] transition-colors"
        >
          <p className="text-xs font-medium text-[#5b6472]">Scaduti</p>
          <p
            className={`text-3xl font-bold font-mono tabular-nums mt-1.5 ${
              counts.scaduti > 0 ? 'text-[#b91c1c]' : 'text-[#111827]'
            }`}
          >
            {counts.scaduti}
          </p>
          <p className="text-xs text-[#667085] mt-1">Intervento immediato</p>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('in_scadenza')}
          className="p-5 text-left hover:bg-[#fafbfc] transition-colors"
        >
          <p className="text-xs font-medium text-[#5b6472]">In scadenza</p>
          <p
            className={`text-3xl font-bold font-mono tabular-nums mt-1.5 ${
              counts.inScadenza > 0 ? 'text-[#b45309]' : 'text-[#111827]'
            }`}
          >
            {counts.inScadenza}
          </p>
          <p className="text-xs text-[#667085] mt-1">Entro soglia anticipo</p>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('ok')}
          className="p-5 text-left hover:bg-[#fafbfc] transition-colors"
        >
          <p className="text-xs font-medium text-[#5b6472]">OK · Regolari</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#15803d] mt-1.5">
            {counts.ok}
          </p>
          <p className="text-xs text-[#667085] mt-1">Oltre la soglia impostata</p>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('tutti')}
          className="p-5 text-left hover:bg-[#fafbfc] transition-colors"
        >
          <p className="text-xs font-medium text-[#5b6472]">Totale monitorate</p>
          <p className="text-3xl font-bold font-mono tabular-nums text-[#111827] mt-1.5">
            {counts.totale}
          </p>
          <p className="text-xs text-[#667085] mt-1">
            6 categorie attive
          </p>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="inline-flex items-center p-1 bg-[#eceff3] rounded-lg self-start overflow-x-auto max-w-full">
          {(
            [
              { id: 'tutti', label: `Tutte (${counts.totale})` },
              { id: 'scaduto', label: `Scaduti (${counts.scaduti})` },
              { id: 'in_scadenza', label: `In scadenza (${counts.inScadenza})` },
              { id: 'ok', label: `OK (${counts.ok})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === opt.id
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#5b6472] hover:text-[#111827]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'tutte' | DeadlineCategory)}
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutte">Tutte le categorie</option>
          {CATEGORY_ORDER.map((cat) => (
            <option key={cat} value={cat}>
              {DEADLINE_CATEGORY_LABELS[cat]} (anticipo {rules[cat]} gg)
            </option>
          ))}
        </select>

        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca targa, mezzo, autista..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#0b63e5]"
          />
        </div>
      </div>

      {/* Unified traffic-light table */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="Nessuna scadenza con i filtri selezionati"
          description="Modifica i filtri semaforo oppure registra un nuovo bollo auto."
          actionLabel={statusFilter !== 'tutti' || categoryFilter !== 'tutte' ? 'Mostra tutte' : undefined}
          onAction={() => {
            setStatusFilter('tutti');
            setCategoryFilter('tutte');
            setSearch('');
          }}
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Semaforo</th>
                  <th className="py-3 px-4">Categoria</th>
                  <th className="py-3 px-4">Veicolo / Conducente</th>
                  <th className="py-3 px-4">Dettaglio</th>
                  <th className="py-3 px-4">Scadenza</th>
                  <th className="py-3 px-4 text-right">Soglia</th>
                  <th className="py-3 px-4 text-right">Importo</th>
                  <th className="py-3 px-4 text-right">Azione</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {filteredItems.map((item) => {
                  const tone =
                    item.stato === 'scaduto'
                      ? 'danger'
                      : item.stato === 'in_scadenza'
                        ? 'warn'
                        : 'ok';
                  const label =
                    item.days < 0
                      ? `Scaduto da ${Math.abs(item.days)} gg`
                      : item.days === 0
                        ? 'Scade oggi'
                        : item.stato === 'in_scadenza'
                          ? `In scadenza (${item.days} gg)`
                          : `OK (${item.days} gg)`;

                  const linkedTax =
                    item.categoria === 'bollo'
                      ? data.roadTaxes.find((t) => t.id === item.sourceId)
                      : undefined;

                  return (
                    <tr key={item.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText label={label} tone={tone} />
                      </td>
                      <td className="py-3 px-4 font-medium text-[#344054] whitespace-nowrap">
                        {DEADLINE_CATEGORY_LABELS[item.categoria]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">{item.titolo}</p>
                        {item.targa ? (
                          <p className="plate-text text-xs text-[#667085]">{item.targa}</p>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-[#475467] max-w-[260px] truncate">
                        {item.sottotitolo}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatDate(item.dataScadenza)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#667085] whitespace-nowrap">
                        {item.sogliaGiorni} gg
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {item.importo ? formatEuro(item.importo) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {linkedTax && canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMarkTaxPaid(linkedTax)}
                              title="Segna bollo come pagato"
                              className="p-1.5 text-[#15803d] hover:bg-[#f0fdf4] rounded-md"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTax(linkedTax);
                                setTaxFormOpen(true);
                              }}
                              title="Modifica bollo"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate(item.targetSection)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0b63e5] hover:underline"
                          >
                            Apri
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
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

      {/* Registro bolli */}
      <section className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-[#e4e7ec]">
          <div>
            <h3 className="text-base font-semibold text-[#111827]">Registro bollo auto</h3>
            <p className="text-xs text-[#5b6472] mt-0.5">
              Scadenze annuali e pagamenti registrati ({data.roadTaxes.length} voci)
            </p>
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={() => {
                setEditingTax(null);
                setTaxFormOpen(true);
              }}
              className={btnSecondaryClass}
            >
              <Plus className="w-4 h-4" />
              Aggiungi bollo
            </button>
          ) : null}
        </div>
        {sortedRoadTaxes.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[#5b6472]">
            Nessun bollo inserito. Aggiungi le scadenze annuali dei veicoli per monitorarle nel semaforo e includerle nell’export contabile.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Anno</th>
                  <th className="py-3 px-4">Regione</th>
                  <th className="py-3 px-4">Scadenza</th>
                  <th className="py-3 px-4">Pagamento</th>
                  <th className="py-3 px-4 text-right">Importo</th>
                  <th className="py-3 px-4">Stato</th>
                  {canEdit ? <th className="py-3 px-4 text-right">Azioni</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {sortedRoadTaxes.map((tax) => {
                  const v = vehicleMap.get(tax.vehicleId);
                  return (
                    <tr key={tax.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">
                          {v ? `${v.marca} ${v.modello}` : '—'}
                        </p>
                        <p className="plate-text text-xs text-[#667085]">{v?.targa}</p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054]">
                        {tax.annoRiferimento}
                      </td>
                      <td className="py-3 px-4 text-[#475467]">{tax.regione || '—'}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatDate(tax.dataScadenza)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#5b6472] whitespace-nowrap">
                        {tax.dataPagamento ? formatDate(tax.dataPagamento) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827] whitespace-nowrap">
                        {formatEuro(tax.importo)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={tax.stato === 'pagato' ? 'Pagato' : 'Da pagare'}
                          tone={tax.stato === 'pagato' ? 'ok' : 'warn'}
                        />
                      </td>
                      {canEdit ? (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {tax.stato === 'da_pagare' ? (
                              <button
                                type="button"
                                onClick={() => handleMarkTaxPaid(tax)}
                                title="Segna come pagato"
                                className="p-1.5 text-[#15803d] hover:bg-[#f0fdf4] rounded-md"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTax(tax);
                                setTaxFormOpen(true);
                              }}
                              title="Modifica bollo"
                              className="p-1.5 text-[#5b6472] hover:text-[#111827] hover:bg-[#f2f4f7] rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTaxTarget(tax)}
                              title="Elimina bollo"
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
        )}
      </section>

      <RoadTaxModal
        open={taxFormOpen}
        initial={editingTax}
        vehicles={data.vehicles}
        onClose={() => {
          setTaxFormOpen(false);
          setEditingTax(null);
        }}
        onSave={(rec) => {
          onSaveRoadTax(rec);
          setTaxFormOpen(false);
          setEditingTax(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTaxTarget)}
        title="Elimina bollo"
        description="Vuoi rimuovere questa registrazione di bollo auto?"
        confirmLabel="Elimina"
        danger
        onCancel={() => setDeleteTaxTarget(null)}
        onConfirm={() => {
          if (deleteTaxTarget) {
            onDeleteRoadTax(deleteTaxTarget.id);
            setDeleteTaxTarget(null);
          }
        }}
      />
    </div>
  );
}

function RoadTaxModal({
  open,
  initial,
  vehicles,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: RoadTaxRecord | null;
  vehicles: FleetData['vehicles'];
  onClose: () => void;
  onSave: (rec: RoadTaxRecord) => void;
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [annoRiferimento, setAnnoRiferimento] = useState(String(new Date().getFullYear()));
  const [dataScadenza, setDataScadenza] = useState(todayISO());
  const [dataPagamento, setDataPagamento] = useState('');
  const [importo, setImporto] = useState('');
  const [regione, setRegione] = useState('');
  const [stato, setStato] = useState<RoadTaxStatus>('da_pagare');
  const [note, setNote] = useState('');

  React.useEffect(() => {
    if (!open) return;
    if (initial) {
      setVehicleId(initial.vehicleId);
      setAnnoRiferimento(String(initial.annoRiferimento));
      setDataScadenza(initial.dataScadenza);
      setDataPagamento(initial.dataPagamento || '');
      setImporto(String(initial.importo));
      setRegione(initial.regione || '');
      setStato(initial.stato);
      setNote(initial.note || '');
    } else {
      const firstVeh = vehicles.find((v) => v.stato !== 'dismesso') || vehicles[0];
      setVehicleId(firstVeh?.id || '');
      setAnnoRiferimento(String(new Date().getFullYear()));
      setDataScadenza(todayISO());
      setDataPagamento('');
      setImporto('');
      setRegione('');
      setStato('da_pagare');
      setNote('');
    }
  }, [open, initial, vehicles]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Modifica bollo auto' : 'Nuovo bollo auto'}
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="submit" form="road-tax-form" className={btnPrimaryClass}>
            Salva bollo
          </button>
        </>
      }
    >
      <form
        id="road-tax-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!vehicleId || !dataScadenza) return;
          onSave({
            id: initial?.id || createId('tax'),
            vehicleId,
            annoRiferimento: Number(annoRiferimento) || new Date().getFullYear(),
            dataScadenza,
            dataPagamento: stato === 'pagato' ? dataPagamento || todayISO() : dataPagamento || undefined,
            importo: Number(importo.replace(',', '.')) || 0,
            regione: regione.trim() || undefined,
            stato,
            note: note.trim() || undefined,
          });
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Veicolo" required>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className={inputClass}
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Anno di riferimento" required>
            <input
              type="number"
              min={2020}
              max={2040}
              value={annoRiferimento}
              onChange={(e) => setAnnoRiferimento(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Data scadenza" required>
            <input
              type="date"
              value={dataScadenza}
              onChange={(e) => setDataScadenza(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Importo (€)" required>
            <input
              type="text"
              inputMode="decimal"
              value={importo}
              onChange={(e) => setImporto(e.target.value)}
              placeholder="es. 245,00"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Stato pagamento">
            <select
              value={stato}
              onChange={(e) => setStato(e.target.value as RoadTaxStatus)}
              className={inputClass}
            >
              <option value="da_pagare">Da pagare</option>
              <option value="pagato">Pagato</option>
            </select>
          </Field>
          <Field label="Data pagamento">
            <input
              type="date"
              value={dataPagamento}
              onChange={(e) => setDataPagamento(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Regione">
            <input
              value={regione}
              onChange={(e) => setRegione(e.target.value)}
              placeholder="es. Lombardia"
              className={inputClass}
            />
          </Field>
          <Field label="Note">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Rif. PagoPA / ricevuta"
              className={inputClass}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
