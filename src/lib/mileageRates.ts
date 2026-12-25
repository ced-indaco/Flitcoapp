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
import { createId, todayISO } from './format';

export const MILEAGE_RATE_SOURCE_LABELS: Record<MileageRateSource, string> = {
  manuale: 'Manuale',
  tabelle_aci_anno: 'Tabelle ACI (anno)',
  contratto_noleggio: 'Contratto noleggio',
  calcolo_flitco: 'Calcolo interno FLITCO (stima)',
};

const VALID_SOURCES = new Set<MileageRateSource>([
  'manuale',
  'tabelle_aci_anno',
  'contratto_noleggio',
  'calcolo_flitco',
]);

export function normalizeRateSource(raw?: string): MileageRateSource {
  const s = (raw || '').trim().toLowerCase();
  if (VALID_SOURCES.has(s as MileageRateSource)) return s as MileageRateSource;
  if (s.includes('aci')) return 'tabelle_aci_anno';
  if (s.includes('noleggio') || s.includes('leasing') || s.includes('contratto')) return 'contratto_noleggio';
  if (s.includes('flitco') || s.includes('stim') || s.includes('calcol')) return 'calcolo_flitco';
  return 'manuale';
}

export function getVehicleRateHistory(vehicle: Vehicle): MileageRateHistoryEntry[] {
  const existing = Array.isArray(vehicle.costoKmHistory) ? [...vehicle.costoKmHistory] : [];
  // Retrocompatibilità: se il veicolo ha un costo storico ma nessun record in costoKmHistory, mostralo in lettura senza sovrascrivere
  if (existing.length === 0 && vehicle.costoKmAci > 0) {
    const fallbackYear = vehicle.aciInfo?.annoTabella || new Date().getFullYear();
    const fallbackDate = vehicle.aciInfo?.dataRilevazione || (vehicle.aciInfo?.aggiornatoIl || todayISO()).slice(0, 10);
    existing.push({
      id: `legacy-${fallbackYear}`,
      anno: fallbackYear,
      costoPerKm: vehicle.costoKmAci,
      fonte: vehicle.aciInfo?.fonte || (vehicle.aciInfo?.fonteTitolo?.toLowerCase().includes('aci') ? 'tabelle_aci_anno' : 'manuale'),
      dataRilevazione: fallbackDate,
      fasciaKm: vehicle.aciInfo?.fasciaKm || 15000,
      quotaFissaPerKm: vehicle.aciInfo?.quotaFissaPerKm,
      quotaVariabilePerKm: vehicle.aciInfo?.quotaVariabilePerKm,
      voce: vehicle.aciInfo?.voceAci || `${vehicle.marca} ${vehicle.modello}`,
      note: vehicle.aciInfo?.nota || 'Tariffa storica salvata prima dello storico annuale.',
      aggiornatoIl: vehicle.aciInfo?.aggiornatoIl || new Date().toISOString(),
    });
  }
  return existing.sort((a, b) => {
    if (b.anno !== a.anno) return b.anno - a.anno;
    return (b.dataRilevazione || b.aggiornatoIl).localeCompare(a.dataRilevazione || a.aggiornatoIl);
  });
}

/**
 * Aggiunge una nuova rilevazione allo storico annuale preservando tutti i calcoli passati
 * (mantiene al massimo 25 record ordinati dal più recente).
 * Se esiste già una voce dello stesso anno, stessa fonte e stessa dataRilevazione, la aggiorna.
 */
export function appendRateHistoryEntry(
  currentHistory: MileageRateHistoryEntry[],
  entry: Omit<MileageRateHistoryEntry, 'id' | 'aggiornatoIl'>,
): MileageRateHistoryEntry[] {
  const cleanEntry: MileageRateHistoryEntry = {
    ...entry,
    id: createId('rate'),
    costoPerKm: Math.round(Math.max(0, Math.min(50, entry.costoPerKm)) * 10000) / 10000,
    anno: Math.round(Math.min(2100, Math.max(2000, entry.anno))),
    dataRilevazione: entry.dataRilevazione || todayISO(),
    aggiornatoIl: new Date().toISOString(),
  };

  const next = [...currentHistory];
  const existingIdx = next.findIndex(
    (item) =>
      item.id !== `legacy-${item.anno}` &&
      item.anno === cleanEntry.anno &&
      item.fonte === cleanEntry.fonte &&
      item.dataRilevazione === cleanEntry.dataRilevazione,
  );
  if (existingIdx >= 0) {
    next[existingIdx] = { ...cleanEntry, id: next[existingIdx].id };
  } else {
    next.unshift(cleanEntry);
  }

  return next
    .sort((a, b) => {
      if (b.anno !== a.anno) return b.anno - a.anno;
      return (b.dataRilevazione || b.aggiornatoIl).localeCompare(a.dataRilevazione || a.aggiornatoIl);
    })
    .slice(0, 25);
}

