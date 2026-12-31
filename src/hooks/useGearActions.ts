import {useCallback, type MutableRefObject} from 'react';
import {HERO_IDS} from '../config/heroes';
import type {EquipSlot, EquipmentItem, GameSaveData, HeroId} from '../core/types';
import {addCurrency, spendCurrency} from '../economy/economy';
import {findBestAutoEquipForHero, getUpgradeCost, upgradeEquipment} from '../equipment/equipmentSystem';
import {getEquippedItemIds, isItemProtected} from '../inventory/inventorySystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useGearActions({
  updateSave,
  pushToast,
  saveRef,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  saveRef?: MutableRefObject<GameSaveData>;
}) {
  const equipItem = useCallback((heroId: HeroId, itemId: string) => {
    updateSave((prev) => {
      const item = prev.inventory.items.find((i) => i.id === itemId);
      const hero = prev.heroes[heroId];
      if (!item || !hero || !hero.unlocked) return prev;
      const nextHeroes = {...prev.heroes};
      // Remove from any other hero wearing it
      for (const id of HERO_IDS) {
        if (nextHeroes[id].equipment[item.slot] === itemId) {
          nextHeroes[id] = {...nextHeroes[id], equipment: {...nextHeroes[id].equipment, [item.slot]: null}};
        }
      }
      nextHeroes[heroId] = {...nextHeroes[heroId], equipment: {...nextHeroes[heroId].equipment, [item.slot]: itemId}};
      return {...prev, heroes: nextHeroes};
    });
  }, [updateSave]);

  const unequipItem = useCallback((heroId: HeroId, slot: EquipSlot) => {
    updateSave((prev) => ({
      ...prev,
      heroes: {
        ...prev.heroes,
        [heroId]: {...prev.heroes[heroId], equipment: {...prev.heroes[heroId].equipment, [slot]: null}},
      },
    }));
  }, [updateSave]);

  const autoEquipHero = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      const others = new Set<string>();
      for (const [oid, h] of Object.entries(prev.heroes)) {
        if (oid === heroId) continue;
        for (const id of Object.values(h.equipment)) if (id) others.add(id);
      }
      const best = findBestAutoEquipForHero(prev.heroes[heroId], prev.inventory.items, others);
      return {...prev, heroes: {...prev.heroes, [heroId]: {...prev.heroes[heroId], equipment: best}}};
    });
    pushToast('Best available gear equipped (free).', 'heal');
  }, [pushToast, updateSave]);

  const upgradeGearItem = useCallback((itemId: string): {ok: boolean; item?: EquipmentItem} => {
    let resultItem: EquipmentItem | undefined;
    if (saveRef) {
      const current = saveRef.current;
      const idx = current.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return {ok: false};
      const item = current.inventory.items[idx];
      const cost = getUpgradeCost(item);
      if (current.economy.currencies.gold < cost) return {ok: false};
      resultItem = upgradeEquipment(item);
    }
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const item = prev.inventory.items[idx];
      const cost = getUpgradeCost(item);
      const sp = spendCurrency(prev.economy, 'gold', cost, `up_eq_${itemId}`);
      if (!sp.ok) return prev;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = resultItem ?? upgradeEquipment(item);
      resultItem = nextItems[idx];
      const dailyCounters = {...prev.quests.dailyCounters};
      dailyCounters.upgrades_done = (dailyCounters.upgrades_done ?? 0) + 1;
      return {
        ...prev,
        economy: sp.economy,
        inventory: {...prev.inventory, items: nextItems},
        quests: {
          ...prev.quests,
          dailyCounters,
          stats: {...prev.quests.stats, equipmentUpgrades: prev.quests.stats.equipmentUpgrades + 1},
        },
      };
    });
    return {ok: Boolean(resultItem), item: resultItem};
  }, [saveRef, updateSave]);

  const sellItem = useCallback((itemId: string) => {
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      if (eq.has(itemId)) return prev;
      const item = prev.inventory.items.find((i) => i.id === itemId);
      if (!item) return prev;
      if (isItemProtected(item)) {
        const isTr = prev.settings.language === 'tr';
        pushToast(
          isTr ? 'Kilitli veya korunan eşya satılamaz.' : 'Locked or protected item cannot be sold.',
          'danger',
        );
        return prev;
      }
      return {
        ...prev,
        economy: addCurrency(prev.economy, 'gold', item.sellValue, 'sell_item'),
        inventory: {...prev.inventory, items: prev.inventory.items.filter((i) => i.id !== itemId)},
      };
    });
  }, [pushToast, updateSave]);

  return {equipItem, unequipItem, autoEquipHero, upgradeGearItem, sellItem};
}
