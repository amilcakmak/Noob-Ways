import React from 'react';
import {Clock, Coins, Sparkles} from 'lucide-react';
import {BALANCE} from '../../config/balance';
import {formatCompact, formatDuration} from '../../core/utils';
import {getActivePetBonuses} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {getAccountRuneTreeBonuses} from '../../progression/runeTreeSystem';
import {Modal} from '../components/Modal';

export const OfflineRewardModal: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const pending = save.offline.pending;
  if (!pending || pending.claimed) return null;

  const pet = getActivePetBonuses(save);
  const runeTree = getAccountRuneTreeBonuses(save);
  const prestigeGold = Math.max(0, save.prestige.level) * BALANCE.prestigeGoldBonusPerLevel;
  const offlinePct = pet.offlinePct + runeTree.offlinePct;
  const goldBonusPct = Math.round((pet.goldPct + runeTree.goldPct + prestigeGold) * 100);
  const xpBonusPct = Math.round((pet.xpPct + runeTree.xpPct) * 100);
  const offlineMultPct = Math.round(offlinePct * 100);
  const effectiveGoldMult = ((1 + pet.goldPct + runeTree.goldPct + prestigeGold) * (1 + offlinePct));

  return (
    <Modal
      open={true}
      title={t(lang, 'offline_title')}
      onClose={() => engine.claimOfflineRewards(false)}
    >
      <div className="space-y-3 text-sm">
        <div className="flex items-center justify-between text-xs" style={{color: 'var(--nw-text-muted)'}}>
          <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {t(lang, 'offline_away')}</span>
          <span className="font-mono-num font-semibold" style={{color: 'var(--nw-text)'}}>{formatDuration(pending.elapsedSeconds)}</span>
        </div>
        <div className="flex items-center justify-between text-xs" style={{color: 'var(--nw-text-muted)'}}>
          <span>{t(lang, 'offline_effective')} ({save.offline.maxHours}h cap)</span>
          <span className="font-mono-num font-semibold" style={{color: 'var(--nw-text)'}}>{formatDuration(pending.effectiveSeconds)}</span>
        </div>
        <div className="flex items-center justify-between text-xs" style={{color: 'var(--nw-text-muted)'}}>
          <span>{t(lang, 'offline_basis')}</span>
          <span className="font-mono-num font-semibold" style={{color: 'var(--nw-accent)'}}>Floor {pending.floorBasis}</span>
        </div>

        <div className="nw-panel-elevated rounded-lg p-3 space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-yellow-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-mono-num font-bold text-sm leading-tight">+{formatCompact(pending.gold)}</div>
                <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'cur_gold')}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-mono-num font-bold text-sm leading-tight">+{formatCompact(pending.xp)}</div>
                <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'xp_label')}</div>
              </div>
            </div>
          </div>

          <div
            className="border-t pt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num"
            style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}
          >
            <span>{t(lang, 'offline_bonus_total')}: {effectiveGoldMult.toFixed(2)}×</span>
            {goldBonusPct > 0 && <span>· {t(lang, 'cur_gold')} +{goldBonusPct}%</span>}
            {xpBonusPct > 0 && <span>· {t(lang, 'xp_label')} +{xpBonusPct}%</span>}
            {offlineMultPct > 0 && <span>· {t(lang, 'offline_bonus_yield')} +{offlineMultPct}%</span>}
          </div>
        </div>

        <p className="text-[11px] leading-relaxed" style={{color: 'var(--nw-text-muted)'}}>
          {t(lang, 'offline_no_floor_advance')}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => engine.claimOfflineRewards(false)}
            className="nw-btn-secondary py-2.5 rounded-lg text-xs"
          >
            {t(lang, 'claim')}
          </button>
          <button
            onClick={() =>
              engine.triggerRewardedAd('double_offline', t(lang, 'double_reward'), () => {
                engine.claimOfflineRewards(true);
              })
            }
            className="nw-btn-primary py-2.5 rounded-lg text-xs"
          >
            {t(lang, 'double_reward')}
          </button>
        </div>

        {/* Cap upgrade options */}
        {save.offline.maxHours < 8 && (
          <div className="border-t pt-2.5 space-y-1.5">
            <div className="text-[11px] font-medium" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'offline_cap_upgrade')}
            </div>
            <div className="flex gap-2">
              {([3, 5, 8] as const).filter((h) => h > save.offline.maxHours).map((h) => (
                <button
                  key={h}
                  onClick={() => engine.upgradeOfflineCap(h)}
                  disabled={save.economy.currencies.gems < BALANCE.offlineUpgradeCosts[h]}
                  className="nw-btn-secondary flex-1 py-1.5 rounded-lg text-[11px] font-mono-num"
                >
                  {h}h · {BALANCE.offlineUpgradeCosts[h]}💎
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
