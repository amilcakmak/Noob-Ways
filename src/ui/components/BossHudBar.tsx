import React, {useEffect, useRef, useState} from 'react';
import {Crown, Shield, Skull} from 'lucide-react';
import type {CombatEvent, CombatUnit, EnemyType, Language} from '../../core/types';
import {formatHpValue} from '../../core/utils';
import {t} from '../../localization';
import {EnemyPortrait} from './EnemyPortrait';

interface BossHudBarProps {
  units: CombatUnit[];
  events: CombatEvent[];
  lang: Language;
  defaultLevel: number;
  visible?: boolean;
  helpers?: CombatUnit[];
}

interface BossDisplayState {
  unit: CombatUnit;
  ghostPct: number;
  hitSeq: number;
  isCritFlash: boolean;
  isHeavyShake: boolean;
  isDying: boolean;
}

function getBossPhase(hpPct: number, isMajorBoss: boolean, lang: Language): {label: string; tone: string} {
  if (hpPct <= 33) {
    return {
      label: isMajorBoss ? t(lang, 'boss_phase_3_major') : t(lang, 'boss_phase_3'),
      tone: '#f87171',
    };
  }
  if (hpPct <= 66) {
    return {
      label: t(lang, 'boss_phase_2'),
      tone: '#fbbf24',
    };
  }
  return {
    label: t(lang, 'boss_phase_1'),
    tone: '#d8b4fe',
  };
}

/**
 * Cinematic top-center Boss Health Bar HUD shared by Dungeon Bosses, Major Vault Bosses,
 * and PvP Stage 5 Bosses. Supports multiple simultaneous bosses, trailing damage ghost bar,
 * heavy-hit impact shake, crit flash, low-HP crimson threat state, and brief defeat dissolve.
 */
