import React, { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { AciCostInfo, Vehicle } from '../types/fleet';
import { formatAciRate, formatDateTime } from '../lib/format';
import { Field, Modal, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

export function AciLookupModal({
  open,
  vehicle,
  onClose,
  onApply,
}: {
  open: boolean;
  vehicle: Vehicle | null;
  onClose: () => void;
  onApply: (vehicleId: string, costoKm: number, info?: AciCostInfo) => void;
}) {
  const [marca, setMarca] = useState('');
  const [modello, setModello] = useState('');
  const [allestimento, setAllestimento] = useState('');
  const [alimentazione, setAlimentazione] = useState('');
  const [anno, setAnno] = useState('');
  const [kmAnnui, setKmAnnui] = useState('15000');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AciCostInfo | null>(null);
  const [manualValue, setManualValue] = useState('');

  useEffect(() => {
    if (open && vehicle) {
      setMarca(vehicle.marca);
      setModello(vehicle.modello);
      setAllestimento(vehicle.allestimento || '');
      setAlimentazione(vehicle.alimentazione);
      setAnno(String(vehicle.anno));
      setKmAnnui(String(vehicle.aciInfo?.fasciaKm || 15000));
      setResult(vehicle.aciInfo || null);
      setManualValue(vehicle.costoKmAci > 0 ? vehicle.costoKmAci.toFixed(4) : '');
      setError('');
    }
  }, [open, vehicle]);

  if (!vehicle) return null;

  const handleSearchAci = async () => {
    setError('');
    setLoading(true);
    try {
      const response = await fetch('/api/aci-cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marca,
          modello,
          allestimento,
          alimentazione,
          anno: Number(anno) || undefined,
          kmAnnui: Number(kmAnnui) || 15000,
          cilindrata: vehicle.cilindrata,
          potenzaCv: vehicle.potenzaCv,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Errore nella ricerca delle tabelle ACI.');
      }
      setResult(data as AciCostInfo);
      if (typeof data.costoPerKm === 'number' && data.costoPerKm > 0) {
        setManualValue(data.costoPerKm.toFixed(4));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore imprevisto durante la verifica ACI.');
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    const parsed = Number(manualValue.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Inserisci un valore €/km valido maggiore di zero.');
      return;
    }
    onApply(vehicle.id, parsed, result || undefined);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Costo chilometrico ACI"
      subtitle={`${vehicle.targa} · ${vehicle.marca} ${vehicle.modello}`}
      size="lg"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Annulla
          </button>
          <button type="button" onClick={handleApply} className={btnPrimaryClass}>
            Applica al veicolo
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Marca" required>
            <input value={marca} onChange={(e) => setMarca(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Modello" required>
            <input value={modello} onChange={(e) => setModello(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Allestimento / Versione">
            <input
              value={allestimento}
              onChange={(e) => setAllestimento(e.target.value)}
              placeholder="es. 1.5 eTSI Life DSG"
              className={inputClass}
            />
          </Field>
          <Field label="Alimentazione">
            <input
              value={alimentazione}
              onChange={(e) => setAlimentazione(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Anno immatricolazione">
            <input
              type="number"
              value={anno}
              onChange={(e) => setAnno(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </Field>
          <Field label="Percorrenza annua di riferimento (km)">
            <select
              value={kmAnnui}
              onChange={(e) => setKmAnnui(e.target.value)}
              className={inputClass}
            >
              <option value="10000">10.000 km/anno</option>
              <option value="15000">15.000 km/anno (standard fringe benefit)</option>
              <option value="20000">20.000 km/anno</option>
              <option value="25000">25.000 km/anno</option>
              <option value="30000">30.000 km/anno</option>
            </select>
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[#5b6472]">
            Ricerca online nelle tabelle ufficiali ACI (aci.it) e fonti Motorizzazione / Gazzetta Ufficiale.
          </p>
          <button
            type="button"
            onClick={handleSearchAci}
            disabled={loading || !marca.trim() || !modello.trim()}
            className={btnPrimaryClass}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Consultazione ACI...' : 'Recupera da ACI'}
          </button>
        </div>

        {error ? (
          <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b]">
            {error}
          </div>
        ) : null}

        {result ? (
          <div className="p-4 rounded-xl border border-[#e4e7ec] bg-[#fafbfc] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#5b6472]">
                  Tabella ACI {result.annoTabella} · {result.fasciaKm.toLocaleString('it-IT')} km/anno
                </p>
                <p className="text-sm font-semibold text-[#111827] mt-0.5">{result.voceAci}</p>
              </div>
              <p className="text-xl font-bold font-mono tabular-nums text-[#1d4ed8]">
                {formatAciRate(result.costoPerKm)}
              </p>
            </div>

            {(result.quotaFissaPerKm || result.quotaVariabilePerKm) ? (
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#e4e7ec] text-xs">
                <div>
                  <span className="text-[#5b6472]">Quota fissa stimata</span>
                  <p className="font-mono tabular-nums font-semibold text-[#111827] mt-0.5">
                    {result.quotaFissaPerKm ? formatAciRate(result.quotaFissaPerKm) : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-[#5b6472]">Quota variabile stimata</span>
                  <p className="font-mono tabular-nums font-semibold text-[#111827] mt-0.5">
                    {result.quotaVariabilePerKm ? formatAciRate(result.quotaVariabilePerKm) : '—'}
                  </p>
                </div>
              </div>
            ) : null}

            <p className="text-xs text-[#475467] leading-relaxed">{result.nota}</p>

            {result.sources && result.sources.length > 0 ? (
              <div className="pt-2 border-t border-[#e4e7ec]">
                <p className="text-xs font-semibold text-[#344054] mb-1.5">Fonti consultate</p>
                <ul className="space-y-1">
                  {result.sources.map((src) => (
                    <li key={src.url}>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-[#1d4ed8] hover:underline break-all"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>{src.title || src.url}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-xs text-[#667085]">
              Ultimo aggiornamento: {formatDateTime(result.aggiornatoIl)}
            </p>
          </div>
        ) : null}

        <div className="pt-3 border-t border-[#e4e7ec]">
          <Field
            label="Valore €/km da applicare al veicolo"
            hint="Precompilato automaticamente dal recupero ACI oppure modificabile manualmente."
          >
            <input
              type="text"
              inputMode="decimal"
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              placeholder="es. 0.5420"
              className={`${inputClass} font-mono tabular-nums max-w-xs`}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
