import { FuelLogRecord, FleetData, Vehicle } from '../types/fleet';
import { daysUntil } from './format';

export type DeadlineCategory =
  | 'revisione'
  | 'tagliando'
  | 'assicurazione'
  | 'bollo'
  | 'patente'
  | 'cqc';

export type TrafficLightStatus = 'scaduto' | 'in_scadenza' | 'ok';

export interface DeadlineRules {
  revisione: number;
  tagliando: number;
  assicurazione: number;
  bollo: number;
  patente: number;
  cqc: number;
}

export const DEFAULT_DEADLINE_RULES: DeadlineRules = {
  revisione: 30,
  tagliando: 30,
  assicurazione: 60,
  bollo: 45,
  patente: 60,
  cqc: 90,
};

export const DEADLINE_CATEGORY_LABELS: Record<DeadlineCategory, string> = {
  revisione: 'Revisione',
  tagliando: 'Tagliando',
  assicurazione: 'Assicurazione',
  bollo: 'Bollo',
  patente: 'Patente',
  cqc: 'CQC',
};

const DEADLINE_RULES_KEY = 'flitco_deadline_rules_v1';

export function loadDeadlineRules(): DeadlineRules {
  try {
    const raw = window.localStorage.getItem(DEADLINE_RULES_KEY);
    if (!raw) return { ...DEFAULT_DEADLINE_RULES };
    const parsed = JSON.parse(raw) as Partial<DeadlineRules>;
    const clamp = (val: unknown, fallback: number) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 1 && n <= 365 ? Math.round(n) : fallback;
    };
    return {
      revisione: clamp(parsed.revisione, DEFAULT_DEADLINE_RULES.revisione),
      tagliando: clamp(parsed.tagliando, DEFAULT_DEADLINE_RULES.tagliando),
      assicurazione: clamp(parsed.assicurazione, DEFAULT_DEADLINE_RULES.assicurazione),
      bollo: clamp(parsed.bollo, DEFAULT_DEADLINE_RULES.bollo),
      patente: clamp(parsed.patente, DEFAULT_DEADLINE_RULES.patente),
      cqc: clamp(parsed.cqc, DEFAULT_DEADLINE_RULES.cqc),
    };
  } catch {
    return { ...DEFAULT_DEADLINE_RULES };
  }
}

export function saveDeadlineRules(rules: DeadlineRules): void {
  try {
    window.localStorage.setItem(DEADLINE_RULES_KEY, JSON.stringify(rules));
  } catch {
    // ignore storage quota errors
  }
}

export interface UnifiedDeadlineItem {
  id: string;
  sourceId: string;
  categoria: DeadlineCategory;
  titolo: string;
  sottotitolo: string;
  targa?: string;
  vehicleId?: string;
  dataScadenza: string;
  days: number;
  sogliaGiorni: number;
  stato: TrafficLightStatus;
  importo?: number;
  targetSection:
    | 'revisioni'
    | 'tagliandi'
    | 'assicurazioni'
    | 'autisti'
    | 'scadenziario';
}

export function evaluateTrafficLight(days: number, thresholdDays: number): TrafficLightStatus {
  if (days <= 0) return 'scaduto';
  if (days <= thresholdDays) return 'in_scadenza';
  return 'ok';
}

