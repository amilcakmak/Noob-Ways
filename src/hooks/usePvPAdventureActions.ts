import {useCallback, useEffect} from 'react';
import {canShowInterstitial, type RewardedPlacement} from '../ads/adService';
import {BALANCE} from '../config/balance';
import type {GameSaveData, PvPAdventureState, PvPChestOpenState} from '../core/types';
import {claimPvPMilestoneChestOnce, generatePvPChestRewards} from '../progression/pvpRewardService';
import {createPvPAdventure} from '../progression/pvpAdventure';
import {
  getPvPChestStatus,
  isPvPChestCooldownActive,
  reducePvPChestCooldownByAd,
  syncPvPChestCooldown,
} from '../progression/pvpSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';
type StateSetter<T> = (value: T | ((prev: T) => T)) => void;

export function usePvPAdventureActions({
  saveRef,
  pvpAdventureRef,
  pvpChestModalRef,
  autoFlipTimersRef,
  chestAutoFlipTimersRef,
  setPvpAdventure,
  setPvpChestModal,
  setInterstitialBanner,
  updateSave,
  pushToast,
  triggerRewardedAd,
}: {
  saveRef: {current: GameSaveData};
  pvpAdventureRef: {current: PvPAdventureState | null};
  pvpChestModalRef: {current: PvPChestOpenState | null};
  autoFlipTimersRef: {current: number[]};
  chestAutoFlipTimersRef: {current: number[]};
  setPvpAdventure: StateSetter<PvPAdventureState | null>;
  setPvpChestModal: StateSetter<PvPChestOpenState | null>;
  setInterstitialBanner: (banner: string | null) => void;
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  triggerRewardedAd: (placement: RewardedPlacement, title: string, onComplete: () => void) => void;
}) {
  const clearAutoFlipTimers = useCallback(() => {
    for (const id of autoFlipTimersRef.current) window.clearTimeout(id);
    autoFlipTimersRef.current = [];
  }, []);

  const revealAllCardsSequentially = useCallback(() => {
    clearAutoFlipTimers();
    const adv = pvpAdventureRef.current;
    if (!adv) return;
    const unrevealedIndices = adv.cards
      .map((card, idx) => (card.revealed ? -1 : idx))
      .filter((idx) => idx >= 0);

    unrevealedIndices.forEach((cardIdx, step) => {
      const tid = window.setTimeout(() => {
        setPvpAdventure((cur) => {
          if (!cur) return cur;
          const nextCards = cur.cards.map((c, i) => (i === cardIdx ? {...c, revealed: true} : c));
          const updated = {...cur, cards: nextCards};
          pvpAdventureRef.current = updated;
          return updated;
        });
      }, step * 380 + 120);
      autoFlipTimersRef.current.push(tid);
    });
  }, [clearAutoFlipTimers]);

  // Launch isolated 5-stage PvP special world adventure.
  // Cooldown starts strictly after all 5 bottom-bar chests are opened (not after 5 matches).
  const startPvPAdventure = useCallback((section: number, encounter: number) => {
    if (pvpAdventureRef.current || pvpChestModalRef.current) return;
    const now = Date.now();
    const prev = saveRef.current;
    const synced = syncPvPChestCooldown(prev.pvp, now);
    if (isPvPChestCooldownActive(synced, now)) {
      pushToast(
        prev.settings.language === 'tr'
          ? '5 sandık açıldığı için PvP bekleme süresinde.'
          : 'PvP is on cooldown after opening all 5 chests.',
        'danger',
      );
      return;
    }

    if (synced !== prev.pvp) {
      updateSave((cur) => ({...cur, pvp: syncPvPChestCooldown(cur.pvp, now)}));
    }

    clearAutoFlipTimers();
    const adv = createPvPAdventure(saveRef.current, section, encounter);
    pvpAdventureRef.current = adv;
    setPvpAdventure(adv);
  }, [clearAutoFlipTimers, pushToast, updateSave]);

  const onPvPChestCardsReady = useCallback(() => {
    setPvpAdventure((cur) => {
      if (!cur || cur.phase !== 'victory_chest') return cur;
      const updated: PvPAdventureState = {...cur, phase: 'reward_cards'};
      pvpAdventureRef.current = updated;
      if (saveRef.current.pvp.autoOpenRewardCards) {
        window.setTimeout(() => revealAllCardsSequentially(), 520);
      }
      return updated;
    });
  }, [revealAllCardsSequentially]);

  const flipPvPRewardCard = useCallback((cardIndex: number) => {
    setPvpAdventure((cur) => {
      if (!cur || cur.phase !== 'reward_cards') return cur;
      if (!cur.cards[cardIndex] || cur.cards[cardIndex].revealed) return cur;
      const nextCards = cur.cards.map((c, i) => (i === cardIndex ? {...c, revealed: true} : c));
      const updated = {...cur, cards: nextCards};
      pvpAdventureRef.current = updated;
      return updated;
    });
  }, []);

  const autoOpenPvPRewards = useCallback(() => {
    updateSave((cur) => ({
      ...cur,
      pvp: {
        ...cur.pvp,
        autoOpenRewardCards: true,
      },
    }));
    revealAllCardsSequentially();
  }, [revealAllCardsSequentially, updateSave]);

  const togglePvPAutoOpen = useCallback(() => {
    updateSave((cur) => ({
      ...cur,
      pvp: {
        ...cur.pvp,
        autoOpenRewardCards: !cur.pvp.autoOpenRewardCards,
      },
    }));
  }, [updateSave]);

  const abandonPvPAdventure = useCallback(() => {
    clearAutoFlipTimers();
    const adv = pvpAdventureRef.current;
    if (adv && !adv.rewardsCommitted && adv.phase !== 'defeat') {
      updateSave((cur) => ({
        ...cur,
        pvp: {
          ...cur.pvp,
          totalLosses: cur.pvp.totalLosses + 1,
          battlesSinceAd: cur.pvp.battlesSinceAd + 1,
        },
      }));
    }
    pvpAdventureRef.current = null;
    setPvpAdventure(null);
  }, [clearAutoFlipTimers, updateSave]);

  const finishPvPAdventure = useCallback(() => {
    clearAutoFlipTimers();
    const adv = pvpAdventureRef.current;
    if (adv?.rewardsCommitted) {
      updateSave((cur) => {
        if (canShowInterstitial(cur.ads, 'pvp', cur.pvp.battlesSinceAd)) {
          window.setTimeout(() => {
            setInterstitialBanner('Arena interstitial slot ready (every 3 battles, 90s min cooldown)');
            window.setTimeout(() => setInterstitialBanner(null), 2400);
          }, 0);
          return {...cur, pvp: {...cur.pvp, battlesSinceAd: 0}};
        }
        return cur;
      });
    }
    pvpAdventureRef.current = null;
    setPvpAdventure(null);
  }, [clearAutoFlipTimers, updateSave]);

  const clearChestAutoFlipTimers = useCallback(() => {
    for (const id of chestAutoFlipTimersRef.current) window.clearTimeout(id);
    chestAutoFlipTimersRef.current = [];
  }, []);

  const revealAllChestModalCardsSequentially = useCallback(() => {
    clearChestAutoFlipTimers();
    const curModal = pvpChestModalRef.current;
    if (!curModal || curModal.phase !== 'cards') return;
    const pendingIndices = curModal.cards
      .map((c, idx) => (c.revealed ? -1 : idx))
      .filter((idx) => idx >= 0);
    pendingIndices.forEach((cardIdx, step) => {
      const tid = window.setTimeout(() => {
        setPvpChestModal((m) => {
          if (!m || m.phase !== 'cards') return m;
          const nextCards = m.cards.map((c, i) => (i === cardIdx ? {...c, revealed: true} : c));
          const updated = {...m, cards: nextCards};
          pvpChestModalRef.current = updated;
          return updated;
        });
      }, step * 380 + 120);
      chestAutoFlipTimersRef.current.push(tid);
    });
  }, [clearChestAutoFlipTimers]);

  const openPvPMilestoneChest = useCallback((slotIndex: number) => {
    if (pvpChestModalRef.current || pvpAdventureRef.current) return;
    const now = Date.now();
    const curSave = saveRef.current;
    const status = getPvPChestStatus(curSave.pvp, now);
    if (status.cooldownActive || slotIndex < status.opened || slotIndex >= status.earned) {
      return;
    }

    clearChestAutoFlipTimers();
    const section = Math.max(1, Math.min(BALANCE.pvpSections, curSave.pvp.completedSections.length || curSave.pvp.currentSection));
    const seed = (now ^ ((slotIndex + 1) * 7919) ^ (section * 104729)) >>> 0;
    const runId = `pvp_chest_${now}_${slotIndex}_${section}`;
    const cards = generatePvPChestRewards(section, 3, seed, curSave);

    const modal: PvPChestOpenState = {
      runId,
      slotIndex: status.opened,
      section,
      phase: 'opening',
      cards,
      committed: false,
      autoSoldGold: 0,
    };
    pvpChestModalRef.current = modal;
    setPvpChestModal(modal);
  }, [clearChestAutoFlipTimers]);

  const onPvPChestModalCardsReady = useCallback(() => {
    const modal = pvpChestModalRef.current;
    if (!modal || modal.phase !== 'opening') return;

    let autoSoldGold = 0;
    if (!modal.committed) {
      const claimRes = claimPvPMilestoneChestOnce(
        saveRef.current,
        modal.runId,
        modal.cards,
        Date.now(),
        {routeToLootDeck: true},
      );
      autoSoldGold = claimRes.autoSoldGold;
      if (!claimRes.alreadyClaimed) {
        updateSave(() => claimRes.save);
      }
    }

    const updated: PvPChestOpenState = {
      ...modal,
      phase: 'cards',
      committed: true,
      autoSoldGold,
    };
    pvpChestModalRef.current = updated;
    setPvpChestModal(updated);

    if (saveRef.current.pvp.autoOpenRewardCards) {
      window.setTimeout(() => revealAllChestModalCardsSequentially(), 520);
    }
  }, [revealAllChestModalCardsSequentially, updateSave]);

  const flipPvPChestModalCard = useCallback((cardIndex: number) => {
    setPvpChestModal((cur) => {
      if (!cur || cur.phase !== 'cards') return cur;
      if (!cur.cards[cardIndex] || cur.cards[cardIndex].revealed) return cur;
      const nextCards = cur.cards.map((c, i) => (i === cardIndex ? {...c, revealed: true} : c));
      const updated = {...cur, cards: nextCards};
      pvpChestModalRef.current = updated;
      return updated;
    });
  }, []);

  const autoOpenPvPChestModal = useCallback(() => {
    updateSave((cur) => ({
      ...cur,
      pvp: {
        ...cur.pvp,
        autoOpenRewardCards: true,
      },
    }));
    revealAllChestModalCardsSequentially();
  }, [revealAllChestModalCardsSequentially, updateSave]);

  const finishPvPChestModal = useCallback(() => {
    clearChestAutoFlipTimers();
    pvpChestModalRef.current = null;
    setPvpChestModal(null);
  }, [clearChestAutoFlipTimers]);

  const watchPvPCooldownAd = useCallback(() => {
    const now = Date.now();
    const prev = saveRef.current;
    const status = getPvPChestStatus(prev.pvp, now);
    if (!status.cooldownActive || status.adReductionsRemaining <= 0) return;
    const isTr = prev.settings.language === 'tr';
    triggerRewardedAd(
      'pvp_chest_cooldown',
      isTr ? 'PvP Süresini 58 Dk Azalt' : 'Reduce PvP Cooldown (-58m)',
      () => {
        const res = reducePvPChestCooldownByAd(saveRef.current.pvp, Date.now());
        if (!res.ok) return;
        updateSave((cur) => ({
          ...cur,
          pvp: res.pvp,
        }));
        pushToast(
          res.finished
            ? (isTr ? 'PvP bekleme süresi bitti!' : 'PvP cooldown complete!')
            : (isTr ? 'Bekleme süresi 58 dakika azaltıldı!' : 'Cooldown reduced by 58 minutes!'),
          'heal',
        );
      },
    );
  }, [pushToast, triggerRewardedAd, updateSave]);

  useEffect(() => () => {
    clearAutoFlipTimers();
    clearChestAutoFlipTimers();
  }, [clearAutoFlipTimers, clearChestAutoFlipTimers]);


  return {
    startPvPAdventure,
    onPvPChestCardsReady,
    flipPvPRewardCard,
    autoOpenPvPRewards,
    togglePvPAutoOpen,
    abandonPvPAdventure,
    finishPvPAdventure,
    openPvPMilestoneChest,
    onPvPChestModalCardsReady,
    flipPvPChestModalCard,
    autoOpenPvPChestModal,
    finishPvPChestModal,
    watchPvPCooldownAd,
  };
}