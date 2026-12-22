export function formatEuro(value: number, decimals = 2): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatAciRate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return `${new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value)} €/km`;
}

export function formatKm(value: number): string {
  return `${new Intl.NumberFormat('it-IT').format(Math.round(value || 0))} km`;
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const normalized = dateStr.length === 10 ? `${dateStr}T12:00:00` : dateStr;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function daysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr.length === 10 ? `${dateStr}T23:59:59` : dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function getExpiryTone(dateStr?: string): {
  label: string;
  tone: 'ok' | 'warn' | 'danger' | 'neutral';
  days: number | null;
} {
  const days = daysUntil(dateStr);
  if (days === null) return { label: 'Non impostata', tone: 'neutral', days: null };
  if (days < 0) return { label: `Scaduta da ${Math.abs(days)} gg`, tone: 'danger', days };
  if (days === 0) return { label: 'Scade oggi', tone: 'danger', days };
  if (days <= 30) return { label: `Scade tra ${days} gg`, tone: 'warn', days };
  return { label: `Regolare (${days} gg)`, tone: 'ok', days };
}

export function todayISO(): string {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

export function nowDateTimeLocal(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | undefined>>) {
  const escape = (val: string | number | undefined) => {
    const str = val === undefined || val === null ? '' : String(val);
    if (/[;"\n]/.test(str)) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escape).join(';'),
    ...rows.map((r) => r.map(escape).join(';')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