export function buildAciInfoFromHistoryEntry(
  vehicle: Vehicle,
  entry: MileageRateHistoryEntry,
): AciCostInfo {
  const sourceLabel = MILEAGE_RATE_SOURCE_LABELS[entry.fonte];
  return {
    costoPerKm: entry.costoPerKm,
    quotaFissaPerKm: entry.quotaFissaPerKm,
    quotaVariabilePerKm: entry.quotaVariabilePerKm,
    voceAci: entry.voce || `${vehicle.marca} ${vehicle.modello}`,
    annoTabella: entry.anno,
    fasciaKm: entry.fasciaKm || 15000,
    fonteTitolo:
      entry.fonte === 'calcolo_flitco'
        ? `Stima interna FLITCO ${entry.anno} (non ACI ufficiale)`
        : `${sourceLabel} ${entry.anno}`,
    nota:
      entry.note ||
      (entry.fonte === 'calcolo_flitco'
        ? 'Valore stimato internamente da carburante, manutenzioni e km registrati in FLITCO. NON costituisce tariffa ACI ufficiale.'
        : `Rilevato il ${entry.dataRilevazione} (${sourceLabel}).`),
    aggiornatoIl: entry.aggiornatoIl,
    fonte: entry.fonte,
    dataRilevazione: entry.dataRilevazione,
  };
}

export interface FlitcoEstimateResult {
  valid: boolean;
  costoPerKm: number;
  quotaVariabilePerKm: number;
  quotaFissaPerKm: number;
  kmPercorsi: number;
  totaleCarburante: number;
  totaleManutenzioni: number;
  totaleFissi: number;
  totaleComplessivo: number;
  riferimentoAnno: number;
  message: string;
}

/**
 * Calcola una stima interna puramente indicativa del costo €/km basata sui
 * dati storici già presenti in FLITCO (carburante + manutenzioni + fissi / km).
 * Non è mai presentata come tariffa ACI ufficiale.
 */
