import React, { useMemo, useState } from 'react';
import { Camera, Download, Eye, FileCheck2, Search } from 'lucide-react';
import { Booking, Driver, HandoverRecord, Vehicle } from '../../types/fleet';
import {
  downloadCsv,
  formatDateTime,
  formatEuro,
  formatKm,
  todayISO,
} from '../../lib/format';
import {
  EmptyState,
  Modal,
  PhotoGallery,
  StatusText,
  btnSecondaryClass,
} from '../ui';
import { UsageSheetModal } from '../UsageSheetModal';

export function HistoryView({
  bookings,
  vehicles,
  drivers,
  handovers = [],
}: {
  bookings: Booking[];
  vehicles: Vehicle[];
  drivers: Driver[];
  handovers?: HandoverRecord[];
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'tutti' | 'completata' | 'annullata'>('tutti');
  const [vehicleFilter, setVehicleFilter] = useState('tutti');
  const [selected, setSelected] = useState<Booking | null>(null);
  const [sheetTarget, setSheetTarget] = useState<Booking | null>(null);

  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const historical = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings
      .filter((b) => b.stato === 'completata' || b.stato === 'annullata')
      .filter((b) => (statusFilter === 'tutti' ? true : b.stato === statusFilter))
      .filter((b) => (vehicleFilter === 'tutti' ? true : b.vehicleId === vehicleFilter))
      .filter((b) => {
        if (!q) return true;
        const v = vehicleMap.get(b.vehicleId);
        const d = driverMap.get(b.driverId);
        return (
          b.destinazione.toLowerCase().includes(q) ||
          b.motivo.toLowerCase().includes(q) ||
          (v?.targa || '').toLowerCase().includes(q) ||
          (v?.modello || '').toLowerCase().includes(q) ||
          (`${d?.nome || ''} ${d?.cognome || ''}`).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.dataConsegnaEffettiva || b.dataFine).localeCompare(a.dataConsegnaEffettiva || a.dataFine));
  }, [bookings, search, statusFilter, vehicleFilter, vehicleMap, driverMap]);

  const totals = useMemo(() => {
    let totalKm = 0;
    let totalCost = 0;
    for (const b of historical) {
      if (b.stato !== 'completata') continue;
      if (b.kmRitiro !== undefined && b.kmConsegna !== undefined && b.kmConsegna >= b.kmRitiro) {
        const km = b.kmConsegna - b.kmRitiro;
        totalKm += km;
        const v = vehicleMap.get(b.vehicleId);
        totalCost += km * (v?.costoKmAci || 0);
      }
    }
    return { totalKm, totalCost };
  }, [historical, vehicleMap]);

  const handleExport = () => {
    downloadCsv(
      `flitco-storico-prenotazioni-${todayISO()}.csv`,
      [
        'Data ritiro',
        'Data consegna',
        'Targa',
        'Veicolo',
        'Autista',
        'Destinazione',
        'Motivo',
        'Km percorsi',
        'Costo ACI (€)',
        'Stato',
      ],
      historical.map((b) => {
        const v = vehicleMap.get(b.vehicleId);
        const d = driverMap.get(b.driverId);
        const km =
          b.kmRitiro !== undefined && b.kmConsegna !== undefined
            ? Math.max(0, b.kmConsegna - b.kmRitiro)
            : 0;
        const cost = v ? km * (v.costoKmAci || 0) : 0;
        return [
          b.dataRitiroEffettiva || b.dataInizio,
          b.dataConsegnaEffettiva || b.dataFine,
          v?.targa,
          v ? `${v.marca} ${v.modello}` : '',
          d ? `${d.nome} ${d.cognome}` : '',
          b.destinazione,
          b.motivo,
          b.stato === 'completata' ? km : 0,
          b.stato === 'completata' ? cost.toFixed(2) : '0.00',
          b.stato === 'completata' ? 'Completata' : 'Annullata',
        ];
      }),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Storico prenotazioni</h2>
          <p className="text-sm text-[#5b6472] mt-1">
            {historical.length} registrazioni ·{' '}
            <span className="font-mono tabular-nums font-semibold text-[#111827]">
              {formatKm(totals.totalKm)}
            </span>{' '}
            percorsi · Stima ACI{' '}
            <span className="font-mono tabular-nums font-semibold text-[#111827]">
              {formatEuro(totals.totalCost)}
            </span>
          </p>
        </div>
        <button type="button" onClick={handleExport} className={btnSecondaryClass}>
          <Download className="w-4 h-4" />
          Esporta CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cerca targa, autista o destinazione..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg focus:outline-none focus:border-[#1d4ed8]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'tutti' | 'completata' | 'annullata')}
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Tutti gli esiti</option>
          <option value="completata">Completate</option>
          <option value="annullata">Annullate</option>
        </select>
        <select
          value={vehicleFilter}
          onChange={(e) => setVehicleFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#d0d5dd] rounded-lg"
        >
          <option value="tutti">Tutti i veicoli</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.targa} — {v.marca} {v.modello}
            </option>
          ))}
        </select>
      </div>

      {historical.length === 0 ? (
        <EmptyState
          title="Nessuna prenotazione archiviata"
          description="Le prenotazioni completate o annullate appariranno automaticamente in questo registro."
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Periodo</th>
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Autista</th>
                  <th className="py-3 px-4">Destinazione</th>
                  <th className="py-3 px-4 text-right">Km percorsi</th>
                  <th className="py-3 px-4 text-right">Stima ACI</th>
                  <th className="py-3 px-4">Esito</th>
                  <th className="py-3 px-4 text-right">Dettagli</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {historical.map((b) => {
                  const v = vehicleMap.get(b.vehicleId);
                  const d = driverMap.get(b.driverId);
                  const km =
                    b.stato === 'completata' && b.kmRitiro !== undefined && b.kmConsegna !== undefined
                      ? Math.max(0, b.kmConsegna - b.kmRitiro)
                      : 0;
                  const cost = v ? km * (v.costoKmAci || 0) : 0;
                  const photoCount = b.fotoRitiroIds.length + b.fotoConsegnaIds.length;
                  return (
                    <tr key={b.id} className="hover:bg-[#fafbfc]">
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#344054] whitespace-nowrap">
                        <div>{formatDateTime(b.dataRitiroEffettiva || b.dataInizio)}</div>
                        <div className="text-[#667085]">{formatDateTime(b.dataConsegnaEffettiva || b.dataFine)}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#111827]">{v ? `${v.marca} ${v.modello}` : '—'}</p>
                        <p className="plate-text text-xs text-[#667085]">{v?.targa}</p>
                      </td>
                      <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                        {d ? `${d.nome} ${d.cognome}` : '—'}
                      </td>
                      <td className="py-3 px-4 max-w-[220px]">
                        <p className="text-[#111827] truncate">{b.destinazione}</p>
                        <p className="text-xs text-[#667085] truncate">{b.motivo}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {b.stato === 'completata' ? formatKm(km) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {b.stato === 'completata' ? formatEuro(cost) : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={b.stato === 'completata' ? 'Completata' : 'Annullata'}
                          tone={b.stato === 'completata' ? 'ok' : 'neutral'}
                        />
                        {b.segnalazioneTesto ? (
                          <span className="block text-[11px] text-[#b45309] mt-0.5">Con segnalazione</span>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {handovers.some((h) => h.bookingId === b.id) ? (
                            <button
                              type="button"
                              onClick={() => setSheetTarget(b)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803d] hover:underline"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              Scheda digitale
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setSelected(b)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d4ed8] hover:underline"
                          >
                            {photoCount > 0 ? <Camera className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            {photoCount > 0 ? `Apri (${photoCount})` : 'Apri'}
                          </button>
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

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Dettaglio prenotazione archiviata"
        subtitle={
          selected
            ? `${vehicleMap.get(selected.vehicleId)?.targa || ''} · ${selected.destinazione}`
            : undefined
        }
        size="lg"
      >
        {selected ? (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#fafbfc] p-4 rounded-xl border border-[#e4e7ec]">
              <div>
                <p className="text-xs font-semibold text-[#5b6472]">Ritiro</p>
                <p className="font-mono tabular-nums text-[#111827] mt-1">
                  {formatDateTime(selected.dataRitiroEffettiva || selected.dataInizio)}
                </p>
                <p className="text-xs text-[#344054] mt-1">
                  Km: <span className="font-mono">{selected.kmRitiro !== undefined ? formatKm(selected.kmRitiro) : '—'}</span> · Carburante: {selected.carburanteRitiro || '—'}
                </p>
                {selected.noteRitiro ? (
                  <p className="text-xs text-[#5b6472] mt-1.5">{selected.noteRitiro}</p>
                ) : null}
                {selected.checklistRitiro && selected.checklistRitiro.length > 0 ? (
                  <div className="mt-2.5 pt-2 border-t border-[#e4e7ec] space-y-1">
                    {selected.checklistRitiro.map((item) => (
                      <div key={item.label} className="flex items-center justify-between text-[11px]">
                        <span className="text-[#475467]">{item.label}</span>
                        <StatusText
                          label={item.esito === 'ko' ? 'KO' : item.esito === 'ok' ? 'OK' : 'N/D'}
                          tone={item.esito === 'ko' ? 'danger' : item.esito === 'ok' ? 'ok' : 'neutral'}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              <div>
                <p className="text-xs font-semibold text-[#5b6472]">Consegna</p>
                <p className="font-mono tabular-nums text-[#111827] mt-1">
                  {formatDateTime(selected.dataConsegnaEffettiva || selected.dataFine)}
                </p>
                <p className="text-xs text-[#344054] mt-1">
                  Km: <span className="font-mono">{selected.kmConsegna !== undefined ? formatKm(selected.kmConsegna) : '—'}</span> · Carburante: {selected.carburanteConsegna || '—'}
                </p>
                {selected.noteConsegna ? (
                  <p className="text-xs text-[#5b6472] mt-1.5">{selected.noteConsegna}</p>
                ) : null}
                {selected.checklistConsegna && selected.checklistConsegna.length > 0 ? (
                  <div className="mt-2.5 pt-2 border-t border-[#e4e7ec] space-y-1">
                    {selected.checklistConsegna.map((item) => (
                      <div key={item.label} className="flex items-center justify-between text-[11px]">
                        <span className="text-[#475467]">{item.label}</span>
                        <StatusText
                          label={item.esito === 'ko' ? 'KO' : item.esito === 'ok' ? 'OK' : 'N/D'}
                          tone={item.esito === 'ko' ? 'danger' : item.esito === 'ok' ? 'ok' : 'neutral'}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            {selected.segnalazioneTesto ? (
              <div className="p-3.5 rounded-lg bg-[#fffbeb] border border-[#fde68a] text-sm text-[#92400e]">
                <strong className="font-semibold">Segnalazione registrata alla consegna:</strong>{' '}
                {selected.segnalazioneTesto}
              </div>
            ) : null}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#344054]">Foto del ritiro</h4>
              <PhotoGallery photoIds={selected.fotoRitiroIds} />
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#344054]">Foto della consegna</h4>
              <PhotoGallery photoIds={selected.fotoConsegnaIds} />
            </div>

            {handovers.some((h) => h.bookingId === selected.id) ? (
              <div className="pt-2 border-t border-[#e4e7ec] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const target = selected;
                    setSelected(null);
                    setSheetTarget(target);
                  }}
                  className={btnSecondaryClass}
                >
                  <FileCheck2 className="w-4 h-4 text-[#15803d]" />
                  Apri scheda digitale immutabile
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <UsageSheetModal
        open={Boolean(sheetTarget)}
        booking={sheetTarget}
        vehicle={sheetTarget ? vehicleMap.get(sheetTarget.vehicleId) : undefined}
        driver={sheetTarget ? driverMap.get(sheetTarget.driverId) : undefined}
        handovers={handovers}
        onClose={() => setSheetTarget(null)}
      />
    </div>
  );
}
