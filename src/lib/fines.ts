import {
  Booking,
  Driver,
  FineAuditEntry,
  FineAutoMatchSource,
  FineNotificationStatus,
  FinePaymentStatus,
  FineRecord,
  FineRecourseStatus,
  HandoverRecord,
  Vehicle,
} from '../types/fleet';

export const FINE_NOTIFICATION_LABELS: Record<FineNotificationStatus, string> = {
  da_notificare: 'Da notificare',
  notificata: 'Notificata',
  contestata: 'Contestata',
  chiusa: 'Chiusa',
};

export const FINE_PAYMENT_LABELS: Record<FinePaymentStatus, string> = {
  da_pagare: 'Da pagare',
  pagata: 'Pagata',
  rateizzata: 'Rateizzata',
  prescritta: 'Prescritta',
};

export const FINE_RECOURSE_LABELS: Record<FineRecourseStatus, string> = {
  non_applicabile: 'Non applicabile',
  in_corso: 'In corso',
  recuperata: 'Recuperata',
  assorbita_azienda: 'Assorbita azienda',
};

export const FINE_MATCH_SOURCE_LABELS: Record<FineAutoMatchSource, string> = {
  handover: 'Handover (ritiro/consegna)',
  booking: 'Prenotazione',
  ravvicinata: 'Corrispondenza ravvicinata (±24h)',
  nessuna: 'Nessun abbinamento automatico',
};

export function normalizePlate(raw: string): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function parseTimestampMs(raw?: string): number | null {
  if (!raw) return null;
  const normalized = raw.length === 10 ? `${raw}T12:00:00` : raw;
  const t = new Date(normalized).getTime();
  return Number.isFinite(t) ? t : null;
}

export interface FineDriverMatch {
  vehicle?: Vehicle;
  driver?: Driver;
  driverId?: string;
  driverNome?: string;
  driverEmail?: string;
  bookingId?: string;
  handoverId?: string;
  source: FineAutoMatchSource;
  windowLabel: string;
  detail: string;
}

/**
 * Cerca automaticamente il veicolo e il conducente assegnato nella finestra
 * temporale dell'infrazione con priorità:
 * 1) Schede digitali immutabili (handovers) ritiro -> consegna
 * 2) Prenotazioni (effective ritiro/consegna o finestra pianificata, escluse annullate)
 * 3) Corrispondenza ravvicinata (±24h) sullo stesso veicolo
 */
