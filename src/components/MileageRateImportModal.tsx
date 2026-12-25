import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import {
  AciCostInfo,
  MileageRateHistoryEntry,
  MileageRateSource,
  Vehicle,
} from '../types/fleet';
import {
  MILEAGE_RATE_SOURCE_LABELS,
  appendRateHistoryEntry,
  buildAciInfoFromHistoryEntry,
  getVehicleRateHistory,
  parseBulkMileageRates,
} from '../lib/mileageRates';
import { formatAciRate } from '../lib/format';
import { Field, Modal, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

export function MileageRateImportModal({
  open,
  vehicles,
  actorEmail,
  onClose,
  onImport,
}: {
  open: boolean;
  vehicles: Vehicle[];
  actorEmail?: string | null;
  onClose: () => void;
  onImport: (
    updates: Array<{
      vehicleId: string;
      costoKmAci: number;
      aciInfo: AciCostInfo;
      costoKmHistory: MileageRateHistoryEntry[];
    }>,
  ) => Promise<void> | void;
}) {
  const currentYear = new Date().getFullYear();
  const [rawText, setRawText] = useState('');
  const [defaultYear, setDefaultYear] = useState(String(currentYear));
  const [defaultSource, setDefaultSource] = useState<MileageRateSource>('tabelle_aci_anno');
  const [setAsActive, setSetAsActive] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const parsedRows = useMemo(
    () =>
      parseBulkMileageRates(
        rawText,
        vehicles,
        Number(defaultYear) || currentYear,
        defaultSource,
      ),
    [rawText, vehicles, defaultYear, defaultSource, currentYear],
  );

  const validRows = useMemo(
    () => parsedRows.filter((r) => !r.error && r.matchedVehicle),
    [parsedRows],
  );

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      setRawText(text);
    } catch {
      setError('Impossibile leggere il file selezionato.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleApply = async () => {
    if (validRows.length === 0) {
      setError('Nessuna riga valida da importare.');
      return;
    }
    setError('');
    setApplying(true);
    try {
      const actor = (actorEmail || 'gestione').trim().toLowerCase();
      // Raggruppa per veicolo in caso di più righe/anni sullo stesso mezzo
      const byVehicle = new Map<
        string,
        {
          vehicle: Vehicle;
          history: MileageRateHistoryEntry[];
          latestEntry: MileageRateHistoryEntry;
        }
      >();

      for (const row of validRows) {
        const v = row.matchedVehicle!;
        const current = byVehicle.get(v.id) || {
          vehicle: v,
          history: getVehicleRateHistory(v),
          latestEntry: undefined as unknown as MileageRateHistoryEntry,
        };
        const updatedHistory = appendRateHistoryEntry(current.history, {
          anno: row.anno,
          costoPerKm: row.costoPerKm,
          fonte: row.fonte,
          dataRilevazione: row.dataRilevazione,
          fasciaKm: row.fasciaKm || 15000,
          voce: `${v.marca} ${v.modello}`,
          note: row.note,
          aggiornatoDa: actor,
        });
        const matchedEntry = updatedHistory.find(
          (e) =>
            e.anno === row.anno &&
            e.fonte === row.fonte &&
            e.dataRilevazione === row.dataRilevazione,
        ) || updatedHistory[0];
        byVehicle.set(v.id, {
          vehicle: v,
          history: updatedHistory,
          latestEntry: matchedEntry,
        });
      }

      const updates = Array.from(byVehicle.values()).map(({ vehicle, history, latestEntry }) => {
        const currentActiveYear = vehicle.aciInfo?.annoTabella || 0;
        const shouldReplaceActive = setAsActive && latestEntry.anno >= currentActiveYear;
        const activeInfo = shouldReplaceActive
          ? buildAciInfoFromHistoryEntry(vehicle, latestEntry)
          : vehicle.aciInfo || buildAciInfoFromHistoryEntry(vehicle, latestEntry);
        return {
          vehicleId: vehicle.id,
          costoKmAci: shouldReplaceActive ? latestEntry.costoPerKm : vehicle.costoKmAci || latestEntry.costoPerKm,
          aciInfo: activeInfo,
          costoKmHistory: history,
        };
      });

      await onImport(updates);
      setRawText('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante l’importazione delle tariffe.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importa tariffe €/km (CSV / JSON)"
      subtitle="Aggiorna in blocco lo storico annuale dei veicoli senza sovrascrivere i calcoli degli anni precedenti."
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={applying || validRows.length === 0}
            className={btnPrimaryClass}
          >
            <FileSpreadsheet className="w-4 h-4" />
            {applying
              ? 'Salvataggio...'
              : `Importa ${validRows.length} ${validRows.length === 1 ? 'tariffa' : 'tariffe'}`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="p-3 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Anno predefinito (se assente nella riga)">
            <input
              type="number"
              min={2000}
              max={2100}
              value={defaultYear}
              onChange={(e) => setDefaultYear(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Fonte predefinita">
            <select
              value={defaultSource}
              onChange={(e) => setDefaultSource(e.target.value as MileageRateSource)}
              className={inputClass}
            >
              {(Object.keys(MILEAGE_RATE_SOURCE_LABELS) as MileageRateSource[]).map((k) => (
                <option key={k} value={k}>
                  {MILEAGE_RATE_SOURCE_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#5b6472]">
            Formati accettati: <code className="font-mono bg-[#f2f4f7] px-1 py-0.5 rounded">TARGA;ANNO;COSTO_KM;FONTE;DATA;NOTE</code> oppure <code className="font-mono bg-[#f2f4f7] px-1 py-0.5 rounded">TARGA;COSTO_KM</code> o array JSON.
          </p>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,.txt"
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={`${btnSecondaryClass} py-1.5 px-3 text-xs`}
            >
              <Upload className="w-3.5 h-3.5" />
              Carica file CSV/JSON
            </button>
          </div>
        </div>

        <textarea
          rows={6}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={'FM809YF;2026;0,5420;tabelle_aci_anno;2026-01-15;Tariffa annua 15.000 km\nGP123AB;2026;0.4890;contratto_noleggio'}
          className={`${inputClass} font-mono text-xs leading-relaxed`}
        />

        <label className="inline-flex items-center gap-2 text-xs text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={setAsActive}
            onChange={(e) => setSetAsActive(e.target.checked)}
            className="rounded border-[#d0d5dd] text-[#0b63e5] focus:ring-[#0b63e5]"
          />
          Imposta anche come tariffa attiva del veicolo se l’anno importato è ≥ alla tariffa attuale
        </label>

        {parsedRows.length > 0 ? (
          <div className="border border-[#e4e7ec] rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-[#fafbfc] border-b border-[#e4e7ec] flex items-center justify-between text-xs">
              <span className="font-semibold text-[#344054]">Anteprima ({parsedRows.length} righe)</span>
              <span className="font-mono text-[#5b6472]">
                {validRows.length} valide · {parsedRows.length - validRows.length} da verificare
              </span>
            </div>
            <div className="max-h-52 overflow-y-auto divide-y divide-[#eef0f4]">
              {parsedRows.map((row) => (
                <div
                  key={`${row.lineNumber}-${row.targa}`}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {row.error ? (
                      <XCircle className="w-4 h-4 text-[#dc2626] shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#16a34a] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-[#111827] truncate">
                        <span className="plate-text font-semibold">{row.targa || '—'}</span>
                        {row.matchedVehicle
                          ? ` · ${row.matchedVehicle.marca} ${row.matchedVehicle.modello}`
                          : ''}
                      </p>
                      {row.error ? (
                        <p className="text-[#b91c1c]">{row.error}</p>
                      ) : (
                        <p className="text-[#667085]">
                          {row.anno} · {MILEAGE_RATE_SOURCE_LABELS[row.fonte]} · {row.dataRilevazione}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    {!row.error ? (
                      <span className="font-semibold text-[#111827]">
                        {formatAciRate(row.costoPerKm)}
                      </span>
                    ) : (
                      <span className="text-[#b91c1c]">Ignorata</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
