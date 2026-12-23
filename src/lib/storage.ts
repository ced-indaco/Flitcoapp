import { createSeedData } from '../data/seed';
import { FleetData } from '../types/fleet';

const STORAGE_KEY = 'indaco_flotta_data_v1';

export function loadFleetData(): FleetData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedData();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<FleetData>;
    const seed = createSeedData();
    return {
      vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : seed.vehicles,
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : seed.drivers,
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : seed.bookings,
      maintenance: Array.isArray(parsed.maintenance) ? parsed.maintenance : seed.maintenance,
      inspections: Array.isArray(parsed.inspections) ? parsed.inspections : seed.inspections,
      insurances: Array.isArray(parsed.insurances) ? parsed.insurances : seed.insurances,
      incidents: Array.isArray(parsed.incidents) ? parsed.incidents : seed.incidents,
      roadTaxes: Array.isArray(parsed.roadTaxes) ? parsed.roadTaxes : seed.roadTaxes,
      fuelLogs: Array.isArray(parsed.fuelLogs) ? parsed.fuelLogs : seed.fuelLogs,
      operatingSites: Array.isArray(parsed.operatingSites) ? parsed.operatingSites : seed.operatingSites,
      ocrDocuments: Array.isArray(parsed.ocrDocuments) ? parsed.ocrDocuments : seed.ocrDocuments,
    };
  } catch {
    return createSeedData();
  }
}

export function saveFleetData(data: FleetData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully; photo binaries live in IndexedDB
  }
}

export function resetFleetData(): FleetData {
  const seed = createSeedData();
  saveFleetData(seed);
  return seed;
}

export function exportFleetJson(data: FleetData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `flitco-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
