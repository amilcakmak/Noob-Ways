import {describe, expect, it} from 'vitest';
import {
  MAX_GAME_SPEED,
  MAX_SIM_STEPS_PER_TICK,
  computeSimStepBudget,
  computeVirtualDt,
  formatSpeedBadge,
  getEffectiveGameSpeed,
  getTargetGameSpeed,
  isGameSpeedEnabled,
  parseSpeedInput,
  sanitizeGameSpeed,
} from '../core/speed';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('Advanced game speed control & bounded simulation helpers', () => {
  it('parses and sanitizes standard, absurd, and invalid speed values safely', () => {
    expect(sanitizeGameSpeed(1)).toBe(1);
    expect(sanitizeGameSpeed(999)).toBe(999);
    expect(sanitizeGameSpeed(99999999999)).toBe(99999999999);
    expect(parseSpeedInput('99999999999')).toBe(99999999999);
    expect(parseSpeedInput('1,250,000x')).toBe(1_250_000);
    expect(parseSpeedInput('9'.repeat(400))).toBe(MAX_GAME_SPEED);
    expect(parseSpeedInput('')).toBe(1);
    expect(parseSpeedInput('0')).toBe(1);
    expect(sanitizeGameSpeed(-50)).toBe(1);
    expect(sanitizeGameSpeed(Number.NaN)).toBe(1);
    expect(sanitizeGameSpeed(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('formats speed badges cleanly without overflowing compact HUD buttons', () => {
    expect(formatSpeedBadge(1)).toBe('1x');
    expect(formatSpeedBadge(999)).toBe('999x');
    expect(formatSpeedBadge(5000)).toBe('5000x');
    expect(formatSpeedBadge(15_000)).toBe('15Kx');
    expect(formatSpeedBadge(2_500_000)).toBe('2.5Mx');
    expect(formatSpeedBadge(99_999_999_999)).toBe('100Bx');
    expect(formatSpeedBadge(1_200_000_000_000)).toBe('1.2Tx');
    expect(formatSpeedBadge(MAX_GAME_SPEED)).toMatch(/e\d+x$/);
  });

  it('preserves target speed when ON/OFF toggle switches between target and 1x', () => {
    const enabled = {gameSpeed: 99999999999, gameSpeedTarget: 99999999999, gameSpeedEnabled: true};
    const disabled = {gameSpeed: 1, gameSpeedTarget: 99999999999, gameSpeedEnabled: false};

    expect(isGameSpeedEnabled(enabled)).toBe(true);
    expect(getEffectiveGameSpeed(enabled)).toBe(99999999999);
    expect(getTargetGameSpeed(enabled)).toBe(99999999999);

    expect(isGameSpeedEnabled(disabled)).toBe(false);
    expect(getEffectiveGameSpeed(disabled)).toBe(1);
    expect(getTargetGameSpeed(disabled)).toBe(99999999999);
  });

  it('keeps micro-step budget bounded and virtual dt finite at absurd speeds', () => {
    expect(computeSimStepBudget(1)).toBe(1);
    expect(computeSimStepBudget(2)).toBeGreaterThan(1);
    expect(computeSimStepBudget(999)).toBeLessThanOrEqual(MAX_SIM_STEPS_PER_TICK);
    expect(computeSimStepBudget(99999999999)).toBe(MAX_SIM_STEPS_PER_TICK);
    expect(computeSimStepBudget(MAX_GAME_SPEED)).toBe(MAX_SIM_STEPS_PER_TICK);

    expect(computeVirtualDt(100, 1)).toBe(100);
    expect(computeVirtualDt(100, 99999999999)).toBe(9_999_999_999_900);
    expect(Number.isFinite(computeVirtualDt(100, MAX_GAME_SPEED))).toBe(true);
  });

  it('migrates legacy 1..4 speed saves and preserves huge custom speeds', () => {
    const legacy = createDefaultSave();
    legacy.settings = {
      ...legacy.settings,
      gameSpeed: 3,
      gameSpeedEnabled: undefined,
      gameSpeedTarget: undefined,
    };
    const migratedLegacy = migrateSave(legacy);
    expect(migratedLegacy.settings.gameSpeed).toBe(3);
    expect(migratedLegacy.settings.gameSpeedTarget).toBe(3);
    expect(migratedLegacy.settings.gameSpeedEnabled).toBe(true);

    const huge = createDefaultSave();
    huge.settings = {
      ...huge.settings,
      gameSpeed: 1,
      gameSpeedEnabled: false,
      gameSpeedTarget: 99999999999,
    };
    const migratedHuge = migrateSave(huge);
    expect(migratedHuge.settings.gameSpeed).toBe(1);
    expect(migratedHuge.settings.gameSpeedEnabled).toBe(false);
    expect(migratedHuge.settings.gameSpeedTarget).toBe(99999999999);
  });
});
