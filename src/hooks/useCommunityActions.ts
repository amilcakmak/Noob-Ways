import {useCallback} from 'react';
import {CLAN_SHOP_ITEMS} from '../config/clans';
import {QUEST_DEFINITIONS} from '../config/quests';
import type {GameSaveData} from '../core/types';
import {addCurrency, spendCurrency} from '../economy/economy';
import {getHeroPower} from '../heroes/heroSystem';
import {addClanXp, createCustomClan, joinSimulatedClan} from '../progression/clanSystem';
import {getQuestProgress} from '../progression/questSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useCommunityActions({
  updateSave,
  pushToast,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
}) {
  const joinClan = useCallback((clanId: string) => {
    updateSave((prev) => {
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      return {...prev, clan: joinSimulatedClan(clanId, prev.profile.username, power)};
    });
    pushToast('Joined clan!', 'heal');
  }, [pushToast, updateSave]);

  const createClan = useCallback((name: string, description: string) => {
    updateSave((prev) => {
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      return {...prev, clan: createCustomClan(name, description, prev.profile.username, power)};
    });
    pushToast('Clan created!', 'gold');
  }, [pushToast, updateSave]);

  const leaveClan = useCallback(() => {
    updateSave((prev) => ({...prev, clan: {...prev.clan, inClan: false, id: null}}));
  }, [updateSave]);

  const donateClan = useCallback(() => {
    updateSave((prev) => {
      if (!prev.clan.inClan) return prev;
      const sp = spendCurrency(prev.economy, 'gold', 250, 'clan_donate');
      if (!sp.ok) return prev;
      const nextClan = addClanXp({...prev.clan, donationsToday: prev.clan.donationsToday + 1}, 65);
      return {
        ...prev,
        economy: addCurrency(sp.economy, 'pvpTokens', 10, 'clan_donate_reward'),
        clan: nextClan,
      };
    });
    pushToast('Donated to clan (+10 PvP Tokens)', 'gold');
  }, [pushToast, updateSave]);

  const attackClanBoss = useCallback(() => {
    updateSave((prev) => {
      if (!prev.clan.inClan || prev.clan.bossAttemptsToday >= 3) return prev;
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      const dmg = Math.max(350, Math.round(power * 2.2));
      let bossHp = Math.max(0, prev.clan.bossHp - dmg);
      let bossLevel = prev.clan.bossLevel;
      let bossMaxHp = prev.clan.bossMaxHp;
      let econ = addCurrency(prev.economy, 'gold', 300 + bossLevel * 90, 'clan_boss_dmg');
      econ = addCurrency(econ, 'pvpTokens', 12, 'clan_boss_tokens');
      if (bossHp === 0) {
        bossLevel += 1;
        bossMaxHp = Math.round(4500 * bossLevel * 1.15);
        bossHp = bossMaxHp;
        econ = addCurrency(econ, 'gems', 45, 'clan_boss_kill');
        pushToast(`Clan Boss defeated! (+45 Gems)`, 'gold');
      } else {
        pushToast(`Dealt ${dmg} damage to Clan Boss`, 'info');
      }
      return {
        ...prev,
        economy: econ,
        clan: addClanXp({...prev.clan, bossHp, bossMaxHp, bossLevel, bossAttemptsToday: prev.clan.bossAttemptsToday + 1}, 90),
      };
    });
  }, [pushToast, updateSave]);

  const warStrikeClan = useCallback(() => {
    updateSave((prev) => {
      if (!prev.clan.inClan) return prev;
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      const gain = Math.max(25, Math.round(power / 30));
      let warScore = prev.clan.warScore + gain;
      let enemyWarScore = prev.clan.enemyWarScore + Math.round(gain * 0.45);
      let warWins = prev.clan.warWins;
      let econ = addCurrency(prev.economy, 'pvpTokens', 8, 'clan_war');
      if (warScore >= enemyWarScore + 120) {
        warWins += 1;
        warScore = 0;
        enemyWarScore = 150 + warWins * 30;
        econ = addCurrency(econ, 'gems', 50, 'clan_war_win');
        pushToast('Clan War round won! (+50 Gems)', 'gold');
      }
      return {...prev, economy: econ, clan: {...prev.clan, warScore, enemyWarScore, warWins}};
    });
  }, [pushToast, updateSave]);

  const buyClanShopItem = useCallback((itemId: string) => {
    const def = CLAN_SHOP_ITEMS.find((i) => i.id === itemId);
    if (!def) return;
    updateSave((prev) => {
      const bought = prev.clan.shopPurchases[itemId] ?? 0;
      if (bought >= def.dailyLimit) return prev;
      let econ = prev.economy;
      if (def.costGold > 0) {
        const sp = spendCurrency(econ, 'gold', def.costGold, `shop_${itemId}`);
        if (!sp.ok) return prev;
        econ = sp.economy;
      }
      if (def.costPvpTokens > 0) {
        const sp = spendCurrency(econ, 'pvpTokens', def.costPvpTokens, `shop_${itemId}`);
        if (!sp.ok) return prev;
        econ = sp.economy;
      }
      if (def.reward.gems) econ = addCurrency(econ, 'gems', def.reward.gems, `shop_${itemId}`);
      if (def.reward.runeStones) econ = addCurrency(econ, 'runeStones', def.reward.runeStones, `shop_${itemId}`);
      if (def.reward.heroShards) econ = addCurrency(econ, 'heroShards', def.reward.heroShards, `shop_${itemId}`);
      return {
        ...prev,
        economy: econ,
        heroBoxes: prev.heroBoxes + (def.reward.heroBoxes ?? 0),
        clan: {
          ...prev.clan,
          shopPurchases: {...prev.clan.shopPurchases, [itemId]: bought + 1},
        },
      };
    });
    pushToast('Purchased from Clan Shop!', 'gold');
  }, [pushToast, updateSave]);

  // Quests
  const claimQuest = useCallback((questId: string) => {
    const q = QUEST_DEFINITIONS.find((x) => x.id === questId);
    if (!q) return;
    updateSave((prev) => {
      if (prev.quests.claimedIds.includes(questId)) return prev;
      if (getQuestProgress(q, prev) < q.target) return prev;
      let econ = prev.economy;
      if (q.rewards.gold) econ = addCurrency(econ, 'gold', q.rewards.gold, `q_${questId}`);
      if (q.rewards.gems) econ = addCurrency(econ, 'gems', q.rewards.gems, `q_${questId}`);
      if (q.rewards.runeStones) econ = addCurrency(econ, 'runeStones', q.rewards.runeStones, `q_${questId}`);
      if (q.rewards.shards) econ = addCurrency(econ, 'heroShards', q.rewards.shards, `q_${questId}`);
      if (q.rewards.pvpTokens) econ = addCurrency(econ, 'pvpTokens', q.rewards.pvpTokens, `q_${questId}`);
      return {
        ...prev,
        economy: econ,
        heroBoxes: prev.heroBoxes + (q.rewards.heroBoxes ?? 0),
        quests: {...prev.quests, claimedIds: [...prev.quests.claimedIds, questId]},
      };
    });
    pushToast('Quest reward claimed!', 'gold');
  }, [pushToast, updateSave]);

  const claimAllQuests = useCallback(() => {
    let claimedCount = 0;
    updateSave((prev) => {
      const ready = QUEST_DEFINITIONS.filter(
        (q) => !prev.quests.claimedIds.includes(q.id) && getQuestProgress(q, prev) >= q.target,
      );
      if (ready.length === 0) return prev;
      let econ = prev.economy;
      let heroBoxes = prev.heroBoxes;
      const nextClaimed = [...prev.quests.claimedIds];
      for (const q of ready) {
        if (q.rewards.gold) econ = addCurrency(econ, 'gold', q.rewards.gold, `q_${q.id}`);
        if (q.rewards.gems) econ = addCurrency(econ, 'gems', q.rewards.gems, `q_${q.id}`);
        if (q.rewards.runeStones) econ = addCurrency(econ, 'runeStones', q.rewards.runeStones, `q_${q.id}`);
        if (q.rewards.shards) econ = addCurrency(econ, 'heroShards', q.rewards.shards, `q_${q.id}`);
        if (q.rewards.pvpTokens) econ = addCurrency(econ, 'pvpTokens', q.rewards.pvpTokens, `q_${q.id}`);
        heroBoxes += q.rewards.heroBoxes ?? 0;
        nextClaimed.push(q.id);
      }
      claimedCount = ready.length;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isTr
          ? `${ready.length} görev ödülü toplandı!`
          : `Claimed ${ready.length} quest rewards!`,
        'gold',
      );
      return {
        ...prev,
        economy: econ,
        heroBoxes,
        quests: {...prev.quests, claimedIds: nextClaimed},
      };
    });
    return claimedCount;
  }, [pushToast, updateSave]);

  return {
    joinClan,
    createClan,
    leaveClan,
    donateClan,
    attackClanBoss,
    warStrikeClan,
    buyClanShopItem,
    claimQuest,
    claimAllQuests,
  };
}
