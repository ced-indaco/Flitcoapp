import {
  doc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Booking,
  BookingLockSlot,
  BookingNotification,
  BookingWaitlistEntry,
  Driver,
  IncidentReportRecord,
  SafetyLock,
  Vehicle,
} from '../types/fleet';
import { OperationType, db, handleFirestoreError } from './firebase';
import { createId } from './format';
import { ACTIVE_BOOKING_STATUSES, enumerateSlotDays, slotsOverlap } from './smartBooking';

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
}

function clip(value: string | undefined, maxLen: number): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function cleanObject<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function lockDocId(vehicleId: string, dateKey: string): string {
  return sanitizeId(`${vehicleId}_${dateKey}`);
}

function buildBookingDocData(b: Booking, ownerId: string): Record<string, unknown> {
  return cleanObject({
    ownerId: sanitizeId(ownerId),
    vehicleId: sanitizeId(b.vehicleId),
    driverId: sanitizeId(b.driverId),
    dataInizio: clip(b.dataInizio, 32) || new Date().toISOString().slice(0, 16),
    dataFine: clip(b.dataFine, 32) || new Date().toISOString().slice(0, 16),
    destinazione: clip(b.destinazione, 200) || 'Destinazione',
    motivo: clip(b.motivo, 400) || 'Trasferta aziendale',
    stato: b.stato,
    fotoRitiroIds: (b.fotoRitiroIds || []).slice(0, 12).map(sanitizeId),
    fotoConsegnaIds: (b.fotoConsegnaIds || []).slice(0, 12).map(sanitizeId),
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function buildDriverDocData(d: Driver, ownerId: string): Record<string, unknown> {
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
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function buildNotificationDocData(n: BookingNotification): Record<string, unknown> {
  return cleanObject({
    recipientEmail: (n.recipientEmail || 'all').trim().toLowerCase().slice(0, 160),
    tipo: n.tipo,
    titolo: clip(n.titolo, 140) || 'Notifica',
    messaggio: clip(n.messaggio, 500) || '',
    bookingId: n.bookingId ? sanitizeId(n.bookingId) : undefined,
    vehicleId: n.vehicleId ? sanitizeId(n.vehicleId) : undefined,
    incidentReportId: n.incidentReportId ? sanitizeId(n.incidentReportId) : undefined,
    read: false,
    createdAt: serverTimestamp(),
  });
}

/**
 * Crea una o più prenotazioni (ricorrenti) in una singola transazione Firestore atomica,
 * controllando in tempo reale `vehicles/{id}` (stato + safetyLock) e
 * `booking_locks/{vehicleId}_{YYYY-MM-DD}` per impedire sovrapposizioni e doppi invii.
 */
export async function createBookingsTransactional(
  bookings: Booking[],
  ownerId: string,
  newDriver?: Driver,
  notification?: Omit<BookingNotification, 'id' | 'read' | 'createdAt'>,
): Promise<{ createdBookings: Booking[]; skippedDuplicate: boolean }> {
  if (!bookings.length) {
    throw new Error('Nessuna prenotazione da creare.');
  }
  const vehicleId = sanitizeId(bookings[0].vehicleId);
  const vehRef = doc(db, 'vehicles', vehicleId);

  // Raccolta giorni unici da bloccare (max 12 occorrenze x pochi giorni -> ben sotto limite tx)
  const dayKeysSet = new Set<string>();
  for (const b of bookings) {
    for (const dk of enumerateSlotDays(b.dataInizio, b.dataFine, 14)) {
      dayKeysSet.add(dk);
    }
  }
  const dayKeys = Array.from(dayKeysSet).slice(0, 80);

  try {
    const result = await runTransaction(db, async (tx) => {
      // Idempotenza doppio invio sul primo bookingId
      const firstRef = doc(db, 'bookings', sanitizeId(bookings[0].id));
      const firstSnap = await tx.get(firstRef);
      if (firstSnap.exists()) {
        return { createdBookings: [] as Booking[], skippedDuplicate: true };
      }

      const vehSnap = await tx.get(vehRef);
      if (!vehSnap.exists()) {
        throw new Error('Veicolo non trovato su Firestore.');
      }
      const vehData = vehSnap.data() as Partial<Vehicle>;
      if (vehData.stato === 'dismesso') {
        throw new Error('Il veicolo selezionato è dismesso.');
      }
      if (vehData.safetyLock?.active) {
        throw new Error(
          `Veicolo bloccato per sicurezza: ${vehData.safetyLock.reason || 'in attesa di sblocco responsabile.'}`,
        );
      }
      if (vehData.stato === 'manutenzione') {
        throw new Error('Il veicolo è attualmente in officina / fermo macchina.');
      }

      // Legge tutti i bucket giornalieri interessati
      const lockSnaps = await Promise.all(
        dayKeys.map((dk) => tx.get(doc(db, 'booking_locks', lockDocId(vehicleId, dk)))),
      );
      const daySlotsMap = new Map<string, BookingLockSlot[]>();
      dayKeys.forEach((dk, idx) => {
        const snap = lockSnaps[idx];
        const rawSlots = snap.exists() ? (snap.data().slots as BookingLockSlot[] | undefined) : undefined;
        daySlotsMap.set(dk, Array.isArray(rawSlots) ? [...rawSlots] : []);
      });

      // Verifica sovrapposizione con slot esistenti e fra le occorrenze stesse
      for (const b of bookings) {
        const days = enumerateSlotDays(b.dataInizio, b.dataFine, 14);
        for (const dk of days) {
          const existingSlots = daySlotsMap.get(dk) || [];
          const conflict = existingSlots.find((s) =>
            slotsOverlap(b.dataInizio, b.dataFine, s.start, s.end),
          );
          if (conflict) {
            throw new Error(
              `Slot non disponibile sul veicolo il ${dk}: già occupato (${conflict.start.slice(11, 16)}–${conflict.end.slice(11, 16)}). Puoi aggiungerti alla lista d'attesa.`,
            );
          }
          if (existingSlots.length >= 30) {
            throw new Error(`Limite slot giornaliero raggiunto per la data ${dk}.`);
          }
          existingSlots.push({
            bookingId: sanitizeId(b.id),
            start: b.dataInizio,
            end: b.dataFine,
          });
          daySlotsMap.set(dk, existingSlots);
        }
      }

      // Scritture atomiche
      if (newDriver) {
        tx.set(doc(db, 'drivers', sanitizeId(newDriver.id)), buildDriverDocData(newDriver, ownerId));
      }
      for (const b of bookings) {
        tx.set(doc(db, 'bookings', sanitizeId(b.id)), buildBookingDocData(b, ownerId));
      }
      for (const dk of dayKeys) {
        const slots = daySlotsMap.get(dk) || [];
        tx.set(doc(db, 'booking_locks', lockDocId(vehicleId, dk)), {
          vehicleId,
          dateKey: dk,
          slots: slots.slice(0, 30),
          updatedAt: serverTimestamp(),
        });
      }

      // Aggiorna stato rapido veicolo solo se la prenotazione è confermata e inizia entro 48h
      const firstStartMs = new Date(bookings[0].dataInizio).getTime();
      const isSoon = Number.isFinite(firstStartMs) && firstStartMs - Date.now() <= 48 * 3600 * 1000;
      if (bookings[0].stato === 'prenotata' && vehData.stato === 'disponibile' && isSoon) {
        tx.update(vehRef, {
          stato: 'prenotato',
          updatedAt: serverTimestamp(),
        });
      }

      if (notification) {
        const notifId = createId('ntf');
        tx.set(
          doc(db, 'booking_notifications', notifId),
          buildNotificationDocData({
            ...notification,
            id: notifId,
            read: false,
            createdAt: new Date().toISOString(),
          }),
        );
      }

      return { createdBookings: bookings, skippedDuplicate: false };
    });

    return result;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Slot non disponibile') ||
        err.message.includes('bloccato per sicurezza') ||
        err.message.includes('in officina') ||
        err.message.includes('dismesso') ||
        err.message.includes('Limite slot'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `bookings_tx/${vehicleId}`);
  }
}

/**
 * Libera i lock giornalieri di una prenotazione annullata/completata e,
 * se esiste una richiesta in lista d'attesa compatibile, notifica/promuove.
 */
export async function cancelBookingTransactional(
  booking: Booking,
  waitlistCandidates: BookingWaitlistEntry[],
  allBookings: Booking[],
): Promise<{ promotedCandidate?: BookingWaitlistEntry }> {
  const vehicleId = sanitizeId(booking.vehicleId);
  const bookingRef = doc(db, 'bookings', sanitizeId(booking.id));
  const vehRef = doc(db, 'vehicles', vehicleId);
  const dayKeys = enumerateSlotDays(booking.dataInizio, booking.dataFine, 14);

  const compatibleCandidate = waitlistCandidates
    .filter(
      (w) =>
        w.stato === 'in_attesa' &&
        w.vehicleId === booking.vehicleId &&
        slotsOverlap(w.dataInizio, w.dataFine, booking.dataInizio, booking.dataFine),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];

  const remainingActiveOnVeh = allBookings.filter(
    (b) => b.id !== booking.id && b.vehicleId === booking.vehicleId && ACTIVE_BOOKING_STATUSES.has(b.stato),
  );

  try {
    await runTransaction(db, async (tx) => {
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) return;
      const vehSnap = await tx.get(vehRef);
      const lockSnaps = await Promise.all(
        dayKeys.map((dk) => tx.get(doc(db, 'booking_locks', lockDocId(vehicleId, dk)))),
      );

      tx.update(bookingRef, {
        stato: 'annullata',
        updatedAt: serverTimestamp(),
      });

      dayKeys.forEach((dk, idx) => {
        const snap = lockSnaps[idx];
        if (!snap.exists()) return;
        const currentSlots = (snap.data().slots as BookingLockSlot[] | undefined) || [];
        const nextSlots = currentSlots.filter((s) => s.bookingId !== sanitizeId(booking.id));
        tx.set(doc(db, 'booking_locks', lockDocId(vehicleId, dk)), {
          vehicleId,
          dateKey: dk,
          slots: nextSlots.slice(0, 30),
          updatedAt: serverTimestamp(),
        });
      });

      if (vehSnap.exists()) {
        const vData = vehSnap.data() as Partial<Vehicle>;
        if (!vData.safetyLock?.active && vData.stato === 'prenotato' && remainingActiveOnVeh.length === 0) {
          tx.update(vehRef, {
            stato: 'disponibile',
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (compatibleCandidate) {
        const wRef = doc(db, 'booking_waitlist', sanitizeId(compatibleCandidate.id));
        tx.update(wRef, {
          stato: 'promossa',
          notifiedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        const notifId = createId('ntf');
        tx.set(
          doc(db, 'booking_notifications', notifId),
          buildNotificationDocData({
            id: notifId,
            recipientEmail: compatibleCandidate.requesterEmail,
            tipo: 'lista_attesa',
            titolo: 'Slot liberato — Lista d’attesa promossa',
            messaggio: `Si è liberato lo slot richiesto dal ${compatibleCandidate.dataInizio.slice(0, 16).replace('T', ' ')}. Conferma subito la prenotazione dalla sezione Lista d’attesa.`,
            vehicleId: compatibleCandidate.vehicleId,
            read: false,
            createdAt: new Date().toISOString(),
          }),
        );
      }
    });

    return { promotedCandidate: compatibleCandidate };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

/**
 * Rimuove lo slot di blocco quando una prenotazione passa a `completata`.
 */
export async function releaseBookingLocks(booking: Booking): Promise<void> {
  const vehicleId = sanitizeId(booking.vehicleId);
  const dayKeys = enumerateSlotDays(booking.dataInizio, booking.dataFine, 14);
  try {
    await runTransaction(db, async (tx) => {
      const snaps = await Promise.all(
        dayKeys.map((dk) => tx.get(doc(db, 'booking_locks', lockDocId(vehicleId, dk)))),
      );
      dayKeys.forEach((dk, idx) => {
        const snap = snaps[idx];
        if (!snap.exists()) return;
        const currentSlots = (snap.data().slots as BookingLockSlot[] | undefined) || [];
        const nextSlots = currentSlots.filter((s) => s.bookingId !== sanitizeId(booking.id));
        tx.set(doc(db, 'booking_locks', lockDocId(vehicleId, dk)), {
          vehicleId,
          dateKey: dk,
          slots: nextSlots.slice(0, 30),
          updatedAt: serverTimestamp(),
        });
      });
    });
  } catch {
    // Non blocca il completamento se il lock non esisteva (prenotazioni storiche)
  }
}

/**
 * Applica immediatamente il blocco di sicurezza sul veicolo e marca
 * le sole prenotazioni FUTURE confermate/in attesa come `in_revisione`
 * (`conflittoSicurezza: true`), lasciando intatto tutto lo storico concluso.
 */
export async function applySafetyLockForIncident(
  report: IncidentReportRecord,
  futureBookingsOnVehicle: Booking[],
  actorEmail: string,
): Promise<{ flaggedBookingIds: string[] }> {
  const vehicleId = sanitizeId(report.vehicleId);
  const nowIso = new Date().toISOString();
  const lockPayload: SafetyLock = {
    active: true,
    reason: `[${report.categoria.replace(/_/g, ' ')}] ${report.descrizione.slice(0, 180)}`,
    incidentReportId: sanitizeId(report.id),
    lockedAt: nowIso,
    lockedBy: actorEmail.trim().toLowerCase(),
  };

  const flagged = futureBookingsOnVehicle.filter(
    (b) =>
      b.vehicleId === report.vehicleId &&
      (b.stato === 'prenotata' || b.stato === 'in_attesa_approvazione'),
  );

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'vehicles', vehicleId), {
      stato: 'manutenzione',
      safetyLock: lockPayload,
      updatedAt: serverTimestamp(),
    });
    for (const b of flagged) {
      batch.update(doc(db, 'bookings', sanitizeId(b.id)), {
        stato: 'in_revisione',
        conflittoSicurezza: true,
        motivoConflitto: `Blocco sicurezza da segnalazione ${report.id}: ${report.categoria.replace(/_/g, ' ')}`,
        updatedAt: serverTimestamp(),
      });
    }
    const notifId = createId('ntf');
    batch.set(
      doc(db, 'booking_notifications', notifId),
      buildNotificationDocData({
        id: notifId,
        recipientEmail: 'all',
        tipo: 'sicurezza',
        titolo: 'Blocco sicurezza immediato veicolo',
        messaggio: `Segnalazione critica (${report.categoria.replace(/_/g, ' ')}) aperta da ${actorEmail}. ${flagged.length > 0 ? `${flagged.length} prenotazioni future marcate in revisione.` : 'Nessuna prenotazione futura in conflitto.'}`,
        vehicleId,
        incidentReportId: report.id,
        read: false,
        createdAt: nowIso,
      }),
    );
    await batch.commit();
    return { flaggedBookingIds: flagged.map((b) => b.id) };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `safety_lock/${vehicleId}`);
  }
}

/**
 * Sblocco sicurezza riservato esclusivamente ad Admin / Gestione (enforced in firestore.rules)
 * con motivazione obbligatoria tracciata.
 */
export async function unlockVehicleSafetyLock(
  vehicle: Vehicle,
  actorEmail: string,
  unlockReason: string,
): Promise<SafetyLock> {
  const cleanReason = unlockReason.trim();
  if (!cleanReason) {
    throw new Error('Inserisci la motivazione dello sblocco di sicurezza.');
  }
  const nextLock: SafetyLock = {
    active: false,
    reason: vehicle.safetyLock?.reason || 'Blocco sicurezza precedente',
    incidentReportId: vehicle.safetyLock?.incidentReportId,
    lockedAt: vehicle.safetyLock?.lockedAt || new Date().toISOString(),
    lockedBy: vehicle.safetyLock?.lockedBy || actorEmail.toLowerCase(),
    unlockedAt: new Date().toISOString(),
    unlockedBy: actorEmail.trim().toLowerCase(),
    unlockReason: cleanReason.slice(0, 300),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'vehicles', sanitizeId(vehicle.id)), {
      stato: 'disponibile',
      safetyLock: nextLock,
      updatedAt: serverTimestamp(),
    });
    const notifId = createId('ntf');
    batch.set(
      doc(db, 'booking_notifications', notifId),
      buildNotificationDocData({
        id: notifId,
        recipientEmail: 'all',
        tipo: 'sicurezza',
        titolo: `Veicolo ${vehicle.targa} sbloccato`,
        messaggio: `Sblocco sicurezza effettuato da ${actorEmail}. Motivo: ${cleanReason}`,
        vehicleId: vehicle.id,
        read: false,
        createdAt: new Date().toISOString(),
      }),
    );
    await batch.commit();
    return nextLock;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vehicles/${vehicle.id}/safetyLock`);
  }
}
