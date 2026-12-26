export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function safeNum(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

export function safeNonNegInt(val: number, fallback = 0): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(0, Math.floor(val));
}

export function formatCompact(value: number): string {
  const n = safeNum(value, 0);
  const abs = Math.abs(n);
  if (abs < 1000) return Math.floor(n).toString();
  if (abs < 1_000_000) return `${(n / 1000).toFixed(abs < 10_000 ? 1 : 0)}K`;
  if (abs < 1_000_000_000) return `${(n / 1_000_000).toFixed(abs < 10_000_000 ? 2 : 1)}M`;
  if (abs < 1_000_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  return `${(n / 1_000_000_000_000).toFixed(2)}T`;
}

export function formatGroupedInt(value: number, lang: 'en' | 'tr' = 'en'): string {
  const n = Math.max(0, Math.round(safeNum(value, 0)));
  return n.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US');
}

/**
 * Formats HP numbers cleanly for overhead bars & boss HUDs:
 * - Uses full grouped digits (e.g. 850, 1.200, 18.750) up to `compactThreshold`.
 * - Falls back to crisp compact notation (e.g. 125.4K, 2.4M) beyond that to prevent clipping.
 */
export function formatHpValue(
  value: number,
  lang: 'en' | 'tr' = 'en',
  compactThreshold = 100_000,
): string {
  const n = Math.max(0, Math.round(safeNum(value, 0)));
  if (n < compactThreshold) {
    return formatGroupedInt(n, lang);
  }
  const sep = lang === 'tr' ? ',' : '.';
  if (n < 1_000_000) {
    const val = n < 100_000 ? (n / 1000).toFixed(1) : (n / 1000).toFixed(n < 999_500 ? 1 : 0);
    return `${val.replace(/\.0$/, '').replace('.', sep)}K`;
  }
  if (n < 1_000_000_000) {
    const val = (n / 1_000_000).toFixed(n < 10_000_000 ? 2 : 1);
    return `${val.replace(/\.00?$/, '').replace('.', sep)}M`;
  }
  if (n < 1_000_000_000_000) {
    return `${(n / 1_000_000_000).toFixed(2).replace('.', sep)}B`;
  }
  return `${(n / 1_000_000_000_000).toFixed(2).replace('.', sep)}T`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(safeNum(seconds)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function getDayKey(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

let idCounter = 0;
export function createUid(prefix = 'id'): string {
  idCounter = (idCounter + 1) % 1_000_000;
  const rand = Math.floor(Math.random() * 1e6).toString(36);
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${rand}`;
}

export function computeChecksum(input: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    a ^= ch;
    a = Math.imul(a, 0x01000193) >>> 0;
    b = (b + ch + (a << 3)) >>> 0;
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}
