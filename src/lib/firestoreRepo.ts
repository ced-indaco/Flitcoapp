import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccessRole,
  AciCostInfo,
  AppUser,
  Booking,
  BookingNotification,
  BookingPolicy,
  BookingWaitlistEntry,
  ChecklistItem,
  Driver,
  FineRecord,
  FleetData,
  FuelLevel,
  FuelLogRecord,
  HandoverRecord,
  IncidentRecord,
  IncidentReportRecord,
  InspectionRecord,
  InsuranceRecord,
  MaintenanceRecord,
  MediaRef,
  MileageRateHistoryEntry,
  OcrDocumentRecord,
  OperatingSite,
  RoadTaxRecord,
  SafetyLock,
  Vehicle,
} from '../types/fleet';
import { ADMIN_EMAIL, OperationType, db, handleFirestoreError, isAdminEmail } from './firebase';

function clip(value: string | undefined, maxLen: number): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function sanitizeImageUrl(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 500 && /^(https?:\/\/|\/)/.test(trimmed)) {
    return trimmed;
  }
  if (
    trimmed.length <= 90000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  throw new Error('Formato immagine non valido o file troppo grande (max ~60 KB).');
}

function cleanObject<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, 160);
}

function sanitizeAciInfo(info?: AciCostInfo): Record<string, unknown> | undefined {
  if (!info) return undefined;
  return cleanObject({
    costoPerKm: Number(info.costoPerKm) || 0,
    quotaFissaPerKm: typeof info.quotaFissaPerKm === 'number' ? info.quotaFissaPerKm : undefined,
    quotaVariabilePerKm:
      typeof info.quotaVariabilePerKm === 'number' ? info.quotaVariabilePerKm : undefined,
    voceAci: clip(info.voceAci, 240) || 'Voce ACI',
    annoTabella: Math.round(Number(info.annoTabella) || new Date().getFullYear()),
    fasciaKm: Math.round(Number(info.fasciaKm) || 15000),
    fonteTitolo: clip(info.fonteTitolo, 200) || 'Tabelle ACI',
    fonteUrl: clip(info.fonteUrl, 500),
    sources: Array.isArray(info.sources) ? info.sources.slice(0, 10) : undefined,
    nota: (info.nota || '').trim().slice(0, 1000),
    aggiornatoIl: clip(info.aggiornatoIl, 64) || new Date().toISOString(),
    fonte: info.fonte,
    dataRilevazione: clip(info.dataRilevazione, 32),
  });
}

function sanitizeMileageRateHistory(
  history?: MileageRateHistoryEntry[],
): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(history)) return undefined;
  return history.slice(0, 25).map((entry) =>
    cleanObject({
      id: sanitizeId(entry.id || `rate-${entry.anno}`),
      anno: Math.round(Math.min(2100, Math.max(2000, Number(entry.anno) || new Date().getFullYear()))),
      costoPerKm: Math.round(Math.max(0, Math.min(50, Number(entry.costoPerKm) || 0)) * 10000) / 10000,
      fonte: entry.fonte,
      dataRilevazione: clip(entry.dataRilevazione, 32) || new Date().toISOString().slice(0, 10),
      fasciaKm:
        entry.fasciaKm !== undefined && Number.isFinite(entry.fasciaKm)
          ? Math.round(Math.max(1000, Math.min(200000, entry.fasciaKm)))
          : undefined,
      quotaFissaPerKm:
        typeof entry.quotaFissaPerKm === 'number' && Number.isFinite(entry.quotaFissaPerKm)
          ? Math.round(Math.max(0, Math.min(50, entry.quotaFissaPerKm)) * 10000) / 10000
          : undefined,
      quotaVariabilePerKm:
        typeof entry.quotaVariabilePerKm === 'number' && Number.isFinite(entry.quotaVariabilePerKm)
          ? Math.round(Math.max(0, Math.min(50, entry.quotaVariabilePerKm)) * 10000) / 10000
          : undefined,
      voce: clip(entry.voce, 240),
      note: clip(entry.note, 500),
      aggiornatoIl: clip(entry.aggiornatoIl, 64) || new Date().toISOString(),
      aggiornatoDa: clip(entry.aggiornatoDa?.toLowerCase(), 160),
    }),
  );
}

