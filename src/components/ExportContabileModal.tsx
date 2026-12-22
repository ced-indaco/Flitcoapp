import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FleetData } from '../types/fleet';
import { downloadCsv, formatDate, formatEuro, todayISO } from '../lib/format';
import { Field, Modal, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

type AccountingCategory =
  | 'Carburante'
  | 'Manutenzione ordinaria'
  | 'Manutenzione straordinaria'
  | 'Revisione'
  | 'Assicurazione'
  | 'Bollo'
  | 'Stima km ACI';

interface AccountingRow {
  data: string;
  categoria: AccountingCategory;
  targa: string;
  veicolo: string;
  centroCosto: string;
  descrizione: string;
  riferimento: string;
  importo: number;
}

export function ExportContabileModal({
  open,
  onClose,
  data,
}: {
  open: boolean;
  onClose: () => void;
  data: FleetData;
}) {
  const [month, setMonth] = useState('tutti');
  const [costCenter, setCostCenter] = useState('tutti');
  const [vehicleId, setVehicleId] = useState('tutti');
  const [includeAci, setIncludeAci] = useState(true);

  const vehicleMap = useMemo(
    () => new Map(data.vehicles.map((v) => [v.id, v])),
    [data.vehicles],
  );
  const driverMap = useMemo(
    () => new Map(data.drivers.map((d) => [d.id, d])),
    [data.drivers],
  );

  const allRows = useMemo<AccountingRow[]>(() => {
    const rows: AccountingRow[] = [];

    for (const f of data.fuelLogs) {
      const v = vehicleMap.get(f.vehicleId);
      const d = f.driverId ? driverMap.get(f.driverId) : undefined;
      rows.push({
        data: f.data,
        categoria: 'Carburante',
        targa: v?.targa || '—',
        veicolo: v ? `${v.marca} ${v.modello}` : '—',
        centroCosto: f.centroCosto || d?.reparto || v?.sede || 'Generale',
        descrizione: `${f.litri.toFixed(2)} L · ${f.prezzoAlLitro.toFixed(3)} €/L${f.stazione ? ` (${f.stazione})` : ''}`,
        riferimento: f.cartaCarburante || '',
        importo: f.importoTotale || 0,
      });
    }

    for (const m of data.maintenance) {
      if (m.stato !== 'completato' && (!m.costo || m.costo <= 0)) continue;
      const v = vehicleMap.get(m.vehicleId);
      rows.push({
        data: m.data,
        categoria:
          m.tipoIntervento === 'straordinaria'
            ? 'Manutenzione straordinaria'
            : 'Manutenzione ordinaria',
        targa: v?.targa || '—',
        veicolo: v ? `${v.marca} ${v.modello}` : '—',
        centroCosto: m.centroCosto || v?.sede || 'Generale',
        descrizione: `${m.descrizione}${m.officina ? ` · ${m.officina}` : ''}${m.giorniFermo ? ` (${m.giorniFermo} gg fermo)` : ''}`,
        riferimento: m.fatturaRef || '',
        importo: m.costo || 0,
      });
    }

    for (const rev of data.inspections) {
      if (!rev.costo || rev.costo <= 0) continue;
      const v = vehicleMap.get(rev.vehicleId);
      rows.push({
        data: rev.dataEsecuzione || rev.dataScadenza,
        categoria: 'Revisione',
        targa: v?.targa || '—',
        veicolo: v ? `${v.marca} ${v.modello}` : '—',
        centroCosto: v?.sede || 'Generale',
        descrizione: `Revisione · ${rev.centro || 'Centro autorizzato'}`,
        riferimento: '',
        importo: rev.costo,
      });
    }

    for (const ins of data.insurances) {
      if (!ins.premioAnnuo || ins.premioAnnuo <= 0) continue;
      const v = vehicleMap.get(ins.vehicleId);
      rows.push({
        data: ins.dataInizio || ins.dataScadenza,
        categoria: 'Assicurazione',
        targa: v?.targa || '—',
        veicolo: v ? `${v.marca} ${v.modello}` : '—',
        centroCosto: v?.sede || 'Generale',
        descrizione: `${ins.compagnia} · ${ins.tipologia} (${ins.frazionamento})`,
        riferimento: ins.numeroPolizza,
        importo: ins.premioAnnuo,
      });
    }

    for (const tax of data.roadTaxes) {
      if (!tax.importo || tax.importo <= 0) continue;
      const v = vehicleMap.get(tax.vehicleId);
      rows.push({
        data: tax.dataPagamento || tax.dataScadenza,
        categoria: 'Bollo',
        targa: v?.targa || '—',
        veicolo: v ? `${v.marca} ${v.modello}` : '—',
        centroCosto: v?.sede || 'Generale',
        descrizione: `Bollo ${tax.annoRiferimento}${tax.regione ? ` · ${tax.regione}` : ''} (${tax.stato === 'pagato' ? 'Pagato' : 'Da pagare'})`,
        riferimento: tax.note || '',
        importo: tax.importo,
      });
    }

    for (const b of data.bookings) {
      if (b.stato !== 'completata') continue;
      if (b.kmRitiro === undefined || b.kmConsegna === undefined) continue;
      const kmDriven = Math.max(0, b.kmConsegna - b.kmRitiro);
      const v = vehicleMap.get(b.vehicleId);
      const d = driverMap.get(b.driverId);
      const cost = v ? kmDriven * (v.costoKmAci || 0) : 0;
      if (kmDriven <= 0 || cost <= 0) continue;
      rows.push({
        data: (b.dataConsegnaEffettiva || b.dataFine).slice(0, 10),
        categoria: 'Stima km ACI',
        targa: v?.targa || '—',
        veicolo: v ? `${v.marca} ${v.modello}` : '—',
        centroCosto: d?.reparto || v?.sede || 'Generale',
        descrizione: `${kmDriven.toLocaleString('it-IT')} km · ${d ? `${d.nome} ${d.cognome}` : 'Autista'} (${b.destinazione})`,
        riferimento: b.id,
        importo: Number(cost.toFixed(2)),
      });
    }

    return rows.sort((a, b) => b.data.localeCompare(a.data));
  }, [data, vehicleMap, driverMap]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    const currentYear = new Date().getFullYear();
    for (let m = 1; m <= 12; m += 1) {
      set.add(`${currentYear}-${String(m).padStart(2, '0')}`);
    }
    for (const r of allRows) {
      if (r.data?.length >= 7) set.add(r.data.slice(0, 7));
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [allRows]);

  const costCenterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      if (r.centroCosto) set.add(r.centroCosto);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [allRows]);

  const filtered = useMemo(() => {
    const selectedVehiclePlate =
      vehicleId === 'tutti' ? null : vehicleMap.get(vehicleId)?.targa || null;
    return allRows.filter((r) => {
      if (!includeAci && r.categoria === 'Stima km ACI') return false;
      if (month !== 'tutti' && !r.data.startsWith(month)) return false;
      if (costCenter !== 'tutti' && r.centroCosto !== costCenter) return false;
      if (selectedVehiclePlate && r.targa !== selectedVehiclePlate) return false;
      return true;
    });
  }, [allRows, includeAci, month, costCenter, vehicleId, vehicleMap]);

  const summary = useMemo(() => {
    const fuel = filtered
      .filter((r) => r.categoria === 'Carburante')
      .reduce((acc, r) => acc + r.importo, 0);
    const maint = filtered
      .filter(
        (r) =>
          r.categoria === 'Manutenzione ordinaria' ||
          r.categoria === 'Manutenzione straordinaria',
      )
      .reduce((acc, r) => acc + r.importo, 0);
    const fixed = filtered
      .filter(
        (r) =>
          r.categoria === 'Revisione' ||
          r.categoria === 'Assicurazione' ||
          r.categoria === 'Bollo',
      )
      .reduce((acc, r) => acc + r.importo, 0);
    const aci = filtered
      .filter((r) => r.categoria === 'Stima km ACI')
      .reduce((acc, r) => acc + r.importo, 0);
    return { fuel, maint, fixed, aci, total: fuel + maint + fixed + aci };
  }, [filtered]);

  const fileSlug = [
    month === 'tutti' ? 'tutti-mesi' : month,
    costCenter === 'tutti'
      ? ''
      : costCenter.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    vehicleId === 'tutti'
      ? ''
      : (vehicleMap.get(vehicleId)?.targa || '').toLowerCase(),
  ]
    .filter(Boolean)
    .join('_');

  const handleExportCsv = () => {
    downloadCsv(
      `flitco-contabilita-${fileSlug || todayISO()}.csv`,
      [
        'Data',
        'Categoria',
        'Targa',
        'Veicolo',
        'Centro di costo',
        'Descrizione',
        'Riferimento',
        'Importo EUR',
      ],
      filtered.map((r) => [
        r.data,
        r.categoria,
        r.targa,
        r.veicolo,
        r.centroCosto,
        r.descrizione,
        r.riferimento,
        r.importo.toFixed(2).replace('.', ','),
      ]),
    );
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(16);
    doc.setTextColor(12, 30, 53);
    doc.text('FLITCO — Export Contabile Flotta', 40, 42);

    doc.setFontSize(9);
    doc.setTextColor(91, 100, 114);
    const vehLabel =
      vehicleId === 'tutti'
        ? 'Tutti i veicoli'
        : `${vehicleMap.get(vehicleId)?.targa || ''} ${vehicleMap.get(vehicleId)?.marca || ''}`.trim();
    doc.text(
      `Generato il ${formatDate(todayISO())}  |  Periodo: ${month === 'tutti' ? 'Tutti i mesi' : month}  |  Centro di costo: ${costCenter === 'tutti' ? 'Tutti' : costCenter}  |  Veicolo: ${vehLabel}`,
      40,
      58,
    );

    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    doc.text(
      `Totale: ${formatEuro(summary.total)}   (Carburante: ${formatEuro(summary.fuel)}  ·  Manutenzioni: ${formatEuro(summary.maint)}  ·  Fissi/Scadenze: ${formatEuro(summary.fixed)}${includeAci ? `  ·  Stima ACI: ${formatEuro(summary.aci)}` : ''})`,
      40,
      78,
    );

    autoTable(doc, {
      startY: 94,
      head: [['Data', 'Categoria', 'Targa', 'Centro di costo', 'Descrizione', 'Rif.', 'Importo']],
      body: filtered.map((r) => [
        formatDate(r.data),
        r.categoria,
        r.targa,
        r.centroCosto,
        r.descrizione,
        r.riferimento || '—',
        formatEuro(r.importo),
      ]),
      foot: [['', '', '', '', '', 'TOTALE', formatEuro(summary.total)]],
      styles: { fontSize: 8, cellPadding: 5, textColor: [31, 41, 55] },
      headStyles: { fillColor: [12, 30, 53], textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [242, 244, 247], textColor: [12, 30, 53], fontStyle: 'bold' },
      columnStyles: {
        6: { halign: 'right' },
      },
      margin: { left: 40, right: 40 },
    });

    doc.save(`flitco-contabilita-${fileSlug || todayISO()}.pdf`);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export contabile rapido"
      subtitle="Riepilogo per mese, centro di costo o singolo veicolo in formato CSV e PDF per amministrazione e consulente del lavoro."
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Chiudi
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className={btnSecondaryClass}
          >
            <FileSpreadsheet className="w-4 h-4" />
            Scarica CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filtered.length === 0}
            className={btnPrimaryClass}
          >
            <FileText className="w-4 h-4" />
            Scarica PDF
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Mese">
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className={inputClass}
            >
              <option value="tutti">Tutti i mesi</option>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Centro di costo / Azienda">
            <select
              value={costCenter}
              onChange={(e) => setCostCenter(e.target.value)}
              className={inputClass}
            >
              <option value="tutti">Tutti i centri</option>
              {costCenterOptions.map((cc) => (
                <option key={cc} value={cc}>
                  {cc}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Veicolo">
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className={inputClass}
            >
              <option value="tutti">Tutti i veicoli</option>
              {data.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} — {v.marca} {v.modello}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={includeAci}
            onChange={(e) => setIncludeAci(e.target.checked)}
            className="w-4 h-4 accent-[#0b63e5]"
          />
          Includi stima chilometrica ACI dalle prenotazioni completate
        </label>

        {/* Preview KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 bg-[#fafbfc] border border-[#e4e7ec] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#e4e7ec]">
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#5b6472]">Totale ({filtered.length} voci)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#0c1e35] mt-0.5">
              {formatEuro(summary.total)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#5b6472]">Carburante</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#111827] mt-0.5">
              {formatEuro(summary.fuel)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#5b6472]">Manutenzioni</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#111827] mt-0.5">
              {formatEuro(summary.maint)}
            </p>
          </div>
          <div className="p-3.5">
            <p className="text-[11px] font-medium text-[#5b6472]">
              {includeAci ? 'Fissi + ACI' : 'Fissi / Scadenze'}
            </p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#111827] mt-0.5">
              {formatEuro(summary.fixed + (includeAci ? summary.aci : 0))}
            </p>
          </div>
        </div>

        {/* Compact preview rows */}
        <div className="border border-[#e4e7ec] rounded-xl overflow-hidden max-h-64 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-[#5b6472]">
              Nessun movimento contabile trovato per i filtri selezionati.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#fafbfc] border-b border-[#e4e7ec] text-[#5b6472] sticky top-0">
                <tr>
                  <th className="py-2 px-3">Data</th>
                  <th className="py-2 px-3">Categoria</th>
                  <th className="py-2 px-3">Targa</th>
                  <th className="py-2 px-3">Descrizione</th>
                  <th className="py-2 px-3 text-right">Importo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec]">
                {filtered.slice(0, 30).map((r, i) => (
                  <tr key={`${r.data}-${r.targa}-${i}`}>
                    <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                      {formatDate(r.data)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-[#344054]">{r.categoria}</td>
                    <td className="py-2 px-3 plate-text whitespace-nowrap">{r.targa}</td>
                    <td className="py-2 px-3 text-[#5b6472] truncate max-w-[240px]">
                      {r.descrizione}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                      {formatEuro(r.importo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {filtered.length > 30 ? (
          <p className="text-[11px] text-[#667085]">
            Anteprima limitata alle prime 30 righe. Il file scaricato conterrà tutte le {filtered.length} voci.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
