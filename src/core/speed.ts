export const MIN_GAME_SPEED = 1;
export const SLIDER_MAX_GAME_SPEED = 999;
export const MAX_GAME_SPEED = Number.MAX_SAFE_INTEGER;
export const MAX_SIM_STEPS_PER_TICK = 48;
export const MAX_FLOOR_CLEARS_PER_TICK = 6;

export interface SpeedSettingsLike {
  gameSpeed?: number;
  gameSpeedEnabled?: boolean;
  gameSpeedTarget?: number;
}

/**
 * Normalizes any numeric or string speed multiplier to a safe positive integer
 * in [1, Number.MAX_SAFE_INTEGER]. Never returns NaN, Infinity, or <= 0.
 */
export function sanitizeGameSpeed(raw: unknown, fallback = MIN_GAME_SPEED): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback) && fallback >= MIN_GAME_SPEED
      ? Math.min(MAX_GAME_SPEED, Math.floor(fallback))
      : MIN_GAME_SPEED;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < MIN_GAME_SPEED) return safeFallback;
    return Math.min(MAX_GAME_SPEED, Math.floor(raw));
  }
  if (typeof raw === 'string') {
    return parseSpeedInput(raw, safeFallback);
  }
  return safeFallback;
}

/**
 * Parses arbitrary user input such as "999", "1,000,000", "99999999999", or "250x".
 * Safely clamps values above Number.MAX_SAFE_INTEGER without producing Infinity.
 */
export function parseSpeedInput(raw: string, fallback = MIN_GAME_SPEED): number {
  const cleaned = raw.trim().replace(/[xX,\s_]/g, '');
  if (!cleaned) return fallback;
  // Handle decimal inputs by truncating down to a valid integer >= 1
  const numeric = Number(cleaned);
  if (Number.isNaN(numeric) || numeric < MIN_GAME_SPEED) {
    // Extremely large digit strings exceed JS finite range -> clamp to safe max
    if (/^\d+$/.test(cleaned) && !cleaned.match(/^0+$/)) {
      return MAX_GAME_SPEED;
    }
    return fallback;
  }
  if (!Number.isFinite(numeric)) return MAX_GAME_SPEED;
  return Math.min(MAX_GAME_SPEED, Math.floor(numeric));
}

export function getEffectiveGameSpeed(settings: SpeedSettingsLike): number {
  if (settings.gameSpeedEnabled === false) return MIN_GAME_SPEED;
  return sanitizeGameSpeed(settings.gameSpeedTarget ?? settings.gameSpeed ?? MIN_GAME_SPEED);
}

export function getTargetGameSpeed(settings: SpeedSettingsLike): number {
  return sanitizeGameSpeed(settings.gameSpeedTarget ?? settings.gameSpeed ?? MIN_GAME_SPEED);
}

export function isGameSpeedEnabled(settings: SpeedSettingsLike): boolean {
  if (typeof settings.gameSpeedEnabled === 'boolean') return settings.gameSpeedEnabled;
  return sanitizeGameSpeed(settings.gameSpeed ?? 1) > 1;
}

function trimDecimal(val: number): string {
  return val.toFixed(1).replace(/\.0$/, '');
}

/**
 * Formats speed for compact HUD buttons while preserving full accuracy in the input box.
 */
export function formatSpeedBadge(rawSpeed: number): string {
  const speed = sanitizeGameSpeed(rawSpeed);
  if (speed < 10_000) return `${speed}x`;
  if (speed < 1_000_000) return `${trimDecimal(speed / 1_000)}Kx`;
  if (speed < 1_000_000_000) return `${trimDecimal(speed / 1_000_000)}Mx`;
  if (speed < 1_000_000_000_000) return `${trimDecimal(speed / 1_000_000_000)}Bx`;
  if (speed < 1_000_000_000_000_000) return `${trimDecimal(speed / 1_000_000_000_000)}Tx`;
  return `${speed.toExponential(1).replace('+', '')}x`;
}

/**
 * Computes a bounded number of simulation micro-steps per 100ms tick so
 * ultra-high speeds (up to 99999999999x+) run smoothly without freezing the UI.
 */
export function computeSimStepBudget(rawSpeed: number): number {
  const speed = sanitizeGameSpeed(rawSpeed);
  if (speed <= 1) return 1;
  return Math.min(MAX_SIM_STEPS_PER_TICK, Math.max(2, Math.ceil(Math.log2(speed + 1) * 4)));
}

/**
 * Computes a safe virtual time budget in milliseconds for a single tick.
 */
export function computeVirtualDt(rawDtMs: number, rawSpeed: number): number {
  const safeDt = Number.isFinite(rawDtMs) && rawDtMs > 0 ? Math.min(250, rawDtMs) : 0;
  const speed = sanitizeGameSpeed(rawSpeed);
  const prod = safeDt * speed;
  if (!Number.isFinite(prod)) return Number.MAX_SAFE_INTEGER;
  return prod;
}