function serializeVehicle(v: Vehicle, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    id: sanitizeId(v.id),
    targa: clip(v.targa.toUpperCase(), 20) || 'ND',
    marca: clip(v.marca, 60) || 'Marca',
    modello: clip(v.modello, 80) || 'Modello',
    allestimento: clip(v.allestimento, 120),
    anno: Math.round(Math.min(2100, Math.max(1980, Number(v.anno) || 2024))),
    dataImmatricolazione: clip(v.dataImmatricolazione, 32),
    numeroTelaio: clip(v.numeroTelaio, 120),
    motorizzazione: clip(v.motorizzazione, 120),
    potenzaKw:
      v.potenzaKw !== undefined && Number.isFinite(v.potenzaKw)
        ? Math.round(Math.max(0, Math.min(2000, v.potenzaKw)))
        : undefined,
    pneumaticiOmologati: clip(v.pneumaticiOmologati, 240),
    scadenzaLocazione: clip(v.scadenzaLocazione, 32),
    schedaPdfUrl: clip(v.schedaPdfUrl, 500),
    alimentazione: v.alimentazione,
    categoria: v.categoria,
    cilindrata:
      v.cilindrata !== undefined && Number.isFinite(v.cilindrata)
        ? Math.round(Math.max(0, Math.min(10000, v.cilindrata)))
        : undefined,
    potenzaCv:
      v.potenzaCv !== undefined && Number.isFinite(v.potenzaCv)
        ? Math.round(Math.max(0, Math.min(2000, v.potenzaCv)))
        : undefined,
    posti: Math.round(Math.min(9, Math.max(1, Number(v.posti) || 5))),
    kmAttuali: Math.round(Math.max(0, Math.min(2000000, Number(v.kmAttuali) || 0))),
    costoKmAci: Math.max(0, Math.min(50, Number(v.costoKmAci) || 0)),
    aciInfo: sanitizeAciInfo(v.aciInfo),
    costoKmHistory: sanitizeMileageRateHistory(v.costoKmHistory),
    stato: v.stato,
    sede: clip(v.sede, 100) || 'Sede principale',
    sedeId: v.sedeId ? sanitizeId(v.sedeId) : undefined,
    immagineUrl: sanitizeImageUrl(v.immagineUrl),
    note: clip(v.note, 1000),
    dismissioneData: clip(v.dismissioneData, 32),
    dismissioneMotivo: clip(v.dismissioneMotivo, 400),
    safetyLock: sanitizeSafetyLock(v.safetyLock),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function sanitizeSafetyLock(lock?: SafetyLock): Record<string, unknown> | undefined {
  if (!lock) return undefined;
  return cleanObject({
    active: Boolean(lock.active),
    reason: clip(lock.reason, 300) || 'Blocco sicurezza',
    incidentReportId: lock.incidentReportId ? sanitizeId(lock.incidentReportId) : undefined,
    lockedAt: clip(lock.lockedAt, 64) || new Date().toISOString(),
    lockedBy: clip(lock.lockedBy, 160) || 'system',
    unlockedAt: clip(lock.unlockedAt, 64),
    unlockedBy: clip(lock.unlockedBy, 160),
    unlockReason: clip(lock.unlockReason, 300),
  });
}

function sanitizeChecklist(items?: ChecklistItem[]): ChecklistItem[] | undefined {
  if (!Array.isArray(items)) return undefined;
  return items.slice(0, 10).map((it) => ({
    label: clip(it.label, 120) || 'Controllo',
    esito: it.esito === 'ok' || it.esito === 'ko' ? it.esito : 'nd',
  }));
}

function serializeDriver(d: Driver, ownerId: string, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    ownerId: sanitizeId(ownerId),
    nome: clip(d.nome, 80) || 'Nome',
    cognome: clip(d.cognome, 80) || 'Cognome',
    numeroPatente: clip(d.numeroPatente.toUpperCase(), 40) || 'ND',
    categoriaPatente: clip(d.categoriaPatente, 20) || 'B',
    scadenzaPatente: clip(d.scadenzaPatente, 32),
    scadenzaCqc: clip(d.scadenzaCqc, 32),
    cellulare: clip(d.cellulare, 40) || '-',
    email: clip(d.email.toLowerCase(), 160) || '-',
    reparto: clip(d.reparto, 80) || 'Aziendale',
    note: clip(d.note, 600),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeBooking(b: Booking, ownerId: string, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    ownerId: sanitizeId(ownerId),
    vehicleId: sanitizeId(b.vehicleId),
    driverId: sanitizeId(b.driverId),
    dataInizio: clip(b.dataInizio, 32) || new Date().toISOString().slice(0, 16),
    dataFine: clip(b.dataFine, 32) || new Date().toISOString().slice(0, 16),
    destinazione: clip(b.destinazione, 200) || 'Destinazione',
    motivo: clip(b.motivo, 400) || 'Trasferta aziendale',
    stato: b.stato,
    dataRitiroEffettiva: clip(b.dataRitiroEffettiva, 32),
    kmRitiro: b.kmRitiro !== undefined ? Math.round(Math.max(0, b.kmRitiro)) : undefined,
    carburanteRitiro: b.carburanteRitiro,
    noteRitiro: clip(b.noteRitiro, 1000),
    checklistRitiro: sanitizeChecklist(b.checklistRitiro),
    fotoRitiroIds: (b.fotoRitiroIds || []).slice(0, 12).map(sanitizeId),
    dataConsegnaEffettiva: clip(b.dataConsegnaEffettiva, 32),
    kmConsegna: b.kmConsegna !== undefined ? Math.round(Math.max(0, b.kmConsegna)) : undefined,
    carburanteConsegna: b.carburanteConsegna,
    noteConsegna: clip(b.noteConsegna, 1000),
    checklistConsegna: sanitizeChecklist(b.checklistConsegna),
    fotoConsegnaIds: (b.fotoConsegnaIds || []).slice(0, 12).map(sanitizeId),
    segnalazioneTesto: clip(b.segnalazioneTesto, 1000),
    ricorrenzaId: b.ricorrenzaId ? sanitizeId(b.ricorrenzaId) : undefined,
    creataDaEmail: clip(b.creataDaEmail?.toLowerCase(), 160),
    perContoDi: clip(b.perContoDi, 160),
    approvatoDa: clip(b.approvatoDa?.toLowerCase(), 160),
    approvatoIl: clip(b.approvatoIl, 64),
    motivoApprovazione: clip(b.motivoApprovazione, 300),
    conflittoSicurezza: b.conflittoSicurezza,
    motivoConflitto: clip(b.motivoConflitto, 300),
    passeggeri:
      typeof b.passeggeri === 'number' && Number.isFinite(b.passeggeri)
        ? Math.round(Math.max(1, Math.min(9, b.passeggeri)))
        : undefined,
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeMaintenance(m: MaintenanceRecord, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    vehicleId: sanitizeId(m.vehicleId),
    data: clip(m.data, 32) || new Date().toISOString().slice(0, 10),
    km: Math.round(Math.max(0, Math.min(2000000, Number(m.km) || 0))),
    prossimoKm:
      m.prossimoKm !== undefined
        ? Math.round(Math.max(0, Math.min(2000000, m.prossimoKm)))
        : undefined,
    prossimaData: clip(m.prossimaData, 32),
    officina: clip(m.officina, 160) || 'Officina autorizzata',
    descrizione: clip(m.descrizione, 500) || 'Tagliando',
    costo: Math.max(0, Math.min(200000, Number(m.costo) || 0)),
    stato: m.stato,
    tipoIntervento: m.tipoIntervento || 'ordinaria',
    giorniFermo:
      m.giorniFermo !== undefined && Number.isFinite(m.giorniFermo)
        ? Math.round(Math.max(0, Math.min(365, m.giorniFermo)))
        : undefined,
    dataInizioFermo: clip(m.dataInizioFermo, 32),
    dataFineFermo: clip(m.dataFineFermo, 32),
    centroCosto: clip(m.centroCosto, 80),
    fatturaRef: clip(m.fatturaRef, 100),
    note: clip(m.note, 600),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeRoadTax(r: RoadTaxRecord, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    vehicleId: sanitizeId(r.vehicleId),
    annoRiferimento: Math.round(Math.min(2100, Math.max(2000, Number(r.annoRiferimento) || new Date().getFullYear()))),
    dataScadenza: clip(r.dataScadenza, 32) || new Date().toISOString().slice(0, 10),
    dataPagamento: clip(r.dataPagamento, 32),
    importo: Math.max(0, Math.min(20000, Number(r.importo) || 0)),
    regione: clip(r.regione, 80),
    stato: r.stato,
    note: clip(r.note, 600),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeFuelLog(r: FuelLogRecord, ownerId: string, isCreate: boolean): Record<string, unknown> {
  const litri = Math.max(0.01, Math.min(1000, Number(r.litri) || 1));
  const importoTotale = Math.max(0, Math.min(5000, Number(r.importoTotale) || 0));
  const prezzoAlLitro =
    Number.isFinite(r.prezzoAlLitro) && r.prezzoAlLitro > 0
      ? Math.min(20, Number(r.prezzoAlLitro.toFixed(3)))
      : Number(Math.min(20, importoTotale / litri).toFixed(3));
  return cleanObject({
    ownerId: sanitizeId(ownerId),
    vehicleId: sanitizeId(r.vehicleId),
    driverId: r.driverId ? sanitizeId(r.driverId) : undefined,
    data: clip(r.data, 32) || new Date().toISOString().slice(0, 10),
    km: Math.round(Math.max(0, Math.min(2000000, Number(r.km) || 0))),
    litri: Number(litri.toFixed(2)),
    importoTotale: Number(importoTotale.toFixed(2)),
    prezzoAlLitro,
    pienoCompleto: Boolean(r.pienoCompleto),
    cartaCarburante: clip(r.cartaCarburante, 60),
    stazione: clip(r.stazione, 120),
    centroCosto: clip(r.centroCosto, 80),
    note: clip(r.note, 600),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeInspection(r: InspectionRecord, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    vehicleId: sanitizeId(r.vehicleId),
    dataEsecuzione: clip(r.dataEsecuzione, 32) || new Date().toISOString().slice(0, 10),
    dataScadenza: clip(r.dataScadenza, 32) || new Date().toISOString().slice(0, 10),
    centro: clip(r.centro, 160) || 'Centro revisioni',
    esito: r.esito,
    costo: Math.max(0, Math.min(5000, Number(r.costo) || 0)),
    km: Math.round(Math.max(0, Math.min(2000000, Number(r.km) || 0))),
    note: clip(r.note, 600),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeInsurance(r: InsuranceRecord, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    vehicleId: sanitizeId(r.vehicleId),
    compagnia: clip(r.compagnia, 120) || 'Compagnia',
    numeroPolizza: clip(r.numeroPolizza.toUpperCase(), 80) || 'POL',
    tipologia: r.tipologia,
    dataInizio: clip(r.dataInizio, 32) || new Date().toISOString().slice(0, 10),
    dataScadenza: clip(r.dataScadenza, 32) || new Date().toISOString().slice(0, 10),
    premioAnnuo: Math.max(0, Math.min(100000, Number(r.premioAnnuo) || 0)),
    massimale: clip(r.massimale, 60) || '10.000.000 €',
    frazionamento: r.frazionamento,
    vetrofaniaFotoId: r.vetrofaniaFotoId ? sanitizeId(r.vetrofaniaFotoId) : undefined,
    note: clip(r.note, 600),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeIncident(
  r: IncidentRecord,
  ownerId: string,
  isCreate: boolean,
): Record<string, unknown> {
  return cleanObject({
    ownerId: sanitizeId(ownerId),
    vehicleId: sanitizeId(r.vehicleId),
    driverId: r.driverId ? sanitizeId(r.driverId) : undefined,
    bookingId: r.bookingId ? sanitizeId(r.bookingId) : undefined,
    data: clip(r.data, 32) || new Date().toISOString().slice(0, 10),
    tipo: r.tipo,
    categoriaProblema: r.categoriaProblema,
    gravita: r.gravita,
    luogo: clip(r.luogo, 200) || 'Non specificato',
    descrizione: clip(r.descrizione, 1500) || 'Segnalazione',
    fotoIds: (r.fotoIds || []).slice(0, 12).map(sanitizeId),
    costoRiparazione:
      r.costoRiparazione !== undefined
        ? Math.max(0, Math.min(200000, Number(r.costoRiparazione) || 0))
        : undefined,
    constatazioneAmichevole: r.constatazioneAmichevole,
    stato: r.stato,
    noteUfficio: clip(r.noteUfficio, 1000),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function serializeAppUser(user: AppUser, isCreate: boolean): Record<string, unknown> {
  const email = normalizeEmail(user.email);
  const isProtectedAdmin = isAdminEmail(email);
  const ruolo: AccessRole = isProtectedAdmin
    ? 'admin'
    : user.ruolo === 'gestione'
      ? 'gestione'
      : user.ruolo === 'prenotazioni'
        ? 'prenotazioni'
        : 'base';
  return cleanObject({
    email,
    nome:
      clip(user.nome, 120) ||
      (email === 'r.romagnoli@itco-italia.it'
        ? 'Raniero Romagnoli'
        : isProtectedAdmin
          ? 'CED'
          : email),
    reparto: clip(user.reparto, 80),
    ruolo,
    attivo: isProtectedAdmin ? true : Boolean(user.attivo),
    note: clip(user.note, 500),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

function tsToString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

/**
 * Determina il ruolo di accesso reale dell'utente autenticato:
 * - Admin: esclusivamente l'account verificato ced@indaco-servizi.eu
 * - Gestione / Prenotazioni / Base: verificati dal documento attivo in /app_users/{email}
 * - null: utente non autorizzato
 */
export async function resolveUserAccess(
  email?: string | null,
  emailVerified?: boolean,
): Promise<AccessRole | null> {
  if (!email || !emailVerified) return null;
  const normalized = normalizeEmail(email);
  if (isAdminEmail(normalized)) {
    return 'admin';
  }
  try {
    const snap = await getDoc(doc(db, 'app_users', normalized));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.attivo !== true) return null;
    if (data.ruolo === 'gestione') return 'gestione';
    if (data.ruolo === 'prenotazioni') return 'prenotazioni';
    if (data.ruolo === 'base') return 'base';
    return null;
  } catch {
    return null;
  }
}

const KNOWN_ADMINS: Array<{ email: string; nome: string; reparto: string; note: string }> = [
  {
    email: ADMIN_EMAIL,
    nome: 'CED',
    reparto: 'IT / Amministrazione',
    note: 'Account amministratore di FLITCO',
  },
  {
    email: 'r.romagnoli@itco-italia.it',
    nome: 'Raniero Romagnoli',
    reparto: 'Direzione / Amministrazione',
    note: 'Account amministratore di FLITCO',
  },
];

/** Assicura in modo idempotente che gli account Admin autorizzati esistano in /app_users con ruolo admin */
export async function ensureAdminUserDocs(): Promise<void> {
  for (const admin of KNOWN_ADMINS) {
    const ref = doc(db, 'app_users', admin.email);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(
          ref,
          serializeAppUser(
            {
              id: admin.email,
              email: admin.email,
              nome: admin.nome,
              reparto: admin.reparto,
              ruolo: 'admin',
              attivo: true,
              note: admin.note,
              createdAt: new Date().toISOString(),
            },
            true,
          ),
        );
      } else {
        const raw = snap.data();
        if (raw.ruolo !== 'admin' || raw.attivo !== true) {
          await updateDoc(ref, {
            ruolo: 'admin',
            attivo: true,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `app_users/${admin.email}`);
    }
  }
}

/** Alias retrocompatibile */
export async function ensureCedAdminDoc(): Promise<void> {
  return ensureAdminUserDocs();
}

export async function listAppUsers(): Promise<AppUser[]> {
  try {
    const snap = await getDocs(query(collection(db, 'app_users'), limit(200)));
    return snap.docs.map((d) => {
      const raw = d.data();
      const email = normalizeEmail((raw.email as string) || d.id);
      const isProtectedAdmin = isAdminEmail(email);
      const ruolo: AccessRole = isProtectedAdmin
        ? 'admin'
        : raw.ruolo === 'gestione'
          ? 'gestione'
          : raw.ruolo === 'prenotazioni'
            ? 'prenotazioni'
            : 'base';
      return {
        id: email,
        email,
        nome: (raw.nome as string) || email,
        reparto: (raw.reparto as string) || undefined,
        ruolo,
        attivo: isProtectedAdmin ? true : raw.attivo === true,
        note: (raw.note as string) || undefined,
        createdAt: tsToString(raw.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'app_users');
  }
}

export async function upsertAppUserDoc(user: AppUser, isCreate: boolean): Promise<void> {
  const email = normalizeEmail(user.email);
  const path = `app_users/${email}`;
  try {
    const ref = doc(db, 'app_users', email);
    if (isCreate) {
      await setDoc(ref, serializeAppUser(user, true));
    } else {
      await updateDoc(ref, serializeAppUser(user, false));
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteAppUserDoc(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (isAdminEmail(normalized)) {
    throw new Error('Gli account Admin protetti non possono essere eliminati.');
  }
  try {
    await deleteDoc(doc(db, 'app_users', normalized));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `app_users/${normalized}`);
  }
}

/**
 * Carica tutte le sezioni della flotta per gli utenti autorizzati (Base, Gestione, Admin).
 * Le regole Firestore garantiscono sola lettura a Base e modifica completa a Gestione/Admin.
 */
export async function loadAllFleetData(): Promise<FleetData> {
  try {
    const [
      vehSnap,
      drvSnap,
      bkgSnap,
      mntSnap,
      revSnap,
      insSnap,
      incSnap,
      taxSnap,
      fuelSnap,
      siteSnap,
      ocrSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'vehicles'), limit(200))),
      getDocs(query(collection(db, 'drivers'), limit(300))),
      getDocs(query(collection(db, 'bookings'), limit(400))),
      getDocs(query(collection(db, 'maintenance'), limit(300))),
      getDocs(query(collection(db, 'inspections'), limit(200))),
      getDocs(query(collection(db, 'insurances'), limit(200))),
      getDocs(query(collection(db, 'incidents'), limit(300))),
      getDocs(query(collection(db, 'road_taxes'), limit(200))),
      getDocs(query(collection(db, 'fuel_logs'), limit(400))),
      getDocs(query(collection(db, 'operating_sites'), limit(100))),
      getDocs(query(collection(db, 'ocr_documents'), limit(300))),
    ]);

    return {
      vehicles: vehSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<Vehicle, 'id' | 'createdAt'>),
          id: d.id,
          createdAt: tsToString(raw.createdAt),
        };
      }),
      drivers: drvSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<Driver, 'id' | 'createdAt'>),
          id: d.id,
          scadenzaPatente: (raw.scadenzaPatente as string) || '',
          createdAt: tsToString(raw.createdAt),
        };
      }),
      bookings: bkgSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<Booking, 'id' | 'createdAt'>),
          id: d.id,
          fotoRitiroIds: Array.isArray(raw.fotoRitiroIds) ? raw.fotoRitiroIds : [],
          fotoConsegnaIds: Array.isArray(raw.fotoConsegnaIds) ? raw.fotoConsegnaIds : [],
          createdAt: tsToString(raw.createdAt),
        };
      }),
      maintenance: mntSnap.docs.map((d) => ({
        ...(d.data() as Omit<MaintenanceRecord, 'id'>),
        id: d.id,
      })),
      inspections: revSnap.docs.map((d) => ({
        ...(d.data() as Omit<InspectionRecord, 'id'>),
        id: d.id,
      })),
      insurances: insSnap.docs.map((d) => ({
        ...(d.data() as Omit<InsuranceRecord, 'id'>),
        id: d.id,
      })),
      incidents: incSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<IncidentRecord, 'id'>),
          id: d.id,
          fotoIds: Array.isArray(raw.fotoIds) ? raw.fotoIds : [],
        };
      }),
      roadTaxes: taxSnap.docs.map((d) => ({
        ...(d.data() as Omit<RoadTaxRecord, 'id'>),
        id: d.id,
      })),
      fuelLogs: fuelSnap.docs.map((d) => ({
        ...(d.data() as Omit<FuelLogRecord, 'id'>),
        id: d.id,
      })),
      operatingSites: siteSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<OperatingSite, 'id' | 'createdAt' | 'updatedAt'>),
          id: d.id,
          attiva: raw.attiva !== false,
          paese: (raw.paese as string) || 'Italia',
          createdAt: tsToString(raw.createdAt),
          updatedAt: raw.updatedAt ? tsToString(raw.updatedAt) : undefined,
        };
      }),
      ocrDocuments: ocrSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<OcrDocumentRecord, 'id' | 'createdAt' | 'updatedAt'>),
          id: d.id,
          createdAt: tsToString(raw.createdAt),
          updatedAt: raw.updatedAt ? tsToString(raw.updatedAt) : undefined,
        };
      }),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'fleet');
  }
}

