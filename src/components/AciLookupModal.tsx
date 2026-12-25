import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, History, Info } from 'lucide-react';
import {
  AciCostInfo,
  FuelLogRecord,
  InspectionRecord,
  InsuranceRecord,
  MaintenanceRecord,
  MileageRateHistoryEntry,
  MileageRateSource,
  RoadTaxRecord,
  Vehicle,
} from '../types/fleet';
import {
  FlitcoEstimateResult,
  MILEAGE_RATE_SOURCE_LABELS,
  appendRateHistoryEntry,
  buildAciInfoFromHistoryEntry,
  estimateMileageCostFromFlitco,
  getVehicleRateHistory,
} from '../lib/mileageRates';
import { formatAciRate, formatDate, formatEuro, todayISO } from '../lib/format';
import { Field, Modal, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

export function AciLookupModal({
  open,
  vehicle,
  onClose,
  onApply,
  fuelLogs = [],
  maintenance = [],
  inspections = [],
  insurances = [],
  roadTaxes = [],
  actorEmail,
}: {
  open: boolean;
  vehicle: Vehicle | null;
  onClose: () => void;
  onApply: (
    vehicleId: string,
    costoKm: number,
    info?: AciCostInfo,
    history?: MileageRateHistoryEntry[],
  ) => void;
  fuelLogs?: FuelLogRecord[];
  maintenance?: MaintenanceRecord[];
  inspections?: InspectionRecord[];
  insurances?: InsuranceRecord[];
  roadTaxes?: RoadTaxRecord[];
  actorEmail?: string | null;
}) {
  const currentYear = new Date().getFullYear();
  const [anno, setAnno] = useState(String(currentYear));
  const [costoValue, setCostoValue] = useState('');
  const [fonte, setFonte] = useState<MileageRateSource>('tabelle_aci_anno');
  const [dataRilevazione, setDataRilevazione] = useState(todayISO());
  const [fasciaKm, setFasciaKm] = useState('15000');
  const [quotaFissa, setQuotaFissa] = useState('');
  const [quotaVariabile, setQuotaVariabile] = useState('');
  const [note, setNote] = useState('');
  const [setAsActive, setSetAsActive] = useState(true);
  const [estimate, setEstimate] = useState<FlitcoEstimateResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && vehicle) {
      const targetYear = vehicle.aciInfo?.annoTabella || currentYear;
      setAnno(String(targetYear));
      setCostoValue(vehicle.costoKmAci > 0 ? vehicle.costoKmAci.toFixed(4) : '');
      setFonte(vehicle.aciInfo?.fonte || 'manuale');
      setDataRilevazione(vehicle.aciInfo?.dataRilevazione || todayISO());
      setFasciaKm(String(vehicle.aciInfo?.fasciaKm || 15000));
      setQuotaFissa(
        vehicle.aciInfo?.quotaFissaPerKm ? vehicle.aciInfo.quotaFissaPerKm.toFixed(4) : '',
      );
      setQuotaVariabile(
        vehicle.aciInfo?.quotaVariabilePerKm
          ? vehicle.aciInfo.quotaVariabilePerKm.toFixed(4)
          : '',
      );
      setNote(vehicle.aciInfo?.nota || '');
      setSetAsActive(true);
      setEstimate(null);
      setError('');
    }
  }, [open, vehicle, currentYear]);

  const history = useMemo(() => (vehicle ? getVehicleRateHistory(vehicle) : []), [vehicle]);

  const parsedYear = Number(anno) || currentYear;
  const hasEntryForYear = useMemo(
    () => history.some((entry) => entry.anno === parsedYear),
    [history, parsedYear],
  );

  if (!vehicle) return null;

  const handleComputeFlitcoEstimate = () => {
    setError('');
    const result = estimateMileageCostFromFlitco({
      vehicle,
      year: parsedYear,
      fuelLogs,
      maintenance,
      inspections,
      insurances,
      roadTaxes,
    });
    setEstimate(result);
    if (result.valid) {
      setCostoValue(result.costoPerKm.toFixed(4));
      setQuotaFissa(result.quotaFissaPerKm > 0 ? result.quotaFissaPerKm.toFixed(4) : '');
      setQuotaVariabile(result.quotaVariabilePerKm > 0 ? result.quotaVariabilePerKm.toFixed(4) : '');
      setFonte('calcolo_flitco');
      setDataRilevazione(todayISO());
      setNote(
        `Stima interna FLITCO su ${result.kmPercorsi.toLocaleString('it-IT')} km (${formatEuro(result.totaleComplessivo)} totali). Non è una tariffa ACI ufficiale.`,
      );
    }
  };

  const handleSelectHistoryRow = (entry: MileageRateHistoryEntry) => {
    setAnno(String(entry.anno));
    setCostoValue(entry.costoPerKm.toFixed(4));
    setFonte(entry.fonte);
    setDataRilevazione(entry.dataRilevazione || todayISO());
    setFasciaKm(String(entry.fasciaKm || 15000));
    setQuotaFissa(entry.quotaFissaPerKm ? entry.quotaFissaPerKm.toFixed(4) : '');
    setQuotaVariabile(entry.quotaVariabilePerKm ? entry.quotaVariabilePerKm.toFixed(4) : '');
    setNote(entry.note || '');
    setError('');
  };

  const handleApply = () => {
    setError('');
    const parsedCost = Number(costoValue.replace(',', '.'));
    if (!Number.isFinite(parsedCost) || parsedCost <= 0 || parsedCost > 50) {
      setError('Inserisci un costo €/km valido compreso tra 0,0001 e 50,0000.');
      return;
    }
    if (!Number.isFinite(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
      setError('Inserisci un anno di riferimento valido (es. 2026 o 2027).');
      return;
    }
    const parsedFissa = quotaFissa.trim() ? Number(quotaFissa.replace(',', '.')) : undefined;
    const parsedVar = quotaVariabile.trim() ? Number(quotaVariabile.replace(',', '.')) : undefined;

    const updatedHistory = appendRateHistoryEntry(history, {
      anno: parsedYear,
      costoPerKm: parsedCost,
      fonte,
      dataRilevazione: dataRilevazione || todayISO(),
      fasciaKm: Number(fasciaKm) || 15000,
      quotaFissaPerKm:
        parsedFissa !== undefined && Number.isFinite(parsedFissa) && parsedFissa >= 0
          ? parsedFissa
          : undefined,
      quotaVariabilePerKm:
        parsedVar !== undefined && Number.isFinite(parsedVar) && parsedVar >= 0
          ? parsedVar
          : undefined,
      voce: `${vehicle.marca} ${vehicle.modello}`,
      note: note.trim() || undefined,
      aggiornatoDa: actorEmail ? actorEmail.trim().toLowerCase() : undefined,
    });

    const savedEntry =
      updatedHistory.find(
        (e) =>
          e.anno === Math.round(parsedYear) &&
          e.fonte === fonte &&
          e.dataRilevazione === (dataRilevazione || todayISO()),
      ) || updatedHistory[0];

    const shouldUpdateActive = setAsActive || vehicle.costoKmAci <= 0;
    const activeCost = shouldUpdateActive ? savedEntry.costoPerKm : vehicle.costoKmAci;
    const activeInfo = shouldUpdateActive
      ? buildAciInfoFromHistoryEntry(vehicle, savedEntry)
      : vehicle.aciInfo;

    onApply(vehicle.id, activeCost, activeInfo, updatedHistory);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Costo chilometrico e storico tariffe"
      subtitle={`${vehicle.targa} · ${vehicle.marca} ${vehicle.modello}`}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="button" onClick={handleApply} className={btnPrimaryClass}>
            Salva tariffa nello storico
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {!hasEntryForYear ? (
          <div className="p-3.5 rounded-lg bg-[#fffbeb] border border-[#fde68a] flex items-start gap-2.5 text-xs text-[#92400e]">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Nessuna tariffa salvata per l’anno {parsedYear}</p>
              <p className="mt-0.5">
                Puoi inserire il valore manualmente qui sotto, importare una tabella CSV/JSON in blocco dalla schermata Veicoli oppure generare una stima interna basata sullo storico FLITCO.
              </p>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Anno di riferimento" required>
            <input
              type="number"
              min={2000}
              max={2100}
              value={anno}
              onChange={(e) => setAnno(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Costo €/km" required hint="Supporta punto o virgola (es. 0,5420).">
            <input
              type="text"
              inputMode="decimal"
              value={costoValue}
              onChange={(e) => setCostoValue(e.target.value)}
              placeholder="es. 0.5420"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Fonte della tariffa" required>
            <select
              value={fonte}
              onChange={(e) => setFonte(e.target.value as MileageRateSource)}
              className={inputClass}
            >
              {(Object.keys(MILEAGE_RATE_SOURCE_LABELS) as MileageRateSource[]).map((k) => (
                <option key={k} value={k}>
                  {MILEAGE_RATE_SOURCE_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data rilevazione" required>
            <input
              type="date"
              value={dataRilevazione}
              onChange={(e) => setDataRilevazione(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Fascia percorrenza annua (km)">
            <select
              value={fasciaKm}
              onChange={(e) => setFasciaKm(e.target.value)}
              className={inputClass}
            >
              <option value="10000">10.000 km/anno</option>
              <option value="15000">15.000 km/anno</option>
              <option value="20000">20.000 km/anno</option>
              <option value="25000">25.000 km/anno</option>
              <option value="30000">30.000 km/anno</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quota fissa (€/km)">
              <input
                type="text"
                inputMode="decimal"
                value={quotaFissa}
                onChange={(e) => setQuotaFissa(e.target.value)}
                placeholder="opzionale"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Quota var. (€/km)">
              <input
                type="text"
                inputMode="decimal"
                value={quotaVariabile}
                onChange={(e) => setQuotaVariabile(e.target.value)}
                placeholder="opzionale"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
          </div>
        </div>

        <Field label="Note / riferimento tabella o contratto">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="es. Tabella ACI 2026 pagina 14 / Canone contratto NLT"
            className={inputClass}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec]">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#111827]">
              Stima interna basata sui dati FLITCO
            </p>
            <p className="text-[11px] text-[#5b6472] mt-0.5">
              Calcola un €/km indicativo da rifornimenti, manutenzioni e costi fissi registrati. Non è una tariffa ACI ufficiale.
            </p>
          </div>
          <button
            type="button"
            onClick={handleComputeFlitcoEstimate}
            className={`${btnSecondaryClass} shrink-0 text-xs`}
          >
            <Calculator className="w-4 h-4 text-[#0b63e5]" />
            Calcola da storico FLITCO
          </button>
        </div>

        {estimate ? (
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-2 ${
              estimate.valid
                ? 'bg-[#eff4ff] border-[#bfdbfe] text-[#1e3a8a]'
                : 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]'
            }`}
          >
            <div className="flex items-start gap-2">
              {estimate.valid ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0b63e5]" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <p className="font-semibold">
                  {estimate.valid
                    ? `Stima interna calcolata: ${formatAciRate(estimate.costoPerKm)} (NON ACI ufficiale)`
                    : 'Dati insufficienti per la stima interna'}
                </p>
                <p className="mt-0.5">{estimate.message}</p>
              </div>
            </div>
            {estimate.totaleComplessivo > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-current/15 font-mono tabular-nums">
                <div>
                  <span className="opacity-75 block font-sans">Carburante</span>
                  <span className="font-semibold">{formatEuro(estimate.totaleCarburante)}</span>
                </div>
                <div>
                  <span className="opacity-75 block font-sans">Manutenzioni</span>
                  <span className="font-semibold">{formatEuro(estimate.totaleManutenzioni)}</span>
                </div>
                <div>
                  <span className="opacity-75 block font-sans">Assic. + Bollo</span>
                  <span className="font-semibold">{formatEuro(estimate.totaleFissi)}</span>
                </div>
                <div>
                  <span className="opacity-75 block font-sans">Km osservati</span>
                  <span className="font-semibold">
                    {estimate.kmPercorsi > 0 ? `${estimate.kmPercorsi.toLocaleString('it-IT')} km` : '—'}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <label className="inline-flex items-center gap-2 text-xs text-[#344054] cursor-pointer">
          <input
            type="checkbox"
            checked={setAsActive}
            onChange={(e) => setSetAsActive(e.target.checked)}
            className="rounded border-[#d0d5dd] text-[#0b63e5] focus:ring-[#0b63e5]"
          />
          Imposta anche come tariffa attiva corrente del veicolo (usata per le nuove stime km)
        </label>

        <div className="pt-3 border-t border-[#e4e7ec] space-y-2">
          <p className="text-xs font-semibold text-[#344054] inline-flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            Storico tariffe per anno ({history.length})
          </p>
          {history.length === 0 ? (
            <p className="text-xs text-[#667085] bg-[#fafbfc] border border-[#e4e7ec] rounded-lg p-3">
              Ancora nessuna tariffa storicizzata per questo veicolo.
            </p>
          ) : (
            <div className="border border-[#e4e7ec] rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-48">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#fafbfc] border-b border-[#e4e7ec] text-left text-[#5b6472]">
                      <th className="py-2 px-3">Anno</th>
                      <th className="py-2 px-3">Costo €/km</th>
                      <th className="py-2 px-3">Fonte</th>
                      <th className="py-2 px-3">Rilevazione</th>
                      <th className="py-2 px-3 text-right">Riusa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef0f4]">
                    {history.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#fafbfc]">
                        <td className="py-2 px-3 font-mono font-semibold text-[#111827]">
                          {entry.anno}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums font-semibold text-[#0b63e5]">
                          {formatAciRate(entry.costoPerKm)}
                        </td>
                        <td className="py-2 px-3 text-[#344054]">
                          {MILEAGE_RATE_SOURCE_LABELS[entry.fonte] || entry.fonte}
                          {entry.fonte === 'calcolo_flitco' ? (
                            <span className="ml-1 text-[10px] text-[#b45309] font-medium">
                              (stima interna)
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 font-mono text-[#667085]">
                          {formatDate(entry.dataRilevazione)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSelectHistoryRow(entry)}
                            className="text-[#0b63e5] hover:underline font-medium"
                          >
                            Carica
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