export function buildUnifiedDeadlines(
  data: FleetData,
  rules: DeadlineRules,
): UnifiedDeadlineItem[] {
  const vehicleMap = new Map<string, Vehicle>(data.vehicles.map((v) => [v.id, v]));
  const items: UnifiedDeadlineItem[] = [];

  for (const rev of data.inspections) {
    const v = vehicleMap.get(rev.vehicleId);
    if (!v || v.stato === 'dismesso') continue;
    const days = daysUntil(rev.dataScadenza);
    if (days === null) continue;
    items.push({
      id: `rev-${rev.id}`,
      sourceId: rev.id,
      categoria: 'revisione',
      titolo: `${v.marca} ${v.modello}`,
      sottotitolo: rev.centro || 'Revisione ministeriale',
      targa: v.targa,
      vehicleId: v.id,
      dataScadenza: rev.dataScadenza,
      days,
      sogliaGiorni: rules.revisione,
      stato: evaluateTrafficLight(days, rules.revisione),
      importo: rev.costo || undefined,
      targetSection: 'revisioni',
    });
  }

  for (const mnt of data.maintenance) {
    if (mnt.stato === 'completato') continue;
    const v = vehicleMap.get(mnt.vehicleId);
    if (!v || v.stato === 'dismesso') continue;
    const dueDate = mnt.prossimaData || mnt.data;
    const days = daysUntil(dueDate);
    if (days === null) continue;
    items.push({
      id: `mnt-${mnt.id}`,
      sourceId: mnt.id,
      categoria: 'tagliando',
      titolo: `${v.marca} ${v.modello}`,
      sottotitolo: mnt.descrizione || mnt.officina,
      targa: v.targa,
      vehicleId: v.id,
      dataScadenza: dueDate,
      days,
      sogliaGiorni: rules.tagliando,
      stato: evaluateTrafficLight(days, rules.tagliando),
      importo: mnt.costo || undefined,
      targetSection: 'tagliandi',
    });
  }

  for (const ins of data.insurances) {
    const v = vehicleMap.get(ins.vehicleId);
    if (!v || v.stato === 'dismesso') continue;
    const days = daysUntil(ins.dataScadenza);
    if (days === null) continue;
    items.push({
      id: `ins-${ins.id}`,
      sourceId: ins.id,
      categoria: 'assicurazione',
      titolo: `${v.marca} ${v.modello}`,
      sottotitolo: `${ins.compagnia} · ${ins.numeroPolizza}`,
      targa: v.targa,
      vehicleId: v.id,
      dataScadenza: ins.dataScadenza,
      days,
      sogliaGiorni: rules.assicurazione,
      stato: evaluateTrafficLight(days, rules.assicurazione),
      importo: ins.premioAnnuo || undefined,
      targetSection: 'assicurazioni',
    });
  }

  for (const tax of data.roadTaxes) {
    if (tax.stato === 'pagato') continue;
    const v = vehicleMap.get(tax.vehicleId);
    if (!v || v.stato === 'dismesso') continue;
    const days = daysUntil(tax.dataScadenza);
    if (days === null) continue;
    items.push({
      id: `tax-${tax.id}`,
      sourceId: tax.id,
      categoria: 'bollo',
      titolo: `${v.marca} ${v.modello}`,
      sottotitolo: `Bollo ${tax.annoRiferimento}${tax.regione ? ` · ${tax.regione}` : ''}`,
      targa: v.targa,
      vehicleId: v.id,
      dataScadenza: tax.dataScadenza,
      days,
      sogliaGiorni: rules.bollo,
      stato: evaluateTrafficLight(days, rules.bollo),
      importo: tax.importo || undefined,
      targetSection: 'scadenziario',
    });
  }

  for (const drv of data.drivers) {
    const patDays = daysUntil(drv.scadenzaPatente);
    if (patDays !== null) {
      items.push({
        id: `pat-${drv.id}`,
        sourceId: drv.id,
        categoria: 'patente',
        titolo: `${drv.nome} ${drv.cognome}`,
        sottotitolo: `Patente ${drv.numeroPatente} (Cat. ${drv.categoriaPatente})`,
        dataScadenza: drv.scadenzaPatente,
        days: patDays,
        sogliaGiorni: rules.patente,
        stato: evaluateTrafficLight(patDays, rules.patente),
        targetSection: 'autisti',
      });
    }
    if (drv.scadenzaCqc) {
      const cqcDays = daysUntil(drv.scadenzaCqc);
      if (cqcDays !== null) {
        items.push({
          id: `cqc-${drv.id}`,
          sourceId: drv.id,
          categoria: 'cqc',
          titolo: `${drv.nome} ${drv.cognome}`,
          sottotitolo: `Carta Qualificazione Conducente · ${drv.reparto}`,
          dataScadenza: drv.scadenzaCqc,
          days: cqcDays,
          sogliaGiorni: rules.cqc,
          stato: evaluateTrafficLight(cqcDays, rules.cqc),
          targetSection: 'autisti',
        });
      }
    }
  }

  return items.sort((a, b) => a.days - b.days);
}

// --- Fuel log consumption & anomaly analysis ---

export interface FuelThresholds {
  anomalyPct: number; // es. 25 => +25% rispetto alla media del mezzo
  maxAmountEuro: number; // es. 150 € per singolo rifornimento carta
  maxPricePerLiter: number; // es. 2.20 €/L
}

export const DEFAULT_FUEL_THRESHOLDS: FuelThresholds = {
  anomalyPct: 25,
  maxAmountEuro: 150,
  maxPricePerLiter: 2.2,
};

const FUEL_THRESHOLDS_KEY = 'flitco_fuel_thresholds_v1';

