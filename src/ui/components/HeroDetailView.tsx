import React, {useState} from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Footprints,
  Gem,
  Hand,
  Heart,
  Lock,
  Plus,
  Shield,
  Sparkles,
  Star,
  Sword,
  Swords,
  Trash2,
  Zap,
} from 'lucide-react';
import {BALANCE, skillNodeUpgradeCost} from '../../config/balance';
import {HERO_DEFINITIONS, HERO_IDS} from '../../config/heroes';
import {PET_DEFINITIONS} from '../../config/pets';
import {computeHeroLevelUpBatch, sanitizeBulkMultiplier} from '../../core/bulk';
import type {EquipSlot, EquipmentItem, HeroId} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {
  canLevelUpHero,
  canUpgradeStar,
  computeHeroStats,
  getHeroPower,
  getSkillResetRefund,
  isSkillNodeUnlocked,
} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {RARITY_COLORS} from '../../themes';
import {BulkMultiplierButton} from './BulkMultiplierButton';
import {HeroShowcase, PetGlyph} from './HeroShowcase';

const LEFT_SLOTS: EquipSlot[] = ['helmet', 'necklace', 'chest', 'gloves'];
const RIGHT_SLOTS: EquipSlot[] = ['weapon', 'boots', 'ring'];

const SLOT_ICON: Record<EquipSlot, React.ComponentType<{className?: string}>> = {
  weapon: Sword,
  helmet: Crown,
  chest: Shield,
  gloves: Hand,
  boots: Footprints,
  ring: Sparkles,
  necklace: Gem,
};

interface Props {
  engine: ReturnType<typeof useGameEngine>;
  heroId: HeroId;
  onSelectHero: (id: HeroId) => void;
  onBack: () => void;
  onOpenEquipment?: () => void;
}

