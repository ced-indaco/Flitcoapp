import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileCheck2,
  MapPin,
  Phone,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { OperatingSite, Vehicle } from '../types/fleet';
import {
  COUNTRY_PROFILES,
  ON_SCENE_CHECKLIST_FIELDS,
  getCategorySpecificGuidance,
  getFuelSpecificGuidance,
  getVehicleCountry,
  resolveCountryProfile,
} from '../lib/rulesAssistantData';
import { StatusText, btnPrimaryClass, btnSecondaryClass, inputClass } from './ui';

const DRAFT_STORAGE_KEY = 'flitco_sinistro_draft_v1';

interface SavedDraft {
  vehicleId?: string;
  paese?: string;
  values: Record<string, string>;
  checks: Record<string, boolean>;
  updatedAt?: string;
}

function loadDraft(): SavedDraft {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { values: {}, checks: {} };
    const parsed = JSON.parse(raw) as Partial<SavedDraft>;
    return {
      vehicleId: parsed.vehicleId,
      paese: parsed.paese,
      values: parsed.values && typeof parsed.values === 'object' ? parsed.values : {},
      checks: parsed.checks && typeof parsed.checks === 'object' ? parsed.checks : {},
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return { values: {}, checks: {} };
  }
}

export function RulesAssistantDrawer({
  open,
  onClose,
  vehicles,
  operatingSites,
  initialVehicleId,
}: {
  open: boolean;
  onClose: () => void;
  vehicles: Vehicle[];
  operatingSites: OperatingSite[];
  initialVehicleId?: string | null;
}) {
  const [tab, setTab] = useState<'procedure' | 'documenti' | 'checklist'>('procedure');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [selectedPaese, setSelectedPaese] = useState<string>('Italia');
  const [values, setValues] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.stato !== 'dismesso'),
    [vehicles],
  );

  useEffect(() => {
    if (!open) return;
    const draft = loadDraft();
    const targetVehId = initialVehicleId || draft.vehicleId || activeVehicles[0]?.id || '';
    setSelectedVehicleId(targetVehId);
    const veh = activeVehicles.find((v) => v.id === targetVehId);
    const autoCountry = getVehicleCountry(veh, operatingSites);
    setSelectedPaese(initialVehicleId ? autoCountry : draft.paese || autoCountry);
    setValues(draft.values || {});
    setChecks(draft.checks || {});
    setCopied(false);
    setSavedNotice(null);
  }, [open, initialVehicleId, activeVehicles, operatingSites]);

  const selectedVehicle = useMemo(
    () => activeVehicles.find((v) => v.id === selectedVehicleId) || null,
    [activeVehicles, selectedVehicleId],
  );

  const profile = useMemo(() => resolveCountryProfile(selectedPaese), [selectedPaese]);
  const fuelGuidance = useMemo(
    () => getFuelSpecificGuidance(selectedVehicle?.alimentazione),
    [selectedVehicle?.alimentazione],
  );
  const categoryGuidance = useMemo(
    () => getCategorySpecificGuidance(selectedVehicle?.categoria),
    [selectedVehicle?.categoria],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleVehicleChange = (vehId: string) => {
    setSelectedVehicleId(vehId);
    const veh = activeVehicles.find((v) => v.id === vehId);
    if (veh) {
      setSelectedPaese(getVehicleCountry(veh, operatingSites));
    }
  };

  const buildChecklistText = () => {
    const header = [
      'FLITCO — Raccolta dati sul posto (Guasto / Sinistro)',
      `Veicolo: ${selectedVehicle ? `${selectedVehicle.targa} · ${selectedVehicle.marca} ${selectedVehicle.modello} (${selectedVehicle.alimentazione})` : 'Non specificato'}`,
      `Paese / Contesto: ${profile.label}`,
      `Emergenza locale: ${profile.emergenzaUnica}`,
      '---',
    ];
    const lines = ON_SCENE_CHECKLIST_FIELDS.map((f) => {
      const done = checks[f.key] ? '[x]' : '[ ]';
      const val = (values[f.key] || '').trim() || '—';
      return `${done} ${f.label}: ${val}`;
    });
    return [...header, ...lines].join('\n');
  };

  const handleCopy = async () => {
    const text = buildChecklistText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setSavedNotice('Copia automatica non disponibile su questo browser: seleziona manualmente i campi.');
    }
  };

  const handleSaveDraft = () => {
    const draft: SavedDraft = {
      vehicleId: selectedVehicleId,
      paese: selectedPaese,
      values,
      checks,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      setSavedNotice('Bozza salvata localmente su questo dispositivo.');
      window.setTimeout(() => setSavedNotice(null), 3000);
    } catch {
      setSavedNotice('Impossibile salvare la bozza (memoria locale piena o bloccata).');
    }
  };

  const handleClearDraft = () => {
    setValues({});
    setChecks({});
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedNotice('Bozza svuotata.');
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  const completedCount = ON_SCENE_CHECKLIST_FIELDS.filter(
    (f) => checks[f.key] || Boolean((values[f.key] || '').trim()),
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#0c1e35]/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Assistente Regole e Sinistri"
        className="relative z-10 w-full max-w-xl bg-white h-full shadow-2xl border-l border-[#e4e7ec] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-[#e4e7ec] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#0b63e5] shrink-0" />
              <h2 className="text-base font-bold text-[#0c1e35] truncate">
                Regole &amp; Sinistri
              </h2>
            </div>
            <p className="text-xs text-[#5b6472] mt-0.5">
              Guida rapida offline adattata al veicolo e al paese di circolazione.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi pannello"
            className="p-1.5 text-[#5b6472] hover:text-[#0c1e35] hover:bg-[#f2f4f7] rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Context selector */}
        <div className="px-5 py-3.5 bg-[#fafbfc] border-b border-[#e4e7ec] grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
          <div>
            <label className="block text-[11px] font-semibold text-[#5b6472] mb-1">
              Veicolo selezionato
            </label>
            <select
              value={selectedVehicleId}
              onChange={(e) => handleVehicleChange(e.target.value)}
              className={`${inputClass} py-1.5 text-xs`}
            >
              <option value="">Veicolo generico</option>
              {activeVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.targa} · {v.marca} {v.modello} ({v.alimentazione})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5b6472] mb-1">
              Paese / contesto
            </label>
            <select
              value={profile.key}
              onChange={(e) => {
                const match = COUNTRY_PROFILES.find((p) => p.key === e.target.value);
                setSelectedPaese(match?.label || 'Italia');
              }}
              className={`${inputClass} py-1.5 text-xs`}
            >
              {COUNTRY_PROFILES.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          {selectedVehicle ? (
            <div className="sm:col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5b6472]">
              <span className="plate-text font-semibold text-[#0c1e35]">{selectedVehicle.targa}</span>
              <span>{selectedVehicle.categoria}</span>
              <span>·</span>
              <span>{selectedVehicle.alimentazione}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {selectedVehicle.sede}
              </span>
            </div>
          ) : null}
        </div>

        {/* Navigation tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-[#e4e7ec] shrink-0">
          <div className="grid grid-cols-3 p-1 bg-[#eceff3] rounded-lg gap-1">
            <button
              type="button"
              onClick={() => setTab('procedure')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === 'procedure' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Guasto &amp; Sinistro
            </button>
            <button
              type="button"
              onClick={() => setTab('documenti')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === 'documenti' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Documenti
            </button>
            <button
              type="button"
              onClick={() => setTab('checklist')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === 'checklist' ? 'bg-white text-[#0c1e35] shadow-sm' : 'text-[#5b6472]'
              }`}
            >
              Checklist ({completedCount}/{ON_SCENE_CHECKLIST_FIELDS.length})
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-sm">
          {tab === 'procedure' ? (
            <>
              <div className="p-3.5 rounded-xl bg-[#fef3f2] border border-[#fecaca] flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#b42318] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-[#7a271a]">
                  <p className="font-bold">Numeri utili — {profile.label}</p>
                  <p className="mt-0.5">{profile.numeriUtili.join(' · ')}</p>
                </div>
              </div>

              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0c1e35]">1. In caso di guasto</h3>
                  <StatusText label="Priorità sicurezza" tone="warn" />
                </div>
                <ol className="space-y-2 pl-5 list-decimal text-xs text-[#344054] leading-relaxed">
                  {profile.regoleGuasto.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </section>

              <section className="space-y-2.5 pt-2 border-t border-[#e4e7ec]">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0c1e35]">2. In caso di sinistro</h3>
                  <StatusText label="CAI / Foto" tone="danger" />
                </div>
                <ol className="space-y-2 pl-5 list-decimal text-xs text-[#344054] leading-relaxed">
                  {profile.regoleSinistro.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </section>

              {fuelGuidance ? (
                <section className="p-3.5 rounded-xl bg-[#eff4ff] border border-[#dbeafe] space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1e3a8a]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {fuelGuidance.title}
                  </div>
                  <ul className="space-y-1.5 pl-4 list-disc text-xs text-[#1e3a8a]/90 leading-relaxed">
                    {fuelGuidance.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {categoryGuidance ? (
                <section className="p-3.5 rounded-xl bg-[#fafbfc] border border-[#e4e7ec] space-y-1.5">
                  <p className="text-xs font-bold text-[#0c1e35]">{categoryGuidance.title}</p>
                  <ul className="space-y-1.5 pl-4 list-disc text-xs text-[#344054] leading-relaxed">
                    {categoryGuidance.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ) : null}

          {tab === 'documenti' ? (
            <>
              <section className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[#0b63e5]" />
                  <h3 className="text-sm font-bold text-[#0c1e35]">
                    Documenti da avere / verificare ({profile.label})
                  </h3>
                </div>
                <ul className="divide-y divide-[#e4e7ec] border border-[#e4e7ec] rounded-xl bg-white overflow-hidden">
                  {profile.documentiRichiesti.map((docItem, i) => (
                    <li key={i} className="px-3.5 py-2.5 text-xs text-[#344054] flex items-start gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0b63e5] mt-1.5 shrink-0" />
                      <span>{docItem}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-sm font-bold text-[#0c1e35]">
                  Dotazioni obbligatorie a bordo
                </h3>
                <ul className="divide-y divide-[#e4e7ec] border border-[#e4e7ec] rounded-xl bg-white overflow-hidden">
                  {profile.dotazioniObbligatorie.map((eq, i) => (
                    <li key={i} className="px-3.5 py-2.5 text-xs text-[#344054] flex items-start gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#15803d] mt-1.5 shrink-0" />
                      <span>{eq}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : null}

          {tab === 'checklist' ? (
            <div className="space-y-3">
              <p className="text-xs text-[#5b6472]">
                Raccogli i dati essenziali direttamente sul posto. Puoi salvare una bozza locale sul dispositivo o copiare il riepilogo negli appunti per inviarlo all’ufficio.
              </p>

              <div className="space-y-2.5">
                {ON_SCENE_CHECKLIST_FIELDS.map((field) => (
                  <div
                    key={field.key}
                    className="p-3 rounded-xl border border-[#e4e7ec] bg-[#fafbfc] space-y-1.5"
                  >
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#0c1e35] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(checks[field.key])}
                        onChange={(e) =>
                          setChecks((prev) => ({ ...prev, [field.key]: e.target.checked }))
                        }
                        className="w-4 h-4 rounded border-[#d0d5dd] accent-[#0b63e5]"
                      />
                      {field.label}
                    </label>
                    <input
                      value={values[field.key] || ''}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={field.placeholder}
                      className={`${inputClass} py-1.5 text-xs bg-white`}
                    />
                  </div>
                ))}
              </div>

              {savedNotice ? (
                <div className="p-2.5 rounded-lg bg-[#eff4ff] border border-[#dbeafe] text-xs text-[#1e3a8a]">
                  {savedNotice}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-[#e4e7ec] bg-[#fafbfc] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {tab === 'checklist' ? (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className={`${btnSecondaryClass} py-2 px-3 text-xs`}
                >
                  <Save className="w-3.5 h-3.5" />
                  Salva bozza
                </button>
                <button
                  type="button"
                  onClick={handleClearDraft}
                  title="Svuota bozza"
                  className="p-2 text-[#5b6472] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className={`${btnPrimaryClass} py-2 px-3 text-xs`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copiato!' : 'Copia riepilogo'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setTab('checklist')}
                className={`${btnPrimaryClass} py-2 px-3 text-xs`}
              >
                Apri checklist dati sul posto
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`${btnSecondaryClass} py-2 px-3 text-xs`}
              >
                Chiudi
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