export const BossHudBar: React.FC<BossHudBarProps> = ({
  units,
  events,
  lang,
  defaultLevel,
  visible = true,
  helpers = [],
}) => {
  const [cachedBosses, setCachedBosses] = useState<Record<string, BossDisplayState>>({});
  const lastEvtIdRef = useRef(0);
  const clearTimersRef = useRef<Record<string, number>>({});
  const prevHpRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!visible) {
      setCachedBosses({});
      prevHpRef.current = {};
      return;
    }

    const realBosses = units.filter((u) => !u.isHero && (u.isBoss || u.isMajorBoss));
    const activeUids = new Set(realBosses.map((b) => b.uid));
    const newEvts = events.filter((e) => e.id > lastEvtIdRef.current);
    if (newEvts.length > 0) {
      lastEvtIdRef.current = newEvts[newEvts.length - 1].id;
    }

    const critUids = new Set<string>();
    for (const ev of newEvts) {
      if (ev.targetUid && ev.isCrit) {
        critUids.add(ev.targetUid);
      }
    }

    setCachedBosses((prev) => {
      const next: Record<string, BossDisplayState> = {...prev};
      let changed = false;

      // Update or add active bosses
      for (const b of realBosses) {
        const existing = next[b.uid];
        const maxHp = Math.max(1, b.stats.maxHp);
        const curHp = b.alive ? Math.max(0, b.stats.hp) : 0;
        const hpPct = (curHp / maxHp) * 100;
        const prevHp = prevHpRef.current[b.uid] ?? curHp;
        const dropPct = ((prevHp - curHp) / maxHp) * 100;
        prevHpRef.current[b.uid] = curHp;

        const isHeavy = dropPct >= 8;
        const isCrit = critUids.has(b.uid) && dropPct > 0;
        const justDied = !b.alive && (!existing || !existing.isDying);

        if (b.alive && clearTimersRef.current[b.uid]) {
          window.clearTimeout(clearTimersRef.current[b.uid]);
          delete clearTimersRef.current[b.uid];
        }

        next[b.uid] = {
          unit: b,
          ghostPct: existing ? Math.max(hpPct, existing.ghostPct) : hpPct,
          hitSeq: isHeavy || isCrit ? (existing?.hitSeq ?? 0) + 1 : (existing?.hitSeq ?? 0),
          isCritFlash: isCrit,
          isHeavyShake: isHeavy,
          isDying: !b.alive,
        };
        changed = true;

        if (justDied) {
          clearTimersRef.current[b.uid] = window.setTimeout(() => {
            setCachedBosses((cur) => {
              const copy = {...cur};
              delete copy[b.uid];
              return copy;
            });
            delete clearTimersRef.current[b.uid];
            delete prevHpRef.current[b.uid];
          }, 900);
        }
      }

      // Immediately remove stale bosses from previous floors/encounters
      for (const uid of Object.keys(next)) {
        if (!activeUids.has(uid) && !clearTimersRef.current[uid]) {
          delete next[uid];
          delete prevHpRef.current[uid];
          changed = true;
        }
      }

      return changed ? next : prev;
    });
  }, [units, events, visible]);

  // Smoothly drain ghost bar after damage
  useEffect(() => {
    const hasLaggingGhost = Object.values(cachedBosses).some((entry) => {
      const hpPct = entry.unit.alive
        ? (Math.max(0, entry.unit.stats.hp) / Math.max(1, entry.unit.stats.maxHp)) * 100
        : 0;
      return entry.ghostPct > hpPct + 0.5;
    });
    if (!hasLaggingGhost) return;

    const tid = window.setTimeout(() => {
      setCachedBosses((prev) => {
        const next: Record<string, BossDisplayState> = {};
        for (const [k, entry] of Object.entries(prev)) {
          const hpPct = entry.unit.alive
            ? (Math.max(0, entry.unit.stats.hp) / Math.max(1, entry.unit.stats.maxHp)) * 100
            : 0;
          next[k] = {
            ...entry,
            ghostPct: hpPct,
            isCritFlash: false,
            isHeavyShake: false,
          };
        }
        return next;
      });
    }, 240);

    return () => window.clearTimeout(tid);
  }, [cachedBosses]);

  useEffect(() => {
    return () => {
      for (const tid of Object.values(clearTimersRef.current)) {
        window.clearTimeout(tid);
      }
      clearTimersRef.current = {};
    };
  }, []);

  const entries = Object.values(cachedBosses);
  if (!visible || entries.length === 0) return null;

  const isMulti = entries.length > 1;

  return (
    <div
      data-testid="boss-hud-container"
      className="w-full space-y-1.5 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {entries.map((entry) => {
        const {unit, ghostPct, isCritFlash, isHeavyShake, isDying} = entry;
        const maxHp = Math.max(1, Math.round(unit.stats.maxHp));
        const curHp = unit.alive ? Math.max(0, Math.round(unit.stats.hp)) : 0;
        const hpPct = Math.max(0, Math.min(100, (curHp / maxHp) * 100));
        const shield = unit.alive ? Math.max(0, Math.round(unit.shield)) : 0;
        const shieldPct = Math.min(100, (shield / maxHp) * 100);
        const pctInt = Math.round(hpPct);
        const isLow = unit.alive && hpPct <= 30;
        const isMajor = Boolean(unit.isMajorBoss);
        const level = unit.level ?? defaultLevel;
        const enemyType: EnemyType = unit.enemyType ?? 'elite';
        const phase = getBossPhase(hpPct, isMajor, lang);

        const hpFormatted = formatHpValue(curHp, lang, 10_000_000);
        const maxHpFormatted = formatHpValue(maxHp, lang, 10_000_000);
        const pctLabel = lang === 'tr' ? `%${pctInt}` : `${pctInt}%`;

        return (
          <div
            key={unit.uid}
            data-testid={`boss-hud-${unit.uid}`}
            className={`nw-boss-enter rounded-xl border px-2.5 py-2 relative overflow-hidden ${
              isDying ? 'nw-boss-defeat' : isHeavyShake ? 'nw-boss-shake' : ''
            } ${isCritFlash ? 'nw-boss-crit-flash' : ''}`}
            style={{
              backgroundColor: isLow ? 'rgba(38, 10, 22, 0.93)' : 'rgba(18, 11, 32, 0.91)',
              borderColor: isDying
                ? 'rgba(74, 222, 128, 0.7)'
                : isLow
                  ? 'rgba(248, 113, 113, 0.85)'
                  : isMajor
                    ? 'rgba(250, 204, 21, 0.85)'
                    : 'rgba(212, 175, 55, 0.65)',
              boxShadow: isDying
                ? '0 0 24px rgba(74, 222, 128, 0.35)'
                : isLow
                  ? '0 0 22px rgba(239, 68, 68, 0.38)'
                  : isMajor
                    ? '0 0 24px rgba(250, 204, 21, 0.28)'
                    : '0 6px 22px rgba(0, 0, 0, 0.52)',
            }}
          >
            {/* Subtle top gold/crimson trim */}
            <div
              className="absolute inset-x-0 top-0 h-[2px] pointer-events-none"
              style={{
                background: isLow
                  ? 'linear-gradient(90deg, transparent, #ef4444, #fbbf24, #ef4444, transparent)'
                  : isMajor
                    ? 'linear-gradient(90deg, transparent, #facc15, #f59e0b, #facc15, transparent)'
                    : 'linear-gradient(90deg, transparent, #a855f7, #d4af37, #a855f7, transparent)',
              }}
            />

            <div className="flex items-center gap-2 min-w-0">
              {/* Boss Portrait */}
              <div className="relative shrink-0">
                <EnemyPortrait
                  enemyType={enemyType}
                  size={isMulti ? 30 : 36}
                  className={isDying ? 'grayscale opacity-70' : ''}
                />
                <span
                  className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center border"
                  style={{
                    backgroundColor: '#120b20',
                    borderColor: isLow ? '#f87171' : '#facc15',
                    color: isLow ? '#f87171' : '#facc15',
                  }}
                >
                  {isLow ? <Skull className="w-2.5 h-2.5" /> : <Crown className="w-2.5 h-2.5" />}
                </span>
              </div>

              {/* Name + Level + Phase + Bar */}
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2 leading-tight">
                  <div className="min-w-0 flex items-baseline gap-1.5">
                    <span
                      className="font-display font-bold truncate"
                      style={{
                        fontSize: isMulti ? '11px' : '12px',
                        color: isDying ? '#86efac' : isMajor ? '#fde047' : '#fef3c7',
                        letterSpacing: '0.02em',
                      }}
                    >
                      {unit.name}
                    </span>
                    <span
                      className="font-mono-num text-[10px] font-semibold shrink-0"
                      style={{color: '#d4af37'}}
                    >
                      Lv. {level}
                    </span>
                  </div>

                  <span
                    className="text-[9.5px] font-semibold whitespace-nowrap shrink-0"
                    style={{color: isDying ? '#4ade80' : phase.tone}}
                  >
                    {isDying ? t(lang, 'boss_defeated_label') : phase.label}
                  </span>
                </div>

                {/* Boss Bar with Delayed Trailing Damage Ghost Fill */}
                <div
                  className="relative mt-1 rounded-full overflow-hidden"
                  style={{
                    height: isMulti ? '14px' : '16px',
                    backgroundColor: 'rgba(8, 4, 16, 0.9)',
                    border: isLow
                      ? '1px solid rgba(248, 113, 113, 0.72)'
                      : '1px solid rgba(250, 204, 21, 0.42)',
                  }}
                >
                  {/* Delayed damage ghost fill */}
                  <div
                    className="absolute inset-y-0 left-0 transition-all duration-500 ease-out"
                    style={{
                      width: `${ghostPct}%`,
                      backgroundColor: 'rgba(254, 240, 138, 0.55)',
                    }}
                  />
                  {/* Live HP fill */}
                  <div
                    className="absolute inset-y-0 left-0 transition-all duration-150 ease-out"
                    style={{
                      width: `${hpPct}%`,
                      background: isLow
                        ? 'linear-gradient(90deg, #991b1b 0%, #dc2626 55%, #f97316 100%)'
                        : isMajor
                          ? 'linear-gradient(90deg, #92400e 0%, #d97706 48%, #facc15 100%)'
                          : 'linear-gradient(90deg, #7e22ce 0%, #d97706 60%, #fde047 100%)',
                    }}
                  />
                  {/* Shield overlay */}
                  {shieldPct > 0 && (
                    <div
                      className="absolute inset-y-0 right-0 transition-all duration-150"
                      style={{
                        width: `${shieldPct}%`,
                        backgroundColor: 'rgba(96, 165, 250, 0.75)',
                        boxShadow: 'inset 1px 0 0 rgba(219, 234, 254, 0.9)',
                      }}
                    />
                  )}
                  {/* Centered HP numbers + percentage */}
                  <div
                    className="absolute inset-0 flex items-center justify-center gap-1.5 font-mono-num font-bold leading-none whitespace-nowrap px-2"
                    style={{
                      fontSize: isMulti ? '8.5px' : '9.5px',
                      color: '#ffffff',
                      textShadow:
                        '0 1px 2px rgba(0,0,0,1), 0 -1px 1px rgba(0,0,0,0.9), 1px 0 1px rgba(0,0,0,0.95), -1px 0 1px rgba(0,0,0,0.95)',
                    }}
                  >
                    <span>
                      {hpFormatted} / {maxHpFormatted} HP
                    </span>
                    <span className="opacity-70">—</span>
                    <span>{pctLabel}</span>
                    {shield > 0 && (
                      <span className="inline-flex items-center gap-0.5 ml-0.5" style={{color: '#bfdbfe'}}>
                        <Shield className="w-2.5 h-2.5" />
                        {formatHpValue(shield, lang, 100_000)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Optional compact helper strip (used in PvP Stage 5: 1 Boss + 2 Helpers) */}
      {helpers.length > 0 && entries.some((e) => !e.isDying) && (
        <div className="grid grid-cols-2 gap-1.5">
          {helpers.map((hu) => {
            const hMax = Math.max(1, Math.round(hu.stats.maxHp));
            const hCur = hu.alive ? Math.max(0, Math.round(hu.stats.hp)) : 0;
            const hPct = Math.max(0, Math.min(100, (hCur / hMax) * 100));
            return (
              <div
                key={hu.uid}
                className="rounded-lg px-2 py-1 border"
                style={{
                  backgroundColor: 'rgba(18, 11, 32, 0.84)',
                  borderColor: 'rgba(255, 255, 255, 0.16)',
                  opacity: hu.alive ? 0.96 : 0.45,
                }}
              >
                <div className="flex items-center justify-between gap-1 text-[9.5px] leading-tight">
                  <span className="truncate font-semibold text-white">{hu.name}</span>
                  <span className="font-mono-num text-[8.5px] text-white/80 shrink-0">
                    {formatHpValue(hCur, lang, 100_000)}/{formatHpValue(hMax, lang, 100_000)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden mt-0.5" style={{backgroundColor: 'rgba(0,0,0,0.6)'}}>
                  <div
                    className="h-full transition-all duration-150"
                    style={{width: `${hPct}%`, backgroundColor: '#ef5b72'}}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