export function matchFineToDriver(params: {
  targa: string;
  dataOraInfrazione: string;
  vehicles: Vehicle[];
  drivers: Driver[];
  bookings: Booking[];
  handovers: HandoverRecord[];
}): FineDriverMatch {
  const cleanPlate = normalizePlate(params.targa);
  if (!cleanPlate) {
    return {
      source: 'nessuna',
      windowLabel: '',
      detail: 'Inserisci la targa per avviare la ricerca del veicolo.',
    };
  }

  const vehicle = params.vehicles.find((v) => normalizePlate(v.targa) === cleanPlate);
  if (!vehicle) {
    return {
      source: 'nessuna',
      windowLabel: '',
      detail: `Nessun veicolo trovato con targa "${params.targa.toUpperCase()}".`,
    };
  }

  const fineMs = parseTimestampMs(params.dataOraInfrazione);
  if (fineMs === null) {
    return {
      vehicle,
      source: 'nessuna',
      windowLabel: '',
      detail: 'Veicolo individuato. Inserisci data e ora dell’infrazione per abbinare il conducente.',
    };
  }

  const driverById = new Map(params.drivers.map((d) => [d.id, d]));
  const fmt = (ms: number) =>
    new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));

  // 1) Priorità massima: handovers (coppie ritiro -> consegna per bookingId)
  const vehicleHandovers = params.handovers.filter((h) => h.vehicleId === vehicle.id);
  const byBooking = new Map<string, { ritiro?: HandoverRecord; consegna?: HandoverRecord }>();
  for (const h of vehicleHandovers) {
    const slot = byBooking.get(h.bookingId) || {};
    if (h.fase === 'ritiro') {
      if (!slot.ritiro || (parseTimestampMs(h.timestamp) || 0) <= (parseTimestampMs(slot.ritiro.timestamp) || 0)) {
        slot.ritiro = h;
      }
    } else if (h.fase === 'consegna') {
      if (!slot.consegna || (parseTimestampMs(h.timestamp) || 0) >= (parseTimestampMs(slot.consegna.timestamp) || 0)) {
        slot.consegna = h;
      }
    }
    byBooking.set(h.bookingId, slot);
  }

  for (const [bookingId, pair] of byBooking.entries()) {
    if (!pair.ritiro) continue;
    const startMs = parseTimestampMs(pair.ritiro.timestamp);
    if (startMs === null) continue;
    const endMs = pair.consegna ? parseTimestampMs(pair.consegna.timestamp) : null;
    const within = endMs !== null ? fineMs >= startMs && fineMs <= endMs : fineMs >= startMs;
    if (within) {
      const driver = driverById.get(pair.ritiro.driverId);
      const driverNome = driver ? `${driver.nome} ${driver.cognome}` : pair.ritiro.driverNome;
      const windowLabel = endMs !== null ? `${fmt(startMs)} → ${fmt(endMs)}` : `Dal ${fmt(startMs)} (in corso)`;
      return {
        vehicle,
        driver,
        driverId: pair.ritiro.driverId,
        driverNome,
        driverEmail: (driver?.email || '').trim().toLowerCase(),
        bookingId,
        handoverId: pair.ritiro.id,
        source: 'handover',
        windowLabel,
        detail: `Conducente individuato dalla scheda digitale immutabile di ritiro${endMs !== null ? '/consegna' : ''}.`,
      };
    }
  }

  // 2) Seconda priorità: prenotazioni (effettive o pianificate, escluse annullate)
  const vehicleBookings = params.bookings.filter(
    (b) => b.vehicleId === vehicle.id && b.stato !== 'annullata',
  );

  for (const b of vehicleBookings) {
    const startMs = parseTimestampMs(b.dataRitiroEffettiva || b.dataInizio);
    const endMs = parseTimestampMs(b.dataConsegnaEffettiva || b.dataFine);
    if (startMs === null || endMs === null) continue;
    if (fineMs >= startMs && fineMs <= endMs) {
      const driver = driverById.get(b.driverId);
      const driverNome = driver ? `${driver.nome} ${driver.cognome}` : b.perContoDi || 'Conducente';
      return {
        vehicle,
        driver,
        driverId: b.driverId,
        driverNome,
        driverEmail: (driver?.email || '').trim().toLowerCase(),
        bookingId: b.id,
        source: 'booking',
        windowLabel: `${fmt(startMs)} → ${fmt(endMs)}`,
        detail: `Conducente individuato dalla prenotazione (${b.destinazione || b.motivo}).`,
      };
    }
  }

  // 3) Fallback: prenotazione o handover più vicino entro ±24 ore
  const MAX_DIFF_MS = 24 * 60 * 60 * 1000;
  let nearest: {
    diff: number;
    driverId: string;
    driverNome: string;
    bookingId?: string;
    handoverId?: string;
    windowLabel: string;
    detail: string;
  } | null = null;

  for (const b of vehicleBookings) {
    const startMs = parseTimestampMs(b.dataRitiroEffettiva || b.dataInizio);
    const endMs = parseTimestampMs(b.dataConsegnaEffettiva || b.dataFine);
    if (startMs === null || endMs === null) continue;
    const diff = Math.min(Math.abs(fineMs - startMs), Math.abs(fineMs - endMs));
    if (diff <= MAX_DIFF_MS && (!nearest || diff < nearest.diff)) {
      const driver = driverById.get(b.driverId);
      nearest = {
        diff,
        driverId: b.driverId,
        driverNome: driver ? `${driver.nome} ${driver.cognome}` : b.perContoDi || 'Conducente',
        bookingId: b.id,
        windowLabel: `${fmt(startMs)} → ${fmt(endMs)}`,
        detail: `Nessuna copertura esatta. Prenotazione più vicina a ~${Math.max(1, Math.round(diff / 3600000))} ore di distanza: verifica prima di confermare.`,
      };
    }
  }

  if (nearest) {
    const driver = driverById.get(nearest.driverId);
    return {
      vehicle,
      driver,
      driverId: nearest.driverId,
      driverNome: nearest.driverNome,
      driverEmail: (driver?.email || '').trim().toLowerCase(),
      bookingId: nearest.bookingId,
      handoverId: nearest.handoverId,
      source: 'ravvicinata',
      windowLabel: nearest.windowLabel,
      detail: nearest.detail,
    };
  }

  return {
    vehicle,
    source: 'nessuna',
    windowLabel: '',
    detail:
      'Nessun handover o prenotazione trovata in quella finestra temporale. Seleziona manualmente il conducente se noto.',
  };
}

