export type AppSection =
  | 'panoramica'
  | 'veicoli'
  | 'prenotazioni'
  | 'storico'
  | 'tagliandi'
  | 'revisioni'
  | 'assicurazioni'
  | 'incidenti'
  | 'dismessi'
  | 'autisti'
  | 'scadenziario'
  | 'rifornimenti'
  | 'sedi'
  | 'ocr'
  | 'multe'
  | 'registro_prenotazioni'
  | 'utenti';

export type AccessRole = 'base' | 'prenotazioni' | 'gestione' | 'admin';

export interface AppUser {
  id: string; // email lowercased
  email: string;
  nome: string;
  reparto?: string;
  ruolo: AccessRole;
  attivo: boolean;
  note?: string;
  createdAt: string;
}

export type FuelType =
  | 'Benzina'
  | 'Diesel'
  | 'Ibrida'
  | 'Plug-in Hybrid'
  | 'Elettrica'
  | 'GPL'
  | 'Metano';

export type VehicleCategory =
  | 'Auto'
  | 'Furgoncino'
  | 'Van'
  | 'Furgone';

export type VehicleStatus =
  | 'disponibile'
  | 'prenotato'
  | 'in_uso'
  | 'manutenzione'
  | 'dismesso';

export interface AciSourceLink {
  url: string;
  title?: string;
}

export type MileageRateSource =
  | 'manuale'
  | 'tabelle_aci_anno'
  | 'contratto_noleggio'
  | 'calcolo_flitco';

export interface MileageRateHistoryEntry {
  id: string;
  anno: number;
  costoPerKm: number;
  fonte: MileageRateSource;
  dataRilevazione: string;
  fasciaKm?: number;
  quotaFissaPerKm?: number;
  quotaVariabilePerKm?: number;
  voce?: string;
  note?: string;
  aggiornatoIl: string;
  aggiornatoDa?: string;
}

export interface AciCostInfo {
  costoPerKm: number;
  quotaFissaPerKm?: number;
  quotaVariabilePerKm?: number;
  voceAci: string;
  annoTabella: number;
  fasciaKm: number;
  fonteTitolo: string;
  fonteUrl?: string;
  sources?: AciSourceLink[];
  nota: string;
  aggiornatoIl: string;
  fonte?: MileageRateSource;
  dataRilevazione?: string;
}

export interface SafetyLock {
  active: boolean;
  reason: string;
  incidentReportId?: string;
  lockedAt: string;
  lockedBy: string;
  unlockedAt?: string;
  unlockedBy?: string;
  unlockReason?: string;
}

export interface Vehicle {
  id: string;
  targa: string;
  marca: string;
  modello: string;
  allestimento?: string;
  anno: number;
  dataImmatricolazione?: string;
  numeroTelaio?: string;
  motorizzazione?: string;
  potenzaKw?: number;
  pneumaticiOmologati?: string;
  scadenzaLocazione?: string;
  schedaPdfUrl?: string;
  alimentazione: FuelType;
  categoria: VehicleCategory;
  cilindrata?: number;
  potenzaCv?: number;
  posti: number;
  kmAttuali: number;
  costoKmAci: number;
  aciInfo?: AciCostInfo;
  costoKmHistory?: MileageRateHistoryEntry[];
  stato: VehicleStatus;
  sede: string;
  sedeId?: string;
  immagineUrl?: string;
  note?: string;
  dismissioneData?: string;
  dismissioneMotivo?: string;
  safetyLock?: SafetyLock;
  createdAt: string;
}

export interface Driver {
  id: string;
  nome: string;
  cognome: string;
  numeroPatente: string;
  categoriaPatente: string;
  scadenzaPatente: string;
  scadenzaCqc?: string;
  cellulare: string;
  email: string;
  reparto: string;
  note?: string;
  createdAt: string;
}

export type BookingStatus =
  | 'prenotata'
  | 'in_attesa_approvazione'
  | 'in_corso'
  | 'in_revisione'
  | 'completata'
  | 'annullata';

export type FuelLevel = '1/4' | '1/2' | '3/4' | 'Pieno' | 'Riserva';

export type ChecklistOutcome = 'ok' | 'ko' | 'nd';

export interface ChecklistItem {
  label: string;
  esito: ChecklistOutcome;
}

export interface Booking {
  id: string;
  ownerId?: string;
  vehicleId: string;
  driverId: string;
  dataInizio: string;
  dataFine: string;
  destinazione: string;
  motivo: string;
  stato: BookingStatus;
  // Ritiro
  dataRitiroEffettiva?: string;
  kmRitiro?: number;
  carburanteRitiro?: FuelLevel;
  noteRitiro?: string;
  checklistRitiro?: ChecklistItem[];
  fotoRitiroIds: string[];
  // Consegna
  dataConsegnaEffettiva?: string;
  kmConsegna?: number;
  carburanteConsegna?: FuelLevel;
  noteConsegna?: string;
  checklistConsegna?: ChecklistItem[];
  fotoConsegnaIds: string[];
  // Segnalazione alla consegna
  segnalazioneTesto?: string;
  // Smart booking / Workflow / Conflitti
  ricorrenzaId?: string;
  creataDaEmail?: string;
  perContoDi?: string;
  approvatoDa?: string;
  approvatoIl?: string;
  motivoApprovazione?: string;
  conflittoSicurezza?: boolean;
  motivoConflitto?: string;
  passeggeri?: number;
  createdAt: string;
}

