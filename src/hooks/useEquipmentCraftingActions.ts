import {useCallback, type MutableRefObject} from 'react';
import {
  SYNTHESIS_CUBE_CRAFT_LEVEL,
  addCubeXp,
  executeSynthesisFromPreview,
  furnaceYield,
  generateEquipment,
  generateRune,
  getCubeCraftCost,
  getFurnaceCubeXp,
  getNextRarity,
  type SynthesisMode,
} from '../equipment/equipmentSystem';
import type {EquipSlot, EquipmentItem, GameSaveData, Rarity} from '../core/types';
import {SeededRng} from '../core/rng';
import {addCurrency, spendCurrency} from '../economy/economy';
import {enqueuePendingLoot, getEquippedItemIds, isItemProtected} from '../inventory/inventorySystem';
import {getAccountRuneTreeBonuses} from '../progression/runeTreeSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useEquipmentCraftingActions({
  updateSave,
  pushToast,
  saveRef,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  saveRef?: MutableRefObject<GameSaveData>;
}) {
  const furnaceItem = useCallback((itemId: string) => {
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      if (eq.has(itemId)) return prev;
      const item = prev.inventory.items.find((i) => i.id === itemId);
      if (!item || isItemProtected(item)) {
        const isTr = prev.settings.language === 'tr';
        if (item && isItemProtected(item)) {
          pushToast(
            isTr ? 'Kilitli veya korunan eşya eritilemez.' : 'Locked or protected item cannot be smelted.',
            'danger',
          );
        }
        return prev;
      }
      const y = furnaceYield(item);
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(prev).cubeXpPct;
      const cubeXpGain = Math.max(1, Math.round(getFurnaceCubeXp(item) * cubeXpMult));
      const cubeRes = addCubeXp(prev.inventory.cube, cubeXpGain, {smelted: 1});
      let econ = addCurrency(prev.economy, 'gold', y.gold, 'furnace_gold');
      econ = addCurrency(econ, 'runeStones', y.runeStones, 'furnace_runes');
      const isTr = prev.settings.language === 'tr';
      pushToast(
        cubeRes.leveledUp
          ? (isTr
              ? `Eritildi: +${y.gold}g · +${y.runeStones} Rün Taşı · Küp Sv.${cubeRes.cube.level}!`
              : `Smelted: +${y.gold}g · +${y.runeStones} Rune Stones · Cube Lv.${cubeRes.cube.level}!`)
          : (isTr
              ? `Eritildi: +${y.gold}g · +${y.runeStones} Rün Taşı · +${cubeXpGain} Küp DP`
              : `Smelted: +${y.gold}g · +${y.runeStones} Rune Stones · +${cubeXpGain} Cube XP`),
        cubeRes.leveledUp ? 'heal' : 'gold',
      );
      return {
        ...prev,
        economy: econ,
        inventory: {
          ...prev.inventory,
          items: prev.inventory.items.filter((i) => i.id !== itemId),
          cube: cubeRes.cube,
        },
        quests: {...prev.quests, stats: {...prev.quests.stats, itemsFurnaced: prev.quests.stats.itemsFurnaced + 1}},
      };
    });
  }, [pushToast, updateSave]);

  const combineItems = useCallback((
    rarity: Rarity,
    mode: SynthesisMode = 3,
  ): {ok: boolean; crafted?: EquipmentItem; jumpedTwoTiers?: boolean; cubeXpGain?: number} => {
    const nextRar = getNextRarity(rarity);
    if (!nextRar) return {ok: false};
    const seed = Date.now() ^ (saveRef?.current.inventory.items.length ?? 0) ^ mode;
    let precomputed: ReturnType<typeof executeSynthesisFromPreview> | null = null;
    let preBoostedXp = 0;

    if (saveRef) {
      const current = saveRef.current;
      const eq = getEquippedItemIds(current.heroes);
      const syn = executeSynthesisFromPreview(
        current.inventory.items,
        eq,
        rarity,
        mode,
        new SeededRng(seed),
      );
      if (!syn.ok || !syn.crafted) return {ok: false};
      precomputed = syn;
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(current).cubeXpPct;
      preBoostedXp = Math.max(1, Math.round(syn.cubeXpGain * cubeXpMult));
    }

    updateSave((prev) => {
      const syn =
        precomputed ??
        executeSynthesisFromPreview(
          prev.inventory.items,
          getEquippedItemIds(prev.heroes),
          rarity,
          mode,
          new SeededRng(seed),
        );
      if (!syn.ok || !syn.crafted) return prev;
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(prev).cubeXpPct;
      const boostedCubeXp = preBoostedXp || Math.max(1, Math.round(syn.cubeXpGain * cubeXpMult));
      const cubeRes = addCubeXp(prev.inventory.cube, boostedCubeXp, {synthesized: 1});
      const isTr = prev.settings.language === 'tr';
      const jumpTag = syn.jumpedTwoTiers
        ? (isTr ? ' (ÇİFT KADEME!)' : ' (DOUBLE TIER!)')
        : '';
      pushToast(
        isTr
          ? `Sentez tamamlandı: ${syn.crafted.name}${jumpTag} · +${boostedCubeXp} Küp DP`
          : `Synthesized: ${syn.crafted.name}${jumpTag} · +${boostedCubeXp} Cube XP`,
        cubeRes.leveledUp ? 'heal' : 'gold',
      );
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          items: syn.nextItems,
          cube: cubeRes.cube,
        },
        quests: {...prev.quests, stats: {...prev.quests.stats, itemsCombined: prev.quests.stats.itemsCombined + 1}},
      };
    });

    if (precomputed?.ok && precomputed.crafted) {
      return {
        ok: true,
        crafted: precomputed.crafted,
        jumpedTwoTiers: precomputed.jumpedTwoTiers,
        cubeXpGain: preBoostedXp,
      };
    }
    return {ok: false};
  }, [pushToast, saveRef, updateSave]);

  const combineThreeItems = useCallback((rarity: Rarity) => {
    combineItems(rarity, 3);
  }, [combineItems]);

  const craftCubeEquipment = useCallback((kind: 'any' | 'accessory') => {
    updateSave((prev) => {
      const cubeLevel = prev.inventory.cube?.level ?? 1;
      const isTr = prev.settings.language === 'tr';
      if (cubeLevel < SYNTHESIS_CUBE_CRAFT_LEVEL) {
        pushToast(
          isTr
            ? `Rastgele üretim Küp Sv.${SYNTHESIS_CUBE_CRAFT_LEVEL} ile açılır.`
            : `Random crafting unlocks at Cube Lv.${SYNTHESIS_CUBE_CRAFT_LEVEL}.`,
          'info',
        );
        return prev;
      }
      const cost = getCubeCraftCost(prev.dungeon.highestFloor);
      const spGold = spendCurrency(prev.economy, 'gold', cost.gold, 'cube_craft_gold');
      if (!spGold.ok) return prev;
      const spRune = spendCurrency(spGold.economy, 'runeStones', cost.runeStones, 'cube_craft_runes');
      if (!spRune.ok) return prev;

      const rng = new SeededRng(Date.now() ^ prev.dungeon.highestFloor ^ cubeLevel);
      const forcedSlot: EquipSlot | undefined =
        kind === 'accessory' ? rng.pick(['ring', 'necklace'] as EquipSlot[]) : undefined;
      const crafted = generateEquipment(rng, Math.max(1, prev.dungeon.highestFloor), undefined, forcedSlot);
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(prev).cubeXpPct;
      const cubeXpGain = Math.max(1, Math.round(18 * cubeXpMult));
      const cubeRes = addCubeXp(prev.inventory.cube, cubeXpGain);
      const lootRes = enqueuePendingLoot(
        {...prev.inventory, cube: cubeRes.cube},
        [crafted],
        'dungeon',
      );
      pushToast(
        isTr
          ? `Küp üretimi: ${crafted.name} ganimet kartına gönderildi.`
          : `Cube crafted: ${crafted.name} sent to loot deck.`,
        'gold',
      );
      return {
        ...prev,
        economy: spRune.economy,
        inventory: lootRes.inventory,
      };
    });
  }, [pushToast, updateSave]);

  const craftRune = useCallback((tier = 1) => {
    const cost = 6 * tier;
    updateSave((prev) => {
      const sp = spendCurrency(prev.economy, 'runeStones', cost, 'craft_rune');
      if (!sp.ok) return prev;
      const rune = generateRune(new SeededRng(Date.now() ^ prev.inventory.runes.length), tier);
      pushToast(`Crafted ${rune.name}`, 'heal');
      return {...prev, economy: sp.economy, inventory: {...prev.inventory, runes: [rune, ...prev.inventory.runes]}};
    });
  }, [pushToast, updateSave]);

  return {furnaceItem, combineItems, combineThreeItems, craftCubeEquipment, craftRune};
}
