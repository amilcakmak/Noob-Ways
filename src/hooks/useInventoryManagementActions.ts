import {useCallback} from 'react';
import {BALANCE} from '../config/balance';
import type {AutoSellRules, GameSaveData, Rarity} from '../core/types';
import {addCurrency, spendCurrency} from '../economy/economy';
import {getEquippedItemIds, getNextInventoryUpgrade, getResolvedAutoSellRules} from '../inventory/inventorySystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useInventoryManagementActions({
  updateSave,
  pushToast,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
}) {
  const socketRune = useCallback((itemId: string, runeId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      const rune = prev.inventory.runes.find((r) => r.id === runeId);
      if (idx < 0 || !rune) return prev;
      const nextItems = [...prev.inventory.items];
      const prevRune = nextItems[idx].rune;
      nextItems[idx] = {...nextItems[idx], rune};
      const nextRunes = prev.inventory.runes.filter((r) => r.id !== runeId);
      if (prevRune) nextRunes.push(prevRune);
      return {...prev, inventory: {...prev.inventory, items: nextItems, runes: nextRunes}};
    });
  }, [updateSave]);

  const removeRune = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0 || !prev.inventory.items[idx].rune) return prev;
      const sp = spendCurrency(prev.economy, 'gold', BALANCE.runeRemoveGoldCost, 'remove_rune');
      if (!sp.ok) return prev;
      const removed = prev.inventory.items[idx].rune!;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = {...nextItems[idx], rune: null};
      return {
        ...prev,
        economy: sp.economy,
        inventory: {...prev.inventory, items: nextItems, runes: [removed, ...prev.inventory.runes]},
      };
    });
  }, [updateSave]);

  const toggleAutoSellRarity = useCallback((rarity: Rarity) => {
    updateSave((prev) => {
      const rules = getResolvedAutoSellRules(prev.inventory);
      const nextVal = !rules.rarities[rarity];
      const nextRarities = {...rules.rarities, [rarity]: nextVal};
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          autoSellRarities: nextRarities,
          autoSellRules: {...rules, rarities: nextRarities},
        },
      };
    });
  }, [updateSave]);

  const setAutoSellEnabled = useCallback((enabled: boolean) => {
    updateSave((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        autoSellEnabled: enabled,
        autoSellRules: getResolvedAutoSellRules(prev.inventory),
      },
    }));
  }, [updateSave]);

  const setAutoSellRuleToggle = useCallback(
    (key: Exclude<keyof AutoSellRules, 'rarities'>, value: boolean) => {
      updateSave((prev) => {
        const rules = getResolvedAutoSellRules(prev.inventory);
        return {
          ...prev,
          inventory: {
            ...prev.inventory,
            autoSellRules: {...rules, [key]: value},
          },
        };
      });
    },
    [updateSave],
  );

  const upgradeInventoryCap = useCallback(() => {
    updateSave((prev) => {
      const next = getNextInventoryUpgrade(prev.inventory);
      if (!next.canUpgrade) return prev;
      const sp = spendCurrency(prev.economy, 'gold', next.cost, 'inv_upgrade');
      if (!sp.ok) return prev;
      pushToast(`Inventory expanded to ${next.nextCap} slots`, 'heal');
      return {...prev, economy: sp.economy, inventory: {...prev.inventory, capacity: next.nextCap}};
    });
  }, [pushToast, updateSave]);

  const claimOverflowItems = useCallback(() => {
    updateSave((prev) => {
      if (prev.inventory.overflowQueue.length === 0) return prev;
      const eq = getEquippedItemIds(prev.heroes);
      const bagUsed = prev.inventory.items.filter((i) => !eq.has(i.id)).length;
      const free = Math.max(0, prev.inventory.capacity - bagUsed);
      if (free <= 0) {
        pushToast('Free inventory space first.', 'danger');
        return prev;
      }
      const moved = prev.inventory.overflowQueue.slice(0, free);
      const rest = prev.inventory.overflowQueue.slice(free);
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          items: [...prev.inventory.items, ...moved],
          overflowQueue: rest,
        },
      };
    });
  }, [pushToast, updateSave]);

  // Offline rewards

  return {
    socketRune,
    removeRune,
    toggleAutoSellRarity,
    setAutoSellEnabled,
    setAutoSellRuleToggle,
    upgradeInventoryCap,
    claimOverflowItems,
  };
}