/**
 * Carica esclusivamente i dati necessari alla sezione Prenotazioni
 * per rispettare i permessi minimi degli utenti con ruolo "Prenotazioni".
 */
export async function loadBookingOnlyData(): Promise<FleetData> {
  try {
    const [vehSnap, drvSnap, bkgSnap, siteSnap] = await Promise.all([
      getDocs(query(collection(db, 'vehicles'), limit(200))),
      getDocs(query(collection(db, 'drivers'), limit(300))),
      getDocs(query(collection(db, 'bookings'), limit(400))),
      getDocs(query(collection(db, 'operating_sites'), limit(100))),
    ]);

    return {
      vehicles: vehSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<Vehicle, 'id' | 'createdAt'>),
          id: d.id,
          createdAt: tsToString(raw.createdAt),
        };
      }),
      drivers: drvSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<Driver, 'id' | 'createdAt'>),
          id: d.id,
          scadenzaPatente: (raw.scadenzaPatente as string) || '',
          createdAt: tsToString(raw.createdAt),
        };
      }),
      bookings: bkgSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<Booking, 'id' | 'createdAt'>),
          id: d.id,
          fotoRitiroIds: Array.isArray(raw.fotoRitiroIds) ? raw.fotoRitiroIds : [],
          fotoConsegnaIds: Array.isArray(raw.fotoConsegnaIds) ? raw.fotoConsegnaIds : [],
          createdAt: tsToString(raw.createdAt),
        };
      }),
      maintenance: [],
      inspections: [],
      insurances: [],
      incidents: [],
      roadTaxes: [],
      fuelLogs: [],
      operatingSites: siteSnap.docs.map((d) => {
        const raw = d.data();
        return {
          ...(raw as Omit<OperatingSite, 'id' | 'createdAt' | 'updatedAt'>),
          id: d.id,
          attiva: raw.attiva !== false,
          paese: (raw.paese as string) || 'Italia',
          createdAt: tsToString(raw.createdAt),
          updatedAt: raw.updatedAt ? tsToString(raw.updatedAt) : undefined,
        };
      }),
      ocrDocuments: [],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'bookings_scope');
  }
}

