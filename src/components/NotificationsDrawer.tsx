import React from 'react';
import { Bell, CheckCheck, ShieldAlert, X } from 'lucide-react';
import { BookingNotification } from '../types/fleet';
import { formatDateTime } from '../lib/format';

const TYPE_META: Record<
  BookingNotification['tipo'],
  { label: string; colorClass: string }
> = {
  conferma: { label: 'Conferma', colorClass: 'text-[#15803d] bg-[#f0fdf4]' },
  modifica: { label: 'Modifica', colorClass: 'text-[#0b63e5] bg-[#eff4ff]' },
  annullamento: { label: 'Annullamento', colorClass: 'text-[#5b6472] bg-[#f2f4f7]' },
  approvazione: { label: 'Approvazione', colorClass: 'text-[#6b21a8] bg-[#f3e8ff]' },
  lista_attesa: { label: 'Lista d’attesa', colorClass: 'text-[#b45309] bg-[#fffbeb]' },
  sicurezza: { label: 'Sicurezza', colorClass: 'text-[#b91c1c] bg-[#fef2f2]' },
};

export function NotificationsDrawer({
  open,
  notifications,
  currentUserEmail,
  onClose,
  onMarkRead,
  onMarkAllRead,
}: {
  open: boolean;
  notifications: BookingNotification[];
  currentUserEmail?: string | null;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  if (!open) return null;

  const emailLower = (currentUserEmail || '').trim().toLowerCase();
  const visible = [...notifications]
    .filter((n) => n.recipientEmail === 'all' || !emailLower || n.recipientEmail === emailLower)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unreadCount = visible.filter((n) => !n.read).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Notifiche">
      <div className="fixed inset-0 bg-[#111827]/35 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-[#e4e7ec] shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#e4e7ec]">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 text-[#0b63e5]" />
            <div>
              <h2 className="text-base font-semibold text-[#0c1e35]">Centro notifiche</h2>
              <p className="text-xs text-[#667085]">
                {unreadCount > 0 ? `${unreadCount} non lette` : 'Tutte lette'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0b63e5] hover:bg-[#eff4ff] rounded-lg"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Segna lette
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi notifiche"
              className="p-2 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#e4e7ec]">
          {visible.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#667085]">
              Nessuna notifica al momento. Conferme, promozioni lista d’attesa e blocchi di sicurezza appariranno qui.
            </div>
          ) : (
            visible.map((n) => {
              const meta = TYPE_META[n.tipo] || TYPE_META.conferma;
              return (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.read) onMarkRead(n.id);
                  }}
                  className={`p-4 cursor-pointer transition-colors ${
                    n.read ? 'bg-white' : 'bg-[#eff4ff]/40 hover:bg-[#eff4ff]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${meta.colorClass}`}
                    >
                      {n.tipo === 'sicurezza' ? <ShieldAlert className="w-3 h-3" /> : null}
                      {meta.label}
                    </span>
                    <span className="text-[11px] font-mono text-[#667085]">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>
                  <p className={`text-sm ${n.read ? 'font-medium text-[#344054]' : 'font-semibold text-[#0c1e35]'}`}>
                    {n.titolo}
                  </p>
                  <p className="text-xs text-[#5b6472] mt-1 leading-relaxed">{n.messaggio}</p>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#e4e7ec] bg-[#fafbfc] text-[11px] text-[#667085]">
          Canale attivo: notifiche in-app. Predisposto per invio futuro email/push aziendale.
        </div>
      </div>
    </div>
  );
}