export function estimateMileageCostFromFlitco(params: {
  vehicle: Vehicle;
  year: number;
  fuelLogs?: FuelLogRecord[];
  maintenance?: MaintenanceRecord[];
  inspections?: InspectionRecord[];
  insurances?: InsuranceRecord[];
  roadTaxes?: RoadTaxRecord[];
}): FlitcoEstimateResult {
  const { vehicle, year } = params;
  const yearPrefix = `${year}-`;

  const vehicleFuel = (params.fuelLogs || []).filter((f) => f.vehicleId === vehicle.id);
  const yearFuel = vehicleFuel.filter((f) => (f.data || '').startsWith(yearPrefix));
  const usedFuel = yearFuel.length > 0 ? yearFuel : vehicleFuel;

  const vehicleMaint = (params.maintenance || []).filter(
    (m) => m.vehicleId === vehicle.id && m.stato === 'completato',
  );
  const yearMaint = vehicleMaint.filter((m) => (m.data || '').startsWith(yearPrefix));
  const usedMaint = yearMaint.length > 0 ? yearMaint : vehicleMaint;

  const vehicleInsp = (params.inspections || []).filter((i) => i.vehicleId === vehicle.id);
  const yearInsp = vehicleInsp.filter((i) => (i.dataEsecuzione || '').startsWith(yearPrefix));
  const usedInsp = yearInsp.length > 0 ? yearInsp : vehicleInsp;

  const vehicleIns = (params.insurances || []).filter((i) => i.vehicleId === vehicle.id);
  const activeIns = vehicleIns.sort((a, b) => (b.dataScadenza || '').localeCompare(a.dataScadenza || ''))[0];

  const vehicleTax = (params.roadTaxes || []).filter((t) => t.vehicleId === vehicle.id);
  const yearTax = vehicleTax.find((t) => t.annoRiferimento === year) || vehicleTax[0];

  const totaleCarburante = usedFuel.reduce((sum, f) => sum + (Number(f.importoTotale) || 0), 0);
  const totaleManutenzioni =
    usedMaint.reduce((sum, m) => sum + (Number(m.costo) || 0), 0) +
    usedInsp.reduce((sum, r) => sum + (Number(r.costo) || 0), 0);
  const totaleFissi =
    (activeIns ? Number(activeIns.premioAnnuo) || 0 : 0) +
    (yearTax ? Number(yearTax.importo) || 0 : 0);

  // Calcolo km percorsi: delta min->max da rifornimenti/manutenzioni del periodo, oppure fascia stimata
  const kmSamples: number[] = [];
  for (const f of usedFuel) if (f.km > 0) kmSamples.push(f.km);
  for (const m of usedMaint) if (m.km > 0) kmSamples.push(m.km);
  for (const r of usedInsp) if (r.km > 0) kmSamples.push(r.km);

  let kmPercorsi = 0;
  if (kmSamples.length >= 2) {
    kmPercorsi = Math.max(...kmSamples) - Math.min(...kmSamples);
  }
  const hasRealKmSpan = kmPercorsi >= 200;
  if (!hasRealKmSpan) {
    kmPercorsi = 0;
  }

  const totaleVariabile = totaleCarburante + totaleManutenzioni;
  const totaleComplessivo = totaleVariabile + totaleFissi;

  if (totaleComplessivo <= 0) {
    return {
      valid: false,
      costoPerKm: 0,
      quotaVariabilePerKm: 0,
      quotaFissaPerKm: 0,
      kmPercorsi: 0,
      totaleCarburante: 0,
      totaleManutenzioni: 0,
      totaleFissi: 0,
      totaleComplessivo: 0,
      riferimentoAnno: year,
      message:
        'Non ci sono ancora rifornimenti, manutenzioni o costi fissi registrati per questo veicolo. Inserisci la tariffa manualmente o importa una tabella CSV/JSON.',
    };
  }

  if (!hasRealKmSpan) {
    return {
      valid: false,
      costoPerKm: 0,
      quotaVariabilePerKm: 0,
      quotaFissaPerKm: 0,
      kmPercorsi: 0,
      totaleCarburante,
      totaleManutenzioni,
      totaleFissi,
      totaleComplessivo,
      riferimentoAnno: year,
      message:
        'Servono almeno 2 rilevazioni chilometriche distanziate di ≥200 km (rifornimenti/tagliandi/revisioni) per stimare un €/km affidabile.',
    };
  }

  const quotaVariabilePerKm = Math.round((totaleVariabile / kmPercorsi) * 10000) / 10000;
  const quotaFissaPerKm = Math.round((totaleFissi / kmPercorsi) * 10000) / 10000;
  const costoPerKm = Math.round((totaleComplessivo / kmPercorsi) * 10000) / 10000;
  const scopeLabel = yearFuel.length > 0 || yearMaint.length > 0 ? `anno ${year}` : 'storico disponibile';

  return {
    valid: costoPerKm > 0 && costoPerKm <= 50,
    costoPerKm,
    quotaVariabilePerKm,
    quotaFissaPerKm,
    kmPercorsi,
    totaleCarburante,
    totaleManutenzioni,
    totaleFissi,
    totaleComplessivo,
    riferimentoAnno: year,
    message: `Stima interna FLITCO (${scopeLabel}) su ${kmPercorsi.toLocaleString('it-IT')} km osservati. Non è una tariffa ACI ufficiale.`,
  };
}

export interface ParsedRateImportRow {
  lineNumber: number;
  targa: string;
  anno: number;
  costoPerKm: number;
  fonte: MileageRateSource;
  dataRilevazione: string;
  fasciaKm?: number;
  note?: string;
  matchedVehicle?: Vehicle;
  error?: string;
}

