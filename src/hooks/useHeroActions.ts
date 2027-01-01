import {useCallback} from 'react';
import type {RewardedPlacement} from '../ads/adService';
import {BALANCE, skillNodeUpgradeCost} from '../config/balance';
import {HERO_DEFINITIONS} from '../config/heroes';
import {PET_DEFINITIONS} from '../config/pets';
import {
  computeBoxBuyBatch,
  computeBoxOpenCount,
  computeHeroLevelUpBatch,
  computePetUpgradeBatch,
  sanitizeBulkMultiplier,
} from '../core/bulk';
import {SeededRng} from '../core/rng';
import type {BulkMultiplier, GameSaveData, HeroId} from '../core/types';
import {addCurrency, spendCurrency} from '../economy/economy';
import {
  canUpgradeStar,
  getSkillResetRefund,
  isSkillNodeUnlocked,
  rollHeroBox,
} from '../heroes/heroSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useHeroActions({
  updateSave,
  pushToast,
  triggerRewardedAd,
  setBoxResult,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  triggerRewardedAd: (placement: RewardedPlacement, title: string, onComplete: () => void) => void;
  setBoxResult: (result: {
    heroId: HeroId;
    isNew: boolean;
    shardsGained: number;
    totalOpened?: number;
    newCount?: number;
    dupCount?: number;
    bonusShards?: number;
  } | null) => void;
}) {
  const levelUpHero = useCallback((heroId: HeroId, multiplier?: BulkMultiplier) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero) return prev;
      const mult = sanitizeBulkMultiplier(multiplier ?? prev.settings.bulkMultiplier);
      const batch = computeHeroLevelUpBatch(hero, prev.economy.currencies.gold, mult);
      if (batch.count <= 0) return prev;
      const res = spendCurrency(prev.economy, 'gold', batch.totalGold, `hero_lvl_${heroId}_x${batch.count}`);
      if (!res.ok) return prev;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        batch.count > 1
          ? isTr
            ? `${HERO_DEFINITIONS[heroId].name} +${batch.count} seviye atladı! (Lv.${batch.nextLevel})`
            : `${HERO_DEFINITIONS[heroId].name} leveled up +${batch.count}! (Lv.${batch.nextLevel})`
          : isTr
            ? `${HERO_DEFINITIONS[heroId].name} seviye atladı! (Lv.${batch.nextLevel})`
            : `${HERO_DEFINITIONS[heroId].name} leveled up!`,
        'heal',
      );
      return {
        ...prev,
        economy: res.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {
            ...hero,
            level: batch.nextLevel,
            xp: batch.nextXp,
          },
        },
      };
    });
  }, [pushToast, updateSave]);

  const unlockHeroWithShards = useCallback((heroId: HeroId) => {
    const def = HERO_DEFINITIONS[heroId];
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero || hero.unlocked) return prev;
      const totalAvailable = hero.shards + prev.economy.currencies.heroShards;
      if (totalAvailable < def.unlockShards) return prev;
      const useHeroShards = Math.min(hero.shards, def.unlockShards);
      const useGlobal = def.unlockShards - useHeroShards;
      const spend = spendCurrency(prev.economy, 'heroShards', useGlobal, `unlock_${heroId}`);
      if (!spend.ok) return prev;
      return {
        ...prev,
        economy: spend.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {...hero, unlocked: true, shards: hero.shards - useHeroShards},
        },
      };
    });
    pushToast(`${def.name} unlocked!`, 'gold');
  }, [pushToast, updateSave]);

  const upgradeHeroStar = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero) return prev;
      const check = canUpgradeStar(hero, prev.economy.currencies.gold);
      if (!check.ok) return prev;
      const spend = spendCurrency(prev.economy, 'gold', check.goldCost, `star_${heroId}`);
      if (!spend.ok) return prev;
      return {
        ...prev,
        economy: spend.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {
            ...hero,
            stars: hero.stars + 1,
            shards: hero.shards - check.shardsCost,
          },
        },
      };
    });
    pushToast(`${HERO_DEFINITIONS[heroId].name} ascended!`, 'gold');
  }, [pushToast, updateSave]);

  const buyHeroBox = useCallback((multiplier?: BulkMultiplier) => {
    updateSave((prev) => {
      const mult = sanitizeBulkMultiplier(multiplier ?? prev.settings.bulkMultiplier);
      const batch = computeBoxBuyBatch(prev.economy.currencies.gems, mult);
      if (batch.count <= 0) return prev;
      const res = spendCurrency(prev.economy, 'gems', batch.totalGems, `buy_hero_box_x${batch.count}`);
      if (!res.ok) return prev;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isTr
          ? `${batch.count} kahraman sandığı satın alındı!`
          : `Purchased ${batch.count} hero ${batch.count === 1 ? 'box' : 'boxes'}!`,
        'gold',
      );
      return {...prev, economy: res.economy, heroBoxes: prev.heroBoxes + batch.count};
    });
  }, [pushToast, updateSave]);

  const openHeroBox = useCallback((countOrMultiplier?: BulkMultiplier | number, exact = false) => {
    updateSave((prev) => {
      if (prev.heroBoxes <= 0) return prev;
      let count = 0;
      if (exact && typeof countOrMultiplier === 'number') {
        const targetCount = Math.max(1, Math.floor(countOrMultiplier));
        if (prev.heroBoxes < targetCount) return prev;
        count = targetCount;
      } else {
        const mult = sanitizeBulkMultiplier(countOrMultiplier ?? prev.settings.bulkMultiplier);
        count = computeBoxOpenCount(prev.heroBoxes, mult);
      }
      if (count <= 0) return prev;

      const heroes = {...prev.heroes};
      let newCount = 0;
      let dupCount = 0;
      let bonusShards = 0;
      let lastHeroId: HeroId = 'demirkan';
      let lastIsNew = false;
      let lastShardsGained = 0;
      const baseSeed = Date.now() ^ prev.dungeon.totalVictories ^ prev.heroBoxes;

      for (let i = 0; i < count; i++) {
        const rng = new SeededRng((baseSeed ^ Math.imul(i + 1, 2654435761)) >>> 0);
        const roll = rollHeroBox(rng);
        const target = heroes[roll.heroId];
        const isNew = !target.unlocked;
        if (isNew) {
          heroes[roll.heroId] = {...target, unlocked: true};
          newCount += 1;
          lastShardsGained = 0;
        } else {
          heroes[roll.heroId] = {...target, shards: target.shards + BALANCE.heroBoxDuplicateShards};
          dupCount += 1;
          bonusShards += 5;
          lastShardsGained = BALANCE.heroBoxDuplicateShards;
        }
        lastHeroId = roll.heroId;
        lastIsNew = isNew;
      }

      setBoxResult({
        heroId: lastHeroId,
        isNew: lastIsNew,
        shardsGained: lastShardsGained,
        totalOpened: count,
        newCount,
        dupCount,
        bonusShards,
      });

      if (count > 1) {
        const isTr = prev.settings.language === 'tr';
        pushToast(
          isTr
            ? `${count} sandık açıldı: ${newCount} yeni, ${dupCount} kopya (+${bonusShards} parça)`
            : `Opened ${count} boxes: ${newCount} new, ${dupCount} dup (+${bonusShards} shards)`,
          newCount > 0 ? 'gold' : 'info',
        );
      }

      return {
        ...prev,
        heroBoxes: prev.heroBoxes - count,
        heroes,
        economy: bonusShards > 0
          ? addCurrency(prev.economy, 'heroShards', bonusShards, `box_dup_bonus_x${dupCount}`)
          : prev.economy,
      };
    });
  }, [pushToast, setBoxResult, updateSave]);

  const upgradeSkillNode = useCallback((heroId: HeroId, nodeId: string) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      const def = HERO_DEFINITIONS[heroId];
      const node = def.skillTree.find((n) => n.id === nodeId);
      if (!hero || !node || !isSkillNodeUnlocked(hero, node)) return prev;
      const curLvl = hero.skillLevels[nodeId] ?? 0;
      if (curLvl >= node.maxLevel) return prev;
      const cost = skillNodeUpgradeCost(node.baseCost, node.costScale, curLvl);
      const spend = spendCurrency(prev.economy, 'gold', cost, `skill_${nodeId}`);
      if (!spend.ok) return prev;
      const dailyCounters = {...prev.quests.dailyCounters};
      dailyCounters.skills_upgraded = (dailyCounters.skills_upgraded ?? 0) + 1;
      return {
        ...prev,
        economy: spend.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {...hero, skillLevels: {...hero.skillLevels, [nodeId]: curLvl + 1}},
        },
        quests: {
          ...prev.quests,
          dailyCounters,
          stats: {...prev.quests.stats, skillsUpgraded: prev.quests.stats.skillsUpgraded + 1},
        },
      };
    });
  }, [updateSave]);

  const autoAllocateSkillTree = useCallback((heroId: HeroId, method: 'gems' | 'ad') => {
    const runAllocate = () => {
      updateSave((prev) => {
        const hero = prev.heroes[heroId];
        const def = HERO_DEFINITIONS[heroId];
        if (!hero) return prev;
        let econ = prev.economy;
        if (method === 'gems') {
          const sp = spendCurrency(econ, 'gems', BALANCE.autoSkillGemCost, 'auto_skill');
          if (!sp.ok) return prev;
          econ = sp.economy;
        }
        const skillLevels = {...hero.skillLevels};
        let spentCount = 0;
        for (let pass = 0; pass < 12; pass++) {
          let progressed = false;
          for (const node of def.skillTree) {
            const tempHero = {...hero, skillLevels};
            if (!isSkillNodeUnlocked(tempHero, node)) continue;
            const lvl = skillLevels[node.id] ?? 0;
            if (lvl >= node.maxLevel) continue;
            const cost = skillNodeUpgradeCost(node.baseCost, node.costScale, lvl);
            const sp = spendCurrency(econ, 'gold', cost, `auto_sk_${node.id}`);
            if (sp.ok) {
              econ = sp.economy;
              skillLevels[node.id] = lvl + 1;
              spentCount += 1;
              progressed = true;
            }
          }
          if (!progressed) break;
        }
        if (spentCount > 0) pushToast(`Auto-allocated ${spentCount} skill points!`, 'heal');
        return {
          ...prev,
          economy: econ,
          heroes: {...prev.heroes, [heroId]: {...hero, skillLevels}},
          quests: {
            ...prev.quests,
            stats: {...prev.quests.stats, skillsUpgraded: prev.quests.stats.skillsUpgraded + spentCount},
          },
        };
      });
    };
    if (method === 'ad') {
      triggerRewardedAd('skill_auto', 'Auto-Allocate Skills', runAllocate);
    } else {
      runAllocate();
    }
  }, [pushToast, triggerRewardedAd, updateSave]);

  const resetSkillTree = useCallback((heroId: HeroId, method: 'gold' | 'gems' | 'ad') => {
    const runReset = () => {
      updateSave((prev) => {
        const hero = prev.heroes[heroId];
        if (!hero) return prev;
        const {points, goldSpent} = getSkillResetRefund(hero);
        if (points === 0) return prev;
        let econ = prev.economy;
        if (method === 'gold') {
          const sp = spendCurrency(econ, 'gold', points * BALANCE.skillResetGoldPerPoint, 'reset_sk_gold');
          if (!sp.ok) return prev;
          econ = sp.economy;
        } else if (method === 'gems') {
          const sp = spendCurrency(econ, 'gems', BALANCE.skillResetGemCost, 'reset_sk_gems');
          if (!sp.ok) return prev;
          econ = sp.economy;
        }
        econ = addCurrency(econ, 'gold', Math.floor(goldSpent * 0.85), 'skill_refund');
        pushToast(`Skill tree reset (+${Math.floor(goldSpent * 0.85)}g refunded)`, 'info');
        return {
          ...prev,
          economy: econ,
          heroes: {...prev.heroes, [heroId]: {...hero, skillLevels: {}}},
        };
      });
    };
    if (method === 'ad') {
      triggerRewardedAd('skill_reset', 'Reset Skill Tree', runReset);
    } else {
      runReset();
    }
  }, [pushToast, triggerRewardedAd, updateSave]);

  // Pets
  const selectOrUnlockPet = useCallback((petId: string) => {
    updateSave((prev) => {
      const def = PET_DEFINITIONS.find((p) => p.id === petId);
      const st = prev.pets[petId];
      if (!def || !st) return prev;
      if (st.unlocked) return {...prev, activePetId: petId};
      const sp = spendCurrency(prev.economy, 'gems', def.unlockCostGems, `unlock_pet_${petId}`);
      if (!sp.ok) return prev;
      pushToast(`Unlocked pet!`, 'gold');
      return {
        ...prev,
        economy: sp.economy,
        pets: {...prev.pets, [petId]: {...st, unlocked: true}},
        activePetId: petId,
      };
    });
  }, [pushToast, updateSave]);

  const upgradePet = useCallback((petId: string, multiplier?: BulkMultiplier) => {
    updateSave((prev) => {
      const def = PET_DEFINITIONS.find((p) => p.id === petId);
      const st = prev.pets[petId];
      if (!def || !st?.unlocked) return prev;
      const mult = sanitizeBulkMultiplier(multiplier ?? prev.settings.bulkMultiplier);
      const batch = computePetUpgradeBatch(def.baseCost, st.level, prev.economy.currencies.gold, mult);
      if (batch.count <= 0) return prev;
      const sp = spendCurrency(prev.economy, 'gold', batch.totalGold, `up_pet_${petId}_x${batch.count}`);
      if (!sp.ok) return prev;
      if (batch.count > 1) {
        const isTr = prev.settings.language === 'tr';
        pushToast(
          isTr
            ? `Pet +${batch.count} seviye yükseltildi! (Lv.${batch.nextLevel})`
            : `Pet upgraded +${batch.count}! (Lv.${batch.nextLevel})`,
          'heal',
        );
      }
      return {...prev, economy: sp.economy, pets: {...prev.pets, [petId]: {...st, level: batch.nextLevel}}};
    });
  }, [pushToast, updateSave]);

  return {
    levelUpHero,
    unlockHeroWithShards,
    upgradeHeroStar,
    buyHeroBox,
    openHeroBox,
    upgradeSkillNode,
    autoAllocateSkillTree,
    resetSkillTree,
    selectOrUnlockPet,
    upgradePet,
  };
}