/**
 * Importa in modo idempotente la flotta reale estratta dalle schede PDF ufficiali
 * (9 veicoli, 12 tagliandi, 9 revisioni) preservando createdAt se i documenti esistono già.
 */
export async function importOfficialFlitcoFleet(
  fleet: FleetData,
  existing: FleetData,
): Promise<{ vehicles: number; maintenance: number; inspections: number }> {
  try {
    const existingVeh = new Set(existing.vehicles.map((v) => sanitizeId(v.id)));
    const existingMnt = new Set(existing.maintenance.map((m) => sanitizeId(m.id)));
    const existingRev = new Set(existing.inspections.map((r) => sanitizeId(r.id)));

    const batch = writeBatch(db);

    for (const v of fleet.vehicles) {
      const id = sanitizeId(v.id);
      const isCreate = !existingVeh.has(id);
      const ref = doc(db, 'vehicles', id);
      if (isCreate) {
        batch.set(ref, serializeVehicle(v, true));
      } else {
        batch.update(ref, serializeVehicle(v, false));
      }
    }

    for (const m of fleet.maintenance) {
      const id = sanitizeId(m.id);
      const isCreate = !existingMnt.has(id);
      const ref = doc(db, 'maintenance', id);
      if (isCreate) {
        batch.set(ref, serializeMaintenance(m, true));
      } else {
        batch.update(ref, serializeMaintenance(m, false));
      }
    }

    for (const r of fleet.inspections) {
      const id = sanitizeId(r.id);
      const isCreate = !existingRev.has(id);
      const ref = doc(db, 'inspections', id);
      if (isCreate) {
        batch.set(ref, serializeInspection(r, true));
      } else {
        batch.update(ref, serializeInspection(r, false));
      }
    }

    await batch.commit();
    return {
      vehicles: fleet.vehicles.length,
      maintenance: fleet.maintenance.length,
      inspections: fleet.inspections.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'flitco_pdf_import');
  }
}

// Explicit one-time demo seed for admins (runs only when user clicks button)
export async function seedInitialFleetToFirestore(uid: string, seed: FleetData): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const v of seed.vehicles) {
      batch.set(doc(db, 'vehicles', sanitizeId(v.id)), serializeVehicle(v, true));
    }
    for (const d of seed.drivers) {
      batch.set(doc(db, 'drivers', sanitizeId(d.id)), serializeDriver(d, uid, true));
    }
    for (const b of seed.bookings) {
      batch.set(doc(db, 'bookings', sanitizeId(b.id)), serializeBooking(b, uid, true));
    }
    for (const m of seed.maintenance) {
      batch.set(doc(db, 'maintenance', sanitizeId(m.id)), serializeMaintenance(m, true));
    }
    for (const r of seed.inspections) {
      batch.set(doc(db, 'inspections', sanitizeId(r.id)), serializeInspection(r, true));
    }
    for (const i of seed.insurances) {
      batch.set(doc(db, 'insurances', sanitizeId(i.id)), serializeInsurance(i, true));
    }
    for (const inc of seed.incidents) {
      batch.set(doc(db, 'incidents', sanitizeId(inc.id)), serializeIncident(inc, uid, true));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed');
  }
}

