import {useCallback} from 'react';
import type {RewardedPlacement} from '../ads/adService';
import {BALANCE, heroXpRequired, skillNodeUpgradeCost} from '../config/balance';
import {HERO_DEFINITIONS} from '../config/heroes';
import {PET_DEFINITIONS, petUpgradeCost} from '../config/pets';
import {SeededRng} from '../core/rng';
import type {GameSaveData, HeroId} from '../core/types';
import {addCurrency, spendCurrency} from '../economy/economy';
import {
  canLevelUpHero,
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
  setBoxResult: (result: {heroId: HeroId; isNew: boolean; shardsGained: number} | null) => void;
}) {
  const levelUpHero = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero) return prev;
      const check = canLevelUpHero(hero, prev.economy.currencies.gold);
      if (!check.ok) return prev;
      const res = spendCurrency(prev.economy, 'gold', check.goldCost, `hero_lvl_${heroId}`);
      if (!res.ok) return prev;
      return {
        ...prev,
        economy: res.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {
            ...hero,
            level: hero.level + 1,
            xp: Math.max(0, hero.xp - heroXpRequired(hero.level)),
          },
        },
      };
    });
    pushToast(`${HERO_DEFINITIONS[heroId].name} leveled up!`, 'heal');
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

  const buyHeroBox = useCallback(() => {
    updateSave((prev) => {
      const res = spendCurrency(prev.economy, 'gems', BALANCE.heroBoxGemCost, 'buy_hero_box');
      if (!res.ok) return prev;
      return {...prev, economy: res.economy, heroBoxes: prev.heroBoxes + 1};
    });
  }, [updateSave]);

  const openHeroBox = useCallback(() => {
    updateSave((prev) => {
      if (prev.heroBoxes <= 0) return prev;
      const rng = new SeededRng(Date.now() ^ prev.dungeon.totalVictories ^ prev.heroBoxes);
      const roll = rollHeroBox(rng);
      const target = prev.heroes[roll.heroId];
      const isNew = !target.unlocked;
      const nextHero = isNew
        ? {...target, unlocked: true}
        : {...target, shards: target.shards + BALANCE.heroBoxDuplicateShards};
      setBoxResult({
        heroId: roll.heroId,
        isNew,
        shardsGained: isNew ? 0 : BALANCE.heroBoxDuplicateShards,
      });
      return {
        ...prev,
        heroBoxes: prev.heroBoxes - 1,
        heroes: {...prev.heroes, [roll.heroId]: nextHero},
        economy: isNew ? prev.economy : addCurrency(prev.economy, 'heroShards', 5, 'box_dup_bonus'),
      };
    });
  }, [updateSave]);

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

  const upgradePet = useCallback((petId: string) => {
    updateSave((prev) => {
      const def = PET_DEFINITIONS.find((p) => p.id === petId);
      const st = prev.pets[petId];
      if (!def || !st?.unlocked) return prev;
      const cost = petUpgradeCost(def.baseCost, st.level);
      const sp = spendCurrency(prev.economy, 'gold', cost, `up_pet_${petId}`);
      if (!sp.ok) return prev;
      return {...prev, economy: sp.economy, pets: {...prev.pets, [petId]: {...st, level: st.level + 1}}};
    });
  }, [updateSave]);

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
