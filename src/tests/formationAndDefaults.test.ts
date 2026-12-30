import {describe, expect, it} from 'vitest';
import {computeSymmetricFormation} from '../rendering/formation';
import {createDefaultSave, migrateSave} from '../storage/saveService';

describe('symmetric formation & camera defaults', () => {
  it('centers 1..8 heroes and enemies symmetrically around x=0', () => {
    for (const side of ['hero', 'enemy'] as const) {
      for (let count = 1; count <= 8; count += 1) {
        const slots = computeSymmetricFormation(count, side);
        expect(slots).toHaveLength(count);
        const avgX = slots.reduce((sum, [x]) => sum + x, 0) / count;
        expect(avgX).toBeCloseTo(0, 6);
        if (count === 1 || count === 3 || count >= 5) {
          expect(slots[0][0]).toBe(0);
        }
      }
    }
  });

  it('defaults new saves to third_person at farthest zoom (1.65)', () => {
    const save = createDefaultSave(1000);
    expect(save.settings.cameraMode).toBe('third_person');
    expect(save.settings.cameraZoom).toBe(1.65);
    expect(save.settings.cameraDefaultV2Applied).toBe(true);
  });

  it('applies third_person + 1.65 once on legacy saves and respects later player changes', () => {
    const legacy = createDefaultSave(1000);
    legacy.settings.cameraMode = 'isometric';
    legacy.settings.cameraZoom = 1.0;
    delete legacy.settings.cameraDefaultV2Applied;

    const migrated = migrateSave(legacy, 2000);
    expect(migrated.settings.cameraMode).toBe('third_person');
    expect(migrated.settings.cameraZoom).toBe(1.65);
    expect(migrated.settings.cameraDefaultV2Applied).toBe(true);

    // Subsequent user change must stay intact across migrations
    migrated.settings.cameraMode = 'first_person';
    migrated.settings.cameraZoom = 0.85;
    const remigrated = migrateSave(migrated, 3000);
    expect(remigrated.settings.cameraMode).toBe('first_person');
    expect(remigrated.settings.cameraZoom).toBe(0.85);
  });
});