// Vehicles
export async function upsertVehicleDoc(v: Vehicle, isCreate: boolean): Promise<void> {
  const path = `vehicles/${sanitizeId(v.id)}`;
  try {
    if (isCreate) {
      await setDoc(doc(db, 'vehicles', sanitizeId(v.id)), serializeVehicle(v, true));
    } else {
      await updateDoc(doc(db, 'vehicles', sanitizeId(v.id)), serializeVehicle(v, false));
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateVehicleAciDoc(
  vehicleId: string,
  costoKmAci: number,
  aciInfo?: AciCostInfo,
  costoKmHistory?: MileageRateHistoryEntry[],
): Promise<void> {
  const id = sanitizeId(vehicleId);
  try {
    await updateDoc(
      doc(db, 'vehicles', id),
      cleanObject({
        costoKmAci: Math.max(0, Math.min(50, Number(costoKmAci) || 0)),
        aciInfo: sanitizeAciInfo(aciInfo),
        costoKmHistory: sanitizeMileageRateHistory(costoKmHistory),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${id}`);
  }
}

export async function batchUpdateVehicleRatesDoc(
  updates: Array<{
    vehicleId: string;
    costoKmAci: number;
    aciInfo?: AciCostInfo;
    costoKmHistory?: MileageRateHistoryEntry[];
  }>,
): Promise<void> {
  try {
    for (let i = 0; i < updates.length; i += 400) {
      const batch = writeBatch(db);
      for (const u of updates.slice(i, i + 400)) {
        const id = sanitizeId(u.vehicleId);
        batch.update(
          doc(db, 'vehicles', id),
          cleanObject({
            costoKmAci: Math.max(0, Math.min(50, Number(u.costoKmAci) || 0)),
            aciInfo: sanitizeAciInfo(u.aciInfo),
            costoKmHistory: sanitizeMileageRateHistory(u.costoKmHistory),
            updatedAt: serverTimestamp(),
          }),
        );
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'vehicles/batch_rates');
  }
}

export async function decommissionVehicleDoc(
  vehicleId: string,
  dismissioneData: string,
  dismissioneMotivo: string,
): Promise<void> {
  const id = sanitizeId(vehicleId);
  try {
    await updateDoc(doc(db, 'vehicles', id), {
      stato: 'dismesso',
      dismissioneData: clip(dismissioneData, 32) || new Date().toISOString().slice(0, 10),
      dismissioneMotivo: clip(dismissioneMotivo, 400) || 'Dismissione veicolo',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${id}`);
  }
}

export async function restoreVehicleDoc(vehicleId: string): Promise<void> {
  const id = sanitizeId(vehicleId);
  try {
    await updateDoc(doc(db, 'vehicles', id), {
      stato: 'disponibile',
      dismissioneData: '',
      dismissioneMotivo: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${id}`);
  }
}

export async function deleteVehicleDoc(vehicleId: string): Promise<void> {
  const id = sanitizeId(vehicleId);
  try {
    await deleteDoc(doc(db, 'vehicles', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `vehicles/${id}`);
  }
}

// Drivers
export async function upsertDriverDoc(d: Driver, ownerId: string, isCreate: boolean): Promise<void> {
  const id = sanitizeId(d.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'drivers', id), serializeDriver(d, ownerId, true));
    } else {
      await updateDoc(doc(db, 'drivers', id), serializeDriver(d, ownerId, false));
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, `drivers/${id}`);
  }
}

export async function deleteDriverDoc(driverId: string): Promise<void> {
  const id = sanitizeId(driverId);
  try {
    await deleteDoc(doc(db, 'drivers', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `drivers/${id}`);
  }
}

// Bookings lifecycle (atomic batches keep vehicles & drivers in sync!)
export async function createBookingAtomic(
  booking: Booking,
  ownerId: string,
  newDriver?: Driver,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (newDriver) {
      batch.set(
        doc(db, 'drivers', sanitizeId(newDriver.id)),
        serializeDriver(newDriver, ownerId, true),
      );
    }
    batch.set(doc(db, 'bookings', sanitizeId(booking.id)), serializeBooking(booking, ownerId, true));
    batch.update(doc(db, 'vehicles', sanitizeId(booking.vehicleId)), {
      stato: 'prenotato',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `bookings/${booking.id}`);
  }
}

export async function recordPickupAtomic(
  bookingId: string,
  vehicleId: string,
  currentVehicleKm: number,
  payload: {
    dataRitiroEffettiva: string;
    kmRitiro: number;
    carburanteRitiro: FuelLevel;
    noteRitiro: string;
    checklistRitiro?: ChecklistItem[];
    fotoRitiroIds: string[];
  },
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'bookings', sanitizeId(bookingId)),
      cleanObject({
        stato: 'in_corso',
        dataRitiroEffettiva: clip(payload.dataRitiroEffettiva, 32),
        kmRitiro: Math.round(Math.max(0, payload.kmRitiro)),
        carburanteRitiro: payload.carburanteRitiro,
        noteRitiro: clip(payload.noteRitiro, 1000),
        checklistRitiro: sanitizeChecklist(payload.checklistRitiro),
        fotoRitiroIds: payload.fotoRitiroIds.slice(0, 12).map(sanitizeId),
        updatedAt: serverTimestamp(),
      }),
    );
    batch.update(doc(db, 'vehicles', sanitizeId(vehicleId)), {
      stato: 'in_uso',
      kmAttuali: Math.round(Math.max(currentVehicleKm, payload.kmRitiro)),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function recordReturnAtomic(
  bookingId: string,
  vehicleId: string,
  currentVehicleKm: number,
  ownerId: string,
  payload: {
    dataConsegnaEffettiva: string;
    kmConsegna: number;
    carburanteConsegna: FuelLevel;
    noteConsegna: string;
    checklistConsegna?: ChecklistItem[];
    fotoConsegnaIds: string[];
    segnalazioneTesto?: string;
  },
  linkedIncident?: IncidentRecord,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'bookings', sanitizeId(bookingId)),
      cleanObject({
        stato: 'completata',
        dataConsegnaEffettiva: clip(payload.dataConsegnaEffettiva, 32),
        kmConsegna: Math.round(Math.max(0, payload.kmConsegna)),
        carburanteConsegna: payload.carburanteConsegna,
        noteConsegna: clip(payload.noteConsegna, 1000),
        checklistConsegna: sanitizeChecklist(payload.checklistConsegna),
        fotoConsegnaIds: payload.fotoConsegnaIds.slice(0, 12).map(sanitizeId),
        segnalazioneTesto: clip(payload.segnalazioneTesto, 1000),
        updatedAt: serverTimestamp(),
      }),
    );
    batch.update(doc(db, 'vehicles', sanitizeId(vehicleId)), {
      stato: linkedIncident?.gravita === 'alta' ? 'manutenzione' : 'disponibile',
      kmAttuali: Math.round(Math.max(currentVehicleKm, payload.kmConsegna)),
      updatedAt: serverTimestamp(),
    });
    if (linkedIncident) {
      batch.set(
        doc(db, 'incidents', sanitizeId(linkedIncident.id)),
        serializeIncident(linkedIncident, ownerId, true),
      );
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

export async function cancelBookingAtomic(bookingId: string, vehicleId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', sanitizeId(bookingId)), {
      stato: 'annullata',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'vehicles', sanitizeId(vehicleId)), {
      stato: 'disponibile',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${bookingId}`);
  }
}

// Maintenance / Inspections / Insurances / Incidents
export async function upsertMaintenanceDoc(m: MaintenanceRecord, isCreate: boolean): Promise<void> {
  const id = sanitizeId(m.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'maintenance', id), serializeMaintenance(m, true));
    } else {
      await updateDoc(doc(db, 'maintenance', id), serializeMaintenance(m, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `maintenance/${id}`,
    );
  }
}

export async function deleteMaintenanceDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'maintenance', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `maintenance/${id}`);
  }
}

export async function upsertInspectionDoc(r: InspectionRecord, isCreate: boolean): Promise<void> {
  const id = sanitizeId(r.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'inspections', id), serializeInspection(r, true));
    } else {
      await updateDoc(doc(db, 'inspections', id), serializeInspection(r, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `inspections/${id}`,
    );
  }
}

export async function deleteInspectionDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'inspections', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `inspections/${id}`);
  }
}

export async function upsertInsuranceDoc(r: InsuranceRecord, isCreate: boolean): Promise<void> {
  const id = sanitizeId(r.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'insurances', id), serializeInsurance(r, true));
    } else {
      await updateDoc(doc(db, 'insurances', id), serializeInsurance(r, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `insurances/${id}`,
    );
  }
}

export async function deleteInsuranceDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'insurances', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `insurances/${id}`);
  }
}

export async function upsertIncidentDoc(
  r: IncidentRecord,
  ownerId: string,
  isCreate: boolean,
): Promise<void> {
  const id = sanitizeId(r.id);
  try {
    const batch = writeBatch(db);
    if (isCreate) {
      batch.set(doc(db, 'incidents', id), serializeIncident(r, ownerId, true));
    } else {
      batch.update(doc(db, 'incidents', id), serializeIncident(r, ownerId, false));
    }
    if (r.gravita === 'alta' && r.stato !== 'chiusa') {
      batch.update(doc(db, 'vehicles', sanitizeId(r.vehicleId)), {
        stato: 'manutenzione',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `incidents/${id}`,
    );
  }
}

export async function deleteIncidentDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'incidents', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `incidents/${id}`);
  }
}

