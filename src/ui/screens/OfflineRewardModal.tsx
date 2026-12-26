import React from 'react';
import {Clock, Coins, Sparkles} from 'lucide-react';
import {BALANCE} from '../../config/balance';
import {formatCompact, formatDuration} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {Modal} from '../components/Modal';

export const OfflineRewardModal: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const pending = save.offline.pending;
  if (!pending || pending.claimed) return null;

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

        <div className="nw-panel-elevated rounded-lg p-3 grid grid-cols-2 gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-yellow-400" />
            <span className="font-mono-num font-semibold">+{formatCompact(pending.gold)} {t(lang, 'cur_gold')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
            <span className="font-mono-num font-semibold">+{formatCompact(pending.xp)} {t(lang, 'xp_label')}</span>
          </div>
          <div>+{pending.runeStones} {t(lang, 'cur_runeStones')}</div>
          <div>+{pending.heroShards} {t(lang, 'cur_heroShards')}</div>
          <div className="col-span-2" style={{color: 'var(--nw-text-muted)'}}>
            Items dropped: {pending.items.length}
          </div>
        </div>

        <p className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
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
