import {useCallback} from 'react';
import {canShowInterstitial} from '../ads/adService';
import {getPvPEncounterMeta} from '../config/pvp';
import type {GameSaveData} from '../core/types';
import {createCombatState, runCombatToCompletion} from '../combat/combatEngine';
import {addCurrency} from '../economy/economy';
import {advancePvPOnVictory, regeneratePvPAttempts} from '../progression/pvpSystem';
import {performPrestige} from '../progression/prestigeSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';
type PvPBattleSummary = {
  section: number;
  encounter: number;
  won: boolean;
  tokens: number;
  gold: number;
  gems: number;
  turns: number;
};
type StateSetter<T> = (value: T | ((prev: T) => T)) => void;

export function usePvPBattleActions({
  saveRef,
  updateSave,
  pushToast,
  setInterstitialBanner,
  setPvpSummary,
}: {
  saveRef: {current: GameSaveData};
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  setInterstitialBanner: (banner: string | null) => void;
  setPvpSummary: StateSetter<PvPBattleSummary | null>;
}) {
  // Legacy instant PvP challenge retained for compatibility / tests
  const challengePvP = useCallback((section: number, encounter: number) => {
    const prev = saveRef.current;
    const regen = regeneratePvPAttempts(prev.pvp);
    if (regen.attempts <= 0) {
      pushToast('No PvP attempts left.', 'danger');
      return;
    }
    const sim = runCombatToCompletion(createCombatState(prev, 'pvp', {pvpSection: section, pvpEncounter: encounter}));
    const won = sim.phase === 'victory';
    const meta = getPvPEncounterMeta(section, encounter);

    updateSave((cur) => {
      const basePvp = {...regeneratePvPAttempts(cur.pvp), attempts: Math.max(0, regeneratePvPAttempts(cur.pvp).attempts - 1)};
      let econ = cur.economy;
      let nextPvp = basePvp;
      const dailyCounters = {...cur.quests.dailyCounters};
      if (won) {
        nextPvp = advancePvPOnVictory(basePvp, section, encounter);
        econ = addCurrency(econ, 'pvpTokens', meta.rewardTokens, `pvp_${section}_${encounter}`);
        econ = addCurrency(econ, 'gold', meta.rewardGold, `pvp_${section}_${encounter}`);
        econ = addCurrency(econ, 'gems', meta.rewardGems, `pvp_${section}_${encounter}`);
        dailyCounters.pvp_wins = (dailyCounters.pvp_wins ?? 0) + 1;
      } else {
        nextPvp = {...basePvp, totalLosses: basePvp.totalLosses + 1, battlesSinceAd: basePvp.battlesSinceAd + 1};
      }

      if (canShowInterstitial(cur.ads, 'pvp', nextPvp.battlesSinceAd)) {
        nextPvp.battlesSinceAd = 0;
        window.setTimeout(() => {
          setInterstitialBanner('Arena interstitial slot ready (every 3 battles, 90s min cooldown)');
          window.setTimeout(() => setInterstitialBanner(null), 2400);
        }, 0);
      }

      return {...cur, economy: econ, pvp: nextPvp, quests: {...cur.quests, dailyCounters}};
    });

    setPvpSummary({
      section,
      encounter,
      won,
      tokens: won ? meta.rewardTokens : 0,
      gold: won ? meta.rewardGold : 0,
      gems: won ? meta.rewardGems : 0,
      turns: sim.turn,
    });
  }, [pushToast, updateSave]);

  // Prestige
  const executePrestige = useCallback(() => {
    const res = performPrestige(saveRef.current);
    if (!res.ok) {
      pushToast('Complete all 20 PvP sections first.', 'danger');
      return false;
    }
    updateSave(() => res.save);
    pushToast(`Prestige ${res.save.prestige.level} unlocked! (+10% Atk & Gold)`, 'gold');
    return true;
  }, [pushToast, updateSave]);


  return {challengePvP, executePrestige};
}