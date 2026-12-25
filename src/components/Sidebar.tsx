import React from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Building2,
  CalendarClock,
  Car,
  ClipboardCheck,
  Clock,
  Fuel,
  History,
  LayoutDashboard,
  LogOut,
  Scale,
  ScanLine,
  ShieldCheck,
  UserCog,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AccessRole, AppSection } from '../types/fleet';

interface NavGroup {
  label: string;
  items: Array<{
    id: AppSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    hideForBase?: boolean;
  }>;
}

const ROLE_LABEL: Record<AccessRole, string> = {
  admin: 'Admin (CED)',
  gestione: 'Gestione',
  prenotazioni: 'Prenotazioni',
  base: 'Base · Sola lettura',
};

export function Sidebar({
  activeSection,
  onSelect,
  accessRole,
  counts,
  mobileOpen,
  onCloseMobile,
  userEmail,
  onSignOut,
}: {
  activeSection: AppSection;
  onSelect: (section: AppSection) => void;
  accessRole: AccessRole;
  counts: {
    veicoli: number;
    prenotazioni: number;
    storico: number;
    scadenziario: number;
    rifornimenti: number;
    tagliandi: number;
    revisioni: number;
    assicurazioni: number;
    incidentiAperti: number;
    dismessi: number;
    autisti: number;
    sedi: number;
    ocrPending: number;
    multe?: number;
    registroPrenotazioni: number;
    utenti: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userEmail?: string | null;
  onSignOut?: () => void;
}) {
  const groups: NavGroup[] = [
    {
      label: 'Operatività',
      items: [
        { id: 'panoramica', label: 'Panoramica', icon: LayoutDashboard },
        { id: 'prenotazioni', label: 'Prenotazioni', icon: CalendarClock, count: counts.prenotazioni },
        { id: 'storico', label: 'Storico prenotazioni', icon: History, count: counts.storico },
      ],
    },
    {
      label: 'Parco Veicoli',
      items: [
        { id: 'veicoli', label: 'Veicoli', icon: Car, count: counts.veicoli },
        { id: 'registro_prenotazioni', label: 'Registro prenotazioni', icon: BookOpen, count: counts.registroPrenotazioni, hideForBase: true },
        { id: 'sedi', label: 'Sedi operative', icon: Building2, count: counts.sedi },
        { id: 'dismessi', label: 'Veicoli dismessi', icon: Archive, count: counts.dismessi },
      ],
    },
    {
      label: 'Scadenze e Ufficio',
      items: [
        { id: 'scadenziario', label: 'Scadenziario', icon: Clock, count: counts.scadenziario },
        { id: 'rifornimenti', label: 'Rifornimenti', icon: Fuel, count: counts.rifornimenti },
        { id: 'ocr', label: 'Documenti OCR', icon: ScanLine, count: counts.ocrPending },
        { id: 'tagliandi', label: 'Tagliandi', icon: Wrench, count: counts.tagliandi },
        { id: 'revisioni', label: 'Revisioni', icon: ClipboardCheck, count: counts.revisioni },
        { id: 'assicurazioni', label: 'Assicurazioni', icon: ShieldCheck, count: counts.assicurazioni },
      ],
    },
    {
      label: 'Persone e Segnalazioni',
      items: [
        { id: 'incidenti', label: 'Incidenti', icon: AlertTriangle, count: counts.incidentiAperti },
        { id: 'multe', label: 'Multe e rivalse', icon: Scale, count: counts.multe },
        { id: 'autisti', label: 'Autisti', icon: Users, count: counts.autisti },
        { id: 'utenti', label: 'Utenti', icon: UserCog, count: counts.utenti, hideForBase: true },
      ],
    },
  ];

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#e4e7ec]">
      <div className="flex items-center justify-between px-5 h-16 border-b border-[#e4e7ec] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('panoramica');
            onCloseMobile();
          }}
          className="flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0b63e5] rounded-md"
          aria-label="FLITCO — Torna alla panoramica"
        >
          <img
            src="/assets/aistudio/FLITCO_banner_blu_3d7156a1.png"
            alt="FLITCO — Fleet Management by ITCO"
            className="h-9 w-auto object-contain"
          />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Chiudi menu"
          className="lg:hidden p-1.5 text-[#5b6472] hover:text-[#111827] rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Menu principale">
        {groups.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (accessRole === 'prenotazioni') return item.id === 'prenotazioni' || item.id === 'multe';
            if (accessRole === 'base' && item.hideForBase) return false;
            return true;
          });
          if (!visibleItems.length) return null;
          return (
            <div key={group.label}>
              <div className="px-3 mb-1.5 text-xs font-medium text-[#667085]">{group.label}</div>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(item.id);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-[#eff4ff] text-[#0b63e5] font-semibold'
                            : 'text-[#344054] hover:bg-[#f6f7f9] hover:text-[#111827] font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0 truncate">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#0b63e5]' : 'text-[#667085]'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {typeof item.count === 'number' ? (
                          <span
                            className={`text-xs tabular-nums font-mono shrink-0 ${
                              isActive
                                ? 'text-[#0b63e5]'
                                : (item.id === 'incidenti' || item.id === 'scadenziario' || item.id === 'multe') && item.count > 0
                                  ? 'text-[#b91c1c] font-semibold'
                                  : item.id === 'ocr' && item.count > 0
                                    ? 'text-[#b45309] font-semibold'
                                    : 'text-[#667085]'
                            }`}
                          >
                            {item.count}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="px-4 py-3.5 border-t border-[#e4e7ec] shrink-0 space-y-2.5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#0c1e35] truncate">
            {ROLE_LABEL[accessRole]}
          </p>
          {userEmail ? <p className="text-[11px] text-[#667085] truncate">{userEmail}</p> : null}
        </div>
        {onSignOut ? (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#344054] bg-[#f6f7f9] hover:bg-[#eceff3] rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Esci
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {navContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-[#111827]/40" onClick={onCloseMobile} />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</aside>
        </div>
      ) : null}
    </>
  );
}
