import React, { useMemo, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Vehicle } from '../../types/fleet';
import { formatAciRate, formatDate, formatKm } from '../../lib/format';
import { ConfirmDialog, EmptyState, VehicleThumb } from '../ui';

export function DecommissionedView({
  vehicles,
  canEdit,
  onRestore,
  onDeletePermanent,
}: {
  vehicles: Vehicle[];
  canEdit: boolean;
  onRestore: (vehicleId: string) => void;
  onDeletePermanent: (vehicleId: string) => void;
}) {
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);

  const decommissioned = useMemo(
    () =>
      vehicles
        .filter((v) => v.stato === 'dismesso')
        .sort((a, b) => (b.dismissioneData || '').localeCompare(a.dismissioneData || '')),
    [vehicles],
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Veicoli dismessi</h2>
        <p className="text-sm text-[#5b6472] mt-1">
          Archivio dei mezzi ritirati dal parco aziendale per fine leasing, vendita o sostituzione.
        </p>
      </div>

      {decommissioned.length === 0 ? (
        <EmptyState
          title="Nessun veicolo dismesso"
          description="I veicoli spostati fuori flotta dalla sezione Veicoli appariranno qui mantenendo lo storico associato."
        />
      ) : (
        <div className="bg-white border border-[#e4e7ec] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#e4e7ec] bg-[#fafbfc] text-xs font-semibold text-[#5b6472]">
                  <th className="py-3 px-4">Veicolo</th>
                  <th className="py-3 px-4">Targa</th>
                  <th className="py-3 px-4">Data dismissione</th>
                  <th className="py-3 px-4">Motivo</th>
                  <th className="py-3 px-4 text-right">Km finali</th>
                  <th className="py-3 px-4 text-right">Ultimo ACI</th>
                  {canEdit ? <th className="py-3 px-4 text-right">Azioni</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4e7ec] text-sm">
                {decommissioned.map((v) => (
                  <tr key={v.id} className="hover:bg-[#fafbfc]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <VehicleThumb
                          src={v.immagineUrl}
                          alt={`${v.marca} ${v.modello}`}
                          plate={v.targa}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111827] truncate">
                            {v.marca} {v.modello}
                          </p>
                          <p className="text-xs text-[#667085] truncate">
                            {v.allestimento || v.categoria} · {v.anno} · {v.alimentazione}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 plate-text font-semibold text-[#344054] whitespace-nowrap">
                      {v.targa}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#344054] whitespace-nowrap">
                      {formatDate(v.dismissioneData)}
                    </td>
                    <td className="py-3 px-4 text-[#475467] max-w-[240px]">
                      <p className="truncate">{v.dismissioneMotivo || 'Dismissione'}</p>
                      {v.note ? <p className="text-xs text-[#667085] truncate">{v.note}</p> : null}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#344054] whitespace-nowrap">
                      {formatKm(v.kmAttuali)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5b6472] whitespace-nowrap">
                      {formatAciRate(v.costoKmAci)}
                    </td>
                    {canEdit ? (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onRestore(v.id)}
                            title="Ripristina in flotta attiva"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-[#eff4ff] rounded-md"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Ripristina
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(v)}
                            title="Elimina definitivamente"
                            className="p-1.5 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-md"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Elimina definitivamente veicolo"
        description={
          deleteTarget
            ? `Vuoi eliminare definitivamente ${deleteTarget.targa} (${deleteTarget.marca} ${deleteTarget.modello})? L'operazione non è annullabile.`
            : ''
        }
        confirmLabel="Elimina definitivamente"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeletePermanent(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
