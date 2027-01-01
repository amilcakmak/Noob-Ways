import React, {useState} from 'react';
import {Box, Check, Lock, Plus, Star, Swords} from 'lucide-react';
import {BALANCE, starUpgradeCost} from '../../config/balance';
import {HERO_DEFINITIONS, HERO_IDS} from '../../config/heroes';
import {PET_DEFINITIONS, petBonusScale, petUpgradeCost} from '../../config/pets';
import {
  QUICK_OPEN_BOX_COUNTS,
  computeBoxBuyBatch,
  computeBoxOpenCount,
  computePetUpgradeBatch,
  sanitizeBulkMultiplier,
} from '../../core/bulk';
import type {HeroId} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {getHeroPower} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {getAllUnlockedPetBonuses, getPetKillProgress} from '../../progression/petSystem';
import {RARITY_COLORS} from '../../themes';
import {BulkMultiplierButton} from '../components/BulkMultiplierButton';
import {HeroDetailView} from '../components/HeroDetailView';
import {HeroPortrait} from '../components/HeroPortrait';

interface Props {
  engine: ReturnType<typeof useGameEngine>;
  selectedHeroId?: HeroId | null;
  onSelectHeroId?: (id: HeroId | null) => void;
  onOpenEquipment?: () => void;
}

export const HeroesScreen: React.FC<Props> = ({
  engine,
  selectedHeroId: controlledHeroId,
  onSelectHeroId,
  onOpenEquipment,
}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [subTab, setSubTab] = useState<'roster' | 'boxes' | 'pets'>('roster');
  const [localHeroId, setLocalHeroId] = useState<HeroId | null>(null);

  const selectedHero = controlledHeroId !== undefined ? controlledHeroId : localHeroId;
  const setSelectedHero = (id: HeroId | null) => {
    if (onSelectHeroId) onSelectHeroId(id);
    else setLocalHeroId(id);
  };

  // Dedicated full-view Hero Inspect & Upgrade screen
  if (selectedHero) {
    return (
      <HeroDetailView
        engine={engine}
        heroId={selectedHero}
        onSelectHero={(id) => setSelectedHero(id)}
        onBack={() => setSelectedHero(null)}
        onOpenEquipment={onOpenEquipment}
      />
    );
  }

  const unlockedCount = HERO_IDS.filter((id) => save.heroes[id].unlocked).length;
  const totalTeamPower = save.party.reduce((sum, hid) => {
    const h = save.heroes[hid];
    return sum + (h?.unlocked ? getHeroPower(h, save) : 0);
  }, 0);

  // Show unlocked heroes first in the collection grid
  const sortedHeroes = [...HERO_IDS].sort((a, b) => {
    const ua = save.heroes[a].unlocked ? 1 : 0;
    const ub = save.heroes[b].unlocked ? 1 : 0;
    if (ua !== ub) return ub - ua;
    return 0;
  });

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Top Sub-Tabs */}
      <div
        className="flex gap-1.5 px-3 pt-2.5 pb-2 border-b shrink-0"
        style={{backgroundColor: 'var(--nw-bg-surface)', borderColor: 'var(--nw-border)'}}
      >
        {(['roster', 'boxes', 'pets'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setSubTab(tab)}
            className="flex-1 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: subTab === tab ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
              color: subTab === tab ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
            }}
          >
            {tab === 'roster'
              ? t(lang, 'hero_roster')
              : tab === 'boxes'
                ? `${t(lang, 'hero_boxes')} (${save.heroBoxes})`
                : t(lang, 'hero_pets')}
          </button>
        ))}
      </div>

      {subTab === 'roster' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* A. FIXED / PINNED ACTIVE TEAM SECTION (never scrolls with collection) */}
          <section
            className="shrink-0 px-3 py-3 border-b"
            style={{
              backgroundColor: 'var(--nw-bg-surface)',
              borderColor: 'var(--nw-border-strong)',
            }}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs font-bold tracking-wide" style={{color: 'var(--nw-accent)'}}>
                  {t(lang, 'your_team')}
                </span>
                <span className="font-mono-num text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {save.party.length}/{BALANCE.maxPartySize}
                </span>
              </div>
              <div className="flex items-center gap-1 font-mono-num text-[11px] font-semibold" style={{color: 'var(--nw-text)'}}>
                <Swords className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                <span>{formatCompact(totalTeamPower)}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((idx) => {
                const hid = save.party[idx];
                if (!hid) {
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-dashed py-4 px-2 flex flex-col items-center justify-center text-center"
                      style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)', backgroundColor: 'var(--nw-bg-base)'}}
                    >
                      <Plus className="w-5 h-5 mb-1 opacity-50" />
                      <span className="text-[10px] font-medium">{t(lang, 'empty_slot')}</span>
                    </div>
                  );
                }

                const h = save.heroes[hid];
                const def = HERO_DEFINITIONS[hid];
                const power = getHeroPower(h, save);
                const nextStar = starUpgradeCost(h.stars);
                const shardPct = Math.min(100, (h.shards / Math.max(1, nextStar.shards)) * 100);

                return (
                  <button
                    key={hid}
                    type="button"
                    onClick={() => setSelectedHero(hid)}
                    className="nw-panel-elevated rounded-xl p-2 flex flex-col items-center text-center relative transition-transform active:scale-95"
                    style={{
                      borderColor: RARITY_COLORS[def.rarity],
                      boxShadow: `inset 0 0 18px ${def.palette.primary}28`,
                    }}
                  >
                    <div className="w-full flex items-center justify-between text-[10px] mb-1">
                      <span className="font-semibold truncate">{def.name}</span>
                      <span className="font-mono-num shrink-0 ml-0.5" style={{color: 'var(--nw-accent)'}}>
                        Lv.{h.level}
                      </span>
                    </div>

                    <HeroPortrait heroId={hid} size={52} />

                    <div className="font-mono-num text-[11px] font-bold mt-1" style={{color: 'var(--nw-text)'}}>
                      {formatCompact(power)}
                    </div>

                    <div className="flex items-center gap-0.5 mt-0.5">
                      {Array.from({length: Math.min(5, h.stars)}).map((_, i) => (
                        <Star key={i} className="w-2.5 h-2.5 fill-yellow-400 text-yellow-400" />
                      ))}
                      {h.stars > 5 && (
                        <span className="font-mono-num text-[9px] text-yellow-400">{h.stars}</span>
                      )}
                    </div>

                    <div className="w-full mt-1.5">
                      <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-base)'}}>
                        <div className="h-full" style={{width: `${shardPct}%`, backgroundColor: 'var(--nw-accent)'}} />
                      </div>
                      <div className="font-mono-num text-[9px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                        {h.shards}/{nextStar.shards}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* B. INDEPENDENTLY SCROLLABLE 3-COLUMN HERO COLLECTION */}
          <section className="nw-scroll flex-1 px-3 py-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-bold tracking-wide">
                {t(lang, 'hero_collection')}{' '}
                <span className="font-mono-num" style={{color: 'var(--nw-accent)'}}>
                  {unlockedCount}/{HERO_IDS.length}
                </span>
              </span>
              <span className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'tap_to_inspect')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pb-2">
              {sortedHeroes.map((hid) => {
                const def = HERO_DEFINITIONS[hid];
                const h = save.heroes[hid];
                const inParty = save.party.includes(hid);
                const power = h.unlocked ? getHeroPower(h, save) : 0;
                const shardsTotal = h.shards + save.economy.currencies.heroShards;
                const canUnlock = !h.unlocked && shardsTotal >= def.unlockShards;
                const nextStar = starUpgradeCost(h.stars);
                const barPct = h.unlocked
                  ? Math.min(100, (h.shards / Math.max(1, nextStar.shards)) * 100)
                  : Math.min(100, (shardsTotal / Math.max(1, def.unlockShards)) * 100);

                return (
                  <div
                    key={hid}
                    className="nw-panel rounded-xl p-2 flex flex-col items-center text-center relative transition-transform active:scale-[0.98]"
                    style={{
                      borderColor: inParty
                        ? 'var(--nw-accent)'
                        : canUnlock
                          ? 'var(--nw-heal)'
                          : h.unlocked
                            ? `${RARITY_COLORS[def.rarity]}99`
                            : 'var(--nw-border)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedHero(hid)}
                      className="w-full flex flex-col items-center"
                    >
                      <div className="w-full flex items-center justify-between text-[10px] mb-1">
                        <span className="font-semibold truncate">{def.name}</span>
                        {!h.unlocked && <Lock className="w-3 h-3 shrink-0" style={{color: canUnlock ? 'var(--nw-heal)' : 'var(--nw-text-muted)'}} />}
                        {h.unlocked && (
                          <span className="font-mono-num shrink-0" style={{color: 'var(--nw-text-muted)'}}>
                            {h.level}
                          </span>
                        )}
                      </div>

                      <div className="relative">
                        <HeroPortrait
                          heroId={hid}
                          size={54}
                          className={h.unlocked ? '' : 'opacity-40 grayscale'}
                        />
                        {inParty && (
                          <span
                            className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center"
                            style={{backgroundColor: 'var(--nw-accent)', color: 'var(--nw-accent-text)'}}
                            aria-label={t(lang, 'selected')}
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>

                      <div className="text-[9px] mt-1 truncate w-full" style={{color: RARITY_COLORS[def.rarity]}}>
                        {t(lang, `cls_${def.classKey}`)}
                      </div>

                      {h.unlocked ? (
                        <>
                          <div className="font-mono-num text-[10px] font-semibold mt-0.5">
                            {formatCompact(power)}
                          </div>
                          <div className="flex items-center gap-0.5 mt-0.5">
                            {Array.from({length: Math.min(5, h.stars)}).map((_, i) => (
                              <Star key={i} className="w-2.5 h-2.5 fill-yellow-400 text-yellow-400" />
                            ))}
                          </div>
                        </>
                      ) : (
                        <div className="font-mono-num text-[10px] mt-1" style={{color: canUnlock ? 'var(--nw-heal)' : 'var(--nw-text-muted)'}}>
                          {shardsTotal}/{def.unlockShards}
                        </div>
                      )}

                      <div className="w-full h-1.5 rounded-full overflow-hidden mt-1.5" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                        <div
                          className="h-full"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: h.unlocked
                              ? 'var(--nw-accent)'
                              : canUnlock
                                ? 'var(--nw-heal)'
                                : 'var(--nw-text-muted)',
                          }}
                        />
                      </div>
                    </button>

                    {h.unlocked ? (
                      <button
                        type="button"
                        onClick={() => engine.togglePartyMember(hid)}
                        className={
                          inParty
                            ? 'nw-btn-primary w-full mt-1.5 py-1 rounded-lg text-[10px]'
                            : 'nw-btn-secondary w-full mt-1.5 py-1 rounded-lg text-[10px]'
                        }
                      >
                        {inParty ? t(lang, 'selected') : t(lang, 'add')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => engine.unlockHeroWithShards(hid)}
                        disabled={!canUnlock}
                        className="nw-btn-primary w-full mt-1.5 py-1 rounded-lg text-[10px]"
                      >
                        {t(lang, 'unlock')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {subTab === 'boxes' && (() => {
        const bulkMult = sanitizeBulkMultiplier(save.settings.bulkMultiplier);
        const openCount = computeBoxOpenCount(save.heroBoxes, bulkMult);
        const buyBatch = computeBoxBuyBatch(save.economy.currencies.gems, bulkMult);
        const res = engine.boxResult;
        const isBatchRes = Boolean(res && (res.totalOpened ?? 1) > 1);

        return (
          <div className="nw-scroll flex-1 p-3">
            <div className="nw-panel rounded-xl p-4 text-center space-y-3">
              <Box className="w-12 h-12 mx-auto" style={{color: 'var(--nw-accent)'}} />
              <div className="font-display text-base font-bold">
                {t(lang, 'hero_boxes')}: <span className="font-mono-num">{save.heroBoxes}</span>
              </div>
              <p className="text-xs" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'box_odds')}
              </p>

              {/* Global Multiplier Cycle Row */}
              <div
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl"
                style={{backgroundColor: 'var(--nw-bg-elevated)', border: '1px solid var(--nw-border)'}}
              >
                <span className="text-xs font-semibold" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'bulk_mult_label')}
                </span>
                <BulkMultiplierButton engine={engine} lang={lang} />
              </div>

              {/* Primary Multiplier-Driven Open / Buy Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => engine.openHeroBox(bulkMult, false)}
                  disabled={openCount <= 0}
                  className="nw-btn-primary py-2.5 rounded-lg text-xs font-mono-num whitespace-nowrap"
                >
                  {t(lang, 'open_box')}
                  {openCount > 1 ? ` +${openCount}` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => engine.buyHeroBox(bulkMult)}
                  disabled={buyBatch.count <= 0}
                  className="nw-btn-secondary py-2.5 rounded-lg text-xs font-mono-num whitespace-nowrap"
                >
                  {t(lang, 'buy_box')}
                  {buyBatch.count > 1 ? ` +${buyBatch.count}` : ''} ·{' '}
                  {buyBatch.count > 0 ? formatCompact(buyBatch.totalGems) : BALANCE.heroBoxGemCost}💎
                </button>
              </div>

              {/* Extra Quick Exact-Count Open Buttons (5 / 10 / 15 / 20) */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {QUICK_OPEN_BOX_COUNTS.map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => engine.openHeroBox(qty, true)}
                    disabled={save.heroBoxes < qty}
                    className="nw-btn-secondary py-2.5 px-2 rounded-lg text-[11px] font-semibold leading-tight"
                  >
                    {t(lang, `box_open_${qty}` as 'box_open_5' | 'box_open_10' | 'box_open_15' | 'box_open_20')}
                  </button>
                ))}
              </div>

              {res && (
                <div className="nw-panel-elevated p-3 rounded-lg flex items-center gap-3 text-left">
                  <HeroPortrait heroId={res.heroId} size={46} />
                  <div className="min-w-0">
                    {isBatchRes ? (
                      <>
                        <div className="font-display text-sm font-bold font-mono-num">
                          {res.totalOpened} {t(lang, 'box_batch_opened')}
                        </div>
                        <div className="text-xs font-mono-num" style={{color: (res.newCount ?? 0) > 0 ? 'var(--nw-heal)' : 'var(--nw-accent)'}}>
                          {res.newCount ?? 0} {t(lang, 'box_batch_new')} · {res.dupCount ?? 0} {t(lang, 'box_batch_dup')}
                          {(res.bonusShards ?? 0) > 0 ? ` · +${res.bonusShards} ${t(lang, 'box_batch_bonus')}` : ''}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-display text-sm font-bold">
                          {HERO_DEFINITIONS[res.heroId].name}
                        </div>
                        <div className="text-xs" style={{color: res.isNew ? 'var(--nw-heal)' : 'var(--nw-accent)'}}>
                          {res.isNew
                            ? t(lang, 'box_result_new')
                            : `${t(lang, 'box_result_dup')} (+${res.shardsGained})`}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {subTab === 'pets' && (() => {
        const totalPetBonuses = getAllUnlockedPetBonuses(save.pets);
        const unlockedPetsCount = PET_DEFINITIONS.filter((p) => save.pets[p.id]?.unlocked).length;
        const summaryParts: string[] = [];
        if (totalPetBonuses.atkPct > 0) summaryParts.push(`+${Math.round(totalPetBonuses.atkPct * 100)}% ${t(lang, 'pet_bonus_atk')}`);
        if (totalPetBonuses.defPct > 0) summaryParts.push(`+${Math.round(totalPetBonuses.defPct * 100)}% ${t(lang, 'pet_bonus_def')}`);
        if (totalPetBonuses.hpPct > 0) summaryParts.push(`+${Math.round(totalPetBonuses.hpPct * 100)}% ${t(lang, 'pet_bonus_hp')}`);
        if (totalPetBonuses.goldPct > 0) summaryParts.push(`+${Math.round(totalPetBonuses.goldPct * 100)}% ${t(lang, 'pet_bonus_gold')}`);
        if (totalPetBonuses.xpPct > 0) summaryParts.push(`+${Math.round(totalPetBonuses.xpPct * 100)}% ${t(lang, 'pet_bonus_xp')}`);
        if (totalPetBonuses.offlinePct > 0) summaryParts.push(`+${Math.round(totalPetBonuses.offlinePct * 100)}% ${t(lang, 'pet_bonus_offline')}`);

        return (
          <div className="nw-scroll flex-1 p-3 space-y-2.5">
            {/* Permanent Passive Summary Card */}
            <div className="nw-panel rounded-xl p-3 space-y-1.5" style={{borderColor: 'var(--nw-border-strong)'}}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold" style={{color: 'var(--nw-accent)'}}>
                  {t(lang, 'pet_passive_title')}
                </span>
                <span className="font-mono-num text-[11px] font-bold" style={{color: 'var(--nw-heal)'}}>
                  {unlockedPetsCount}/{PET_DEFINITIONS.length}
                </span>
              </div>
              <div className="text-[11px] font-mono-num font-semibold" style={{color: 'var(--nw-text)'}}>
                {summaryParts.length > 0 ? summaryParts.join(' · ') : '—'}
              </div>
              <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'pet_passive_note')} {t(lang, 'pet_online_only_note')}
              </div>
            </div>

            {/* Pet Bulk Upgrade Multiplier Row */}
            <div className="nw-panel rounded-xl px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'pet_bulk_label')}
              </span>
              <BulkMultiplierButton engine={engine} lang={lang} />
            </div>

            {PET_DEFINITIONS.map((pet) => {
              const st = save.pets[pet.id];
              const isCompanion = save.activePetId === pet.id;
              const sc = petBonusScale(st?.level ?? 1);
              const cost = petUpgradeCost(pet.baseCost, st?.level ?? 1);
              const bulkMult = sanitizeBulkMultiplier(save.settings.bulkMultiplier);
              const petBatch = computePetUpgradeBatch(pet.baseCost, st?.level ?? 1, save.economy.currencies.gold, bulkMult);
              const killProg = getPetKillProgress(pet, save.onlineEnemyKills);
              const goalEnemyLabel = pet.unlockGoal
                ? pet.unlockGoal.enemyType === 'boss'
                  ? t(lang, 'pet_kill_boss')
                  : pet.unlockGoal.enemyType === 'any'
                    ? t(lang, 'pet_kill_any')
                    : t(lang, `enemy_${pet.unlockGoal.enemyType}`)
                : '';

              const bonuses: string[] = [];
              if (pet.bonuses.atkPct) bonuses.push(`+${Math.round(pet.bonuses.atkPct * sc * 100)}% ${t(lang, 'pet_bonus_atk')}`);
              if (pet.bonuses.defPct) bonuses.push(`+${Math.round(pet.bonuses.defPct * sc * 100)}% ${t(lang, 'pet_bonus_def')}`);
              if (pet.bonuses.hpPct) bonuses.push(`+${Math.round(pet.bonuses.hpPct * sc * 100)}% ${t(lang, 'pet_bonus_hp')}`);
              if (pet.bonuses.goldPct) bonuses.push(`+${Math.round(pet.bonuses.goldPct * sc * 100)}% ${t(lang, 'pet_bonus_gold')}`);
              if (pet.bonuses.xpPct) bonuses.push(`+${Math.round(pet.bonuses.xpPct * sc * 100)}% ${t(lang, 'pet_bonus_xp')}`);
              if (pet.bonuses.offlinePct) bonuses.push(`+${Math.round(pet.bonuses.offlinePct * sc * 100)}% ${t(lang, 'pet_bonus_offline')}`);

              return (
                <div
                  key={pet.id}
                  className="nw-panel rounded-xl p-3 space-y-2"
                  style={{borderColor: st?.unlocked ? `${pet.accent}66` : 'var(--nw-border)'}}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0"
                      style={{backgroundColor: pet.color, border: `2px solid ${pet.accent}`}}
                    >
                      <div className="w-4 h-4 rotate-45 rounded-sm" style={{backgroundColor: pet.accent}} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display text-sm font-bold">{t(lang, pet.nameKey)}</span>
                        <span className="text-[10px]" style={{color: RARITY_COLORS[pet.rarity]}}>
                          {t(lang, `rar_${pet.rarity}`)}
                        </span>
                        {st?.unlocked && (
                          <span
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                            style={{backgroundColor: 'rgba(52,211,153,0.16)', color: 'var(--nw-heal)'}}
                          >
                            {t(lang, 'pet_passive_active')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                        {st?.unlocked ? `Lv.${st.level} · ` : ''}{bonuses.join(' · ')}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      {st?.unlocked ? (
                        <>
                          <button
                            type="button"
                            onClick={() => engine.selectOrUnlockPet(pet.id)}
                            className={isCompanion ? 'nw-btn-primary px-2.5 min-h-[34px] py-1 rounded text-[11px]' : 'nw-btn-secondary px-2.5 min-h-[34px] py-1 rounded text-[11px]'}
                          >
                            {t(lang, isCompanion ? 'pet_companion_selected' : 'pet_companion')}
                          </button>
                          <button
                            type="button"
                            onClick={() => engine.upgradePet(pet.id, bulkMult)}
                            disabled={petBatch.count <= 0}
                            className="nw-btn-secondary px-2.5 min-h-[32px] py-1 rounded text-[10px] font-mono-num whitespace-nowrap"
                          >
                            {petBatch.count > 1 ? `+${petBatch.count} · ` : ''}
                            {formatCompact(petBatch.count > 0 ? petBatch.totalGold : cost)}g
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => engine.selectOrUnlockPet(pet.id)}
                          disabled={save.economy.currencies.gems < pet.unlockCostGems}
                          className="nw-btn-primary px-2.5 min-h-[38px] py-1.5 rounded text-[11px] font-mono-num"
                        >
                          {pet.unlockCostGems}💎
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Online Kill Unlock Progress Bar for Locked Pets */}
                  {!st?.unlocked && killProg && (
                    <div className="pt-1.5 border-t space-y-1" style={{borderColor: 'var(--nw-border)'}}>
                      <div className="flex items-center justify-between text-[10px] font-mono-num">
                        <span style={{color: 'var(--nw-text-muted)'}}>
                          {t(lang, 'pet_kill_goal')}: {goalEnemyLabel}
                        </span>
                        <span style={{color: 'var(--nw-accent)'}}>
                          {killProg.current}/{killProg.target}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                        <div
                          className="h-full rounded-full transition-all"
                          style={{width: `${killProg.pct}%`, backgroundColor: pet.accent}}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}
    </div>
  );
};