// Road Taxes (Bollo)
export async function upsertRoadTaxDoc(r: RoadTaxRecord, isCreate: boolean): Promise<void> {
  const id = sanitizeId(r.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'road_taxes', id), serializeRoadTax(r, true));
    } else {
      await updateDoc(doc(db, 'road_taxes', id), serializeRoadTax(r, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `road_taxes/${id}`,
    );
  }
}

export async function deleteRoadTaxDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'road_taxes', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `road_taxes/${id}`);
  }
}

// Fuel Logs (Rifornimenti)
export async function upsertFuelLogDoc(
  r: FuelLogRecord,
  ownerId: string,
  isCreate: boolean,
): Promise<void> {
  const id = sanitizeId(r.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'fuel_logs', id), serializeFuelLog(r, ownerId, true));
    } else {
      await updateDoc(doc(db, 'fuel_logs', id), serializeFuelLog(r, ownerId, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `fuel_logs/${id}`,
    );
  }
}

export async function deleteFuelLogDoc(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'fuel_logs', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fuel_logs/${id}`);
  }
}

// Helper for atomic maintenance + vehicle workshop status sync
export async function setVehicleWorkshopStatus(
  vehicleId: string,
  inWorkshop: boolean,
): Promise<void> {
  const id = sanitizeId(vehicleId);
  try {
    await updateDoc(doc(db, 'vehicles', id), {
      stato: inWorkshop ? 'manutenzione' : 'disponibile',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${id}`);
  }
}

// Operating Sites (Sedi operative)
function serializeOperatingSite(s: OperatingSite, isCreate: boolean): Record<string, unknown> {
  return cleanObject({
    id: sanitizeId(s.id),
    nome: clip(s.nome, 100) || 'Sede operativa',
    indirizzo: clip(s.indirizzo, 200),
    citta: clip(s.citta, 100),
    paese: clip(s.paese, 80) || 'Italia',
    referente: clip(s.referente, 120),
    note: clip(s.note, 600),
    attiva: Boolean(s.attiva),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

export async function upsertOperatingSiteDoc(s: OperatingSite, isCreate: boolean): Promise<void> {
  const id = sanitizeId(s.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'operating_sites', id), serializeOperatingSite(s, true));
    } else {
      await updateDoc(doc(db, 'operating_sites', id), serializeOperatingSite(s, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `operating_sites/${id}`,
    );
  }
}

export async function deleteOperatingSiteDoc(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'operating_sites', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `operating_sites/${cleanId}`);
  }
}

