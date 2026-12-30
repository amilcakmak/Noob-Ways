import {useCallback} from 'react';
import {BALANCE, heroXpRequired} from '../config/balance';
import {HERO_IDS} from '../config/heroes';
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

export function useDebugActions({
  updateSave,
  pushToast,
  saveRef,
  combatRef,
  setCombat,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  saveRef: {current: GameSaveData};
  combatRef: {current: ReturnType<typeof createCombatState>};
  setCombat: (combat: ReturnType<typeof createCombatState>) => void;
}) {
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


  return {
    debugAddCurrency,
    debugUnlockAllHeroes,
    debugSetFloor,
    debugSimulateOffline,
    debugGenerateGear,
    debugSetHeroLevel,
    debugSimulateDefeat,
    debugResetPvPCooldown,
  };
}