import React, { useEffect, useState } from 'react';
import { Lock, Printer } from 'lucide-react';
import { Booking, Driver, HandoverRecord, MediaRef, PhotoRecord, Vehicle } from '../types/fleet';
import { formatDateTime, formatKm } from '../lib/format';
import { getPhotosByIds } from '../lib/photoStore';
import { Modal, StatusText, btnSecondaryClass } from './ui';

function MediaThumbGrid({ refs }: { refs: MediaRef[] }) {
  const [localPhotos, setLocalPhotos] = useState<Map<string, PhotoRecord>>(new Map());

  useEffect(() => {
    const localIds = refs.filter((r) => r.localOnly && !r.downloadUrl).map((r) => r.id);
    if (!localIds.length) return;
    getPhotosByIds(localIds).then((loaded) => {
      setLocalPhotos(new Map(loaded.map((p) => [p.id, p])));
    });
  }, [refs]);

  if (!refs.length) {
    return <p className="text-xs text-[#667085]">Nessun allegato registrato.</p>;
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {refs.map((m) => {
        const src = m.downloadUrl || localPhotos.get(m.id)?.dataUrl;
        return (
          <div key={m.id} className="rounded-lg border border-[#e4e7ec] bg-white overflow-hidden">
            {src ? (
              <img
                src={src}
                alt={m.fileName}
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
            ) : (
              <div className="w-full aspect-[4/3] bg-[#f6f7f9] flex items-center justify-center text-[10px] text-[#667085] px-2 text-center">
                {m.localOnly ? 'Allegato locale su altro dispositivo' : m.fileName}
              </div>
            )}
            <p className="px-2 py-1 text-[10px] text-[#5b6472] truncate">
              {m.fileName}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function UsageSheetModal({
  open,
  booking,
  vehicle,
  driver,
  handovers,
  onClose,
}: {
  open: boolean;
  booking: Booking | null;
  vehicle?: Vehicle;
  driver?: Driver;
  handovers: HandoverRecord[];
  onClose: () => void;
}) {
  if (!booking) return null;

  const related = handovers
    .filter((h) => h.bookingId === booking.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scheda digitale di utilizzo"
      subtitle={
        vehicle
          ? `${vehicle.targa} · ${vehicle.marca} ${vehicle.modello} · Registro storico immutabile`
          : 'Registro storico immutabile'
      }
      size="xl"
      footer={
        <>
          <button type="button" onClick={() => window.print()} className={btnSecondaryClass}>
            <Printer className="w-4 h-4" />
            Stampa scheda
          </button>
          <button type="button" onClick={onClose} className={btnSecondaryClass}>
            Chiudi
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#fafbfc] border border-[#e4e7ec] text-xs">
          <div className="flex items-center gap-2 text-[#344054]">
            <Lock className="w-3.5 h-3.5 text-[#0b63e5]" />
            <span>
              Documento storico non modificabile (ID prenotazione:{' '}
              <span className="font-mono">{booking.id}</span>)
            </span>
          </div>
          <span className="font-medium text-[#0c1e35]">
            {driver ? `${driver.nome} ${driver.cognome}` : 'Autista'} · {booking.destinazione}
          </span>
        </div>

        {related.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-dashed border-[#d0d5dd] text-sm text-[#667085]">
            Nessuna scheda digitale di ritiro/consegna associata a questa prenotazione storica.
          </div>
        ) : (
          <div className="space-y-4">
            {related.map((h) => (
              <div
                key={h.id}
                className="p-4 rounded-xl bg-white border border-[#e4e7ec] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e7ec] pb-2">
                  <div className="flex items-center gap-2">
                    <StatusText
                      label={h.fase === 'ritiro' ? 'CHECK-IN · RITIRO' : 'CHECK-OUT · CONSEGNA'}
                      tone={h.fase === 'ritiro' ? 'info' : 'ok'}
                    />
                    <span className="text-xs font-mono text-[#667085]">{formatDateTime(h.timestamp)}</span>
                  </div>
                  <span className="text-xs text-[#5b6472]">
                    Operatore: <strong className="text-[#0c1e35]">{h.driverNome}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[#667085]">Chilometraggio</p>
                    <p className="font-mono font-semibold text-[#0c1e35]">{formatKm(h.km)}</p>
                  </div>
                  <div>
                    <p className="text-[#667085]">{h.livelloEnergiaTipo === 'batteria' ? 'Batteria' : 'Carburante'}</p>
                    <p className="font-mono font-semibold text-[#0c1e35]">{h.livelloPercentuale}%</p>
                  </div>
                  <div>
                    <p className="text-[#667085]">Identità confermata</p>
                    <p className="font-medium text-[#15803d]">{h.confermaIdentita ? 'Sì' : 'No'}</p>
                  </div>
                  <div>
                    <p className="text-[#667085]">ID Scheda</p>
                    <p className="font-mono text-[#475467] truncate">{h.id}</p>
                  </div>
                </div>

                {h.checklist && h.checklist.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] bg-[#fafbfc] p-2.5 rounded-lg border border-[#e4e7ec]">
                    {h.checklist.map((item) => (
                      <div key={item.label} className="flex items-center justify-between gap-1">
                        <span className="text-[#475467] truncate">{item.label}</span>
                        <StatusText
                          label={item.esito.toUpperCase()}
                          tone={item.esito === 'ko' ? 'danger' : item.esito === 'ok' ? 'ok' : 'neutral'}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}

                {h.danniNote || h.anomalieNote ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {h.danniNote ? (
                      <div className="p-2.5 rounded-lg bg-[#fffbeb] border border-[#fde68a]">
                        <p className="font-semibold text-[#92400e]">Danni rilevati</p>
                        <p className="text-[#78350f] mt-0.5">{h.danniNote}</p>
                      </div>
                    ) : null}
                    {h.anomalieNote ? (
                      <div className="p-2.5 rounded-lg bg-[#fafbfc] border border-[#e4e7ec]">
                        <p className="font-semibold text-[#344054]">Note / anomalie</p>
                        <p className="text-[#475467] mt-0.5">{h.anomalieNote}</p>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#344054]">Foto allegate ({h.mediaRefs.length})</p>
                  <MediaThumbGrid refs={h.mediaRefs} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