export async function updateVehicleSiteDoc(
  vehicleId: string,
  sedeNome: string,
  sedeId?: string,
): Promise<void> {
  const id = sanitizeId(vehicleId);
  try {
    await updateDoc(
      doc(db, 'vehicles', id),
      cleanObject({
        sede: clip(sedeNome, 100) || 'Sede operativa',
        sedeId: sedeId ? sanitizeId(sedeId) : undefined,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${id}`);
  }
}

// OCR Documents (Scontrini e fatture officina)
function serializeOcrDocument(
  r: OcrDocumentRecord,
  ownerId: string,
  isCreate: boolean,
): Record<string, unknown> {
  return cleanObject({
    ownerId: sanitizeId(ownerId),
    ownerEmail: clip(r.ownerEmail, 160),
    tipoDocumento: r.tipoDocumento === 'officina' ? 'officina' : 'rifornimento',
    stato:
      r.stato === 'approved' || r.stato === 'rejected' ? r.stato : 'pending_review',
    data: r.data ? clip(r.data, 32) : undefined,
    importo:
      typeof r.importo === 'number' && Number.isFinite(r.importo)
        ? Math.max(0, Math.min(200000, r.importo))
        : undefined,
    litri:
      typeof r.litri === 'number' && Number.isFinite(r.litri)
        ? Math.max(0, Math.min(2000, r.litri))
        : undefined,
    iva:
      typeof r.iva === 'number' && Number.isFinite(r.iva)
        ? Math.max(0, Math.min(100000, r.iva))
        : undefined,
    aliquotaIva:
      typeof r.aliquotaIva === 'number' && Number.isFinite(r.aliquotaIva)
        ? Math.max(0, Math.min(100, r.aliquotaIva))
        : undefined,
    targa: r.targa ? clip(r.targa.toUpperCase(), 20) : undefined,
    vehicleId: r.vehicleId ? sanitizeId(r.vehicleId) : undefined,
    fornitore: r.fornitore ? clip(r.fornitore, 160) : undefined,
    km:
      typeof r.km === 'number' && Number.isFinite(r.km)
        ? Math.round(Math.max(0, Math.min(2000000, r.km)))
        : undefined,
    note: r.note ? clip(r.note, 600) : undefined,
    fotoId: r.fotoId ? sanitizeId(r.fotoId) : undefined,
    linkedRecordId: r.linkedRecordId ? sanitizeId(r.linkedRecordId) : undefined,
    approvedBy: r.approvedBy ? clip(r.approvedBy, 160) : undefined,
    approvedAt: r.approvedAt ? clip(r.approvedAt, 64) : undefined,
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

export async function upsertOcrDocumentDoc(
  r: OcrDocumentRecord,
  ownerId: string,
  isCreate: boolean,
): Promise<void> {
  const id = sanitizeId(r.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'ocr_documents', id), serializeOcrDocument(r, ownerId, true));
    } else {
      await updateDoc(doc(db, 'ocr_documents', id), serializeOcrDocument(r, ownerId, false));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      `ocr_documents/${id}`,
    );
  }
}

export async function deleteOcrDocumentDoc(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'ocr_documents', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `ocr_documents/${cleanId}`);
  }
}

// =========================================================================
// Estensioni incrementali: Handovers, Incident Reports, Waitlist, Notifiche, Policy
// =========================================================================

function sanitizeMediaRefs(refs?: MediaRef[]): Record<string, unknown>[] {
  if (!Array.isArray(refs)) return [];
  return refs.slice(0, 12).map((m) =>
    cleanObject({
      id: sanitizeId(m.id || 'med'),
      storagePath: clip(m.storagePath, 300) || 'local/unknown',
      downloadUrl: m.downloadUrl && /^https?:\/\//.test(m.downloadUrl) ? clip(m.downloadUrl, 800) : undefined,
      fileName: clip(m.fileName, 120) || 'foto.jpg',
      mimeType: clip(m.mimeType, 60) || 'image/jpeg',
      sizeBytes: typeof m.sizeBytes === 'number' && Number.isFinite(m.sizeBytes) ? Math.round(Math.max(0, m.sizeBytes)) : undefined,
      uploadedAt: clip(m.uploadedAt, 64) || new Date().toISOString(),
      localOnly: Boolean(m.localOnly),
    }),
  );
}

export async function loadExtendedBookingData(isFullUser: boolean): Promise<{
  handovers: HandoverRecord[];
  incidentReports: IncidentReportRecord[];
  waitlist: BookingWaitlistEntry[];
  notifications: BookingNotification[];
  policy: BookingPolicy;
}> {
  const defaultPolicy: BookingPolicy = {
    id: 'default',
    mode: 'auto',
    maxAutoDurationHours: 48,
    requireApprovalForCategories: [],
    requireApprovalOnConflict: true,
  };

  try {
    const [hSnap, wSnap, nSnap, pSnap, irSnap] = await Promise.all([
      getDocs(query(collection(db, 'handovers'), limit(400))).catch(() => null),
      getDocs(query(collection(db, 'booking_waitlist'), limit(200))).catch(() => null),
      getDocs(query(collection(db, 'booking_notifications'), limit(200))).catch(() => null),
      getDoc(doc(db, 'booking_policies', 'default')).catch(() => null),
      isFullUser
        ? getDocs(query(collection(db, 'incident_reports'), limit(300))).catch(() => null)
        : Promise.resolve(null),
    ]);

    const handovers: HandoverRecord[] = hSnap
      ? hSnap.docs.map((d) => {
          const raw = d.data();
          return {
            ...(raw as Omit<HandoverRecord, 'id' | 'createdAt' | 'mediaRefs'>),
            id: d.id,
            mediaRefs: Array.isArray(raw.mediaRefs) ? (raw.mediaRefs as MediaRef[]) : [],
            createdAt: tsToString(raw.createdAt),
          };
        })
      : [];

    const incidentReports: IncidentReportRecord[] = irSnap
      ? irSnap.docs.map((d) => {
          const raw = d.data();
          return {
            ...(raw as Omit<IncidentReportRecord, 'id' | 'createdAt' | 'updatedAt' | 'allegatiRefs' | 'workflowHistory'>),
            id: d.id,
            allegatiRefs: Array.isArray(raw.allegatiRefs) ? (raw.allegatiRefs as MediaRef[]) : [],
            workflowHistory: Array.isArray(raw.workflowHistory) ? raw.workflowHistory : [],
            createdAt: tsToString(raw.createdAt),
            updatedAt: raw.updatedAt ? tsToString(raw.updatedAt) : undefined,
          };
        })
      : [];

    const waitlist: BookingWaitlistEntry[] = wSnap
      ? wSnap.docs.map((d) => {
          const raw = d.data();
          return {
            ...(raw as Omit<BookingWaitlistEntry, 'id' | 'createdAt'>),
            id: d.id,
            createdAt: tsToString(raw.createdAt),
          };
        })
      : [];

    const notifications: BookingNotification[] = nSnap
      ? nSnap.docs.map((d) => {
          const raw = d.data();
          return {
            ...(raw as Omit<BookingNotification, 'id' | 'createdAt'>),
            id: d.id,
            read: raw.read === true,
            createdAt: tsToString(raw.createdAt),
          };
        })
      : [];

    const policy: BookingPolicy =
      pSnap && pSnap.exists()
        ? {
            id: 'default',
            mode: pSnap.data().mode === 'manual' ? 'manual' : 'auto',
            maxAutoDurationHours: Number(pSnap.data().maxAutoDurationHours) || 48,
            requireApprovalForCategories: Array.isArray(pSnap.data().requireApprovalForCategories)
              ? pSnap.data().requireApprovalForCategories
              : [],
            requireApprovalOnConflict: pSnap.data().requireApprovalOnConflict !== false,
            updatedAt: pSnap.data().updatedAt ? tsToString(pSnap.data().updatedAt) : undefined,
            updatedBy: pSnap.data().updatedBy as string | undefined,
          }
        : defaultPolicy;

    return { handovers, incidentReports, waitlist, notifications, policy };
  } catch {
    return {
      handovers: [],
      incidentReports: [],
      waitlist: [],
      notifications: [],
      policy: defaultPolicy,
    };
  }
}

export async function createHandoverImmutableDoc(h: HandoverRecord, ownerId: string): Promise<void> {
  const id = sanitizeId(h.id);
  try {
    await setDoc(
      doc(db, 'handovers', id),
      cleanObject({
        bookingId: sanitizeId(h.bookingId),
        vehicleId: sanitizeId(h.vehicleId),
        driverId: sanitizeId(h.driverId),
        ownerId: sanitizeId(ownerId),
        driverNome: clip(h.driverNome, 140) || 'Conducente',
        fase: h.fase === 'consegna' ? 'consegna' : 'ritiro',
        timestamp: clip(h.timestamp, 64) || new Date().toISOString(),
        km: Math.round(Math.max(0, Math.min(2000000, Number(h.km) || 0))),
        livelloEnergiaTipo: h.livelloEnergiaTipo === 'batteria' ? 'batteria' : 'carburante',
        livelloPercentuale: Math.round(Math.max(0, Math.min(100, Number(h.livelloPercentuale) || 0))),
        confermaIdentita: Boolean(h.confermaIdentita),
        checklist: sanitizeChecklist(h.checklist),
        danniNote: clip(h.danniNote, 1000),
        anomalieNote: clip(h.anomalieNote, 1000),
        mediaRefs: sanitizeMediaRefs(h.mediaRefs),
        confermato: Boolean(h.confermato),
        createdAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `handovers/${id}`);
  }
}

export async function linkHandoverRecordDoc(
  handoverId: string,
  links: { linkedFuelLogId?: string; linkedMaintenanceId?: string },
): Promise<void> {
  const id = sanitizeId(handoverId);
  try {
    await updateDoc(
      doc(db, 'handovers', id),
      cleanObject({
        linkedFuelLogId: links.linkedFuelLogId ? sanitizeId(links.linkedFuelLogId) : undefined,
        linkedMaintenanceId: links.linkedMaintenanceId ? sanitizeId(links.linkedMaintenanceId) : undefined,
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `handovers/${id}`);
  }
}

export async function upsertIncidentReportDoc(
  r: IncidentReportRecord,
  ownerId: string,
  isCreate: boolean,
): Promise<void> {
  const id = sanitizeId(r.id);
  const payload = cleanObject({
    ownerId: sanitizeId(ownerId),
    ownerEmail: clip(r.ownerEmail?.toLowerCase(), 160),
    vehicleId: sanitizeId(r.vehicleId),
    driverId: r.driverId ? sanitizeId(r.driverId) : undefined,
    bookingId: r.bookingId ? sanitizeId(r.bookingId) : undefined,
    dataOra: clip(r.dataOra, 64) || new Date().toISOString(),
    categoria: r.categoria,
    gravita: r.gravita,
    impattoSicurezza: Boolean(r.impattoSicurezza),
    descrizione: clip(r.descrizione, 2000) || 'Segnalazione',
    localizzazione: cleanObject({
      indirizzo: clip(r.localizzazione.indirizzo, 240) || 'Non specificato',
      lat:
        typeof r.localizzazione.lat === 'number' && Number.isFinite(r.localizzazione.lat)
          ? r.localizzazione.lat
          : undefined,
      lng:
        typeof r.localizzazione.lng === 'number' && Number.isFinite(r.localizzazione.lng)
          ? r.localizzazione.lng
          : undefined,
      note: clip(r.localizzazione.note, 300),
    }),
    stato: r.stato,
    allegatiRefs: sanitizeMediaRefs(r.allegatiRefs),
    preventivoCosto:
      typeof r.preventivoCosto === 'number' && Number.isFinite(r.preventivoCosto)
        ? Math.max(0, Math.min(250000, r.preventivoCosto))
        : undefined,
    noteResponsabile: clip(r.noteResponsabile, 1500),
    workflowHistory: (r.workflowHistory || []).slice(-20).map((s) =>
      cleanObject({
        stato: s.stato,
        data: clip(s.data, 64) || new Date().toISOString(),
        autore: clip(s.autore, 160) || 'sistema',
        nota: clip(s.nota, 300),
      }),
    ),
    safetyLockTriggered: Boolean(r.safetyLockTriggered),
    closedAt: clip(r.closedAt, 64),
    closedBy: clip(r.closedBy?.toLowerCase(), 160),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
  try {
    if (isCreate) {
      await setDoc(doc(db, 'incident_reports', id), payload);
    } else {
      await updateDoc(doc(db, 'incident_reports', id), payload);
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, `incident_reports/${id}`);
  }
}

export async function createWaitlistEntryDoc(w: BookingWaitlistEntry, ownerId: string): Promise<void> {
  const id = sanitizeId(w.id);
  try {
    await setDoc(
      doc(db, 'booking_waitlist', id),
      cleanObject({
        ownerId: sanitizeId(ownerId),
        requesterEmail: w.requesterEmail.trim().toLowerCase().slice(0, 160),
        requesterName: clip(w.requesterName, 120) || w.requesterEmail,
        vehicleId: sanitizeId(w.vehicleId),
        driverId: w.driverId ? sanitizeId(w.driverId) : undefined,
        dataInizio: clip(w.dataInizio, 32) || '',
        dataFine: clip(w.dataFine, 32) || '',
        destinazione: clip(w.destinazione, 200) || 'Destinazione',
        motivo: clip(w.motivo, 400) || 'Trasferta',
        passeggeri:
          typeof w.passeggeri === 'number' && Number.isFinite(w.passeggeri)
            ? Math.round(Math.max(1, Math.min(9, w.passeggeri)))
            : undefined,
        stato: w.stato,
        notifiedAt: clip(w.notifiedAt, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `booking_waitlist/${id}`);
  }
}

export async function updateWaitlistStatusDoc(
  id: string,
  stato: BookingWaitlistEntry['stato'],
): Promise<void> {
  const cleanId = sanitizeId(id);
  try {
    await updateDoc(doc(db, 'booking_waitlist', cleanId), {
      stato,
      ...(stato === 'promossa' ? { notifiedAt: new Date().toISOString() } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `booking_waitlist/${cleanId}`);
  }
}

export async function deleteWaitlistEntryDoc(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'booking_waitlist', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `booking_waitlist/${cleanId}`);
  }
}

export async function createNotificationDoc(n: BookingNotification): Promise<void> {
  const id = sanitizeId(n.id);
  try {
    await setDoc(
      doc(db, 'booking_notifications', id),
      cleanObject({
        recipientEmail: (n.recipientEmail || 'all').trim().toLowerCase().slice(0, 160),
        tipo: n.tipo,
        titolo: clip(n.titolo, 140) || 'Notifica',
        messaggio: clip(n.messaggio, 500) || '',
        bookingId: n.bookingId ? sanitizeId(n.bookingId) : undefined,
        vehicleId: n.vehicleId ? sanitizeId(n.vehicleId) : undefined,
        incidentReportId: n.incidentReportId ? sanitizeId(n.incidentReportId) : undefined,
        read: false,
        createdAt: serverTimestamp(),
      }),
    );
  } catch {
    // Le notifiche non devono bloccare l'operazione principale
  }
}

export async function markNotificationReadDoc(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  try {
    await updateDoc(doc(db, 'booking_notifications', cleanId), { read: true });
  } catch {
    // best-effort
  }
}

export async function saveBookingPolicyDoc(policy: BookingPolicy, actorEmail: string): Promise<void> {
  try {
    await setDoc(doc(db, 'booking_policies', 'default'), {
      mode: policy.mode === 'manual' ? 'manual' : 'auto',
      maxAutoDurationHours: Math.round(Math.max(1, Math.min(720, Number(policy.maxAutoDurationHours) || 48))),
      requireApprovalForCategories: (policy.requireApprovalForCategories || []).slice(0, 10),
      requireApprovalOnConflict: Boolean(policy.requireApprovalOnConflict),
      updatedBy: actorEmail.trim().toLowerCase().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'booking_policies/default');
  }
}

export async function approveOrUpdateBookingStatusDoc(
  bookingId: string,
  updates: Partial<Pick<Booking, 'stato' | 'approvatoDa' | 'approvatoIl' | 'motivoApprovazione' | 'conflittoSicurezza' | 'motivoConflitto'>>,
): Promise<void> {
  const id = sanitizeId(bookingId);
  try {
    await updateDoc(
      doc(db, 'bookings', id),
      cleanObject({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${id}`);
  }
}

// Fines (Multe e rivalse)
function serializeFine(f: FineRecord, isCreate: boolean): Record<string, unknown> {
  const cleanUrl = (f.allegatoUrl || '').trim();
  const safeAllegatoUrl =
    cleanUrl && cleanUrl.length <= 500 && /^https?:\/\//.test(cleanUrl) ? cleanUrl : undefined;
  const mediaList = f.allegatoRef ? sanitizeMediaRefs([f.allegatoRef]) : [];
  const safeAudit = (Array.isArray(f.auditLog) && f.auditLog.length > 0
    ? f.auditLog.slice(-30)
    : [
        {
          data: new Date().toISOString(),
          autore: 'sistema',
          azione: 'Salvataggio',
          dettaglio: `Verbale ${f.verbaleNumero}`,
        },
      ]
  ).map((a) => ({
    data: clip(a.data, 64) || new Date().toISOString(),
    autore: clip(a.autore?.toLowerCase(), 160) || 'sistema',
    azione: clip(a.azione, 80) || 'Modifica',
    dettaglio: (a.dettaglio || '').trim().slice(0, 300),
  }));

  return cleanObject({
    vehicleId: sanitizeId(f.vehicleId),
    targa: clip(f.targa.toUpperCase(), 20) || 'ND',
    dataOraInfrazione: clip(f.dataOraInfrazione, 32) || new Date().toISOString().slice(0, 16),
    luogo: clip(f.luogo, 200),
    descrizione: clip(f.descrizione, 600),
    verbaleNumero: clip(f.verbaleNumero, 80) || 'ND',
    importo: Math.round(Math.max(0, Math.min(50000, Number(f.importo) || 0)) * 100) / 100,
    scadenzaNotificaRicorso: clip(f.scadenzaNotificaRicorso, 32) || new Date().toISOString().slice(0, 10),
    statoNotifica: f.statoNotifica,
    statoPagamento: f.statoPagamento,
    statoRivalsa: f.statoRivalsa,
    importoRivalsa:
      f.importoRivalsa !== undefined && Number.isFinite(f.importoRivalsa)
        ? Math.round(Math.max(0, Math.min(50000, Number(f.importoRivalsa))) * 100) / 100
        : undefined,
    driverId: f.driverId ? sanitizeId(f.driverId) : undefined,
    driverNome: clip(f.driverNome, 140),
    driverEmail: (f.driverEmail || '').trim().toLowerCase().slice(0, 160),
    bookingId: f.bookingId ? sanitizeId(f.bookingId) : undefined,
    handoverId: f.handoverId ? sanitizeId(f.handoverId) : undefined,
    autoMatchedDriverId: f.autoMatchedDriverId ? sanitizeId(f.autoMatchedDriverId) : undefined,
    autoMatchSource: f.autoMatchSource,
    motivoCambioConducente: clip(f.motivoCambioConducente, 300),
    allegatoRef: mediaList.length > 0 ? mediaList[0] : undefined,
    allegatoNota: clip(f.allegatoNota, 200),
    allegatoUrl: safeAllegatoUrl,
    note: clip(f.note, 1000),
    auditLog: safeAudit,
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

export async function loadFinesForRole(
  role: AccessRole,
  userEmail?: string | null,
): Promise<FineRecord[]> {
  try {
    const normalized = userEmail ? normalizeEmail(userEmail) : '';
    const q =
      role === 'admin' || role === 'gestione'
        ? query(collection(db, 'fines'), limit(300))
        : normalized
          ? query(collection(db, 'fines'), where('driverEmail', '==', normalized), limit(100))
          : null;
    if (!q) return [];
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      return {
        ...(raw as Omit<FineRecord, 'id' | 'createdAt' | 'updatedAt' | 'auditLog' | 'driverEmail'>),
        id: d.id,
        driverEmail: typeof raw.driverEmail === 'string' ? raw.driverEmail : '',
        auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : [],
        createdAt: tsToString(raw.createdAt),
        updatedAt: raw.updatedAt ? tsToString(raw.updatedAt) : undefined,
      };
    });
  } catch {
    return [];
  }
}

export async function upsertFineDoc(fine: FineRecord, isCreate: boolean): Promise<void> {
  const id = sanitizeId(fine.id);
  try {
    if (isCreate) {
      await setDoc(doc(db, 'fines', id), serializeFine(fine, true));
    } else {
      await updateDoc(doc(db, 'fines', id), serializeFine(fine, false));
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, `fines/${id}`);
  }
}

export async function deleteFineDoc(fineId: string): Promise<void> {
  const id = sanitizeId(fineId);
  try {
    await deleteDoc(doc(db, 'fines', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `fines/${id}`);
  }
}


