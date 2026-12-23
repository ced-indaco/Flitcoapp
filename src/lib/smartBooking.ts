import {
  Booking,
  BookingPolicy,
  FuelType,
  OperatingSite,
  Vehicle,
  VehicleCategory,
} from '../types/fleet';

export interface TimeSlot {
  start: string; // YYYY-MM-DDTHH:mm
  end: string;   // YYYY-MM-DDTHH:mm
}

export type RecurrenceFrequency = 'nessuna' | 'giornaliera' | 'settimanale' | 'bisettimanale';

export const DEFAULT_BOOKING_POLICY: BookingPolicy = {
  id: 'default',
  mode: 'auto',
  maxAutoDurationHours: 48,
  requireApprovalForCategories: [],
  requireApprovalOnConflict: true,
};

export const ACTIVE_BOOKING_STATUSES = new Set<string>([
  'prenotata',
  'in_corso',
  'in_attesa_approvazione',
  'in_revisione',
]);

export function parseLocalDateTime(value: string): Date | null {
  if (!value) return null;
  const normalized = value.length === 10 ? `${value}T00:00` : value.slice(0, 16);
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toLocalDateTimeString(d: Date): string {
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function toDateKey(value: string): string {
  return value.slice(0, 10);
}

export function slotsOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const s1 = parseLocalDateTime(aStart)?.getTime();
  const e1 = parseLocalDateTime(aEnd)?.getTime();
  const s2 = parseLocalDateTime(bStart)?.getTime();
  const e2 = parseLocalDateTime(bEnd)?.getTime();
  if (s1 === undefined || e1 === undefined || s2 === undefined || e2 === undefined) return false;
  return s1 < e2 && s2 < e1;
}

export function durationHours(start: string, end: string): number {
  const s = parseLocalDateTime(start)?.getTime();
  const e = parseLocalDateTime(end)?.getTime();
  if (s === undefined || e === undefined || e <= s) return 0;
  return (e - s) / (1000 * 60 * 60);
}

/**
 * Restituisce tutti i giorni YYYY-MM-DD toccati da uno slot [start, end)
 * limitati a maxDays per rispettare le soglie di transazione Firestore.
 */
export function enumerateSlotDays(start: string, end: string, maxDays = 14): string[] {
  const s = parseLocalDateTime(start);
  const e = parseLocalDateTime(end);
  if (!s || !e || e <= s) return [toDateKey(start)];
  const cursor = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  const endDay = new Date(e.getFullYear(), e.getMonth(), e.getDate());
  const days: string[] = [];
  while (cursor <= endDay && days.length < maxDays) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    days.push(`${y}-${m}-${d}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  // Evita di bloccare inutilmente la mezzanotte esatta del giorno finale se ore=00:00
  if (days.length > 1 && e.getHours() === 0 && e.getMinutes() === 0) {
    days.pop();
  }
  return days;
}

export function generateRecurringSlots(
  start: string,
  end: string,
  frequency: RecurrenceFrequency,
  occurrences: number,
): TimeSlot[] {
  if (frequency === 'nessuna' || occurrences <= 1) {
    return [{ start, end }];
  }
  const s = parseLocalDateTime(start);
  const e = parseLocalDateTime(end);
  if (!s || !e || e <= s) return [{ start, end }];
  const stepDays = frequency === 'giornaliera' ? 1 : frequency === 'settimanale' ? 7 : 14;
  const count = Math.min(12, Math.max(1, Math.round(occurrences)));
  const slots: TimeSlot[] = [];
  for (let i = 0; i < count; i += 1) {
    const ns = new Date(s.getTime());
    const ne = new Date(e.getTime());
    ns.setDate(ns.getDate() + i * stepDays);
    ne.setDate(ne.getDate() + i * stepDays);
    slots.push({
      start: toLocalDateTimeString(ns),
      end: toLocalDateTimeString(ne),
    });
  }
  return slots;
}

export function isVehicleBookableBase(v: Vehicle): { ok: boolean; reason?: string } {
  if (v.stato === 'dismesso') return { ok: false, reason: 'Veicolo dismesso' };
  if (v.safetyLock?.active) {
    return {
      ok: false,
      reason: `Blocco sicurezza: ${v.safetyLock.reason || 'verifica tecnica obbligatoria'}`,
    };
  }
  if (v.stato === 'manutenzione') return { ok: false, reason: 'In officina / manutenzione' };
  return { ok: true };
}

export function findVehicleConflicts(
  vehicleId: string,
  start: string,
  end: string,
  bookings: Booking[],
  excludeBookingId?: string,
): Booking[] {
  return bookings.filter((b) => {
    if (b.id === excludeBookingId) return false;
    if (b.vehicleId !== vehicleId) return false;
    if (!ACTIVE_BOOKING_STATUSES.has(b.stato)) return false;
    return slotsOverlap(start, end, b.dataInizio, b.dataFine);
  });
}

export function isVehicleAvailableForSlot(
  v: Vehicle,
  start: string,
  end: string,
  bookings: Booking[],
  excludeBookingId?: string,
): { available: boolean; reason?: string; conflicts: Booking[] } {
  const base = isVehicleBookableBase(v);
  if (!base.ok) return { available: false, reason: base.reason, conflicts: [] };
  const conflicts = findVehicleConflicts(v.id, start, end, bookings, excludeBookingId);
  if (conflicts.length > 0) {
    return {
      available: false,
      reason: `Già prenotato nello slot (${conflicts.length})`,
      conflicts,
    };
  }
  return { available: true, conflicts: [] };
}

export function shouldRequireApproval(
  vehicle: Vehicle,
  start: string,
  end: string,
  policy: BookingPolicy,
  isManagerOrAdmin: boolean,
): { requiresApproval: boolean; reason?: string } {
  if (isManagerOrAdmin) return { requiresApproval: false };
  if (policy.mode === 'manual') {
    return { requiresApproval: true, reason: 'Workflow aziendale con approvazione manuale' };
  }
  const hrs = durationHours(start, end);
  if (policy.maxAutoDurationHours > 0 && hrs > policy.maxAutoDurationHours) {
    return {
      requiresApproval: true,
      reason: `Durata ${Math.round(hrs)}h superiore al limite automatico (${policy.maxAutoDurationHours}h)`,
    };
  }
  if (policy.requireApprovalForCategories.includes(vehicle.categoria)) {
    return {
      requiresApproval: true,
      reason: `Categoria ${vehicle.categoria} soggetta ad approvazione responsabile`,
    };
  }
  return { requiresApproval: false };
}

export interface SmartMatchCriteria {
  start: string;
  end: string;
  passengers: number;
  cargoNeed: 'nessuno' | 'bagagli' | 'attrezzature' | 'carico_ingombrante';
  usageType: 'urbano' | 'extraurbano' | 'lunga_distanza' | 'trasporto_merci';
  preferredSiteId?: string;
  preferredCategory?: VehicleCategory | 'tutte';
  preferredFuel?: FuelType | 'tutte';
}

export interface SmartMatchResult {
  vehicle: Vehicle;
  score: number;
  available: boolean;
  unavailableReason?: string;
  reasons: string[];
  siteLabel: string;
}

export function rankVehiclesForSmartMatch(
  vehicles: Vehicle[],
  bookings: Booking[],
  sites: OperatingSite[],
  criteria: SmartMatchCriteria,
): SmartMatchResult[] {
  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const selectedSite = criteria.preferredSiteId ? siteMap.get(criteria.preferredSiteId) : undefined;

  return vehicles
    .filter((v) => v.stato !== 'dismesso')
    .map((v) => {
      const avail = isVehicleAvailableForSlot(v, criteria.start, criteria.end, bookings);
      let score = avail.available ? 50 : 0;
      const reasons: string[] = [];

      const siteMatch =
        !criteria.preferredSiteId ||
        v.sedeId === criteria.preferredSiteId ||
        (selectedSite && v.sede.trim().toLowerCase() === selectedSite.nome.trim().toLowerCase());
      if (criteria.preferredSiteId) {
        if (siteMatch) {
          score += 22;
          reasons.push(`Sede corrispondente (${v.sede})`);
        } else {
          score -= 12;
        }
      }

      if (v.posti >= criteria.passengers) {
        score += 18;
        reasons.push(`${v.posti} posti idonei (${criteria.passengers} richiesti)`);
      } else {
        score -= 40;
        reasons.push(`Solo ${v.posti} posti (richiesti ${criteria.passengers})`);
      }

      const isVan = v.categoria === 'Furgone';
      const isCommercial = v.categoria === 'Furgone' || v.categoria === 'Van' || v.categoria === 'Furgoncino';
      const isCompact = v.categoria === 'Auto' || v.categoria === 'Furgoncino';
      if (criteria.cargoNeed === 'carico_ingombrante' || criteria.usageType === 'trasporto_merci') {
        if (isVan) {
          score += 25;
          reasons.push('Vano carico ideale per merci/ingombri');
        } else if (v.categoria === 'Van' || v.categoria === 'Furgoncino') {
          score += 14;
          reasons.push(`Categoria ${v.categoria} adatta al carico`);
        } else {
          score -= 30;
        }
      } else if (criteria.cargoNeed === 'attrezzature') {
        if (isCommercial) {
          score += 20;
          reasons.push('Spazio carico adatto ad attrezzature');
        } else {
          score -= 10;
        }
      } else if (criteria.cargoNeed === 'bagagli') {
        if (v.categoria === 'Van' || v.categoria === 'Furgoncino' || v.categoria === 'Furgone') {
          score += 10;
          reasons.push('Bagagliaio / vano capiente');
        } else {
          score += 6;
        }
      } else if (v.categoria === 'Auto') {
        score += 10;
        reasons.push('Agile per spostamenti senza carico');
      }

      if (criteria.usageType === 'urbano') {
        if (v.alimentazione === 'Elettrica' || v.alimentazione === 'Ibrida' || v.alimentazione === 'Plug-in Hybrid') {
          score += 15;
          reasons.push(`${v.alimentazione}: ideale in città/ZTL`);
        }
        if (isCompact) {
          score += 8;
        }
      } else if (criteria.usageType === 'lunga_distanza') {
        if (v.alimentazione === 'Diesel' || v.alimentazione === 'Ibrida' || v.alimentazione === 'Plug-in Hybrid') {
          score += 12;
          reasons.push(`${v.alimentazione}: autonomia adatta a lunghe tratte`);
        }
        if (v.categoria === 'Auto' || v.categoria === 'Van') {
          score += 6;
        }
      }

      if (criteria.preferredCategory && criteria.preferredCategory !== 'tutte') {
        if (v.categoria === criteria.preferredCategory) {
          score += 15;
          reasons.push(`Categoria ${v.categoria}`);
        } else {
          score -= 15;
        }
      }

      if (criteria.preferredFuel && criteria.preferredFuel !== 'tutte') {
        if (v.alimentazione === criteria.preferredFuel) {
          score += 10;
          reasons.push(`Alimentazione ${v.alimentazione}`);
        } else {
          score -= 10;
        }
      }

      if (v.costoKmAci > 0 && v.costoKmAci < 0.55) {
        score += 5;
        reasons.push('Costo ACI contenuto');
      }

      const siteObj = v.sedeId ? siteMap.get(v.sedeId) : undefined;
      return {
        vehicle: v,
        score: Math.max(0, Math.min(100, Math.round(score))),
        available: avail.available,
        unavailableReason: avail.reason,
        reasons: reasons.slice(0, 3),
        siteLabel: siteObj ? `${siteObj.nome} (${siteObj.paese})` : v.sede,
      };
    })
    .sort((a, b) => {
      if (a.available !== b.available) return a.available ? -1 : 1;
      return b.score - a.score;
    });
}
