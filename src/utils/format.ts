export function pad2(n: number): string {
  return n >= 10 ? String(n) : `0${n}`;
}

export function parseDateLike(raw?: string): Date | null {
  if (!raw) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)
    ? raw.replace(' ', 'T')
    : raw;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function formatRecordTime(raw?: string): string {
  const dt = parseDateLike(raw);
  if (!dt) return '';
  return `${pad2(dt.getMonth() + 1)}.${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

export function formatFullDateTime(raw?: string): string {
  const dt = parseDateLike(raw);
  if (!dt) return '—';
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
}

export function formatInviteDate(raw?: string): string {
  const dt = parseDateLike(raw);
  if (!dt) return '—';
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

export function formatChatTime(raw?: string): string {
  const dt = parseDateLike(raw);
  if (!dt) return '';
  const now = new Date();
  const hhmm = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  const isSameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (isSameDay) return hhmm;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate();
  if (isYesterday) return `昨天 ${hhmm}`;

  if (dt.getFullYear() === now.getFullYear()) {
    return `${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${hhmm}`;
  }
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${hhmm}`;
}

export function buildIsoLocalNow(): string {
  const d = new Date();
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const oh = pad2(Math.floor(abs / 60));
  const om = pad2(abs % 60);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}${sign}${oh}:${om}`;
}

