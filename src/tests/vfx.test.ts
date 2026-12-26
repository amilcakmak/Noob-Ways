import {describe, expect, it} from 'vitest';
import {BALANCE} from '../config/balance';
import {HERO_DEFINITIONS, HERO_IDS} from '../config/heroes';
import {createCombatState, stepCombatTurn} from '../combat/combatEngine';
import {createDefaultSave} from '../storage/saveService';
import {
  HERO_WEAPON_STYLE,
  computeVictoryTransition,
  resolveSkillVfxProfile,
} from '../rendering/vfxProfiles';

describe('Combat VFX Profiles & Victory Portal Transition', () => {
  it('assigns distinct weapon styles and unique VFX profiles to every hero and active/ultimate skill', () => {
    const basicPatterns = new Set<string>();
    const heroSignatures = new Set<string>();

    for (const heroId of HERO_IDS) {
      const def = HERO_DEFINITIONS[heroId];
      expect(HERO_WEAPON_STYLE[heroId]).toBeDefined();

      const usableSkills = def.skills.filter((s) => s.kind !== 'passive');
      const basic = usableSkills.find((s) => s.kind === 'basic')!;
      const ult = usableSkills.find((s) => s.kind === 'ultimate')!;

      const basicProfile = resolveSkillVfxProfile({skillId: basic.id, heroId});
      const ultProfile = resolveSkillVfxProfile({skillId: ult.id, heroId});

      expect(basicProfile.id).toBe(basic.id);
      expect(ultProfile.id).toBe(ult.id);
      expect(ultProfile.isUltimate).toBe(true);
      expect(ultProfile.particleCount).toBeGreaterThan(basicProfile.particleCount);
      expect(ultProfile.ringScale).toBeGreaterThan(basicProfile.ringScale);
      expect(ultProfile.pattern).not.toBe(basicProfile.pattern);

      basicPatterns.add(basicProfile.pattern);
      heroSignatures.add(`${basicProfile.weaponStyle}:${basicProfile.element}:${basicProfile.pattern}`);
    }

    // Every hero has a distinct visual signature and multiple weapon archetypes
    expect(heroSignatures.size).toBe(HERO_IDS.length);
    expect(basicPatterns.size).toBeGreaterThanOrEqual(5);
  });

  it('keeps portal transition idle during fighting and single enemy deaths, activating only on victory', () => {
    const idleFight = computeVictoryTransition('fighting', 800, BALANCE.victoryDelayMs);
    expect(idleFight.stage).toBe('idle');
    expect(idleFight.portalPower).toBe(0);

    const idleExplore = computeVictoryTransition('exploring', 500, BALANCE.victoryDelayMs);
    expect(idleExplore.stage).toBe('idle');

    // Progress through victory stages in strict order
    const pause = computeVictoryTransition('victory', BALANCE.victoryDelayMs * 0.92, BALANCE.victoryDelayMs);
    expect(pause.stage).toBe('pause');

    const ignite = computeVictoryTransition('victory', BALANCE.victoryDelayMs * 0.76, BALANCE.victoryDelayMs);
    expect(ignite.stage).toBe('ignite');
    expect(ignite.portalPower).toBeGreaterThan(pause.portalPower);

    const walk = computeVictoryTransition('victory', BALANCE.victoryDelayMs * 0.50, BALANCE.victoryDelayMs);
    expect(walk.stage).toBe('walk');
    expect(walk.portalPower).toBe(1);
    expect(walk.cameraBlend).toBeGreaterThan(0.7);

    const warp = computeVictoryTransition('victory', BALANCE.victoryDelayMs * 0.16, BALANCE.victoryDelayMs);
    expect(warp.stage).toBe('warp');

    const done = computeVictoryTransition('victory', 0, BALANCE.victoryDelayMs);
    expect(done.stage).toBe('done');
    expect(done.progress).toBe(1);
  });

  it('emits accurate visual skill hints in combatEngine without altering combat victory rules', () => {
    const save = createDefaultSave(1000);
    const state = createCombatState(save, 'dungeon', {floor: 1, seed: 77});
    state.phase = 'fighting';

    // Kill only ONE enemy manually to verify combat stays in 'fighting' (no premature portal)
    const enemies = state.units.filter((u) => !u.isHero);
    expect(enemies.length).toBeGreaterThan(1);
    enemies[0].alive = false;
    enemies[0].stats.hp = 0;

    stepCombatTurn(state);
    expect(state.phase).toBe('fighting');
    expect(state.lastActionSkillId).toBeTruthy();
    expect(state.lastActionDamageType).toBeTruthy();
    expect(typeof state.lastActionIsUltimate).toBe('boolean');

    // Run until all enemies fall and confirm victory triggers with tuned ~3.8s duration
    let safety = 0;
    while (state.phase === 'fighting' && safety < 200) {
      stepCombatTurn(state);
      safety += 1;
    }
    expect(state.phase).toBe('victory');
    expect(state.phaseTimer).toBe(BALANCE.victoryDelayMs);
    expect(BALANCE.victoryDelayMs).toBe(3800);
  });

  it('maps enemy attacks to distinct strike, hex, and boss AoE VFX profiles', () => {
    const goblin = resolveSkillVfxProfile({enemyType: 'goblin', fallbackColor: '#22c55e', actionType: 'attack'});
    const mage = resolveSkillVfxProfile({enemyType: 'dark_mage', fallbackColor: '#a855f7', actionType: 'attack'});
    const boss = resolveSkillVfxProfile({enemyType: 'elite', isBoss: true, fallbackColor: '#f59e0b', actionType: 'skill'});

    expect(goblin.pattern).toBe('enemy_strike');
    expect(mage.pattern).toBe('enemy_hex');
    expect(mage.isRanged).toBe(true);
    expect(boss.pattern).toBe('enemy_boss_aoe');
    expect(boss.isUltimate).toBe(true);
  });
});
