import React, {useEffect, useRef, useState} from 'react';
import {
  Check,
  Clock,
  Crown,
  Gift,
  Lock,
  Play,
  Shield,
  Swords,
  Trophy,
} from 'lucide-react';
import {BALANCE, prestigeBonusPercent} from '../../config/balance';
import {getPvPEncounterMeta, getPvPSectionName} from '../../config/pvp';
import {formatCompact, formatCountdown} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {canPrestigeFromPvP, getPvPChestStatus} from '../../progression/pvpSystem';
import {estimatePvPDisplayPower} from '../../progression/pvpDifficulty';
import {BannerAdSlot} from '../components/BannerAdSlot';
import {Modal} from '../components/Modal';

const CHEST_SLOTS = [0, 1, 2, 3, 4];

export const PvPScreen: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [now, setNow] = useState(Date.now());
  const [confirmPrestige, setConfirmPrestige] = useState(false);
  const currentCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Scroll the active section into view smoothly when entering PvP
  useEffect(() => {
    currentCardRef.current?.scrollIntoView({block: 'center', behavior: 'smooth'});
  }, [save.pvp.currentSection]);

  const chestStatus = getPvPChestStatus(save.pvp, now);
  const prestigeReady = canPrestigeFromPvP(save.pvp);
  const currentBonus = prestigeBonusPercent(save.prestige.level);
  const clearedCount = save.pvp.completedSections.length;

  // Higher sections render at the top like a climbable vertical arena map
  const sectionsDesc = Array.from({length: BALANCE.pvpSections}, (_, i) => BALANCE.pvpSections - i);

  // Estimate enemy power from the centralized dynamic PvP difficulty snapshot
  const estEnemyPower = (section: number, encounter: number) =>
    estimatePvPDisplayPower(save, section, encounter);

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{backgroundColor: 'var(--nw-bg-base)'}}>
      {/* Top Authorized Banner Placement */}
      <div className="px-3 pt-2.5 shrink-0">
        <BannerAdSlot placement="pvp_entry" lang={lang} />
      </div>

      {/* Competitive Arena Header */}
      <div
        className="mx-3 mt-2 rounded-2xl px-3.5 py-2.5 border shrink-0 flex items-center justify-between gap-2"
        style={{
          background: 'linear-gradient(135deg, rgba(239, 91, 114, 0.16) 0%, var(--nw-bg-surface) 60%, rgba(212, 175, 55, 0.14) 100%)',
          borderColor: 'var(--nw-border-strong)',
        }}
      >
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold flex items-center gap-1.5" style={{color: 'var(--nw-accent)'}}>
            <Swords className="w-4 h-4 shrink-0" style={{color: 'var(--nw-danger)'}} />
            <span className="truncate">{t(lang, 'pvp_title')}</span>
          </h2>
          <div className="font-mono-num text-[10px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
            {clearedCount}/{BALANCE.pvpSections} {t(lang, 'pvp_section')} · {save.pvp.completedEncounters}/60
          </div>
        </div>

        <div className="text-right shrink-0">
          <div
            className="font-mono-num text-sm font-bold"
            style={{color: chestStatus.cooldownActive ? 'var(--nw-danger)' : 'var(--nw-accent)'}}
          >
            {chestStatus.cooldownActive
              ? formatCountdown(chestStatus.cooldownMs)
              : `${chestStatus.opened}/${chestStatus.maxChests}`}
          </div>
          <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
            {chestStatus.cooldownActive ? t(lang, 'pvp_cooldown_active') : t(lang, 'pvp_chests_label')}
          </div>
        </div>
      </div>

      {/* Vertical Climbable Arena Timeline */}
      <div className="nw-scroll flex-1 px-3 py-3 space-y-2.5">
        {sectionsDesc.map((sec) => {
          const done = save.pvp.completedSections.includes(sec);
          const isCurrent = sec === save.pvp.currentSection && !done;
          const unlocked = sec <= save.pvp.currentSection || done;
          const bossMeta = getPvPEncounterMeta(sec, 3);
          const encsDoneInSec = done
            ? 3
            : isCurrent
              ? Math.max(0, save.pvp.currentEncounter - 1)
              : 0;

          return (
            <div
              key={sec}
              ref={isCurrent ? currentCardRef : undefined}
              className="flex items-stretch gap-2.5"
            >
              {/* Left Vertical Timeline Track & Marker */}
              <div className="w-10 shrink-0 flex flex-col items-center relative">
                <div
                  className="flex-1 w-1 rounded-full"
                  style={{
                    backgroundColor: sec < save.pvp.currentSection || done
                      ? 'var(--nw-accent)'
                      : 'var(--nw-border)',
                    opacity: sec === BALANCE.pvpSections ? 0 : 1,
                  }}
                />
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-mono-num text-[10px] font-bold border-2 z-10"
                  style={{
                    backgroundColor: done
                      ? 'var(--nw-heal)'
                      : isCurrent
                        ? 'var(--nw-accent)'
                        : 'var(--nw-bg-elevated)',
                    borderColor: isCurrent
                      ? 'var(--nw-text)'
                      : done
                        ? 'var(--nw-heal)'
                        : 'var(--nw-border)',
                    color: done || isCurrent ? '#120b20' : 'var(--nw-text-muted)',
                  }}
                >
                  {done ? <Check className="w-4 h-4 stroke-[3]" /> : unlocked ? sec : <Lock className="w-3.5 h-3.5" />}
                </div>
                {isCurrent && (
                  <span
                    className="font-mono-num text-[8px] font-bold mt-0.5 leading-none"
                    style={{color: 'var(--nw-accent)'}}
                  >
                    {t(lang, 'pvp_you')}
                  </span>
                )}
                <div
                  className="flex-1 w-1 rounded-full"
                  style={{
                    backgroundColor: sec <= save.pvp.currentSection || done
                      ? 'var(--nw-accent)'
                      : 'var(--nw-border)',
                    opacity: sec === 1 ? 0 : 1,
                  }}
                />
              </div>

              {/* Section Card */}
              <div
                className="flex-1 min-w-0 rounded-2xl border p-3 transition-all"
                style={{
                  backgroundColor: isCurrent ? 'var(--nw-bg-elevated)' : 'var(--nw-bg-surface)',
                  borderColor: isCurrent
                    ? 'var(--nw-accent)'
                    : done
                      ? 'rgba(74, 222, 128, 0.45)'
                      : 'var(--nw-border)',
                  boxShadow: isCurrent ? '0 0 18px rgba(212, 175, 55, 0.16)' : 'none',
                  opacity: unlocked ? 1 : 0.62,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold" style={{color: isCurrent ? 'var(--nw-accent)' : done ? 'var(--nw-heal)' : 'var(--nw-text-muted)'}}>
                      <span>{t(lang, 'pvp_section')} {sec}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {done
                          ? t(lang, 'pvp_completed')
                          : isCurrent
                            ? t(lang, 'pvp_current')
                            : t(lang, 'pvp_locked')}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold truncate mt-0.5">
                      {getPvPSectionName(sec)}
                    </h3>
                  </div>

                  {/* Estimated Boss Power */}
                  <div className="text-right shrink-0">
                    <div className="text-[9px]" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'pvp_est_power')}
                    </div>
                    <div className="font-mono-num text-[11px] font-bold flex items-center justify-end gap-0.5" style={{color: 'var(--nw-danger)'}}>
                      <Shield className="w-3 h-3" />
                      {formatCompact(estEnemyPower(sec, 3))}
                    </div>
                  </div>
                </div>

                {/* Progress Bar for current/done */}
                {unlocked && (
                  <div className="mt-2">
                    <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'rgba(0,0,0,0.35)'}}>
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${(encsDoneInSec / 3) * 100}%`,
                          backgroundColor: done ? 'var(--nw-heal)' : 'var(--nw-accent)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Expanded 3 Encounters for Current Active Section */}
                {isCurrent ? (
                  <div className="mt-2.5 space-y-1.5">
                    {[1, 2, 3].map((enc) => {
                      const meta = getPvPEncounterMeta(sec, enc);
                      const cleared = enc < save.pvp.currentEncounter;
                      const available = enc <= save.pvp.currentEncounter;
                      return (
                        <div
                          key={enc}
                          className="rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 border"
                          style={{
                            backgroundColor: 'var(--nw-bg-base)',
                            borderColor: enc === 3 ? 'rgba(239, 91, 114, 0.45)' : 'var(--nw-border)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold truncate">
                              {sec}-{enc} {enc === 3 ? '· ★ Boss' : ''}
                            </div>
                            <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                              +{meta.rewardTokens} Tok · +{formatCompact(meta.rewardGold)}g · +{meta.rewardGems}💎
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => engine.startPvPAdventure(sec, enc)}
                            disabled={!available || chestStatus.cooldownActive}
                            className={cleared ? 'nw-btn-secondary px-2.5 py-1.5 rounded-lg text-[10px] shrink-0' : 'nw-btn-primary px-3 py-1.5 rounded-lg text-[10px] shrink-0'}
                          >
                            {cleared ? t(lang, 'pvp_replay') : t(lang, 'fight')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'pvp_rewards')}: +{bossMeta.rewardTokens} Tok · +{formatCompact(bossMeta.rewardGold)}g · +{bossMeta.rewardGems}💎
                    </span>
                    {done && (
                      <button
                        type="button"
                        onClick={() => engine.startPvPAdventure(sec, 3)}
                        disabled={chestStatus.cooldownActive}
                        className="nw-btn-secondary px-2.5 py-1 rounded-lg text-[10px] shrink-0"
                      >
                        {t(lang, 'pvp_replay')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Sticky Arena Deck: 5 Milestone Chests + Fight CTA + Prestige */}
      <div
        className="shrink-0 px-3 pt-2.5 pb-3 border-t space-y-2.5"
        style={{
          backgroundColor: 'var(--nw-bg-surface)',
          borderColor: 'var(--nw-border-strong)',
        }}
      >
        {/* 5-Chest Section Reward Bar (no section numbers underneath) */}
        <div className="space-y-2">
          <div className="grid grid-cols-5 gap-1.5">
            {CHEST_SLOTS.map((slotIdx) => {
              const isOpened = slotIdx < chestStatus.opened;
              const isReady = !chestStatus.cooldownActive && slotIdx >= chestStatus.opened && slotIdx < chestStatus.earned;
              const label = isOpened
                ? t(lang, 'pvp_chest_opened')
                : isReady
                  ? t(lang, 'pvp_chest_open')
                  : t(lang, 'pvp_chest_locked');

              return (
                <button
                  key={slotIdx}
                  type="button"
                  disabled={!isReady}
                  onClick={() => engine.openPvPMilestoneChest(slotIdx)}
                  aria-label={`${t(lang, 'pvp_chest_title')} ${slotIdx + 1}: ${label}`}
                  className="min-h-[50px] rounded-xl py-1.5 px-1 border flex flex-col items-center justify-center text-center transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:cursor-default disabled:active:scale-100"
                  style={{
                    backgroundColor: isOpened
                      ? 'rgba(74, 222, 128, 0.14)'
                      : isReady
                        ? 'rgba(212, 175, 55, 0.18)'
                        : 'var(--nw-bg-base)',
                    borderColor: isOpened
                      ? 'var(--nw-heal)'
                      : isReady
                        ? 'var(--nw-accent)'
                        : 'var(--nw-border)',
                    boxShadow: isReady ? '0 0 14px rgba(212, 175, 55, 0.34)' : 'none',
                  }}
                >
                  {isOpened ? (
                    <Check className="w-4 h-4 stroke-[2.6]" style={{color: 'var(--nw-heal)'}} />
                  ) : isReady ? (
                    <Gift className="w-4.5 h-4.5" style={{color: 'var(--nw-accent)'}} />
                  ) : (
                    <Lock className="w-4 h-4" style={{color: 'var(--nw-text-muted)'}} />
                  )}
                  <span
                    className="text-[9px] font-semibold mt-0.5 leading-none truncate w-full"
                    style={{
                      color: isOpened
                        ? 'var(--nw-heal)'
                        : isReady
                          ? 'var(--nw-accent)'
                          : 'var(--nw-text-muted)',
                    }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active 3h Cooldown Bar + Rewarded Ad Reduction (-58m, max 3) */}
          {chestStatus.cooldownActive && (
            <div
              className="rounded-xl px-2.5 py-2 border flex items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--nw-bg-base)',
                borderColor: 'rgba(239, 91, 114, 0.4)',
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Clock className="w-4 h-4 shrink-0" style={{color: 'var(--nw-danger)'}} />
                <div className="min-w-0 leading-tight">
                  <div className="text-[9px]" style={{color: 'var(--nw-text-muted)'}}>
                    {t(lang, 'pvp_cooldown_active')}
                  </div>
                  <div className="font-mono-num text-xs font-bold" style={{color: 'var(--nw-danger)'}}>
                    {formatCountdown(chestStatus.cooldownMs)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={engine.watchPvPCooldownAd}
                disabled={chestStatus.adReductionsRemaining <= 0}
                className="nw-btn-primary px-2.5 py-2 rounded-lg text-[10px] font-bold flex items-center gap-1.5 shrink-0 min-h-[38px] whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {chestStatus.adReductionsRemaining > 0
                    ? `${t(lang, 'pvp_watch_ad_reduce')} · ${chestStatus.adReductionsRemaining}/${chestStatus.maxAdReductions}`
                    : t(lang, 'pvp_ad_limit_reached')}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Action Row: Primary PvP Raid + Prestige */}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button
            type="button"
            onClick={() => engine.startPvPAdventure(save.pvp.currentSection, save.pvp.currentEncounter)}
            disabled={chestStatus.cooldownActive || prestigeReady}
            className="nw-btn-primary py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2"
          >
            {chestStatus.cooldownActive ? <Clock className="w-4 h-4" /> : <Swords className="w-4 h-4" />}
            <span>
              {prestigeReady
                ? t(lang, 'pvp_completed')
                : chestStatus.cooldownActive
                  ? `${t(lang, 'pvp_cooldown_active')} · ${formatCountdown(chestStatus.cooldownMs)}`
                  : `${t(lang, 'pvp_start_raid')} (${save.pvp.currentSection}-${save.pvp.currentEncounter})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmPrestige(true)}
            disabled={!prestigeReady}
            className={
              prestigeReady
                ? 'nw-btn-primary px-3 py-2 rounded-xl flex flex-col items-center justify-center min-w-[84px]'
                : 'nw-btn-secondary px-3 py-2 rounded-xl flex flex-col items-center justify-center min-w-[84px]'
            }
          >
            <div className="flex items-center gap-1 text-[10px] font-bold">
              <Crown className="w-3.5 h-3.5 text-yellow-400" />
              <span>Lv.{save.prestige.level}</span>
            </div>
            <span className="font-mono-num text-[9px]" style={{color: prestigeReady ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)'}}>
              {prestigeReady ? `+${currentBonus + 10}%` : `${clearedCount}/${BALANCE.pvpSections}`}
            </span>
          </button>
        </div>

        {/* Quiet toggle showing persistent Auto-Open reward card preference */}
        <button
          type="button"
          onClick={engine.togglePvPAutoOpen}
          className="w-full text-[10px] font-medium flex items-center justify-between px-2 py-1 rounded-lg transition-colors hover:bg-white/5"
          style={{color: 'var(--nw-text-muted)'}}
        >
          <span>{t(lang, 'pvp_auto_open_pref')}</span>
          <span
            className="font-mono-num font-bold"
            style={{color: save.pvp.autoOpenRewardCards ? 'var(--nw-accent)' : 'var(--nw-text-muted)'}}
          >
            {save.pvp.autoOpenRewardCards ? t(lang, 'on') : t(lang, 'off')}
          </span>
        </button>
      </div>

      {/* PvP Battle Result Modal */}
      <Modal
        open={Boolean(engine.pvpSummary)}
        title={engine.pvpSummary?.won ? 'Arena Victory' : 'Arena Defeat'}
        onClose={() => engine.setPvpSummary(null)}
      >
        {engine.pvpSummary && (
          <div className="space-y-3 text-center">
            <Trophy
              className="w-10 h-10 mx-auto"
              style={{color: engine.pvpSummary.won ? '#eab308' : '#ef5b72'}}
            />
            <div className="font-display text-sm font-bold">
              {t(lang, 'pvp_section')} {engine.pvpSummary.section}-{engine.pvpSummary.encounter} · {engine.pvpSummary.turns}
            </div>
            {engine.pvpSummary.won ? (
              <div className="text-xs font-mono-num" style={{color: 'var(--nw-heal)'}}>
                +{engine.pvpSummary.tokens} Tokens · +{engine.pvpSummary.gold}g · +{engine.pvpSummary.gems}💎
              </div>
            ) : (
              <div className="text-xs" style={{color: 'var(--nw-text-muted)'}}>
                Upgrade heroes, gear, or skill trees and try again.
              </div>
            )}
            <button onClick={() => engine.setPvpSummary(null)} className="nw-btn-primary w-full py-2 rounded-lg text-xs">
              {t(lang, 'done')}
            </button>
          </div>
        )}
      </Modal>

      {/* Prestige Preview & Confirmation Modal */}
      <Modal
        open={confirmPrestige}
        title={t(lang, 'prestige_title')}
        onClose={() => setConfirmPrestige(false)}
      >
        {(() => {
          const nextLevel = save.prestige.level + 1;
          const gemReward = 250 + nextLevel * 50;
          const unlocksSpeed = nextLevel === 1 ? '3×' : nextLevel === 2 ? '4×' : null;
          return (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2">
                <div className="nw-panel-elevated rounded-lg p-2.5 space-y-1 border" style={{borderColor: 'var(--nw-danger)'}}>
                  <div className="font-semibold" style={{color: 'var(--nw-danger)'}}>
                    {t(lang, 'prestige_preview_reset')}
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                    • {t(lang, 'prestige_reset_list_pvp')}
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                    • {t(lang, 'prestige_reset_list_chests')}
                  </div>
                </div>

                <div className="nw-panel-elevated rounded-lg p-2.5 space-y-1 border" style={{borderColor: 'var(--nw-heal)'}}>
                  <div className="font-semibold" style={{color: 'var(--nw-heal)'}}>
                    {t(lang, 'prestige_preview_kept')}
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                    • {t(lang, 'prestige_kept_list_heroes')}
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                    • {t(lang, 'prestige_kept_list_gear')}
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                    • {t(lang, 'prestige_kept_list_dungeon')}
                  </div>
                </div>

                <div className="nw-panel-elevated rounded-lg p-2.5 space-y-1 border" style={{borderColor: 'var(--nw-accent)'}}>
                  <div className="font-semibold" style={{color: 'var(--nw-accent)'}}>
                    {t(lang, 'prestige_preview_gains')} (P{nextLevel})
                  </div>
                  <div className="font-mono-num text-[11px] flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>+{gemReward} 💎</span>
                    <span>+20 {t(lang, 'cur_heroShards')}</span>
                    <span>+%10 ATK / +%10 Gold</span>
                    {unlocksSpeed && <span style={{color: 'var(--nw-heal)'}}>+{unlocksSpeed} Speed</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmPrestige(false)}
                  className="nw-btn-secondary min-h-[40px] py-2 rounded-lg"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    engine.executePrestige();
                    setConfirmPrestige(false);
                  }}
                  className="nw-btn-primary min-h-[40px] py-2 rounded-lg"
                >
                  {t(lang, 'confirm')}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
