/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import { Download, FileSpreadsheet, FileUp, LogOut, Menu, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  AccessRole,
  AciCostInfo,
  AppSection,
  AppUser,
  Booking,
  ChecklistItem,
  Driver,
  FleetData,
  FuelLevel,
  FuelLogRecord,
  IncidentRecord,
  InspectionRecord,
  InsuranceRecord,
  MaintenanceRecord,
  OcrDocumentRecord,
  OperatingSite,
  RoadTaxRecord,
  Vehicle,
} from './types/fleet';
import { ADMIN_EMAILS, auth } from './lib/firebase';
import { createId, todayISO } from './lib/format';
import {
  cancelBookingAtomic,
  createBookingAtomic,
  decommissionVehicleDoc,
  deleteAppUserDoc,
  deleteDriverDoc,
  deleteFuelLogDoc,
  deleteIncidentDoc,
  deleteInspectionDoc,
  deleteInsuranceDoc,
  deleteMaintenanceDoc,
  deleteOcrDocumentDoc,
  deleteOperatingSiteDoc,
  deleteRoadTaxDoc,
  deleteVehicleDoc,
  ensureCedAdminDoc,
  importOfficialFlitcoFleet,
  listAppUsers,
  loadAllFleetData,
  loadBookingOnlyData,
  recordPickupAtomic,
  recordReturnAtomic,
  resolveUserAccess,
  restoreVehicleDoc,
  setVehicleWorkshopStatus,
  updateVehicleAciDoc,
  updateVehicleSiteDoc,
  upsertAppUserDoc,
  upsertDriverDoc,
  upsertFuelLogDoc,
  upsertIncidentDoc,
  upsertInspectionDoc,
  upsertInsuranceDoc,
  upsertMaintenanceDoc,
  upsertOcrDocumentDoc,
  upsertOperatingSiteDoc,
  upsertRoadTaxDoc,
  upsertVehicleDoc,
} from './lib/firestoreRepo';
import {
  DeadlineRules,
  buildUnifiedDeadlines,
  loadDeadlineRules,
} from './lib/compliance';
import { createFlitcoRealFleetData } from './data/flitcoFleet';
import { exportFleetJson } from './lib/storage';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { StatusText, btnPrimaryClass, btnSecondaryClass } from './components/ui';
import { OverviewView } from './components/views/OverviewView';
import { VehiclesView } from './components/views/VehiclesView';
import { BookingsView } from './components/views/BookingsView';
import { HistoryView } from './components/views/HistoryView';
import { MaintenanceView } from './components/views/MaintenanceView';
import { InspectionsView } from './components/views/InspectionsView';
import { InsurancesView } from './components/views/InsurancesView';
import { IncidentsView } from './components/views/IncidentsView';
import { DecommissionedView } from './components/views/DecommissionedView';
import { DriversView } from './components/views/DriversView';
import { DeadlinesView } from './components/views/DeadlinesView';
import { FuelView } from './components/views/FuelView';
import { OperatingSitesView } from './components/views/OperatingSitesView';
import { OcrDocumentsView } from './components/views/OcrDocumentsView';
import { UsersView } from './components/views/UsersView';
import { ExportContabileModal } from './components/ExportContabileModal';
import { OcrUploadModal } from './components/OcrUploadModal';
import { RulesAssistantDrawer } from './components/RulesAssistantDrawer';

const SECTION_LABELS: Record<AppSection, string> = {
  panoramica: 'Panoramica',
  veicoli: 'Veicoli',
  sedi: 'Sedi operative',
  prenotazioni: 'Prenotazioni',
  storico: 'Storico prenotazioni',
  tagliandi: 'Tagliandi',
  revisioni: 'Revisioni',
  assicurazioni: 'Assicurazioni',
  scadenziario: 'Scadenziario',
  rifornimenti: 'Rifornimenti',
  ocr: 'Documenti OCR',
  incidenti: 'Incidenti',
  dismessi: 'Veicoli dismessi',
  autisti: 'Autisti',
  utenti: 'Utenti',
};

const ROLE_HEADER_META: Record<
  AccessRole,
  { label: string; tone: 'ok' | 'info' | 'warn' | 'neutral' }
> = {
  admin: { label: 'Admin', tone: 'info' },
  gestione: { label: 'Gestione', tone: 'ok' },
  prenotazioni: { label: 'Prenotazioni', tone: 'warn' },
  base: { label: 'Base · Sola lettura', tone: 'neutral' },
};