export type MaintenanceStatus = 'programmato' | 'completato';
export type MaintenanceType = 'ordinaria' | 'straordinaria';

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  data: string;
  km: number;
  prossimoKm?: number;
  prossimaData?: string;
  officina: string;
  descrizione: string;
  costo: number;
  stato: MaintenanceStatus;
  tipoIntervento?: MaintenanceType;
  giorniFermo?: number;
  dataInizioFermo?: string;
  dataFineFermo?: string;
  centroCosto?: string;
  fatturaRef?: string;
  note?: string;
}

export type InspectionOutcome = 'regolare' | 'ripetere' | 'sospeso' | 'in_attesa';

export interface InspectionRecord {
  id: string;
  vehicleId: string;
  dataEsecuzione: string;
  dataScadenza: string;
  centro: string;
  esito: InspectionOutcome;
  costo: number;
  km: number;
  note?: string;
}

export type InsuranceType = 'RCA' | 'RCA + Furto/Incendio' | 'Kasko Completa' | 'Mini Kasko';

export interface InsuranceRecord {
  id: string;
  vehicleId: string;
  compagnia: string;
  numeroPolizza: string;
  tipologia: InsuranceType;
  dataInizio: string;
  dataScadenza: string;
  premioAnnuo: number;
  massimale: string;
  frazionamento: 'Annuale' | 'Semestrale' | 'Trimestrale';
  vetrofaniaFotoId?: string;
  note?: string;
}

export type IncidentType = 'incidente' | 'danno' | 'guasto' | 'segnalazione';
export type IncidentCategory = 'Meccanico' | 'Elettrico' | 'Carrozzeria' | 'Pneumatici' | 'Altro';
export type IncidentSeverity = 'bassa' | 'media' | 'alta';
export type IncidentStatus = 'aperta' | 'in_gestione' | 'chiusa';

export interface IncidentRecord {
  id: string;
  vehicleId: string;
  driverId?: string;
  bookingId?: string;
  data: string;
  tipo: IncidentType;
  categoriaProblema?: IncidentCategory;
  gravita: IncidentSeverity;
  luogo: string;
  descrizione: string;
  fotoIds: string[];
  costoRiparazione?: number;
  constatazioneAmichevole?: boolean;
  stato: IncidentStatus;
  noteUfficio?: string;
}

export interface PhotoRecord {
  id: string;
  dataUrl: string;
  fileName: string;
  caption?: string;
  createdAt: string;
}

export type RoadTaxStatus = 'da_pagare' | 'pagato';

export interface RoadTaxRecord {
  id: string;
  vehicleId: string;
  annoRiferimento: number;
  dataScadenza: string;
  dataPagamento?: string;
  importo: number;
  regione?: string;
  stato: RoadTaxStatus;
  note?: string;
}

export interface FuelLogRecord {
  id: string;
  vehicleId: string;
  driverId?: string;
  data: string;
  km: number;
  litri: number;
  importoTotale: number;
  prezzoAlLitro: number;
  pienoCompleto: boolean;
  cartaCarburante?: string;
  stazione?: string;
  centroCosto?: string;
  note?: string;
}

