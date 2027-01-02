import {useCallback, useState} from 'react';
import {BALANCE, heroXpRequired} from '../config/balance';
import {HERO_IDS} from '../config/heroes';
import {PET_DEFINITIONS} from '../config/pets';
import {QUEST_DEFINITIONS} from '../config/quests';
import type {CurrencyKey, GameSaveData, HeroId, Rarity} from '../core/types';
import {SeededRng} from '../core/rng';
import {createCombatState} from '../combat/combatEngine';
import {applyFloorDefeat} from '../dungeon/dungeonSystem';
import {addCurrency} from '../economy/economy';
import {generateEquipment} from '../equipment/equipmentSystem';
import {enqueuePendingLoot} from '../inventory/inventorySystem';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {resetPvPChestCycle} from '../progression/pvpSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

const DECK_RARITIES: Rarity[] = ['rare', 'epic', 'legendary', 'mythic', 'divine', 'relic'];

export function useDebugActions({
  updateSave,
  pushToast,
  saveRef,
  combatRef,
  setCombat,
  debugGodModeRef,
  debugSpeedOverrideRef,
  butterflyCooldownUntilRef,
  setButterflyCooldownSec,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  saveRef: {current: GameSaveData};
  combatRef: {current: ReturnType<typeof createCombatState>};
  setCombat: (combat: ReturnType<typeof createCombatState>) => void;
  debugGodModeRef: {current: boolean};
  debugSpeedOverrideRef: {current: number | null};
  butterflyCooldownUntilRef: {current: number};
  setButterflyCooldownSec: (val: number) => void;
}) {
  const [debugGodMode, setDebugGodMode] = useState(false);
  const [debugSpeedOverride, setDebugSpeedOverrideState] = useState<number | null>(null);

  const debugAddCurrency = useCallback((key: CurrencyKey, amount: number) => {
    updateSave((prev) => ({...prev, economy: addCurrency(prev.economy, key, amount, 'debug')}));
  }, [updateSave]);

  const debugUnlockAllHeroes = useCallback(() => {
    updateSave((prev) => {
      const heroes = {...prev.heroes};
      for (const id of HERO_IDS) heroes[id] = {...heroes[id], unlocked: true};
      return {...prev, heroes};
    });
    pushToast('Debug: All 8 heroes unlocked.', 'info');
  }, [pushToast, updateSave]);

  const debugSetFloor = useCallback((floor: number) => {
    const f = Math.max(1, Math.floor(floor));
    updateSave((prev) => ({
      ...prev,
      dungeon: {...prev.dungeon, currentFloor: f, highestFloor: Math.max(prev.dungeon.highestFloor, f)},
    }));
    const c = createCombatState({...saveRef.current, dungeon: {...saveRef.current.dungeon, currentFloor: f}}, 'dungeon', {floor: f});
    combatRef.current = c;
    setCombat(c);
  }, [updateSave]);

  const debugSimulateOffline = useCallback((minutes: number) => {
    const pending = calculateOfflineRewards(saveRef.current, Date.now(), minutes * 60);
    if (pending) {
      updateSave((prev) => ({...prev, offline: {...prev.offline, pending}}));
    }
  }, [updateSave]);

  const debugGenerateGear = useCallback((rarity: Rarity) => {
    const item = generateEquipment(new SeededRng(Date.now()), saveRef.current.dungeon.currentFloor, rarity);
    updateSave((prev) => ({
      ...prev,
      inventory: enqueuePendingLoot(prev.inventory, [item], 'debug').inventory,
    }));
    pushToast(`Debug: Generated ${item.name}`, 'gold');
  }, [pushToast, updateSave]);

  const debugSetHeroLevel = useCallback((heroId: HeroId, level: number) => {
    const lvl = Math.max(1, Math.min(BALANCE.maxHeroLevel, level));
    updateSave((prev) => ({
      ...prev,
      heroes: {
        ...prev.heroes,
        [heroId]: {...prev.heroes[heroId], level: lvl, xp: heroXpRequired(lvl)},
      },
    }));
  }, [updateSave]);

  const debugSimulateDefeat = useCallback(() => {
    updateSave((prev) => {
      const res = applyFloorDefeat(prev.dungeon);
      pushToast(`Debug defeat: retreated to Floor ${res.retreatedTo}`, 'danger');
      return {...prev, dungeon: res.progress};
    });
    const next = createCombatState(saveRef.current, 'dungeon');
    combatRef.current = next;
    setCombat(next);
  }, [pushToast, updateSave]);

  const debugResetPvPCooldown = useCallback(() => {
    const now = Date.now();
    updateSave((prev) => ({
      ...prev,
      pvp: resetPvPChestCycle(prev.pvp, now),
    }));
    pushToast(
      saveRef.current.settings.language === 'tr'
        ? 'Debug: PvP sandık döngüsü ve bekleme süresi sıfırlandı.'
        : 'Debug: PvP chest cycle and cooldown reset.',
      'info',
    );
  }, [pushToast, updateSave]);

  const debugToggleGodMode = useCallback(() => {
    const next = !debugGodModeRef.current;
    debugGodModeRef.current = next;
    setDebugGodMode(next);
    pushToast(`Debug: God Mode ${next ? 'ON' : 'OFF'}`, next ? 'heal' : 'info');
  }, [debugGodModeRef, pushToast]);

  const debugSetSpeedOverride = useCallback((mult: number | null) => {
    const next = mult && mult > 1 ? Math.floor(mult) : null;
    debugSpeedOverrideRef.current = next;
    setDebugSpeedOverrideState(next);
    pushToast(`Debug: Combat speed override ${next ? `${next}x` : 'OFF'}`, 'info');
  }, [debugSpeedOverrideRef, pushToast]);

  const debugKillWave = useCallback(() => {
    const cur = combatRef.current;
    if (!cur) return;
    const nextUnits = cur.units.map((u) =>
      u.isHero
        ? u
        : {
            ...u,
            alive: false,
            stats: {...u.stats, hp: 0},
          },
    );
    const nextCombat = {
      ...cur,
      units: nextUnits,
      phase: 'fighting' as const,
      phaseTimer: 0,
    };
    combatRef.current = nextCombat;
    setCombat(nextCombat);
    pushToast('Debug: Wave cleared.', 'gold');
  }, [combatRef, pushToast, setCombat]);

  const debugFullHealAndUlt = useCallback(() => {
    const cur = combatRef.current;
    if (!cur) return;
    const nextUnits = cur.units.map((u) =>
      u.isHero
        ? {
            ...u,
            alive: true,
            ultCharge: 100,
            stats: {...u.stats, hp: Math.max(1, u.stats.maxHp)},
          }
        : u,
    );
    const nextCombat = {...cur, units: nextUnits};
    combatRef.current = nextCombat;
    setCombat(nextCombat);
    pushToast('Debug: Party healed + Ult 100%.', 'heal');
  }, [combatRef, pushToast, setCombat]);

  const debugAddHeroBoxes = useCallback((count = 10) => {
    const safe = Math.max(1, Math.floor(count));
    updateSave((prev) => ({...prev, heroBoxes: prev.heroBoxes + safe}));
    pushToast(`Debug: +${safe} Hero Boxes`, 'gold');
  }, [pushToast, updateSave]);

  const debugUnlockAllPets = useCallback(() => {
    updateSave((prev) => {
      const pets = {...prev.pets};
      for (const def of PET_DEFINITIONS) {
        const cur = pets[def.id];
        pets[def.id] = {
          id: def.id,
          unlocked: true,
          level: Math.max(1, cur?.level ?? 1),
        };
      }
      return {
        ...prev,
        pets,
        activePetId: prev.activePetId ?? PET_DEFINITIONS[0]?.id ?? null,
      };
    });
    pushToast('Debug: All pets unlocked.', 'heal');
  }, [pushToast, updateSave]);

  const debugLevelUpAllPets = useCallback((delta = 5) => {
    const step = Math.max(1, Math.floor(delta));
    updateSave((prev) => {
      const pets = {...prev.pets};
      for (const def of PET_DEFINITIONS) {
        const cur = pets[def.id];
        pets[def.id] = {
          id: def.id,
          unlocked: true,
          level: Math.max(1, cur?.level ?? 1) + step,
        };
      }
      return {
        ...prev,
        pets,
        activePetId: prev.activePetId ?? PET_DEFINITIONS[0]?.id ?? null,
      };
    });
    pushToast(`Debug: All pets +${step} Lv.`, 'gold');
  }, [pushToast, updateSave]);

  const debugAddPendingLootDeck = useCallback((count = 10) => {
    const safe = Math.max(1, Math.min(30, Math.floor(count)));
    const rng = new SeededRng(Date.now());
    const floor = saveRef.current.dungeon.currentFloor;
    const items = Array.from({length: safe}, (_, i) => {
      const rarity = DECK_RARITIES[i % DECK_RARITIES.length];
      return generateEquipment(rng, floor, rarity);
    });
    updateSave((prev) => ({
      ...prev,
      inventory: enqueuePendingLoot(prev.inventory, items, 'debug').inventory,
    }));
    pushToast(`Debug: Added ${safe} loot cards to deck.`, 'gold');
  }, [pushToast, saveRef, updateSave]);

  const debugFillOverflow = useCallback((count = 6) => {
    const safe = Math.max(1, Math.min(20, Math.floor(count)));
    const rng = new SeededRng(Date.now() + 77);
    const floor = saveRef.current.dungeon.currentFloor;
    const items = Array.from({length: safe}, (_, i) => {
      const rarity = DECK_RARITIES[(i + 1) % DECK_RARITIES.length];
      return generateEquipment(rng, floor, rarity);
    });
    updateSave((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        overflowQueue: [...prev.inventory.overflowQueue, ...items],
      },
    }));
    pushToast(`Debug: Added ${safe} items to overflow queue.`, 'info');
  }, [pushToast, saveRef, updateSave]);

  const debugClearOverflow = useCallback(() => {
    updateSave((prev) => ({
      ...prev,
      inventory: {...prev.inventory, overflowQueue: []},
    }));
    pushToast('Debug: Overflow queue cleared.', 'info');
  }, [pushToast, updateSave]);

  const debugCompleteAllQuests = useCallback(() => {
    updateSave((prev) => {
      const dailyCounters = {...prev.quests.dailyCounters};
      const stats = {...prev.quests.stats};
      let highestFloor = prev.dungeon.highestFloor;
      let totalGoldEarned = prev.economy.totalGoldEarned;
      let totalWins = prev.pvp.totalWins;
      let prestigeLevel = prev.prestige.level;

      for (const q of QUEST_DEFINITIONS) {
        if (q.category === 'daily') {
          dailyCounters[q.metric] = Math.max(dailyCounters[q.metric] ?? 0, q.target);
        } else if (q.metric === 'enemies_defeated') {
          stats.enemiesDefeated = Math.max(stats.enemiesDefeated, q.target);
        } else if (q.metric === 'bosses_defeated') {
          stats.bossesDefeated = Math.max(stats.bossesDefeated, q.target);
        } else if (q.metric === 'upgrades_done') {
          stats.equipmentUpgrades = Math.max(stats.equipmentUpgrades, q.target);
        } else if (q.metric === 'skills_upgraded') {
          stats.skillsUpgraded = Math.max(stats.skillsUpgraded, q.target);
        } else if (q.metric === 'highest_floor') {
          highestFloor = Math.max(highestFloor, q.target);
        } else if (q.metric === 'gold_earned') {
          totalGoldEarned = Math.max(totalGoldEarned, q.target);
        } else if (q.metric === 'pvp_wins') {
          totalWins = Math.max(totalWins, q.target);
        } else if (q.metric === 'prestige_level') {
          prestigeLevel = Math.max(prestigeLevel, q.target);
        }
      }

      return {
        ...prev,
        dungeon: {...prev.dungeon, highestFloor},
        economy: {...prev.economy, totalGoldEarned},
        pvp: {...prev.pvp, totalWins},
        prestige: {...prev.prestige, level: prestigeLevel},
        quests: {...prev.quests, dailyCounters, stats},
      };
    });
    pushToast('Debug: Quest targets satisfied (ready to claim).', 'gold');
  }, [pushToast, updateSave]);

  const debugSetPvPChests = useCallback((count: 0 | 5) => {
    const now = Date.now();
    if (count === 0) {
      updateSave((prev) => ({...prev, pvp: resetPvPChestCycle(prev.pvp, now)}));
      pushToast('Debug: PvP chests set to 0/5.', 'info');
      return;
    }
    updateSave((prev) => ({
      ...prev,
      pvp: {
        ...prev.pvp,
        cycleChestsEarned: 5,
        cycleChestsOpened: 5,
        chestCooldownEndsAt: now + BALANCE.pvpChestCooldownMs,
        chestAdReductionsUsed: 0,
      },
    }));
    pushToast('Debug: PvP chests set to 5/5 (cooldown active).', 'info');
  }, [pushToast, updateSave]);

  const debugSpawnAdButterfly = useCallback(() => {
    butterflyCooldownUntilRef.current = 0;
    setButterflyCooldownSec(0);
    pushToast('Debug: Ad butterfly spawned.', 'heal');
  }, [butterflyCooldownUntilRef, pushToast, setButterflyCooldownSec]);

  const debugResetTutorial = useCallback(() => {
    updateSave((prev) => ({
      ...prev,
      profile: {...prev.profile, tutorialStep: 0, tutorialCompleted: false},
    }));
    pushToast('Debug: Tutorial reset to step 0.', 'info');
  }, [pushToast, updateSave]);

  return {
    debugGodMode,
    debugSpeedOverride,
    debugAddCurrency,
    debugUnlockAllHeroes,
    debugSetFloor,
    debugSimulateOffline,
    debugGenerateGear,
    debugSetHeroLevel,
    debugSimulateDefeat,
    debugResetPvPCooldown,
    debugToggleGodMode,
    debugSetSpeedOverride,
    debugKillWave,
    debugFullHealAndUlt,
    debugAddHeroBoxes,
    debugUnlockAllPets,
    debugLevelUpAllPets,
    debugAddPendingLootDeck,
    debugFillOverflow,
    debugClearOverflow,
    debugCompleteAllQuests,
    debugSetPvPChests,
    debugSpawnAdButterfly,
    debugResetTutorial,
  };
}