export const HeroDetailView: React.FC<Props> = ({
  engine,
  heroId,
  onSelectHero,
  onBack,
  onOpenEquipment,
}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [detailTab, setDetailTab] = useState<'stats' | 'skills' | 'tree'>('stats');
  const [inspectedItem, setInspectedItem] = useState<EquipmentItem | null>(null);

  const def = HERO_DEFINITIONS[heroId];
  const hero = save.heroes[heroId];
  const calc = computeHeroStats(hero, save);
  const power = getHeroPower(hero, save);
  const lvlCheck = canLevelUpHero(hero, save.economy.currencies.gold);
  const bulkMult = sanitizeBulkMultiplier(save.settings.bulkMultiplier);
  const lvlBatch = computeHeroLevelUpBatch(hero, save.economy.currencies.gold, bulkMult);
  const starCheck = canUpgradeStar(hero, save.economy.currencies.gold);
  const resetInfo = getSkillResetRefund(hero);
  const inParty = save.party.includes(heroId);
  const shardsTotal = hero.shards + save.economy.currencies.heroShards;
  const canUnlock = !hero.unlocked && shardsTotal >= def.unlockShards;
  const activePet = save.activePetId
    ? PET_DEFINITIONS.find((p) => p.id === save.activePetId && save.pets[p.id]?.unlocked) ?? null
    : null;
  const featuredSkill = def.skills.find((s) => s.kind === 'ultimate') ?? def.skills[0];

  const heroIdx = HERO_IDS.indexOf(heroId);
  const handlePrevHero = () => {
    const prevIdx = (heroIdx - 1 + HERO_IDS.length) % HERO_IDS.length;
    setInspectedItem(null);
    onSelectHero(HERO_IDS[prevIdx]);
  };
  const handleNextHero = () => {
    const nextIdx = (heroIdx + 1) % HERO_IDS.length;
    setInspectedItem(null);
    onSelectHero(HERO_IDS[nextIdx]);
  };

  const itemMap = new Map(save.inventory.items.map((it) => [it.id, it]));

  const renderGearSlot = (slot: EquipSlot) => {
    const itemId = hero.equipment[slot];
    const item = itemId ? itemMap.get(itemId) ?? null : null;
    const Icon = SLOT_ICON[slot];
    const rarColor = item ? RARITY_COLORS[item.rarity] : 'var(--nw-border)';
    const isSelected = inspectedItem?.id && item?.id === inspectedItem.id;

    return (
      <button
        key={slot}
        type="button"
        onClick={() => {
          if (item) {
            setInspectedItem((prev) => (prev?.id === item.id ? null : item));
          } else {
            onOpenEquipment?.();
          }
        }}
        className="w-12 h-12 rounded-xl flex flex-col items-center justify-center relative transition-transform active:scale-95"
        style={{
          backgroundColor: item ? 'var(--nw-bg-elevated)' : 'rgba(0,0,0,0.2)',
          border: `1.5px solid ${isSelected ? 'var(--nw-accent)' : rarColor}`,
          boxShadow: item ? `inset 0 0 12px ${rarColor}22` : 'none',
        }}
        aria-label={t(lang, `slot_${slot}`)}
        title={item ? `${item.name} (+${item.upgradeLevel})` : t(lang, `slot_${slot}`)}
      >
        <Icon className="w-4 h-4" />
        <span className="font-mono-num text-[9px] mt-0.5 leading-none" style={{color: item ? rarColor : 'var(--nw-text-muted)'}}>
          {item ? `+${item.upgradeLevel}` : '—'}
        </span>
      </button>
    );
  };

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{backgroundColor: 'var(--nw-bg-base)'}}>
      {/* Top Bar: Back + Name / Power + Party Toggle */}
      <div
        className="px-3 py-2.5 flex items-center justify-between gap-2 border-b shrink-0"
        style={{backgroundColor: 'var(--nw-bg-surface)', borderColor: 'var(--nw-border)'}}
      >
        <button
          type="button"
          onClick={onBack}
          className="nw-btn-secondary w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          aria-label={t(lang, 'back')}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex-1 min-w-0 text-center">
          <div className="font-display text-sm font-bold truncate" style={{color: 'var(--nw-text)'}}>
            {def.name}
          </div>
          <div className="flex items-center justify-center gap-1.5 text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
            <span style={{color: RARITY_COLORS[def.rarity]}}>{t(lang, `rar_${def.rarity}`)}</span>
            <span aria-hidden="true">·</span>
            <span>{t(lang, `cls_${def.classKey}`)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num font-semibold" style={{color: 'var(--nw-accent)'}}>
              {formatCompact(power)}
            </span>
          </div>
        </div>

        {hero.unlocked ? (
          <button
            type="button"
            onClick={() => engine.togglePartyMember(heroId)}
            className={
              inParty
                ? 'nw-btn-primary px-2.5 h-9 rounded-xl text-[10px] flex items-center gap-1 shrink-0 whitespace-nowrap'
                : 'nw-btn-secondary px-2.5 h-9 rounded-xl text-[10px] flex items-center gap-1 shrink-0 whitespace-nowrap'
            }
          >
            {inParty ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{inParty ? t(lang, 'selected') : t(lang, 'add')}</span>
          </button>
        ) : (
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{backgroundColor: 'var(--nw-bg-elevated)', color: 'var(--nw-text-muted)'}}>
            <Lock className="w-4 h-4" />
          </div>
        )}
      </div>

      {/* Scrollable Inspect Content */}
      <div className="nw-scroll flex-1 px-3 py-3 space-y-3">
        {/* Hero Centerpiece Stage with Flanking Gear Slots */}
        <div
          className="relative rounded-2xl border p-3 overflow-hidden"
          style={{
            background: `radial-gradient(circle at 50% 42%, ${def.palette.primary}38 0%, var(--nw-bg-surface) 68%)`,
            borderColor: 'var(--nw-border-strong)',
          }}
        >
          {/* Prev / Next Hero Arrows */}
          <button
            type="button"
            onClick={handlePrevHero}
            className="nw-btn-secondary absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-lg flex items-center justify-center opacity-85 hover:opacity-100"
            aria-label={t(lang, 'prev_hero')}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNextHero}
            className="nw-btn-secondary absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-lg flex items-center justify-center opacity-85 hover:opacity-100"
            aria-label={t(lang, 'next_hero')}
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="flex items-center justify-between gap-1 px-6">
            {/* Left Gear Column */}
            <div className="flex flex-col gap-1.5 shrink-0 z-10">
              {LEFT_SLOTS.map(renderGearSlot)}
            </div>

            {/* Center Stylized Hero Illustration + Stars */}
            <div className="flex-1 flex flex-col items-center justify-center min-w-0">
              <HeroShowcase heroId={heroId} unlocked={hero.unlocked} stars={hero.stars} size={156} />
              <div className="flex items-center gap-0.5 -mt-1 z-10">
                {Array.from({length: Math.min(5, Math.max(1, hero.stars))}).map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                ))}
                {hero.stars > 5 && (
                  <span className="font-mono-num text-[11px] font-bold ml-1 text-yellow-400">
                    {hero.stars}★
                  </span>
                )}
              </div>
              {!hero.unlocked && (
                <div className="mt-1 flex items-center gap-1 text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  <Lock className="w-3 h-3" />
                  <span>{t(lang, 'pvp_locked')}</span>
                </div>
              )}
            </div>

            {/* Right Gear Column + Active Pet Slot */}
            <div className="flex flex-col gap-1.5 shrink-0 z-10">
              {RIGHT_SLOTS.map(renderGearSlot)}
              <button
                type="button"
                onClick={onBack}
                className="w-12 h-12 rounded-xl flex flex-col items-center justify-center transition-transform active:scale-95"
                style={{
                  backgroundColor: activePet ? 'var(--nw-bg-elevated)' : 'rgba(0,0,0,0.2)',
                  border: `1.5px solid ${activePet ? activePet.accent : 'var(--nw-border)'}`,
                }}
                title={activePet ? t(lang, activePet.nameKey) : t(lang, 'no_pet')}
              >
                {activePet ? (
                  <PetGlyph pet={activePet} size={28} />
                ) : (
                  <span className="text-[9px]" style={{color: 'var(--nw-text-muted)'}}>
                    {t(lang, 'no_pet')}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Selected Equipped Gear Inline Readout */}
          {inspectedItem && (
            <div
              className="mt-2.5 pt-2 border-t flex items-center justify-between gap-2 text-[11px]"
              style={{borderColor: 'var(--nw-border)'}}
            >
              <div className="min-w-0">
                <span className="font-semibold" style={{color: RARITY_COLORS[inspectedItem.rarity]}}>
                  {inspectedItem.name}
                </span>{' '}
                <span className="font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                  +{inspectedItem.upgradeLevel} · Lv.{inspectedItem.level}
                </span>
              </div>
              {onOpenEquipment && (
                <button
                  type="button"
                  onClick={onOpenEquipment}
                  className="text-[10px] font-semibold whitespace-nowrap shrink-0 underline"
                  style={{color: 'var(--nw-accent)'}}
                >
                  {t(lang, 'open_gear')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Featured Ultimate Skill Banner */}
        {featuredSkill && (
          <div className="nw-panel rounded-xl px-3 py-2.5 flex items-center gap-2.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${featuredSkill.color}22`,
                border: `1px solid ${featuredSkill.color}66`,
                color: featuredSkill.color,
              }}
            >
              <Flame className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold truncate" style={{color: featuredSkill.color}}>
                  {t(lang, featuredSkill.nameKey)}
                </span>
                <span className="text-[10px] shrink-0" style={{color: 'var(--nw-text-muted)'}}>
                  {featuredSkill.kind}
                  {featuredSkill.cooldownTurns > 0 ? ` · CD ${featuredSkill.cooldownTurns}` : ''}
                </span>
              </div>
              <p className="text-[11px] line-clamp-2 mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, featuredSkill.descKey)}
              </p>
            </div>
          </div>
        )}

        {/* Horizontal Shard & Star Progress Bar */}
        <div className="nw-panel rounded-xl p-2.5 flex items-center gap-2.5">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-semibold flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-400" />
                {hero.unlocked ? `★${hero.stars} → ★${Math.min(BALANCE.maxStars, hero.stars + 1)}` : t(lang, 'unlock')}
              </span>
              <span className="font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                {hero.unlocked
                  ? `${hero.shards}/${starCheck.shardsCost}`
                  : `${shardsTotal}/${def.unlockShards}`}
              </span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
              <div
                className="h-full transition-all duration-200"
                style={{
                  width: `${Math.min(
                    100,
                    hero.unlocked
                      ? (hero.shards / Math.max(1, starCheck.shardsCost)) * 100
                      : (shardsTotal / Math.max(1, def.unlockShards)) * 100,
                  )}%`,
                  backgroundColor: 'var(--nw-accent)',
                }}
              />
            </div>
          </div>
          {hero.unlocked ? (
            <button
              type="button"
              onClick={() => engine.upgradeHeroStar(heroId)}
              disabled={!starCheck.ok}
              className="nw-btn-primary px-3 py-2 rounded-xl text-[11px] font-mono-num whitespace-nowrap shrink-0"
            >
              +★ · {formatCompact(starCheck.goldCost)}g
            </button>
          ) : (
            <button
              type="button"
              onClick={() => engine.unlockHeroWithShards(heroId)}
              disabled={!canUnlock}
              className="nw-btn-primary px-3 py-2 rounded-xl text-[11px] whitespace-nowrap shrink-0"
            >
              {t(lang, 'unlock')}
            </button>
          )}
        </div>

        {/* Detail Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl" style={{backgroundColor: 'var(--nw-bg-surface)', border: '1px solid var(--nw-border)'}}>
          {(['stats', 'skills', 'tree'] as const).map((dt) => (
            <button
              key={dt}
              type="button"
              onClick={() => setDetailTab(dt)}
              className="py-2 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap"
              style={{
                backgroundColor: detailTab === dt ? 'var(--nw-accent)' : 'transparent',
                color: detailTab === dt ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
              }}
            >
              {dt === 'stats'
                ? t(lang, 'hero_overview')
                : dt === 'skills'
                  ? t(lang, 'hero_skills')
                  : t(lang, 'hero_skill_tree')}
            </button>
          ))}
        </div>

        {/* Tab: Overview & Level Upgrade */}
        {detailTab === 'stats' && (
          <div className="nw-panel rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold">
                Lv.{hero.level}
              </span>
              <span className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'star_bonus_short')}
              </span>
            </div>

            {/* Key Combat Headline Stats */}
            <div className="grid grid-cols-2 gap-2">
              <div className="nw-panel-elevated rounded-xl p-2.5 flex items-center gap-2">
                <Swords className="w-4 h-4 shrink-0" style={{color: 'var(--nw-accent)'}} />
                <div>
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>ATK / MATK</div>
                  <div className="font-mono-num text-sm font-bold">
                    {formatCompact(Math.max(calc.stats.patk, calc.stats.matk))}
                  </div>
                </div>
              </div>
              <div className="nw-panel-elevated rounded-xl p-2.5 flex items-center gap-2">
                <Heart className="w-4 h-4 shrink-0" style={{color: 'var(--nw-danger)'}} />
                <div>
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_hp')}</div>
                  <div className="font-mono-num text-sm font-bold">
                    {formatCompact(calc.stats.maxHp)}
                  </div>
                </div>
              </div>
            </div>

            {/* Full Real Stat Breakdown */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] font-mono-num pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_patk')}</span><span>{formatCompact(calc.stats.patk)}</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_matk')}</span><span>{formatCompact(calc.stats.matk)}</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_def')}</span><span>{formatCompact(calc.stats.def)}</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_spd')}</span><span>{calc.stats.spd}</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_critChance')}</span><span>{(calc.stats.critChance * 100).toFixed(1)}%</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_critDmg')}</span><span>{(calc.stats.critDmg * 100).toFixed(0)}%</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_dodgeChance')}</span><span>{(calc.stats.dodgeChance * 100).toFixed(1)}%</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_blockChance')}</span><span>{(calc.stats.blockChance * 100).toFixed(1)}%</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_healPower')}</span><span>{(calc.stats.healPower * 100).toFixed(0)}%</span></div>
              <div className="flex justify-between"><span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'stat_effectRes')}</span><span>{(calc.stats.effectRes * 100).toFixed(1)}%</span></div>
            </div>

            {hero.unlocked && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                  <span>XP</span>
                  <span>{formatCompact(hero.xp)} / {formatCompact(lvlCheck.xpCost)}</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, (hero.xp / Math.max(1, lvlCheck.xpCost)) * 100)}%`,
                      backgroundColor: 'var(--nw-heal)',
                    }}
                  />
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => engine.levelUpHero(heroId, bulkMult)}
                    disabled={lvlBatch.count <= 0}
                    className="nw-btn-primary flex-1 min-w-0 py-3 rounded-xl text-xs font-mono-num whitespace-nowrap"
                  >
                    {t(lang, 'level_up')}
                    {lvlBatch.count > 1 ? ` +${lvlBatch.count}` : ''} ·{' '}
                    {formatCompact(lvlBatch.count > 0 ? lvlBatch.totalGold : lvlCheck.goldCost)}g
                  </button>
                  <BulkMultiplierButton engine={engine} lang={lang} className="py-3 min-h-[40px]" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab: Skills */}
        {detailTab === 'skills' && (
          <div className="space-y-2">
            {def.skills.map((sk) => (
              <div key={sk.id} className="nw-panel rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold" style={{color: sk.color}}>
                    {t(lang, sk.nameKey)}
                  </span>
                  <span className="text-[10px] shrink-0" style={{color: 'var(--nw-text-muted)'}}>
                    {sk.kind}
                    {sk.cooldownTurns > 0 ? ` · CD ${sk.cooldownTurns}` : ''}
                  </span>
                </div>
                <p className="text-[11px] mt-1" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, sk.descKey)}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Tab: 9-Node Skill Tree */}
        {detailTab === 'tree' && (
          <div className="nw-panel rounded-2xl p-3 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {def.skillTree.map((node) => {
                const unlocked = isSkillNodeUnlocked(hero, node);
                const lvl = hero.skillLevels[node.id] ?? 0;
                const cost = skillNodeUpgradeCost(node.baseCost, node.costScale, lvl);
                const canBuy =
                  hero.unlocked &&
                  unlocked &&
                  lvl < node.maxLevel &&
                  save.economy.currencies.gold >= cost;

                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => engine.upgradeSkillNode(heroId, node.id)}
                    disabled={!canBuy}
                    className="nw-panel-elevated p-2.5 rounded-xl text-center space-y-1 transition-transform active:scale-95"
                    style={{
                      opacity: unlocked ? 1 : 0.45,
                      borderColor: lvl > 0 ? 'var(--nw-border-strong)' : 'var(--nw-border)',
                    }}
                  >
                    <div className="text-[11px] font-semibold leading-tight">
                      {t(lang, node.nameKey)}
                    </div>
                    <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-accent)'}}>
                      {lvl}/{node.maxLevel}
                    </div>
                    <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                      {lvl >= node.maxLevel ? 'MAX' : `${formatCompact(cost)}g`}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => engine.autoAllocateSkillTree(heroId, 'gems')}
                disabled={!hero.unlocked}
                className="nw-btn-secondary py-2 rounded-xl flex items-center justify-center gap-1"
              >
                <Zap className="w-3.5 h-3.5" /> {t(lang, 'auto_allocate')} ({BALANCE.autoSkillGemCost}💎)
              </button>
              <button
                type="button"
                onClick={() => engine.autoAllocateSkillTree(heroId, 'ad')}
                disabled={!hero.unlocked}
                className="nw-btn-primary py-2 rounded-xl"
              >
                {t(lang, 'auto_allocate')} (Ad)
              </button>
            </div>

            {resetInfo.points > 0 && (
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => engine.resetSkillTree(heroId, 'gold')}
                  className="nw-btn-secondary py-2 rounded-xl flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> {formatCompact(resetInfo.points * BALANCE.skillResetGoldPerPoint)}g
                </button>
                <button
                  type="button"
                  onClick={() => engine.resetSkillTree(heroId, 'gems')}
                  className="nw-btn-secondary py-2 rounded-xl"
                >
                  {BALANCE.skillResetGemCost}💎
                </button>
                <button
                  type="button"
                  onClick={() => engine.resetSkillTree(heroId, 'ad')}
                  className="nw-btn-secondary py-2 rounded-xl"
                >
                  {t(lang, 'reset_ad')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
