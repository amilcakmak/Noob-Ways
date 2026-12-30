import {useCallback} from 'react';
import type {RewardedPlacement} from '../ads/adService';
import {BALANCE, floorBaseGold} from '../config/balance';
import type {CombatState, GameSaveData} from '../core/types';
import {addCurrency, spendCurrency} from '../economy/economy';
import {enqueuePendingLoot} from '../inventory/inventorySystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useRewardActions({
  updateSave,
  pushToast,
  triggerRewardedAd,
  combatRef,
  saveRef,
  butterflyCooldownUntilRef,
  setButterflyCooldownSec,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  triggerRewardedAd: (placement: RewardedPlacement, title: string, onComplete: () => void) => void;
  combatRef: {current: CombatState};
  saveRef: {current: GameSaveData};
  butterflyCooldownUntilRef: {current: number};
  setButterflyCooldownSec: (seconds: number) => void;
}) {
  const claimOfflineRewards = useCallback((doubled = false) => {
    updateSave((prev) => {
      const p = prev.offline.pending;
      if (!p || p.claimed) return prev;
      const mult = doubled ? 2 : 1;
      let econ = addCurrency(prev.economy, 'gold', p.gold * mult, 'offline_gold');
      econ = addCurrency(econ, 'runeStones', p.runeStones * mult, 'offline_runes');
      econ = addCurrency(econ, 'heroShards', p.heroShards * mult, 'offline_shards');
      const heroes = {...prev.heroes};
      const partyIds = prev.party.filter((hid) => heroes[hid]?.unlocked);
      const xpEach = Math.max(1, Math.round((p.xp * mult) / Math.max(1, partyIds.length)));
      for (const hid of partyIds) {
        heroes[hid] = {...heroes[hid], xp: heroes[hid].xp + xpEach};
      }
      const nextInv = p.items.length > 0
        ? enqueuePendingLoot(prev.inventory, p.items, 'offline').inventory
        : prev.inventory;
      return {
        ...prev,
        economy: econ,
        heroes,
        inventory: nextInv,
        offline: {...prev.offline, lastClaimedAt: Date.now(), pending: null},
      };
    });
    pushToast(doubled ? 'Claimed 2x offline rewards!' : 'Offline rewards claimed!', 'gold');
  }, [pushToast, updateSave]);

  const upgradeOfflineCap = useCallback((nextHours: 3 | 5 | 8) => {
    const cost = BALANCE.offlineUpgradeCosts[nextHours];
    updateSave((prev) => {
      if (prev.offline.maxHours >= nextHours) return prev;
      const sp = spendCurrency(prev.economy, 'gems', cost, `offline_cap_${nextHours}`);
      if (!sp.ok) return prev;
      pushToast(`Offline cap upgraded to ${nextHours} hours!`, 'heal');
      return {...prev, economy: sp.economy, offline: {...prev.offline, maxHours: nextHours}};
    });
  }, [pushToast, updateSave]);

  // Milestone rewarded ad every 10 floors
  const claimMilestoneReward = useCallback((floor: number) => {
    triggerRewardedAd('dungeon_milestone', `Floor ${floor} Milestone`, () => {
      updateSave((prev) => {
        if (prev.dungeon.milestoneClaimedFloors.includes(floor)) return prev;
        let econ = addCurrency(prev.economy, 'gems', 45 + Math.floor(floor * 0.6), `milestone_${floor}`);
        econ = addCurrency(econ, 'gold', 500 + floor * 120, `milestone_${floor}`);
        return {
          ...prev,
          economy: econ,
          heroBoxes: prev.heroBoxes + 1,
          dungeon: {
            ...prev.dungeon,
            milestoneClaimedFloors: [...prev.dungeon.milestoneClaimedFloors, floor],
          },
        };
      });
      pushToast(`Floor ${floor} milestone claimed (+1 Hero Box)!`, 'gold');
    });
  }, [pushToast, triggerRewardedAd, updateSave]);

  // Ad Butterfly bonus offers (floor-scaled, respects 90s cooldown)
  const claimButterflyOffer = useCallback((kind: 'gold' | 'gems' | 'runes') => {
    const nowMs = Date.now();
    if (butterflyCooldownUntilRef.current > nowMs) return;
    const floor = Math.max(1, combatRef.current.floor || saveRef.current.dungeon.currentFloor);
    const goldAmt = floorBaseGold(floor) * 14;
    const gemsAmt = 35 + Math.floor(floor * 0.4);
    const runesAmt = 6 + Math.floor(floor * 0.15);

    const meta =
      kind === 'gold'
        ? {title: `+${goldAmt} Gold`, currency: 'gold' as const, amount: goldAmt, toast: `Butterfly gift: +${goldAmt} Gold!`}
        : kind === 'gems'
          ? {title: `+${gemsAmt} Gems`, currency: 'gems' as const, amount: gemsAmt, toast: `Butterfly gift: +${gemsAmt} Gems!`}
          : {title: `+${runesAmt} Rune Stones`, currency: 'runeStones' as const, amount: runesAmt, toast: `Butterfly gift: +${runesAmt} Rune Stones!`};

    triggerRewardedAd('ad_butterfly', meta.title, () => {
      updateSave((prev) => ({
        ...prev,
        economy: addCurrency(prev.economy, meta.currency, meta.amount, `ad_butterfly_${kind}`),
      }));
      const nextUntil = Date.now() + BALANCE.interstitialMinIntervalMs;
      butterflyCooldownUntilRef.current = nextUntil;
      setButterflyCooldownSec(Math.ceil(BALANCE.interstitialMinIntervalMs / 1000));
      pushToast(meta.toast, 'gold');
    });
  }, [pushToast, triggerRewardedAd, updateSave]);


  return {claimOfflineRewards, upgradeOfflineCap, claimMilestoneReward, claimButterflyOffer};
}