const EMPTY_FLEET: FleetData = {
  vehicles: [],
  drivers: [],
  bookings: [],
  maintenance: [],
  inspections: [],
  insurances: [],
  incidents: [],
  roadTaxes: [],
  fuelLogs: [],
  operatingSites: [],
  ocrDocuments: [],
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessRole, setAccessRole] = useState<AccessRole | null>(null);

  const [data, setData] = useState<FleetData>(EMPTY_FLEET);
  const [appUsers, setAppUsers] = useState<AppUser[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [importingPdf, setImportingPdf] = useState(false);

  const [activeSection, setActiveSection] = useState<AppSection>('panoramica');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preselectedVehicleId, setPreselectedVehicleId] = useState<string | null>(null);
  const [newBookingTrigger, setNewBookingTrigger] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [rulesVehicleId, setRulesVehicleId] = useState<string | null>(null);
  const [deadlineRules, setDeadlineRules] = useState<DeadlineRules>(() => loadDeadlineRules());
  const [toast, setToast] = useState<string | null>(null);
  const [isSmartphone, setIsSmartphone] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsSmartphone(e.matches);
    setIsSmartphone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isAdmin = accessRole === 'admin';
  const canEditFleet = accessRole === 'gestione' || accessRole === 'admin';
  const canBook = accessRole === 'prenotazioni' || canEditFleet;
  const canEdit = canEditFleet;

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const refreshData = useCallback(async (role: AccessRole) => {
    setLoadingData(true);
    setSyncError(null);
    try {
      const loaded =
        role === 'prenotazioni' ? await loadBookingOnlyData() : await loadAllFleetData();
      setData(loaded);
      if (role === 'admin' || role === 'gestione') {
        const usersList = await listAppUsers();
        setAppUsers(usersList);
      } else {
        setAppUsers([]);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setAccessRole(null);
        setData(EMPTY_FLEET);
        setAppUsers([]);
        setAuthReady(true);
        return;
      }
      const resolved = await resolveUserAccess(nextUser.email, nextUser.emailVerified);
      setAccessRole(resolved);
      if (resolved === 'admin') {
        try {
          await ensureCedAdminDoc();
        } catch {
          // Non bloccante: riprovato all'import o nella sezione Utenti
        }
      }
      setAuthReady(true);
      if (resolved) {
        await refreshData(resolved);
      } else {
        setData(EMPTY_FLEET);
        setAppUsers([]);
      }
    });
    return unsubscribe;
  }, [refreshData]);

  // Restrizioni di navigazione per ruolo
  useEffect(() => {
    if (accessRole === 'prenotazioni' && activeSection !== 'prenotazioni') {
      setActiveSection('prenotazioni');
    } else if (accessRole === 'base' && activeSection === 'utenti') {
      setActiveSection('panoramica');
    }
  }, [accessRole, activeSection]);

  const urgentDeadlinesCount = useMemo(
    () => buildUnifiedDeadlines(data, deadlineRules).filter((d) => d.stato !== 'ok').length,
    [data, deadlineRules],
  );

  const counts = useMemo(
    () => ({
      veicoli: data.vehicles.filter((v) => v.stato !== 'dismesso').length,
      prenotazioni: data.bookings.filter((b) => b.stato === 'prenotata' || b.stato === 'in_corso').length,
      storico: data.bookings.filter((b) => b.stato === 'completata' || b.stato === 'annullata').length,
      scadenziario: urgentDeadlinesCount,
      rifornimenti: data.fuelLogs.length,
      tagliandi: data.maintenance.length,
      revisioni: data.inspections.length,
      assicurazioni: data.insurances.length,
      incidentiAperti: data.incidents.filter((i) => i.stato !== 'chiusa').length,
      dismessi: data.vehicles.filter((v) => v.stato === 'dismesso').length,
      autisti: data.drivers.length,
      sedi: data.operatingSites.filter((s) => s.attiva).length,
      ocrPending: data.ocrDocuments.filter((d) => d.stato === 'pending_review').length,
      utenti: Math.max(ADMIN_EMAILS.length, appUsers.length),
    }),
    [data, appUsers, urgentDeadlinesCount],
  );

  // Controlla se tutti i 9 veicoli reali delle schede PDF sono già presenti
  const missingOfficialVehicles = useMemo(() => {
    const officialIds = createFlitcoRealFleetData().vehicles.map((v) => v.id);
    const present = new Set(data.vehicles.map((v) => v.id));
    return officialIds.filter((id) => !present.has(id)).length;
  }, [data.vehicles]);

  const handleImportOfficialPdfFleet = async () => {
    if (!user || !isAdmin) return;
    setImportingPdf(true);
    try {
      await ensureCedAdminDoc();
      const officialFleet = createFlitcoRealFleetData();
      const result = await importOfficialFlitcoFleet(officialFleet, data);
      await refreshData('admin');
      notify(
        `Flotta PDF importata su Firebase: ${result.vehicles} veicoli, ${result.maintenance} tagliandi e ${result.inspections} revisioni.`,
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Errore durante l’importazione delle schede PDF.',
      );
    } finally {
      setImportingPdf(false);
    }
  };

  // Handlers: Utenti (solo Admin CED)
  const handleSaveAppUser = async (appUser: AppUser, isCreate: boolean) => {
    if (!isAdmin) return;
    try {
      await upsertAppUserDoc(appUser, isCreate);
      setAppUsers((prev) =>
        isCreate
          ? [...prev, appUser]
          : prev.map((u) => (u.email === appUser.email ? appUser : u)),
      );
      notify(`Utente ${appUser.nome} (${appUser.ruolo}) salvato.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio utente.');
    }
  };

  const handleDeleteAppUser = async (email: string) => {
    if (!isAdmin) return;
    try {
      await deleteAppUserDoc(email);
      setAppUsers((prev) => prev.filter((u) => u.email !== email.toLowerCase()));
      notify('Accesso utente revocato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore rimozione utente.');
    }
  };

  // Handlers: Vehicles
  const handleSaveVehicle = async (vehicle: Vehicle) => {
    if (!canEdit) return;
    const exists = data.vehicles.some((v) => v.id === vehicle.id);
    try {
      await upsertVehicleDoc(vehicle, !exists);
      setData((prev) => ({
        ...prev,
        vehicles: exists
          ? prev.vehicles.map((v) => (v.id === vehicle.id ? vehicle : v))
          : [vehicle, ...prev.vehicles],
      }));
      notify(`Veicolo ${vehicle.targa} salvato su Firebase.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio veicolo.');
    }
  };

  const handleUpdateAci = async (vehicleId: string, costoKm: number, info?: AciCostInfo) => {
    if (!canEdit) return;
    try {
      await updateVehicleAciDoc(vehicleId, costoKm, info);
      setData((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === vehicleId ? { ...v, costoKmAci: costoKm, aciInfo: info ?? v.aciInfo } : v,
        ),
      }));
      notify(`Costo ACI aggiornato (${costoKm.toFixed(4)} €/km).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore aggiornamento ACI.');
    }
  };

  const handleDecommissionVehicle = async (vehicleId: string, date: string, reason: string) => {
    if (!canEdit) return;
    try {
      await decommissionVehicleDoc(vehicleId, date, reason);
      setData((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === vehicleId
            ? { ...v, stato: 'dismesso', dismissioneData: date, dismissioneMotivo: reason }
            : v,
        ),
      }));
      notify('Veicolo spostato in Veicoli dismessi.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore dismissione veicolo.');
    }
  };

  const handleRestoreVehicle = async (vehicleId: string) => {
    if (!canEdit) return;
    try {
      await restoreVehicleDoc(vehicleId);
      setData((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === vehicleId
            ? { ...v, stato: 'disponibile', dismissioneData: undefined, dismissioneMotivo: undefined }
            : v,
        ),
      }));
      notify('Veicolo ripristinato nella flotta attiva.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore ripristino veicolo.');
    }
  };

  const handleDeleteVehiclePermanent = async (vehicleId: string) => {
    if (!canEdit) return;
    try {
      await deleteVehicleDoc(vehicleId);
      setData((prev) => ({
        ...prev,
        vehicles: prev.vehicles.filter((v) => v.id !== vehicleId),
      }));
      notify('Veicolo eliminato definitivamente.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione veicolo.');
    }
  };

  // Handlers: Bookings lifecycle (consentiti a Prenotazioni, Gestione e Admin)
  const handleCreateBooking = async (booking: Booking, newDriver?: Driver) => {
    if (!user || !canBook) return;
    try {
      await createBookingAtomic(booking, user.uid, newDriver);
      setData((prev) => ({
        ...prev,
        drivers: newDriver ? [newDriver, ...prev.drivers] : prev.drivers,
        bookings: [booking, ...prev.bookings],
        vehicles: prev.vehicles.map((v) =>
          v.id === booking.vehicleId ? { ...v, stato: 'prenotato' } : v,
        ),
      }));
      notify(
        newDriver
          ? `Prenotazione confermata e autista ${newDriver.nome} ${newDriver.cognome} salvato in Autisti.`
          : 'Prenotazione confermata.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore creazione prenotazione.');
    }
  };

  const handlePickup = async (
    bookingId: string,
    payload: {
      dataRitiroEffettiva: string;
      kmRitiro: number;
      carburanteRitiro: FuelLevel;
      noteRitiro: string;
      checklistRitiro?: ChecklistItem[];
      fotoRitiroIds: string[];
    },
  ) => {
    if (!canBook) return;
    const target = data.bookings.find((b) => b.id === bookingId);
    const veh = target ? data.vehicles.find((v) => v.id === target.vehicleId) : undefined;
    if (!target || !veh) return;
    try {
      await recordPickupAtomic(bookingId, veh.id, veh.kmAttuali, payload);
      setData((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === bookingId ? { ...b, ...payload, stato: 'in_corso' } : b,
        ),
        vehicles: prev.vehicles.map((v) =>
          v.id === veh.id
            ? { ...v, stato: 'in_uso', kmAttuali: Math.max(v.kmAttuali, payload.kmRitiro) }
            : v,
        ),
      }));
      notify('Ritiro registrato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore registrazione ritiro.');
    }
  };

  const handleReturn = async (
    bookingId: string,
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
  ) => {
    if (!user || !canBook) return;
    const target = data.bookings.find((b) => b.id === bookingId);
    const veh = target ? data.vehicles.find((v) => v.id === target.vehicleId) : undefined;
    if (!target || !veh) return;
    try {
      await recordReturnAtomic(bookingId, veh.id, veh.kmAttuali, user.uid, payload, linkedIncident);
      const putInWorkshop = linkedIncident?.gravita === 'alta';
      setData((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === bookingId ? { ...b, ...payload, stato: 'completata' } : b,
        ),
        vehicles: prev.vehicles.map((v) =>
          v.id === veh.id
            ? {
                ...v,
                stato: putInWorkshop ? 'manutenzione' : 'disponibile',
                kmAttuali: Math.max(v.kmAttuali, payload.kmConsegna),
              }
            : v,
        ),
        incidents: linkedIncident ? [linkedIncident, ...prev.incidents] : prev.incidents,
      }));
      notify(
        linkedIncident
          ? 'Consegna completata e segnalazione aperta in Incidenti.'
          : 'Consegna completata e archiviata nello storico.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore registrazione consegna.');
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (!canBook) return;
    const target = data.bookings.find((b) => b.id === bookingId);
    if (!target) return;
    try {
      await cancelBookingAtomic(bookingId, target.vehicleId);
      setData((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === bookingId ? { ...b, stato: 'annullata' } : b,
        ),
        vehicles: prev.vehicles.map((v) =>
          v.id === target.vehicleId ? { ...v, stato: 'disponibile' } : v,
        ),
      }));
      notify('Prenotazione annullata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore annullamento prenotazione.');
    }
  };

  // Office registries
  const handleSaveMaintenance = async (
    rec: MaintenanceRecord,
    syncWorkshopStatus?: 'manutenzione' | 'disponibile',
  ) => {
    if (!canEdit) return;
    const exists = data.maintenance.some((r) => r.id === rec.id);
    try {
      await upsertMaintenanceDoc(rec, !exists);
      if (syncWorkshopStatus) {
        await setVehicleWorkshopStatus(rec.vehicleId, syncWorkshopStatus === 'manutenzione');
      }
      setData((prev) => ({
        ...prev,
        maintenance: exists
          ? prev.maintenance.map((r) => (r.id === rec.id ? rec : r))
          : [rec, ...prev.maintenance],
        vehicles: syncWorkshopStatus
          ? prev.vehicles.map((v) =>
              v.id === rec.vehicleId ? { ...v, stato: syncWorkshopStatus } : v,
            )
          : prev.vehicles,
      }));
      notify(
        syncWorkshopStatus === 'manutenzione'
          ? 'Intervento salvato e veicolo impostato «In officina».'
          : syncWorkshopStatus === 'disponibile'
            ? 'Intervento completato e veicolo riportato «Disponibile».'
            : 'Intervento salvato.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio tagliando.');
    }
  };

  const handleDeleteMaintenance = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteMaintenanceDoc(id);
      setData((prev) => ({
        ...prev,
        maintenance: prev.maintenance.filter((r) => r.id !== id),
      }));
      notify('Tagliando eliminato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione tagliando.');
    }
  };

  const handleSaveInspection = async (rec: InspectionRecord) => {
    if (!canEdit) return;
    const exists = data.inspections.some((r) => r.id === rec.id);
    try {
      await upsertInspectionDoc(rec, !exists);
      setData((prev) => ({
        ...prev,
        inspections: exists
          ? prev.inspections.map((r) => (r.id === rec.id ? rec : r))
          : [rec, ...prev.inspections],
      }));
      notify('Revisione salvata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio revisione.');
    }
  };

  const handleDeleteInspection = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteInspectionDoc(id);
      setData((prev) => ({
        ...prev,
        inspections: prev.inspections.filter((r) => r.id !== id),
      }));
      notify('Revisione eliminata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione revisione.');
    }
  };

  const handleSaveInsurance = async (rec: InsuranceRecord) => {
    if (!canEdit) return;
    const exists = data.insurances.some((r) => r.id === rec.id);
    try {
      await upsertInsuranceDoc(rec, !exists);
      setData((prev) => ({
        ...prev,
        insurances: exists
          ? prev.insurances.map((r) => (r.id === rec.id ? rec : r))
          : [rec, ...prev.insurances],
      }));
      notify('Polizza salvata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio polizza.');
    }
  };

  const handleDeleteInsurance = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteInsuranceDoc(id);
      setData((prev) => ({
        ...prev,
        insurances: prev.insurances.filter((r) => r.id !== id),
      }));
      notify('Polizza eliminata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione polizza.');
    }
  };

  const handleSaveIncident = async (rec: IncidentRecord) => {
    if (!user || !canBook) return;
    const exists = data.incidents.some((r) => r.id === rec.id);
    if (!canEdit && !exists) {
      // Un utente "Prenotazioni" può aprire una nuova segnalazione/guasto ma non modificare schede esistenti
    } else if (!canEdit) {
      return;
    }
    try {
      await upsertIncidentDoc(rec, user.uid, !exists);
      const shouldStopVehicle = rec.gravita === 'alta' && rec.stato !== 'chiusa';
      setData((prev) => ({
        ...prev,
        incidents: exists
          ? prev.incidents.map((r) => (r.id === rec.id ? rec : r))
          : [rec, ...prev.incidents],
        vehicles: shouldStopVehicle
          ? prev.vehicles.map((v) =>
              v.id === rec.vehicleId ? { ...v, stato: 'manutenzione' } : v,
            )
          : prev.vehicles,
      }));
      notify('Segnalazione salvata in Incidenti.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio segnalazione.');
    }
  };

  const handleDeleteIncident = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteIncidentDoc(id);
      setData((prev) => ({
        ...prev,
        incidents: prev.incidents.filter((r) => r.id !== id),
      }));
      notify('Segnalazione eliminata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione segnalazione.');
    }
  };

  const handleSaveDriver = async (drv: Driver) => {
    if (!user || !canEdit) return;
    const exists = data.drivers.some((d) => d.id === drv.id);
    try {
      await upsertDriverDoc(drv, user.uid, !exists);
      setData((prev) => ({
        ...prev,
        drivers: exists
          ? prev.drivers.map((d) => (d.id === drv.id ? drv : d))
          : [drv, ...prev.drivers],
      }));
      notify(`Autista ${drv.nome} ${drv.cognome} salvato.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio autista.');
    }
  };

  const handleDeleteDriver = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteDriverDoc(id);
      setData((prev) => ({
        ...prev,
        drivers: prev.drivers.filter((d) => d.id !== id),
      }));
      notify('Autista rimosso dall’anagrafica.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione autista.');
    }
  };

  // Road taxes (Bollo)
  const handleSaveRoadTax = async (rec: RoadTaxRecord) => {
    if (!canEdit) return;
    const exists = data.roadTaxes.some((r) => r.id === rec.id);
    try {
      await upsertRoadTaxDoc(rec, !exists);
      setData((prev) => ({
        ...prev,
        roadTaxes: exists
          ? prev.roadTaxes.map((r) => (r.id === rec.id ? rec : r))
          : [rec, ...prev.roadTaxes],
      }));
      notify('Bollo auto salvato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio bollo.');
    }
  };

  const handleDeleteRoadTax = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteRoadTaxDoc(id);
      setData((prev) => ({
        ...prev,
        roadTaxes: prev.roadTaxes.filter((r) => r.id !== id),
      }));
      notify('Bollo eliminato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione bollo.');
    }
  };

  // Fuel logs (Rifornimenti)
  const handleSaveFuelLog = async (rec: FuelLogRecord) => {
    if (!user || !canEdit) return;
    const exists = data.fuelLogs.some((r) => r.id === rec.id);
    try {
      await upsertFuelLogDoc(rec, user.uid, !exists);
      setData((prev) => ({
        ...prev,
        fuelLogs: exists
          ? prev.fuelLogs.map((r) => (r.id === rec.id ? rec : r))
          : [rec, ...prev.fuelLogs],
      }));
      notify('Rifornimento salvato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio rifornimento.');
    }
  };

  const handleDeleteFuelLog = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteFuelLogDoc(id);
      setData((prev) => ({
        ...prev,
        fuelLogs: prev.fuelLogs.filter((r) => r.id !== id),
      }));
      notify('Rifornimento eliminato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione rifornimento.');
    }
  };

  // Operating Sites (Sedi operative)
  const handleSaveOperatingSite = async (site: OperatingSite, isCreate: boolean) => {
    if (!canEdit) return;
    try {
      await upsertOperatingSiteDoc(site, isCreate);
      setData((prev) => ({
        ...prev,
        operatingSites: isCreate
          ? [site, ...prev.operatingSites]
          : prev.operatingSites.map((s) => (s.id === site.id ? site : s)),
      }));
      notify(`Sede "${site.nome}" salvata.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio sede operativa.');
    }
  };

  const handleDeleteOperatingSite = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteOperatingSiteDoc(id);
      setData((prev) => ({
        ...prev,
        operatingSites: prev.operatingSites.filter((s) => s.id !== id),
      }));
      notify('Sede operativa eliminata.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione sede operativa.');
    }
  };

  const handleUpdateVehicleSite = async (vehicleId: string, sedeNome: string, sedeId?: string) => {
    if (!canEdit) return;
    try {
      await updateVehicleSiteDoc(vehicleId, sedeNome, sedeId);
      setData((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === vehicleId ? { ...v, sede: sedeNome, sedeId } : v,
        ),
      }));
      notify(`Sede aggiornata a "${sedeNome}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore aggiornamento sede veicolo.');
    }
  };

  // OCR Documents (Scontrini e fatture officina)
  const applyApprovedOcrSideEffects = async (
    ocrDoc: OcrDocumentRecord,
  ): Promise<string | undefined> => {
    if (!user || !canEdit || !ocrDoc.vehicleId) return undefined;
    const veh = data.vehicles.find((v) => v.id === ocrDoc.vehicleId);
    if (!veh) return undefined;

    if (ocrDoc.tipoDocumento === 'rifornimento') {
      if (typeof ocrDoc.litri === 'number' && ocrDoc.litri > 0) {
        const importoVal = typeof ocrDoc.importo === 'number' ? ocrDoc.importo : 0;
        const fuelRec: FuelLogRecord = {
          id: createId('fuel'),
          vehicleId: veh.id,
          data: ocrDoc.data || todayISO(),
          km: typeof ocrDoc.km === 'number' && ocrDoc.km > 0 ? Math.round(ocrDoc.km) : veh.kmAttuali,
          litri: ocrDoc.litri,
          importoTotale: importoVal,
          prezzoAlLitro: ocrDoc.litri > 0 ? Math.round((importoVal / ocrDoc.litri) * 1000) / 1000 : 0,
          pienoCompleto: true,
          stazione: ocrDoc.fornitore || undefined,
          note: ocrDoc.note ? `[OCR] ${ocrDoc.note}` : 'Inserito da scansione OCR approvata',
        };
        await upsertFuelLogDoc(fuelRec, user.uid, true);
        setData((prev) => ({ ...prev, fuelLogs: [fuelRec, ...prev.fuelLogs] }));
        return fuelRec.id;
      }
      return undefined;
    }

    const mntRec: MaintenanceRecord = {
      id: createId('mnt'),
      vehicleId: veh.id,
      data: ocrDoc.data || todayISO(),
      km: typeof ocrDoc.km === 'number' && ocrDoc.km > 0 ? Math.round(ocrDoc.km) : veh.kmAttuali,
      officina: ocrDoc.fornitore || 'Officina (da OCR)',
      descrizione: ocrDoc.note || 'Intervento officina da fattura OCR',
      costo: typeof ocrDoc.importo === 'number' ? ocrDoc.importo : 0,
      stato: 'completato',
      tipoIntervento: 'ordinaria',
      note:
        typeof ocrDoc.iva === 'number'
          ? `IVA rilevata: ${ocrDoc.iva.toFixed(2)} €`
          : undefined,
    };
    await upsertMaintenanceDoc(mntRec, true);
    setData((prev) => ({ ...prev, maintenance: [mntRec, ...prev.maintenance] }));
    return mntRec.id;
  };

  const handleSubmitOcrDocument = async (
    ocrDoc: OcrDocumentRecord,
    approveImmediately: boolean,
  ) => {
    if (!user || !canBook) return;
    const isAdminOrManager = canEdit;
    try {
      let linkedRecordId: string | undefined;
      const finalDoc: OcrDocumentRecord = {
        ...ocrDoc,
        ownerId: user.uid,
        ownerEmail: user.email || undefined,
        stato: approveImmediately && isAdminOrManager ? 'approved' : 'pending_review',
        approvedBy: approveImmediately && isAdminOrManager ? user.email || undefined : undefined,
        approvedAt:
          approveImmediately && isAdminOrManager ? new Date().toISOString() : undefined,
      };
      if (approveImmediately && isAdminOrManager) {
        linkedRecordId = await applyApprovedOcrSideEffects(finalDoc);
        if (linkedRecordId) finalDoc.linkedRecordId = linkedRecordId;
      }
      await upsertOcrDocumentDoc(finalDoc, user.uid, true);
      setData((prev) => ({
        ...prev,
        ocrDocuments: [finalDoc, ...prev.ocrDocuments],
      }));
      if (approveImmediately && isAdminOrManager) {
        notify(
          linkedRecordId
            ? finalDoc.tipoDocumento === 'rifornimento'
              ? 'Documento OCR confermato e registrato in Rifornimenti.'
              : 'Fattura OCR confermata e registrata in Tagliandi.'
            : 'Documento OCR approvato (nessun movimento automatico: verifica veicolo o litri).',
        );
      } else {
        notify('Documento OCR inviato in attesa di conferma Admin.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore salvataggio documento OCR.');
    }
  };

  const handleApproveOcrDocument = async (ocrDoc: OcrDocumentRecord) => {
    if (!user || !canEdit) return;
    try {
      const linkedRecordId = await applyApprovedOcrSideEffects(ocrDoc);
      const updated: OcrDocumentRecord = {
        ...ocrDoc,
        stato: 'approved',
        linkedRecordId: linkedRecordId ?? ocrDoc.linkedRecordId,
        approvedBy: user.email || undefined,
        approvedAt: new Date().toISOString(),
      };
      await upsertOcrDocumentDoc(updated, ocrDoc.ownerId, false);
      setData((prev) => ({
        ...prev,
        ocrDocuments: prev.ocrDocuments.map((d) => (d.id === updated.id ? updated : d)),
      }));
      notify(
        linkedRecordId
          ? updated.tipoDocumento === 'rifornimento'
            ? 'Scontrino confermato e contabilizzato in Rifornimenti.'
            : 'Fattura confermata e contabilizzata in Tagliandi.'
          : 'Documento OCR approvato.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore approvazione documento OCR.');
    }
  };

  const handleRejectOcrDocument = async (ocrDoc: OcrDocumentRecord) => {
    if (!canEdit) return;
    try {
      const updated: OcrDocumentRecord = {
        ...ocrDoc,
        stato: 'rejected',
      };
      await upsertOcrDocumentDoc(updated, ocrDoc.ownerId, false);
      setData((prev) => ({
        ...prev,
        ocrDocuments: prev.ocrDocuments.map((d) => (d.id === updated.id ? updated : d)),
      }));
      notify('Documento OCR scartato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore aggiornamento documento OCR.');
    }
  };

  const handleDeleteOcrDocument = async (id: string) => {
    if (!canEdit) return;
    try {
      await deleteOcrDocumentDoc(id);
      setData((prev) => ({
        ...prev,
        ocrDocuments: prev.ocrDocuments.filter((d) => d.id !== id),
      }));
      notify('Documento OCR eliminato.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Errore eliminazione documento OCR.');
    }
  };

  const openRulesAssistant = (vehicleId?: string | null) => {
    setRulesVehicleId(vehicleId || null);
    setRulesDrawerOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <img
            src="/assets/aistudio/FLITCO_banner_blu_3d7156a1.png"
            alt="FLITCO"
            className="h-10 w-auto mx-auto object-contain"
          />
          <p className="text-sm text-[#5b6472]">Inizializzazione sessione...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!accessRole) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#e4e7ec] rounded-2xl p-8 text-center space-y-5">
          <img
            src="/assets/aistudio/FLITCO_banner_blu_3d7156a1.png"
            alt="FLITCO"
            className="h-9 w-auto mx-auto object-contain"
          />
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#fef3f2] text-[#b42318] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-bold text-[#0c1e35]">Account non abilitato</h1>
            <p className="text-sm text-[#5b6472] leading-relaxed">
              L’indirizzo <span className="font-mono text-[#0c1e35] break-all">{user.email}</span> non è
              ancora autorizzato ad accedere a FLITCO oppure è stato disabilitato.
            </p>
            <p className="text-xs text-[#667085]">
              Richiedi l’abilitazione (Base, Prenotazioni o Gestione) a un amministratore{' '}
              <span className="font-mono text-[#0c1e35]">{ADMIN_EMAILS.join(' / ')}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className={`${btnSecondaryClass} w-full`}
          >
            <LogOut className="w-4 h-4" />
            Esci e cambia account
          </button>
        </div>
      </div>
    );
  }

  const openQuickBookingForVehicle = (vehicleId: string) => {
    if (!canBook) return;
    setPreselectedVehicleId(vehicleId);
    setActiveSection('prenotazioni');
  };

  const openNewBooking = () => {
    if (!canBook) return;
    setNewBookingTrigger(true);
    setActiveSection('prenotazioni');
  };

  const headerRole = ROLE_HEADER_META[accessRole];
  const bookingsOnlyMode = isSmartphone || accessRole === 'prenotazioni';

  if (bookingsOnlyMode) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] text-[#0c1e35] flex flex-col">
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/95 backdrop-blur border-b border-[#e4e7ec] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/flitco_icona_dark_49692607.png"
              alt="FLITCO"
              className="w-7 h-7 rounded-md object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <h1 className="text-sm sm:text-base font-bold text-[#0c1e35] truncate">
                Prenotazioni
              </h1>
              <p className="text-[11px] text-[#667085] truncate">
                {headerRole.label} · {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openRulesAssistant()}
              title="Assistente Regole & Sinistri"
              className="p-2 text-[#b45309] hover:text-[#92400e] hover:bg-[#fffbeb] rounded-lg transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <ShieldAlert className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => refreshData(accessRole)}
              disabled={loadingData}
              title="Aggiorna prenotazioni"
              className="p-2 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-lg transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              title="Esci"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#344054] bg-[#f6f7f9] hover:bg-[#eceff3] rounded-lg transition-colors min-h-[40px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Esci</span>
            </button>
          </div>
        </header>

        <main
          className={`flex-1 w-full mx-auto ${
            isSmartphone ? 'px-3.5 py-4 max-w-lg' : 'p-6 lg:p-8 max-w-[1100px] space-y-6'
          }`}
        >
          {syncError ? (
            <div className="mb-4 p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b] break-words">
              Errore sincronizzazione Firestore: {syncError}
            </div>
          ) : null}

          {loadingData && data.vehicles.length === 0 ? (
            <div className="bg-white border border-[#e4e7ec] rounded-2xl p-8 text-center text-sm text-[#5b6472]">
              Caricamento prenotazioni da <span className="font-mono text-[#0c1e35]">flitco</span>...
            </div>
          ) : (
            <BookingsView
              vehicles={data.vehicles}
              drivers={data.drivers}
              bookings={data.bookings}
              canEdit={canBook}
              mobileMode={isSmartphone}
              currentUserEmail={user.email}
              onCreateBooking={handleCreateBooking}
              onPickup={handlePickup}
              onReturn={handleReturn}
              onCancelBooking={handleCancelBooking}
              onReportIncident={handleSaveIncident}
              onOpenOcr={canBook ? () => setOcrModalOpen(true) : undefined}
              onOpenRules={openRulesAssistant}
              preselectedVehicleId={preselectedVehicleId}
              openNewTrigger={newBookingTrigger}
              onConsumeTriggers={() => {
                setPreselectedVehicleId(null);
                setNewBookingTrigger(false);
              }}
            />
          )}
        </main>

        <OcrUploadModal
          open={ocrModalOpen}
          onClose={() => setOcrModalOpen(false)}
          vehicles={data.vehicles}
          canApprove={canEdit}
          currentUserId={user.uid}
          currentUserEmail={user.email}
          onSubmitDocument={handleSubmitOcrDocument}
        />

        <RulesAssistantDrawer
          open={rulesDrawerOpen}
          onClose={() => setRulesDrawerOpen(false)}
          vehicles={data.vehicles}
          operatingSites={data.operatingSites}
          initialVehicleId={rulesVehicleId}
        />

        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className={`fixed left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 px-4 py-3 bg-[#0c1e35] text-white text-sm font-medium rounded-xl shadow-lg ${
              isSmartphone && canBook ? 'bottom-24' : 'bottom-5'
            }`}
          >
            {toast}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#0c1e35] flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        accessRole={accessRole}
        counts={counts}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userEmail={user.email}
        onSignOut={() => signOut(auth)}
      />

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-[#e4e7ec] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Apri menu"
              className="lg:hidden p-2 -ml-2 text-[#475467] hover:text-[#111827] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <img
                src="/assets/aistudio/flitco_icona_dark_49692607.png"
                alt="FLITCO"
                className="w-5 h-5 rounded object-contain hidden sm:block shrink-0"
              />
              <span className="text-[#475467] font-medium hidden sm:inline whitespace-nowrap">
                FLITCO
              </span>
              <span className="text-[#d0d5dd] hidden sm:inline">/</span>
              <h1 className="font-semibold text-[#0c1e35] truncate">
                {SECTION_LABELS[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-flex">
              <StatusText label={headerRole.label} tone={headerRole.tone} />
            </span>

            <button
              type="button"
              onClick={() => refreshData(accessRole)}
              disabled={loadingData}
              title="Aggiorna dati da Firebase"
              className="p-2 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => openRulesAssistant()}
              title="Assistente Regole & Sinistri"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#92400e] bg-[#fffbeb] hover:bg-[#fef3c7] border border-[#fde68a] rounded-lg transition-colors"
            >
              <ShieldAlert className="w-4 h-4" />
              Regole &amp; Sinistri
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              title="Export contabile rapido CSV/PDF"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#344054] bg-[#f6f7f9] hover:bg-[#eceff3] rounded-lg transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export
            </button>

            <button
              type="button"
              onClick={() => {
                exportFleetJson(data);
                notify('Backup JSON esportato.');
              }}
              title="Esporta backup JSON"
              className="hidden sm:inline-flex p-2 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto space-y-6">
          {syncError ? (
            <div className="p-4 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-sm text-[#991b1b] break-words">
              Errore sincronizzazione Firestore: {syncError}
            </div>
          ) : null}

          {!loadingData && isAdmin && missingOfficialVehicles > 0 ? (
            <div className="p-5 rounded-xl bg-white border border-[#e4e7ec] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#0c1e35]">
                  Flotta ufficiale pronta dalle schede PDF allegate
                </h3>
                <p className="text-sm text-[#5b6472] mt-0.5">
                  Importa su Firestore i 9 veicoli aziendali (con telaio, immatricolazione, pneumatici e schede PDF), i 12 tagliandi programmati e le 9 revisioni ministeriali.
                </p>
              </div>
              <button
                type="button"
                onClick={handleImportOfficialPdfFleet}
                disabled={importingPdf}
                className={btnPrimaryClass}
              >
                <FileUp className="w-4 h-4" />
                {importingPdf ? 'Importazione in corso...' : 'Importa flotta dalle schede PDF'}
              </button>
            </div>
          ) : null}

          {loadingData && data.vehicles.length === 0 ? (
            <div className="bg-white border border-[#e4e7ec] rounded-xl p-10 text-center text-sm text-[#5b6472]">
              Caricamento dati dal progetto Firebase <span className="font-mono text-[#0c1e35]">flitco</span>...
            </div>
          ) : (
            <>
              {activeSection === 'panoramica' ? (
                <OverviewView
                  data={data}
                  accessRole={accessRole}
                  canEdit={canEdit}
                  deadlineRules={deadlineRules}
                  onNavigate={setActiveSection}
                  onOpenNewBooking={openNewBooking}
                  onOpenExport={() => setExportOpen(true)}
                />
              ) : null}

              {activeSection === 'veicoli' ? (
                <VehiclesView
                  vehicles={data.vehicles}
                  operatingSites={data.operatingSites}
                  canEdit={canEdit}
                  onSaveVehicle={handleSaveVehicle}
                  onUpdateVehicleSite={handleUpdateVehicleSite}
                  onUpdateAci={handleUpdateAci}
                  onDecommission={handleDecommissionVehicle}
                  onQuickBook={openQuickBookingForVehicle}
                  onOpenRules={openRulesAssistant}
                />
              ) : null}

              {activeSection === 'sedi' ? (
                <OperatingSitesView
                  sites={data.operatingSites}
                  vehicles={data.vehicles}
                  canEdit={canEdit}
                  onSaveSite={handleSaveOperatingSite}
                  onDeleteSite={handleDeleteOperatingSite}
                />
              ) : null}

              {activeSection === 'prenotazioni' ? (
                <BookingsView
                  vehicles={data.vehicles}
                  drivers={data.drivers}
                  bookings={data.bookings}
                  canEdit={canBook}
                  currentUserEmail={user.email}
                  onCreateBooking={handleCreateBooking}
                  onPickup={handlePickup}
                  onReturn={handleReturn}
                  onCancelBooking={handleCancelBooking}
                  onReportIncident={handleSaveIncident}
                  onOpenOcr={canBook ? () => setOcrModalOpen(true) : undefined}
                  onOpenRules={openRulesAssistant}
                  preselectedVehicleId={preselectedVehicleId}
                  openNewTrigger={newBookingTrigger}
                  onConsumeTriggers={() => {
                    setPreselectedVehicleId(null);
                    setNewBookingTrigger(false);
                  }}
                />
              ) : null}

              {activeSection === 'storico' ? (
                <HistoryView
                  bookings={data.bookings}
                  vehicles={data.vehicles}
                  drivers={data.drivers}
                />
              ) : null}

              {activeSection === 'tagliandi' ? (
                <MaintenanceView
                  records={data.maintenance}
                  vehicles={data.vehicles}
                  canEdit={canEdit}
                  onSave={handleSaveMaintenance}
                  onDelete={handleDeleteMaintenance}
                />
              ) : null}

              {activeSection === 'revisioni' ? (
                <InspectionsView
                  records={data.inspections}
                  vehicles={data.vehicles}
                  canEdit={canEdit}
                  onSave={handleSaveInspection}
                  onDelete={handleDeleteInspection}
                />
              ) : null}

              {activeSection === 'assicurazioni' ? (
                <InsurancesView
                  records={data.insurances}
                  vehicles={data.vehicles}
                  canEdit={canEdit}
                  onSave={handleSaveInsurance}
                  onDelete={handleDeleteInsurance}
                />
              ) : null}

              {activeSection === 'scadenziario' ? (
                <DeadlinesView
                  data={data}
                  rules={deadlineRules}
                  onRulesChange={setDeadlineRules}
                  canEdit={canEdit}
                  onNavigate={setActiveSection}
                  onSaveRoadTax={handleSaveRoadTax}
                  onDeleteRoadTax={handleDeleteRoadTax}
                />
              ) : null}

              {activeSection === 'rifornimenti' ? (
                <FuelView
                  records={data.fuelLogs}
                  vehicles={data.vehicles}
                  drivers={data.drivers}
                  canEdit={canEdit}
                  onSave={handleSaveFuelLog}
                  onDelete={handleDeleteFuelLog}
                />
              ) : null}

              {activeSection === 'ocr' ? (
                <OcrDocumentsView
                  documents={data.ocrDocuments}
                  vehicles={data.vehicles}
                  canEdit={canEdit}
                  onOpenUpload={() => setOcrModalOpen(true)}
                  onApprove={handleApproveOcrDocument}
                  onReject={handleRejectOcrDocument}
                  onDelete={handleDeleteOcrDocument}
                />
              ) : null}

              {activeSection === 'incidenti' ? (
                <IncidentsView
                  records={data.incidents}
                  vehicles={data.vehicles}
                  drivers={data.drivers}
                  canEdit={canEdit}
                  onSave={handleSaveIncident}
                  onDelete={handleDeleteIncident}
                />
              ) : null}

              {activeSection === 'dismessi' ? (
                <DecommissionedView
                  vehicles={data.vehicles}
                  canEdit={canEdit}
                  onRestore={handleRestoreVehicle}
                  onDeletePermanent={handleDeleteVehiclePermanent}
                />
              ) : null}

              {activeSection === 'autisti' ? (
                <DriversView
                  drivers={data.drivers}
                  bookings={data.bookings}
                  canEdit={canEdit}
                  onSave={handleSaveDriver}
                  onDelete={handleDeleteDriver}
                />
              ) : null}

              {activeSection === 'utenti' && accessRole !== 'base' ? (
                <UsersView
                  users={appUsers}
                  isAdmin={isAdmin}
                  onSaveUser={handleSaveAppUser}
                  onDeleteUser={handleDeleteAppUser}
                />
              ) : null}
            </>
          )}
        </main>
      </div>

      <ExportContabileModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        data={data}
      />

      <OcrUploadModal
        open={ocrModalOpen}
        onClose={() => setOcrModalOpen(false)}
        vehicles={data.vehicles}
        canApprove={canEdit}
        currentUserId={user.uid}
        currentUserEmail={user.email}
        onSubmitDocument={handleSubmitOcrDocument}
      />

      <RulesAssistantDrawer
        open={rulesDrawerOpen}
        onClose={() => setRulesDrawerOpen(false)}
        vehicles={data.vehicles}
        operatingSites={data.operatingSites}
        initialVehicleId={rulesVehicleId}
      />

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-3 bg-[#0c1e35] text-white text-sm font-medium rounded-lg shadow-lg max-w-sm"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