export function buildFineAuditDiff(
  prev: FineRecord | null,
  next: Omit<FineRecord, 'auditLog' | 'createdAt' | 'updatedAt'>,
  authorEmail: string,
): FineAuditEntry[] {
  const nowIso = new Date().toISOString();
  const autore = (authorEmail || 'admin').trim().toLowerCase().slice(0, 160);
  if (!prev) {
    return [
      {
        data: nowIso,
        autore,
        azione: 'Creazione verbale',
        dettaglio: `Verbale ${next.verbaleNumero} (€ ${next.importo.toFixed(2)}) · targa ${next.targa}${
          next.driverNome ? ` · conducente ${next.driverNome}` : ' · non assegnato'
        }${next.motivoCambioConducente ? ` · motivazione cambio: ${next.motivoCambioConducente}` : ''}`.slice(0, 300),
      },
    ];
  }

  const changes: string[] = [];
  if (prev.importo !== next.importo) {
    changes.push(`importo € ${prev.importo.toFixed(2)} → € ${next.importo.toFixed(2)}`);
  }
  if (prev.statoNotifica !== next.statoNotifica) {
    changes.push(`notifica ${FINE_NOTIFICATION_LABELS[prev.statoNotifica]} → ${FINE_NOTIFICATION_LABELS[next.statoNotifica]}`);
  }
  if (prev.statoPagamento !== next.statoPagamento) {
    changes.push(`pagamento ${FINE_PAYMENT_LABELS[prev.statoPagamento]} → ${FINE_PAYMENT_LABELS[next.statoPagamento]}`);
  }
  if (prev.statoRivalsa !== next.statoRivalsa) {
    changes.push(`rivalsa ${FINE_RECOURSE_LABELS[prev.statoRivalsa]} → ${FINE_RECOURSE_LABELS[next.statoRivalsa]}`);
  }
  if ((prev.driverId || '') !== (next.driverId || '') || (prev.driverEmail || '') !== (next.driverEmail || '')) {
    changes.push(
      `conducente ${prev.driverNome || 'Nessuno'} → ${next.driverNome || 'Nessuno'}${
        next.motivoCambioConducente ? ` (${next.motivoCambioConducente})` : ''
      }`,
    );
  }
  if ((prev.importoRivalsa ?? 0) !== (next.importoRivalsa ?? 0)) {
    changes.push(`importo rivalsa € ${(prev.importoRivalsa ?? 0).toFixed(2)} → € ${(next.importoRivalsa ?? 0).toFixed(2)}`);
  }
  if (prev.scadenzaNotificaRicorso !== next.scadenzaNotificaRicorso) {
    changes.push(`scadenza ${prev.scadenzaNotificaRicorso || '—'} → ${next.scadenzaNotificaRicorso || '—'}`);
  }
  if ((prev.allegatoRef?.id || '') !== (next.allegatoRef?.id || '') || (prev.allegatoUrl || '') !== (next.allegatoUrl || '')) {
    changes.push('allegato verbale aggiornato');
  }

  const entry: FineAuditEntry = {
    data: nowIso,
    autore,
    azione: changes.length > 0 ? 'Aggiornamento' : 'Modifica dettagli',
    dettaglio: (changes.length > 0 ? changes.join(' · ') : 'Aggiornati metadati o note verbale').slice(0, 300),
  };

  return [...(prev.auditLog || []).slice(-29), entry];
}