function normalizePlate(p: string): string {
  return (p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function parseDecimal(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const s = String(raw ?? '').trim().replace(/\s/g, '').replace('€', '').replace(',', '.');
  return Number(s);
}

/**
 * Esegue il parsing di testo CSV/TSV o JSON (array di oggetti) di tariffe chilometriche
 * e abbina le righe ai veicoli compatibili tramite targa normalizzata.
 */
export function parseBulkMileageRates(
  rawText: string,
  vehicles: Vehicle[],
  defaultYear: number,
  defaultSource: MileageRateSource = 'tabelle_aci_anno',
): ParsedRateImportRow[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const byPlate = new Map(vehicles.map((v) => [normalizePlate(v.targa), v]));
  const today = todayISO();

  // Caso JSON
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr.map((item, idx) => {
        const obj = (item || {}) as Record<string, unknown>;
        const targa = String(obj.targa || obj.plate || '').trim().toUpperCase();
        const costoPerKm = parseDecimal(obj.costoPerKm ?? obj.costoKm ?? obj.tariffa ?? obj.rate);
        const annoRaw = Number(obj.anno ?? obj.annoTabella ?? obj.year ?? defaultYear);
        const anno = Number.isFinite(annoRaw) && annoRaw >= 2000 && annoRaw <= 2100 ? Math.round(annoRaw) : defaultYear;
        const fonte = normalizeRateSource(String(obj.fonte ?? obj.source ?? defaultSource));
        const dataRilevazione = String(obj.dataRilevazione ?? obj.data ?? today).trim().slice(0, 10) || today;
        const fasciaRaw = Number(obj.fasciaKm ?? 15000);
        const fasciaKm = Number.isFinite(fasciaRaw) && fasciaRaw >= 1000 ? Math.round(fasciaRaw) : 15000;
        const note = obj.note ? String(obj.note).trim().slice(0, 400) : undefined;
        const matchedVehicle = byPlate.get(normalizePlate(targa));

        let error: string | undefined;
        if (!targa) error = 'Targa mancante';
        else if (!matchedVehicle) error = `Targa "${targa}" non trovata in flotta`;
        else if (!Number.isFinite(costoPerKm) || costoPerKm <= 0 || costoPerKm > 50) {
          error = 'Costo €/km non valido (0 < €/km ≤ 50)';
        }

        return {
          lineNumber: idx + 1,
          targa,
          anno,
          costoPerKm: Number.isFinite(costoPerKm) ? Math.round(costoPerKm * 10000) / 10000 : 0,
          fonte,
          dataRilevazione,
          fasciaKm,
          note,
          matchedVehicle,
          error,
        };
      });
    } catch {
      return [
        {
          lineNumber: 1,
          targa: '',
          anno: defaultYear,
          costoPerKm: 0,
          fonte: defaultSource,
          dataRilevazione: today,
          error: 'Formato JSON non valido. Controlla parentesi e virgolette.',
        },
      ];
    }
  }

  // Caso CSV / TSV / righe incollate
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const sample = lines[0];
  const sep = sample.includes(';') ? ';' : sample.includes('\t') ? '\t' : ',';

  const results: ParsedRateImportRow[] = [];
  lines.forEach((line, idx) => {
    const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    // Salta eventuale riga di intestazione
    if (
      idx === 0 &&
      /targa|plate/i.test(cols[0] || '') &&
      /anno|costo|tariff|rate|year/i.test(cols.join(' '))
    ) {
      return;
    }

    const targa = (cols[0] || '').toUpperCase();
    // Supporta sia `targa;anno;costoKm;fonte;data;note` sia `targa;costoKm`
    let anno = defaultYear;
    let costoRaw = '';
    let fonteRaw = String(defaultSource);
    let dataRilevazione = today;
    let note: string | undefined;

    if (cols.length >= 3 && /^\d{4}$/.test(cols[1] || '')) {
      anno = Number(cols[1]);
      costoRaw = cols[2] || '';
      fonteRaw = cols[3] || String(defaultSource);
      dataRilevazione = /^\d{4}-\d{2}-\d{2}$/.test(cols[4] || '') ? cols[4] : today;
      note = cols[5] ? cols[5].slice(0, 400) : undefined;
    } else {
      costoRaw = cols[1] || '';
      if (cols[2] && /^\d{4}$/.test(cols[2])) anno = Number(cols[2]);
      else if (cols[2]) fonteRaw = cols[2];
      note = cols[3] ? cols[3].slice(0, 400) : undefined;
    }

    const costoPerKm = parseDecimal(costoRaw);
    const matchedVehicle = byPlate.get(normalizePlate(targa));
    let error: string | undefined;
    if (!targa) error = 'Targa mancante';
    else if (!matchedVehicle) error = `Targa "${targa}" non trovata in flotta`;
    else if (!Number.isFinite(costoPerKm) || costoPerKm <= 0 || costoPerKm > 50) {
      error = 'Costo €/km non valido (0 < €/km ≤ 50)';
    }

    results.push({
      lineNumber: idx + 1,
      targa,
      anno: Number.isFinite(anno) && anno >= 2000 && anno <= 2100 ? Math.round(anno) : defaultYear,
      costoPerKm: Number.isFinite(costoPerKm) ? Math.round(costoPerKm * 10000) / 10000 : 0,
      fonte: normalizeRateSource(fonteRaw),
      dataRilevazione,
      fasciaKm: 15000,
      note,
      matchedVehicle,
      error,
    });
  });

  return results;
}