export interface OperatingSite {
  id: string;
  nome: string;
  indirizzo?: string;
  citta?: string;
  paese: string;
  referente?: string;
  note?: string;
  attiva: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type OcrDocumentType = 'rifornimento' | 'officina';
export type OcrDocumentStatus = 'pending_review' | 'approved' | 'rejected';

export interface OcrDocumentRecord {
  id: string;
  ownerId: string;
  ownerEmail?: string;
  tipoDocumento: OcrDocumentType;
  stato: OcrDocumentStatus;
  data?: string | null;
  importo?: number | null;
  litri?: number | null;
  iva?: number | null;
  aliquotaIva?: number | null;
  targa?: string | null;
  vehicleId?: string;
  fornitore?: string | null;
  km?: number | null;
  note?: string | null;
  fotoId?: string;
  linkedRecordId?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface MediaRef {
  id: string;
  storagePath: string;
  downloadUrl?: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
  uploadedAt: string;
  localOnly?: boolean;
}

export type HandoverPhase = 'ritiro' | 'consegna';
export type EnergyLevelType = 'carburante' | 'batteria';

export interface HandoverRecord {
  id: string;
  bookingId: string;
  vehicleId: string;
  driverId: string;
  ownerId: string;
  driverNome: string;
  fase: HandoverPhase;
  timestamp: string;
  km: number;
  livelloEnergiaTipo: EnergyLevelType;
  livelloPercentuale: number;
  confermaIdentita: boolean;
  checklist?: ChecklistItem[];
  danniNote?: string;
  anomalieNote?: string;
  mediaRefs: MediaRef[];
  confermato: boolean;
  linkedFuelLogId?: string;
  linkedMaintenanceId?: string;
  createdAt: string;
}

export type IncidentReportCategory =
  | 'incidente_stradale'
  | 'danno_carrozzeria'
  | 'problema_meccanico'
  | 'spie_accese'
  | 'pneumatici'
  | 'smarrimento_documenti'
  | 'furto_tentato_furto';

export type IncidentReportSeverity = 'bassa' | 'media' | 'alta' | 'critica';

export type IncidentReportStatus =
  | 'segnalata'
  | 'in_verifica'
  | 'intervento'
  | 'riparazione'
  | 'chiusa';

export interface IncidentWorkflowStep {
  stato: IncidentReportStatus;
  data: string;
  autore: string;
  nota?: string;
}

export interface IncidentLocationInfo {
  indirizzo: string;
  lat?: number;
  lng?: number;
  note?: string;
}

export interface IncidentReportRecord {
  id: string;
  ownerId: string;
  ownerEmail?: string;
  vehicleId: string;
  driverId?: string;
  bookingId?: string;
  dataOra: string;
  categoria: IncidentReportCategory;
  gravita: IncidentReportSeverity;
  impattoSicurezza: boolean;
  descrizione: string;
  localizzazione: IncidentLocationInfo;
  stato: IncidentReportStatus;
  allegatiRefs: MediaRef[];
  preventivoCosto?: number;
  noteResponsabile?: string;
  workflowHistory: IncidentWorkflowStep[];
  safetyLockTriggered: boolean;
  closedAt?: string;
  closedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface BookingLockSlot {
  bookingId: string;
  start: string;
  end: string;
}

export type WaitlistStatus = 'in_attesa' | 'promossa' | 'convertita' | 'annullata';

export interface BookingWaitlistEntry {
  id: string;
  ownerId: string;
  requesterEmail: string;
  requesterName: string;
  vehicleId: string;
  driverId?: string;
  dataInizio: string;
  dataFine: string;
  destinazione: string;
  motivo: string;
  passeggeri?: number;
  stato: WaitlistStatus;
  notifiedAt?: string;
  createdAt: string;
}

export type BookingNotificationType =
  | 'conferma'
  | 'modifica'
  | 'annullamento'
  | 'approvazione'
  | 'lista_attesa'
  | 'sicurezza';

export interface BookingNotification {
  id: string;
  recipientEmail: string; // email lowercased or 'all'
  tipo: BookingNotificationType;
  titolo: string;
  messaggio: string;
  bookingId?: string;
  vehicleId?: string;
  incidentReportId?: string;
  read: boolean;
  createdAt: string;
}

export interface BookingPolicy {
  id: string;
  mode: 'auto' | 'manual';
  maxAutoDurationHours: number;
  requireApprovalForCategories: VehicleCategory[];
  requireApprovalOnConflict: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export type FineNotificationStatus = 'da_notificare' | 'notificata' | 'contestata' | 'chiusa';
export type FinePaymentStatus = 'da_pagare' | 'pagata' | 'rateizzata' | 'prescritta';
export type FineRecourseStatus = 'non_applicabile' | 'in_corso' | 'recuperata' | 'assorbita_azienda';
export type FineAutoMatchSource = 'handover' | 'booking' | 'ravvicinata' | 'nessuna';

export interface FineAuditEntry {
  data: string;
  autore: string;
  azione: string;
  dettaglio: string;
}

export interface FineRecord {
  id: string;
  vehicleId: string;
  targa: string;
  dataOraInfrazione: string;
  luogo?: string;
  descrizione?: string;
  verbaleNumero: string;
  importo: number;
  scadenzaNotificaRicorso: string;
  statoNotifica: FineNotificationStatus;
  statoPagamento: FinePaymentStatus;
  statoRivalsa: FineRecourseStatus;
  importoRivalsa?: number;
  driverId?: string;
  driverNome?: string;
  driverEmail: string;
  bookingId?: string;
  handoverId?: string;
  autoMatchedDriverId?: string;
  autoMatchSource?: FineAutoMatchSource;
  motivoCambioConducente?: string;
  allegatoRef?: MediaRef;
  allegatoNota?: string;
  allegatoUrl?: string;
  note?: string;
  auditLog: FineAuditEntry[];
  createdAt: string;
  updatedAt?: string;
}

export interface FleetData {
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  maintenance: MaintenanceRecord[];
  inspections: InspectionRecord[];
  insurances: InsuranceRecord[];
  incidents: IncidentRecord[];
  roadTaxes: RoadTaxRecord[];
  fuelLogs: FuelLogRecord[];
  operatingSites: OperatingSite[];
  ocrDocuments: OcrDocumentRecord[];
  handovers?: HandoverRecord[];
  incidentReports?: IncidentReportRecord[];
  bookingWaitlist?: BookingWaitlistEntry[];
  bookingNotifications?: BookingNotification[];
  fines?: FineRecord[];
}
