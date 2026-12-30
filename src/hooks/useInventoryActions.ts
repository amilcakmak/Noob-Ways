import {useCallback} from 'react';
import {HERO_DEFINITIONS, HERO_IDS} from '../config/heroes';
import type {GameSaveData, HeroId, Rarity} from '../core/types';
import {addCurrency} from '../economy/economy';
import {getEquippedItemIds, isItemProtected} from '../inventory/inventorySystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useInventoryActions({
  updateSave,
  pushToast,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
}) {
  const equipPendingLoot = useCallback((itemId: string, heroId: HeroId, isAuto = false) => {
    updateSave((prev) => {
      const queue = prev.inventory.pendingLootQueue ?? [];
      const entry = queue.find((e) => e.id === itemId);
      const hero = prev.heroes[heroId];
      if (!entry || !hero || !hero.unlocked) return prev;

      const item = entry.item;
      const nextQueue = queue.filter((e) => e.id !== itemId);
      const alreadyExists = prev.inventory.items.some((i) => i.id === item.id);
      const nextItems = alreadyExists ? prev.inventory.items : [...prev.inventory.items, item];

      // Preserve the hero's previously equipped item safely inside inventory.items (Energy Vault)
      const nextHeroes = {...prev.heroes};
      for (const id of HERO_IDS) {
        if (nextHeroes[id].equipment[item.slot] === item.id) {
          nextHeroes[id] = {
            ...nextHeroes[id],
            equipment: {...nextHeroes[id].equipment, [item.slot]: null},
          };
        }
      }
      const prevEquippedId = nextHeroes[heroId].equipment[item.slot];
      nextHeroes[heroId] = {
        ...nextHeroes[heroId],
        equipment: {...nextHeroes[heroId].equipment, [item.slot]: item.id},
      };

      const isTr = prev.settings.language === 'tr';
      const heroName = HERO_DEFINITIONS[heroId].name;
      if (isAuto) {
        pushToast(
          isTr
            ? `Oto-Kuşan: ${item.name} → ${heroName}`
            : `Auto-Equip: ${item.name} → ${heroName}`,
          'heal',
        );
      } else {
        pushToast(
          prevEquippedId
            ? isTr
              ? `${item.name} → ${heroName} (eski eşya kasaya aktarıldı)`
              : `${item.name} → ${heroName} (old gear moved to vault)`
            : isTr
              ? `${item.name} → ${heroName}`
              : `${item.name} → ${heroName}`,
          'heal',
        );
      }

      return {
        ...prev,
        heroes: nextHeroes,
        inventory: {
          ...prev.inventory,
          items: nextItems,
          pendingLootQueue: nextQueue,
        },
      };
    });
  }, [pushToast, updateSave]);

  const sellPendingLoot = useCallback((itemId: string, isAuto = false) => {
    updateSave((prev) => {
      const queue = prev.inventory.pendingLootQueue ?? [];
      const entry = queue.find((e) => e.id === itemId);
      if (!entry) return prev;
      const item = entry.item;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isAuto
          ? isTr
            ? `Oto-Satış: ${item.name} (+${item.sellValue}a)`
            : `Auto-Sell: ${item.name} (+${item.sellValue}g)`
          : isTr
            ? `Satıldı: ${item.name} (+${item.sellValue}a)`
            : `Sold: ${item.name} (+${item.sellValue}g)`,
        'gold',
      );
      return {
        ...prev,
        economy: addCurrency(prev.economy, 'gold', item.sellValue, isAuto ? 'auto_sell' : 'loot_sell'),
        inventory: {
          ...prev.inventory,
          pendingLootQueue: queue.filter((e) => e.id !== itemId),
        },
      };
    });
  }, [pushToast, updateSave]);

  const vaultPendingLoot = useCallback((itemId: string, isAuto = false) => {
    updateSave((prev) => {
      const queue = prev.inventory.pendingLootQueue ?? [];
      const entry = queue.find((e) => e.id === itemId);
      if (!entry) return prev;
      const item = entry.item;
      const alreadyExists = prev.inventory.items.some((i) => i.id === item.id);
      const nextItems = alreadyExists ? prev.inventory.items : [...prev.inventory.items, item];
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isAuto
          ? isTr
            ? `Kasaya korundu: ${item.name}`
            : `Stored safely in vault: ${item.name}`
          : isTr
            ? `Kasaya eklendi: ${item.name}`
            : `Added to vault: ${item.name}`,
        'info',
      );
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          items: nextItems,
          pendingLootQueue: queue.filter((e) => e.id !== itemId),
        },
      };
    });
  }, [pushToast, updateSave]);

  const toggleItemLock = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = {...nextItems[idx], locked: !nextItems[idx].locked};
      return {...prev, inventory: {...prev.inventory, items: nextItems}};
    });
  }, [updateSave]);

  const toggleItemProtected = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = {...nextItems[idx], protected: !nextItems[idx].protected};
      return {...prev, inventory: {...prev.inventory, items: nextItems}};
    });
  }, [updateSave]);

  const bulkSellByMaxRarity = useCallback((rarity: Rarity) => {
    const order: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'divine', 'relic'];
    const maxIdx = order.indexOf(rarity);
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      let gold = 0;
      let count = 0;
      const keep = prev.inventory.items.filter((it) => {
        if (eq.has(it.id) || isItemProtected(it)) return true;
        if (order.indexOf(it.rarity) <= maxIdx) {
          gold += it.sellValue;
          count += 1;
          return false;
        }
        return true;
      });
      if (count === 0) return prev;
      pushToast(`Sold ${count} items (+${gold}g)`, 'gold');
      return {
        ...prev,
        economy: addCurrency(prev.economy, 'gold', gold, 'bulk_sell'),
        inventory: {...prev.inventory, items: keep},
      };
    });
  }, [pushToast, updateSave]);

  return {
    equipPendingLoot,
    sellPendingLoot,
    vaultPendingLoot,
    toggleItemLock,
    toggleItemProtected,
    bulkSellByMaxRarity,
  };
}