export function loadFuelThresholds(): FuelThresholds {
  try {
    const raw = window.localStorage.getItem(FUEL_THRESHOLDS_KEY);
    if (!raw) return { ...DEFAULT_FUEL_THRESHOLDS };
    const parsed = JSON.parse(raw) as Partial<FuelThresholds>;
    const pos = (v: unknown, fb: number) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : fb;
    };
    return {
      anomalyPct: Math.min(200, pos(parsed.anomalyPct, DEFAULT_FUEL_THRESHOLDS.anomalyPct)),
      maxAmountEuro: pos(parsed.maxAmountEuro, DEFAULT_FUEL_THRESHOLDS.maxAmountEuro),
      maxPricePerLiter: pos(parsed.maxPricePerLiter, DEFAULT_FUEL_THRESHOLDS.maxPricePerLiter),
    };
  } catch {
    return { ...DEFAULT_FUEL_THRESHOLDS };
  }
}

export function saveFuelThresholds(t: FuelThresholds): void {
  try {
    window.localStorage.setItem(FUEL_THRESHOLDS_KEY, JSON.stringify(t));
  } catch {
    // ignore storage errors
  }
}

export interface FuelLogComputed {
  record: FuelLogRecord;
  deltaKm: number | null;
  lPer100Km: number | null;
  kmPerL: number | null;
  vehicleAvgLPer100: number | null;
  deviationPct: number | null;
  isConsumptionAnomaly: boolean;
  isAmountOutOfRange: boolean;
  isPriceOutOfRange: boolean;
  hasAnyFlag: boolean;
}

export function analyzeFuelLogs(
  logs: FuelLogRecord[],
  thresholds: FuelThresholds,
): {
  entries: FuelLogComputed[];
  vehicleAvgMap: Map<string, number>;
} {
  const byVehicle = new Map<string, FuelLogRecord[]>();
  for (const log of logs) {
    const arr = byVehicle.get(log.vehicleId) || [];
    arr.push(log);
    byVehicle.set(log.vehicleId, arr);
  }

  const consumptionById = new Map<
    string,
    { deltaKm: number; lPer100Km: number; kmPerL: number }
  >();
  const vehicleAvgMap = new Map<string, number>();

  for (const [vehicleId, vLogs] of byVehicle.entries()) {
    const fullSorted = vLogs
      .filter((l) => l.pienoCompleto)
      .sort((a, b) => (a.km !== b.km ? a.km - b.km : a.data.localeCompare(b.data)));

    const l100Values: number[] = [];
    for (let i = 1; i < fullSorted.length; i += 1) {
      const prev = fullSorted[i - 1];
      const curr = fullSorted[i];
      const deltaKm = curr.km - prev.km;
      if (deltaKm > 0 && curr.litri > 0) {
        const lPer100Km = (curr.litri / deltaKm) * 100;
        const kmPerL = deltaKm / curr.litri;
        if (lPer100Km > 0 && lPer100Km < 80) {
          consumptionById.set(curr.id, { deltaKm, lPer100Km, kmPerL });
          l100Values.push(lPer100Km);
        }
      }
    }

    if (l100Values.length > 0) {
      const avg = l100Values.reduce((acc, v) => acc + v, 0) / l100Values.length;
      vehicleAvgMap.set(vehicleId, avg);
    }
  }

  const entries: FuelLogComputed[] = logs
    .map((record) => {
      const c = consumptionById.get(record.id) || null;
      const vehicleAvg = vehicleAvgMap.get(record.vehicleId) ?? null;
      const deviationPct =
        c && vehicleAvg && vehicleAvg > 0
          ? ((c.lPer100Km - vehicleAvg) / vehicleAvg) * 100
          : null;
      const isConsumptionAnomaly =
        deviationPct !== null && deviationPct >= thresholds.anomalyPct;
      const isAmountOutOfRange = record.importoTotale > thresholds.maxAmountEuro;
      const isPriceOutOfRange = record.prezzoAlLitro > thresholds.maxPricePerLiter;

      return {
        record,
        deltaKm: c?.deltaKm ?? null,
        lPer100Km: c?.lPer100Km ?? null,
        kmPerL: c?.kmPerL ?? null,
        vehicleAvgLPer100: vehicleAvg,
        deviationPct,
        isConsumptionAnomaly,
        isAmountOutOfRange,
        isPriceOutOfRange,
        hasAnyFlag: isConsumptionAnomaly || isAmountOutOfRange || isPriceOutOfRange,
      };
    })
    .sort((a, b) =>
      b.record.data !== a.record.data
        ? b.record.data.localeCompare(a.record.data)
        : b.record.km - a.record.km,
    );

  return { entries, vehicleAvgMap };
}
