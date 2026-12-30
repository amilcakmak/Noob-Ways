import {useCallback} from 'react';
import type {RuneTreeNodeDef} from '../config/runeTree';
import type {CombatState, GameSaveData} from '../core/types';
import {createCombatState} from '../combat/combatEngine';
import {addCurrency, spendCurrency} from '../economy/economy';
import {canUpgradeRuneTreeNode, getRuneTreeResetRefund} from '../progression/runeTreeSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useAccountFarmActions({
  updateSave,
  pushToast,
  combatRef,
  floorElapsedMsRef,
  setCombat,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  combatRef: {current: CombatState};
  floorElapsedMsRef: {current: number};
  setCombat: (combat: CombatState) => void;
}) {
  const upgradeAccountRuneNode = useCallback((nodeId: RuneTreeNodeDef['id']) => {
    updateSave((prev) => {
      const check = canUpgradeRuneTreeNode(prev.runeTree, prev.economy.currencies.runeStones, nodeId);
      if (!check.ok || !check.node) return prev;
      const sp = spendCurrency(prev.economy, 'runeStones', check.cost, `rune_tree_${nodeId}`);
      if (!sp.ok) return prev;
      const nextTree = {
        ...(prev.runeTree ?? {}),
        [nodeId]: check.currentLevel + 1,
      };
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isTr
          ? `Rün Ağacı yükseltildi (Sv.${check.currentLevel + 1}/${check.node.maxLevel})`
          : `Rune Tree upgraded (Lv.${check.currentLevel + 1}/${check.node.maxLevel})`,
        'heal',
      );
      return {
        ...prev,
        economy: sp.economy,
        runeTree: nextTree,
      };
    });
  }, [pushToast, updateSave]);

  const resetAccountRuneTree = useCallback(() => {
    updateSave((prev) => {
      const refund = getRuneTreeResetRefund(prev.runeTree);
      if (refund.ranks === 0) return prev;
      const econ = refund.refundStones > 0
        ? addCurrency(prev.economy, 'runeStones', refund.refundStones, 'rune_tree_reset_refund')
        : prev.economy;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isTr
          ? `Rün Ağacı sıfırlandı (+${refund.refundStones} Rün Taşı iade)`
          : `Rune Tree reset (+${refund.refundStones} Rune Stones refunded)`,
        'info',
      );
      return {
        ...prev,
        economy: econ,
        runeTree: {},
      };
    });
  }, [pushToast, updateSave]);

  const selectFarmFloor = useCallback((floor: number) => {
    updateSave((prev) => {
      const target = Math.max(1, Math.min(prev.dungeon.highestFloor, Math.floor(floor)));
      if (target === prev.dungeon.currentFloor) return prev;
      const nextSave: GameSaveData = {
        ...prev,
        dungeon: {...prev.dungeon, currentFloor: target, consecutiveDefeats: 0},
      };
      floorElapsedMsRef.current = 0;
      const nextCombat = createCombatState(nextSave, 'dungeon');
      combatRef.current = nextCombat;
      setCombat(nextCombat);
      const isTr = prev.settings.language === 'tr';
      pushToast(isTr ? `Kat ${target} seçildi.` : `Switched to Floor ${target}.`, 'info');
      return nextSave;
    });
  }, [pushToast, updateSave]);

  const clearFarmStats = useCallback(() => {
    updateSave((prev) => {
      const isTr = prev.settings.language === 'tr';
      pushToast(isTr ? 'Farm ölçümleri sıfırlandı.' : 'Farm planner timings cleared.', 'info');
      return {...prev, farmStats: {}};
    });
  }, [pushToast, updateSave]);


  return {upgradeAccountRuneNode, resetAccountRuneTree, selectFarmFloor, clearFarmStats};
}