import React, {useState} from 'react';
import {Flame, Gem, Hammer, Lock, Shield, Sparkles, Unlock, Wand2} from 'lucide-react';
import {RARITY_ORDER} from '../../config/balance';
import {EQUIP_SLOTS} from '../../config/equipment';
import {HERO_DEFINITIONS} from '../../config/heroes';
import type {EquipSlot, EquipmentItem, HeroId, Rarity} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {
  SYNTHESIS_CUBE_CRAFT_LEVEL,
  buildSynthesisPreview,
  furnaceYield,
  getCubeCraftCost,
  getCubeXpForNextLevel,
  getFurnaceCubeXp,
  getNextRarity,
  getUpgradeCost,
  type SynthesisMode,
} from '../../equipment/equipmentSystem';
import {
  compareEquipmentStats,
  computeItemEffectiveStats,
  formatEquipStatValue,
  getHeroEquipmentScore,
} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {
  filterAndSortInventory,
  getEquippedItemIds,
  getHeroShardStacks,
  getNextInventoryUpgrade,
  isItemProtected,
  stackRunesByKind,
} from '../../inventory/inventorySystem';
import {t} from '../../localization';
import {RARITY_COLORS} from '../../themes';
import {BannerAdSlot} from '../components/BannerAdSlot';
import {AccountRuneTreePanel} from '../components/AccountRuneTreePanel';
import {CaveForgeModal} from '../components/CaveForgeModal';
import {HeroPortrait} from '../components/HeroPortrait';
import {EquipmentSlotSvg} from '../components/LootCardDeckOverlay';
import {Modal} from '../components/Modal';

export const EquipmentScreen: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [heroId, setHeroId] = useState<HeroId>(save.party[0] ?? 'demirkan');
  const [subTab, setSubTab] = useState<'vault' | 'runes' | 'shards'>('vault');
  const [runeView, setRuneView] = useState<'tree' | 'socket'>('tree');
  const [furnaceOpen, setFurnaceOpen] = useState(false);
  const [synthMode, setSynthMode] = useState<SynthesisMode>(3);
  const [synthPreviewRarity, setSynthPreviewRarity] = useState<Rarity | null>(null);
  const [smeltPreviewItem, setSmeltPreviewItem] = useState<EquipmentItem | null>(null);
  const [slotFilter, setSlotFilter] = useState<EquipSlot | 'all'>('all');
  const [rarityFilter, setRarityFilter] = useState<Rarity | 'all'>('all');
  const [sortBy, setSortBy] = useState<'score' | 'rarity' | 'level'>('score');
  const [inspectItem, setInspectItem] = useState<EquipmentItem | null>(null);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [forgeInitialMode, setForgeInitialMode] = useState<'synthesis' | 'upgrade'>('synthesis');
  const [forgeInitialRarity, setForgeInitialRarity] = useState<Rarity>('common');
  const [forgeInitialItemId, setForgeInitialItemId] = useState<string | null>(null);

  const unlockedHeroes = Object.values(save.heroes).filter((h) => h.unlocked);
  const currentHero = save.heroes[heroId]?.unlocked ? save.heroes[heroId] : save.heroes[save.party[0] ?? 'demirkan'];
  const equippedIds = getEquippedItemIds(save.heroes);
  const vaultItems = save.inventory.items.filter((i) => !equippedIds.has(i.id));
  const filtered = filterAndSortInventory(vaultItems, {slot: slotFilter, rarity: rarityFilter, sort: sortBy});
  const stackedRunes = stackRunesByKind(save.inventory.runes);
  const heroShards = getHeroShardStacks(save.heroes);
  const invUpgrade = getNextInventoryUpgrade(save.inventory);
  const vaultFull = vaultItems.length >= save.inventory.capacity;

  const formatStatsLine = (item: EquipmentItem) => {
    const s = computeItemEffectiveStats(item);
    return Object.entries(s)
      .filter(([, v]) => typeof v === 'number' && v > 0)
      .map(([k, v]) => {
        const isPct =
          k === 'critChance' ||
          k === 'critDmg' ||
          k === 'dodgeChance' ||
          k === 'blockChance' ||
          k === 'healPower' ||
          k === 'effectRes';
        return `${t(lang, `stat_${k}`)} +${isPct ? `${(Number(v) * 100).toFixed(1)}%` : Math.round(Number(v))}`;
      })
      .join(' · ');
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Streamlined 3-Category Tabs: Kasa / Rünler / Shardlar */}
      <div className="flex gap-1.5 p-3 pb-2 border-b shrink-0" style={{borderColor: 'var(--nw-border)'}}>
        {(['vault', 'runes', 'shards'] as const).map((tab) => {
          const active = subTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setSubTab(tab)}
              className="flex-1 min-h-[44px] py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: active ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                color: active ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
              }}
            >
              {tab === 'vault' && <Shield className="w-3.5 h-3.5" />}
              {tab === 'runes' && <Sparkles className="w-3.5 h-3.5" />}
              {tab === 'shards' && <Gem className="w-3.5 h-3.5" />}
              <span>
                {tab === 'vault'
                  ? t(lang, 'eq_vault')
                  : tab === 'runes'
                    ? t(lang, 'eq_runes')
                    : t(lang, 'eq_shards_tab')}
              </span>
            </button>
          );
        })}
      </div>

      <div className="nw-scroll flex-1 p-3 space-y-3">
        {/* Authorized Banner placement (Equipment screen only) */}
        <BannerAdSlot placement="equipment" lang={lang} />

        {/* Hero Selector + 7 Equipped Gear Slots */}
        <div className="nw-panel rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {unlockedHeroes.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setHeroId(h.id)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap min-h-[36px] flex items-center gap-1.5"
                  style={{
                    backgroundColor: currentHero.id === h.id ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                    color: currentHero.id === h.id ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: save.party.includes(h.id) ? 'var(--nw-heal)' : 'transparent',
                      border: save.party.includes(h.id) ? 'none' : '1px solid currentColor',
                      opacity: save.party.includes(h.id) ? 1 : 0.45,
                    }}
                  />
                  <span>{HERO_DEFINITIONS[h.id].name}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => engine.autoEquipHero(currentHero.id)}
              className="nw-btn-primary px-2.5 py-1.5 min-h-[36px] rounded-lg text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3 h-3" /> {t(lang, 'eq_auto_equip')}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {EQUIP_SLOTS.map((slot) => {
              const id = currentHero.equipment[slot];
              const item = id ? save.inventory.items.find((i) => i.id === id) ?? null : null;
              const rColor = item ? RARITY_COLORS[item.rarity] : 'var(--nw-border)';
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => item && setInspectItem(item)}
                  className="nw-vault-cell rounded-lg p-1.5 text-left min-h-[68px] flex flex-col justify-between overflow-hidden"
                  style={{
                    borderColor: rColor,
                    boxShadow: item ? `inset 0 0 12px ${rColor}22` : undefined,
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <EquipmentSlotSvg
                      slot={slot}
                      color={item ? rColor : '#7e869c'}
                      className="w-5 h-5 shrink-0"
                    />
                    {item && isItemProtected(item) && (
                      <Lock className="w-2.5 h-2.5 shrink-0" style={{color: 'var(--nw-accent)'}} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[9px] truncate" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, `slot_${slot}`)}
                    </div>
                    <div
                      className="text-[10px] font-semibold truncate"
                      style={{color: item ? rColor : 'var(--nw-text-muted)'}}
                    >
                      {item ? `${item.upgradeLevel ? `+${item.upgradeLevel} ` : ''}${item.name}` : '—'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab 1: Futuristic Slotted Energy Vault (Korunan Ekipmanlar) */}
        {subTab === 'vault' && (
          <>
            <div className="nw-panel rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-display text-xs font-bold truncate">
                    {t(lang, 'eq_vault_title')}
                  </div>
                  <div className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {vaultItems.length} / {save.inventory.capacity}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {save.inventory.overflowQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={engine.claimOverflowItems}
                      className="nw-btn-primary px-2 py-1.5 rounded-lg text-[10px]"
                    >
                      {t(lang, 'eq_claim_overflow')} ({save.inventory.overflowQueue.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={engine.upgradeInventoryCap}
                    disabled={!invUpgrade.canUpgrade || save.economy.currencies.gold < invUpgrade.cost}
                    className="nw-btn-secondary px-2.5 py-1.5 rounded-lg text-[10px] font-mono-num"
                  >
                    {invUpgrade.canUpgrade
                      ? `${t(lang, 'eq_upgrade_inv')} · ${formatCompact(invUpgrade.cost)}g`
                      : 'MAX 64'}
                  </button>
                </div>
              </div>

              {vaultFull && (
                <div className="text-[11px]" style={{color: 'var(--nw-danger)'}}>
                  {t(lang, 'eq_full_warning')}
                </div>
              )}
              {!save.inventory.level5BonusGranted && (
                <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'eq_lvl5_note')}
                </div>
              )}

              {/* Filters */}
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <select
                  value={slotFilter}
                  onChange={(e) => setSlotFilter(e.target.value as EquipSlot | 'all')}
                  className="nw-panel-elevated rounded-lg px-2 py-2 text-[11px]"
                >
                  <option value="all">{t(lang, 'eq_filter_all')}</option>
                  {EQUIP_SLOTS.map((s) => (
                    <option key={s} value={s}>
                      {t(lang, `slot_${s}`)}
                    </option>
                  ))}
                </select>
                <select
                  value={rarityFilter}
                  onChange={(e) => setRarityFilter(e.target.value as Rarity | 'all')}
                  className="nw-panel-elevated rounded-lg px-2 py-2 text-[11px]"
                >
                  <option value="all">{t(lang, 'eq_filter_all')}</option>
                  {RARITY_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {t(lang, `rar_${r}`)}
                    </option>
                  ))}
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'score' | 'rarity' | 'level')}
                  className="nw-panel-elevated rounded-lg px-2 py-2 text-[11px]"
                >
                  <option value="score">Score</option>
                  <option value="rarity">Rarity</option>
                  <option value="level">Level</option>
                </select>
              </div>

              {/* Bulk Sell + 3D Cave Forge + Furnace toggle */}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => engine.bulkSellByMaxRarity('common')}
                  className="nw-btn-secondary flex-1 py-2 rounded-lg text-[10px] truncate"
                >
                  {t(lang, 'eq_bulk_sell')} ≤ {t(lang, 'rar_common')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgeInitialMode('synthesis');
                    setForgeInitialRarity('common');
                    setForgeInitialItemId(null);
                    setForgeOpen(true);
                  }}
                  className="nw-btn-primary px-2.5 py-2 rounded-lg text-[10px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <Hammer className="w-3 h-3" />
                  <span>{t(lang, 'forge_open_btn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFurnaceOpen((prev) => !prev)}
                  className="px-2.5 py-2 rounded-lg text-[10px] font-semibold border flex items-center gap-1 shrink-0 whitespace-nowrap"
                  style={{
                    backgroundColor: furnaceOpen ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                    color: furnaceOpen ? 'var(--nw-accent-text)' : 'var(--nw-text)',
                    borderColor: furnaceOpen ? 'var(--nw-accent)' : 'var(--nw-border)',
                  }}
                >
                  <Flame className="w-3 h-3" />
                  <span>{t(lang, 'eq_furnace')}</span>
                </button>
              </div>
            </div>

            {/* Expandable Furnace & Alchemy Cube Drawer (3->1 / 9->1 Preview + Cube Craft) */}
            {furnaceOpen && (() => {
              const cube = save.inventory.cube ?? {level: 1, xp: 0, totalSmelted: 0, totalSynthesized: 0};
              const nextCubeXp = getCubeXpForNextLevel(cube.level);
              const cubePct = Math.min(100, Math.round((cube.xp / Math.max(1, nextCubeXp)) * 100));
              const craftCost = getCubeCraftCost(save.dungeon.highestFloor);
              const craftUnlocked = cube.level >= SYNTHESIS_CUBE_CRAFT_LEVEL;
              const canAffordCraft =
                craftUnlocked &&
                save.economy.currencies.gold >= craftCost.gold &&
                save.economy.currencies.runeStones >= craftCost.runeStones;

              return (
                <div className="nw-panel rounded-xl p-3 space-y-3" style={{borderColor: 'var(--nw-border-strong)'}}>
                  {/* Cube Level & XP Header */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-display text-xs font-bold flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                        <span>{t(lang, 'cube_title')}</span>
                      </div>
                      <span className="font-mono-num text-[11px] font-bold" style={{color: 'var(--nw-accent)'}}>
                        {t(lang, 'cube_level_short')} {cube.level} · {cube.xp}/{nextCubeXp}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                      <div
                        className="h-full transition-all duration-300"
                        style={{width: `${cubePct}%`, backgroundColor: 'var(--nw-accent)'}}
                      />
                    </div>
                  </div>

                  {/* Mode Selector: 3->1 vs 9->1 Cube Synthesis */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      {([3, 9] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSynthMode(m)}
                          className="min-h-[38px] rounded-lg text-[11px] font-semibold border"
                          style={{
                            backgroundColor: synthMode === m ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                            color: synthMode === m ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                            borderColor: synthMode === m ? 'var(--nw-accent)' : 'var(--nw-border)',
                          }}
                        >
                          {m === 3 ? t(lang, 'cube_mode_3') : t(lang, 'cube_mode_9')}
                        </button>
                      ))}
                    </div>
                    {synthMode === 9 && (
                      <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, 'cube_mode_9_note')}
                      </div>
                    )}
                    <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'cube_safe_note')}
                    </div>
                  </div>

                  {/* Synthesis Rarity Buttons (open preview before consuming!) */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {RARITY_ORDER.filter((r) => getNextRarity(r) !== null).map((r) => {
                      const count = vaultItems.filter((i) => i.rarity === r && !isItemProtected(i)).length;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setSynthPreviewRarity(r)}
                          disabled={count < synthMode}
                          className="nw-btn-secondary min-h-[38px] py-2 px-2.5 rounded-lg text-[11px] flex items-center justify-between"
                        >
                          <span style={{color: RARITY_COLORS[r]}}>{t(lang, `rar_${r}`)}</span>
                          <span className="font-mono-num">{count}/{synthMode}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Random Cube Crafting (unlocks Cube Lv.2) */}
                  <div className="pt-2 border-t space-y-1.5" style={{borderColor: 'var(--nw-border)'}}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold">{t(lang, 'cube_craft_title')}</span>
                      <span className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                        {formatCompact(craftCost.gold)}g · {craftCost.runeStones} {t(lang, 'cur_runeStones')}
                      </span>
                    </div>
                    {!craftUnlocked ? (
                      <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, 'cube_craft_locked')}
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={!canAffordCraft}
                            onClick={() => engine.craftCubeEquipment('any')}
                            className="nw-btn-primary min-h-[38px] rounded-lg text-[11px]"
                          >
                            {t(lang, 'cube_craft_any')}
                          </button>
                          <button
                            type="button"
                            disabled={!canAffordCraft}
                            onClick={() => engine.craftCubeEquipment('accessory')}
                            className="nw-btn-secondary min-h-[38px] rounded-lg text-[11px]"
                          >
                            {t(lang, 'cube_craft_accessory')}
                          </button>
                        </div>
                        <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                          {t(lang, 'cube_craft_note')}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Individual Smelt List (opens preview modal before consuming!) */}
                  {vaultItems.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t" style={{borderColor: 'var(--nw-border)'}}>
                      {vaultItems.map((item) => {
                        const y = furnaceYield(item);
                        const xpGain = getFurnaceCubeXp(item);
                        const locked = isItemProtected(item);
                        return (
                          <div
                            key={item.id}
                            className="nw-panel-elevated rounded-lg p-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div
                                className="text-xs font-semibold truncate flex items-center gap-1"
                                style={{color: RARITY_COLORS[item.rarity]}}
                              >
                                {locked && <Lock className="w-3 h-3 shrink-0" style={{color: 'var(--nw-accent)'}} />}
                                <span className="truncate">{item.name}</span>
                              </div>
                              <div className="text-[10px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                                +{y.gold}g · +{y.runeStones} {t(lang, 'cur_runeStones')} · +{xpGain} {t(lang, 'cube_xp')}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => setSmeltPreviewItem(item)}
                              className="nw-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] shrink-0 disabled:opacity-40"
                            >
                              {locked ? t(lang, 'eq_locked_tag') : t(lang, 'cube_confirm_smelt')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Futuristic Slotted Energy Vault Grid */}
            {filtered.length === 0 ? (
              <div className="nw-panel rounded-xl text-center text-xs py-8 px-4" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'eq_vault_empty')}
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {filtered.map((item) => {
                  const rColor = RARITY_COLORS[item.rarity];
                  const locked = isItemProtected(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setInspectItem(item)}
                      className="nw-vault-cell aspect-square rounded-xl p-1.5 flex flex-col items-center justify-between overflow-hidden"
                      style={{
                        borderColor: rColor,
                        boxShadow: `inset 0 0 14px ${rColor}24, 0 4px 10px rgba(0,0,0,0.28)`,
                      }}
                    >
                      <div className="w-full flex items-center justify-between text-[9px] leading-none">
                        <span className="font-mono-num font-bold" style={{color: 'var(--nw-text-muted)'}}>
                          {item.upgradeLevel ? `+${item.upgradeLevel}` : `L${item.level}`}
                        </span>
                        {locked ? (
                          <Lock className="w-2.5 h-2.5" style={{color: 'var(--nw-accent)'}} />
                        ) : item.relicEffect ? (
                          <Sparkles className="w-2.5 h-2.5" style={{color: RARITY_COLORS.relic}} />
                        ) : null}
                      </div>

                      <EquipmentSlotSvg slot={item.slot} color={rColor} className="w-8 h-8" />

                      <div className="w-full text-center leading-tight">
                        <div
                          className="text-[9px] font-semibold truncate"
                          style={{color: rColor}}
                        >
                          {item.name}
                        </div>
                        <div
                          className="text-[8px] font-mono-num"
                          style={{color: 'var(--nw-text-muted)'}}
                        >
                          {Math.round(getHeroEquipmentScore(item))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Tab 2: Account Rune Tree + Stacked Gear Runes */}
        {subTab === 'runes' && (
          <div className="space-y-3">
            <div
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border"
              style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}
            >
              <button
                type="button"
                onClick={() => setRuneView('tree')}
                className="min-h-[38px] rounded-lg text-[11px] font-bold transition-colors"
                style={{
                  backgroundColor: runeView === 'tree' ? 'var(--nw-accent)' : 'transparent',
                  color: runeView === 'tree' ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                }}
              >
                {t(lang, 'rune_tree_title')}
              </button>
              <button
                type="button"
                onClick={() => setRuneView('socket')}
                className="min-h-[38px] rounded-lg text-[11px] font-bold transition-colors"
                style={{
                  backgroundColor: runeView === 'socket' ? 'var(--nw-accent)' : 'transparent',
                  color: runeView === 'socket' ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                }}
              >
                {t(lang, 'rune_tree_socket_tab')}
              </button>
            </div>

            {runeView === 'tree' ? (
              <AccountRuneTreePanel engine={engine} />
            ) : (
              <>
            <div className="nw-panel rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold">{t(lang, 'cur_runeStones')}</span>
                <span className="font-mono-num font-bold" style={{color: 'var(--nw-info)'}}>
                  {save.economy.currencies.runeStones}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => engine.craftRune(tier)}
                    disabled={save.economy.currencies.runeStones < tier * 6}
                    className="nw-btn-primary min-h-[44px] py-2 rounded-lg text-[11px] font-mono-num"
                  >
                    T{tier} · {tier * 6}
                  </button>
                ))}
              </div>
              <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'eq_rune_socket_hint')}
              </div>
            </div>

            {stackedRunes.length === 0 ? (
              <div className="nw-panel rounded-xl text-center text-xs py-8 px-4" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'eq_runes_empty')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {stackedRunes.map((group) => (
                  <div
                    key={group.key}
                    className="nw-panel rounded-xl p-3 flex items-center justify-between gap-2"
                    style={{borderColor: 'var(--nw-border-strong)'}}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'var(--nw-bg-elevated)',
                          borderColor: 'var(--nw-info)',
                        }}
                      >
                        <Sparkles className="w-4 h-4" style={{color: 'var(--nw-info)'}} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{group.name}</div>
                        <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                          T{group.tier} · {t(lang, `stat_${group.stat}`)} +
                          {group.stat === 'critChance' || group.stat === 'healPower'
                            ? `${(group.value * 100).toFixed(0)}%`
                            : group.value}
                        </div>
                      </div>
                    </div>
                    <span
                      className="font-mono-num text-sm font-bold px-2.5 py-1 rounded-lg border shrink-0"
                      style={{
                        backgroundColor: 'var(--nw-bg-elevated)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-accent)',
                      }}
                    >
                      ×{group.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
              </>
            )}
          </div>
        )}

        {/* Tab 3: Shards (Global + Per-Hero Stacks + Rune Stones) */}
        {subTab === 'shards' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="nw-panel rounded-xl p-3 space-y-1">
                <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'eq_global_shards')}
                </div>
                <div className="font-mono-num text-lg font-bold" style={{color: 'var(--nw-accent)'}}>
                  {formatCompact(save.economy.currencies.heroShards)}
                </div>
              </div>
              <div className="nw-panel rounded-xl p-3 space-y-1">
                <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'cur_runeStones')}
                </div>
                <div className="font-mono-num text-lg font-bold" style={{color: 'var(--nw-info)'}}>
                  {formatCompact(save.economy.currencies.runeStones)}
                </div>
              </div>
            </div>

            <div className="nw-panel rounded-xl p-3 space-y-2.5">
              <div className="font-display text-xs font-bold">{t(lang, 'eq_hero_shards_title')}</div>
              {heroShards.length === 0 ? (
                <div className="text-xs py-4 text-center" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'eq_no_shards')}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {heroShards.map(({heroId: hid, count}) => (
                    <div
                      key={hid}
                      className="nw-panel-elevated rounded-xl p-2 flex items-center gap-2 border"
                      style={{borderColor: 'var(--nw-border)'}}
                    >
                      <HeroPortrait heroId={hid} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{HERO_DEFINITIONS[hid].name}</div>
                        <div className="font-mono-num text-[11px] font-bold" style={{color: 'var(--nw-accent)'}}>
                          ×{formatCompact(count)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Item Detail / Upgrade / Compare / Lock-Protect / Rune Modal */}
      <Modal
        open={Boolean(inspectItem)}
        title={
          inspectItem
            ? `${inspectItem.name}${inspectItem.upgradeLevel ? ` +${inspectItem.upgradeLevel}` : ''}`
            : ''
        }
        onClose={() => setInspectItem(null)}
      >
        {inspectItem &&
          (() => {
            const live = save.inventory.items.find((i) => i.id === inspectItem.id) ?? inspectItem;
            const isEq = equippedIds.has(live.id);
            const isEqOnCurrent = currentHero.equipment[live.slot] === live.id;
            const upCost = getUpgradeCost(live);
            const protectedItem = isItemProtected(live);
            const currentEquippedItem = currentHero.equipment[live.slot]
              ? save.inventory.items.find((i) => i.id === currentHero.equipment[live.slot]) ?? null
              : null;
            const diffRows = !isEqOnCurrent ? compareEquipmentStats(live, currentEquippedItem) : [];
            const stackedModalRunes = stackRunesByKind(save.inventory.runes);

            return (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'var(--nw-bg-elevated)',
                      borderColor: RARITY_COLORS[live.rarity],
                    }}
                  >
                    <EquipmentSlotSvg
                      slot={live.slot}
                      color={RARITY_COLORS[live.rarity]}
                      className="w-8 h-8"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold" style={{color: RARITY_COLORS[live.rarity]}}>
                      {t(lang, `rar_${live.rarity}`)} · {t(lang, `slot_${live.slot}`)} · Lv.{live.level}
                    </div>
                    <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'eq_guaranteed')}
                      {live.locked ? ` · ${t(lang, 'eq_locked_tag')}` : ''}
                      {live.protected ? ` · ${t(lang, 'eq_protected_tag')}` : ''}
                    </div>
                  </div>
                </div>

                {/* Lock & Protect Controls */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => engine.toggleItemLock(live.id)}
                    className="nw-btn-secondary py-2 rounded-lg text-[11px] flex items-center justify-center gap-1.5"
                    style={{
                      borderColor: live.locked ? 'var(--nw-accent)' : undefined,
                      color: live.locked ? 'var(--nw-accent)' : undefined,
                    }}
                  >
                    {live.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>{live.locked ? t(lang, 'eq_unlock') : t(lang, 'eq_lock')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => engine.toggleItemProtected(live.id)}
                    className="nw-btn-secondary py-2 rounded-lg text-[11px] flex items-center justify-center gap-1.5"
                    style={{
                      borderColor: live.protected ? 'var(--nw-heal)' : undefined,
                      color: live.protected ? 'var(--nw-heal)' : undefined,
                    }}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>{live.protected ? t(lang, 'eq_unprotect') : t(lang, 'eq_protect')}</span>
                  </button>
                </div>

                {/* Stats + Comparison */}
                <div className="nw-panel-elevated p-3 rounded-lg space-y-1.5">
                  <div>{formatStatsLine(live)}</div>
                  {live.relicEffect && (
                    <div className="font-semibold pt-1" style={{color: RARITY_COLORS.relic}}>
                      {t(lang, 'loot_relic_bonus')}: {t(lang, live.relicEffect.labelKey)}
                    </div>
                  )}
                  {!isEqOnCurrent && diffRows.length > 0 && (
                    <div className="pt-2 mt-1 border-t space-y-1" style={{borderColor: 'var(--nw-border)'}}>
                      <div className="text-[10px] font-semibold" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, 'loot_stat_diff')} vs {HERO_DEFINITIONS[currentHero.id].name}
                      </div>
                      {diffRows.map((row) => (
                        <div key={row.stat} className="flex justify-between text-[11px]">
                          <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, `stat_${row.stat}`)}</span>
                          <span
                            className="font-mono-num font-bold"
                            style={{
                              color:
                                row.delta > 0
                                  ? 'var(--nw-heal)'
                                  : row.delta < 0
                                    ? 'var(--nw-danger)'
                                    : 'var(--nw-text-muted)',
                            }}
                          >
                            {row.delta > 0 ? '▲ +' : row.delta < 0 ? '▼ ' : '• '}
                            {formatEquipStatValue(row.delta, row.isPct)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {isEqOnCurrent ? (
                    <button
                      type="button"
                      onClick={() => {
                        engine.unequipItem(currentHero.id, live.slot);
                        setInspectItem(null);
                      }}
                      className="nw-btn-secondary py-2 rounded-lg"
                    >
                      {t(lang, 'unequip')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        engine.equipItem(currentHero.id, live.id);
                        setInspectItem(null);
                      }}
                      className="nw-btn-primary py-2 rounded-lg"
                    >
                      {t(lang, 'equip')} ({HERO_DEFINITIONS[currentHero.id].name})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setInspectItem(null);
                      setForgeInitialMode('upgrade');
                      setForgeInitialItemId(live.id);
                      setForgeOpen(true);
                    }}
                    className="nw-btn-secondary py-2 rounded-lg font-mono-num flex items-center justify-center gap-1"
                  >
                    <Hammer className="w-3 h-3" style={{color: 'var(--nw-accent)'}} />
                    <span>{t(lang, 'upgrade')} · {formatCompact(upCost)}g</span>
                  </button>
                </div>

                {/* Rune socketing (stacked) */}
                <div className="border-t pt-2 space-y-1.5" style={{borderColor: 'var(--nw-border)'}}>
                  {live.rune ? (
                    <div className="flex items-center justify-between">
                      <span>{live.rune.name}</span>
                      <button
                        type="button"
                        onClick={() => engine.removeRune(live.id)}
                        className="nw-btn-secondary px-2 py-1 rounded text-[10px]"
                      >
                        {t(lang, 'eq_remove_rune')} (100g)
                      </button>
                    </div>
                  ) : stackedModalRunes.length > 0 ? (
                    <div className="space-y-1">
                      <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, 'eq_insert_rune')}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {stackedModalRunes.slice(0, 6).map((g) => (
                          <button
                            key={g.key}
                            type="button"
                            onClick={() => engine.socketRune(live.id, g.ids[0])}
                            className="nw-btn-secondary px-2 py-1.5 rounded text-[10px]"
                          >
                            {g.name} ×{g.count}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                {!isEq && (
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
                    <button
                      type="button"
                      disabled={protectedItem}
                      onClick={() => {
                        engine.sellItem(live.id);
                        setInspectItem(null);
                      }}
                      className="nw-btn-secondary py-2 rounded-lg font-mono-num disabled:opacity-40"
                    >
                      {t(lang, 'sell')} (+{live.sellValue}g)
                    </button>
                    <button
                      type="button"
                      disabled={protectedItem}
                      onClick={() => {
                        setInspectItem(null);
                        setSmeltPreviewItem(live);
                      }}
                      className="nw-btn-secondary py-2 rounded-lg disabled:opacity-40"
                    >
                      {t(lang, 'cube_confirm_smelt')} ({t(lang, 'eq_furnace')})
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
      </Modal>

      {/* Synthesis Preview Modal (3->1 or 9->1) */}
      <Modal
        open={Boolean(synthPreviewRarity)}
        title={t(lang, 'cube_preview_title')}
        onClose={() => setSynthPreviewRarity(null)}
      >
        {synthPreviewRarity && (() => {
          const preview = buildSynthesisPreview(save.inventory.items, equippedIds, synthPreviewRarity, synthMode);
          return (
            <div className="space-y-3 text-xs">
              <div className="nw-panel-elevated p-3 rounded-lg space-y-1.5">
                <div className="flex justify-between">
                  <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'cube_target_rarity')}</span>
                  <span
                    className="font-bold"
                    style={{color: preview.targetRarity ? RARITY_COLORS[preview.targetRarity] : 'var(--nw-text)'}}
                  >
                    {preview.targetRarity ? t(lang, `rar_${preview.targetRarity}`) : '—'}
                    {preview.mode === 9 ? ` (Lv.${preview.avgLevel + 1})` : ` (Lv.${preview.avgLevel})`}
                  </span>
                </div>
                {preview.bonusRarity && (
                  <div className="flex justify-between">
                    <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'cube_double_chance')}</span>
                    <span className="font-mono-num font-bold" style={{color: RARITY_COLORS[preview.bonusRarity]}}>
                      %{Math.round(preview.chanceTwoTiers * 100)} → {t(lang, `rar_${preview.bonusRarity}`)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'cube_xp')}</span>
                  <span className="font-mono-num font-bold" style={{color: 'var(--nw-accent)'}}>
                    +{preview.cubeXpGain}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-semibold" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'cube_consumed_items')} ({preview.consumedItems.length}/{preview.requiredCount})
                </div>
                <div className="max-h-[140px] overflow-y-auto nw-scroll space-y-1 pr-0.5">
                  {preview.consumedItems.map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between px-2 py-1 rounded border text-[11px]"
                      style={{borderColor: 'var(--nw-border)', backgroundColor: 'var(--nw-bg-elevated)'}}
                    >
                      <span className="truncate font-medium" style={{color: RARITY_COLORS[it.rarity]}}>
                        {it.name}
                      </span>
                      <span className="font-mono-num text-[10px] shrink-0" style={{color: 'var(--nw-text-muted)'}}>
                        Lv.{it.level}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'cube_safe_note')}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSynthPreviewRarity(null)}
                  className="nw-btn-secondary py-2 rounded-lg"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  disabled={!preview.ok}
                  onClick={() => {
                    const targetRar = synthPreviewRarity;
                    setSynthPreviewRarity(null);
                    setForgeInitialMode('synthesis');
                    setForgeInitialRarity(targetRar);
                    setForgeInitialItemId(null);
                    setForgeOpen(true);
                  }}
                  className="nw-btn-primary py-2 rounded-lg flex items-center justify-center gap-1.5"
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>{t(lang, 'cube_confirm_synth')} ({synthMode}→1)</span>
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Smelt Preview Modal */}
      <Modal
        open={Boolean(smeltPreviewItem)}
        title={t(lang, 'cube_smelt_preview_title')}
        onClose={() => setSmeltPreviewItem(null)}
      >
        {smeltPreviewItem && (() => {
          const y = furnaceYield(smeltPreviewItem);
          const xpGain = getFurnaceCubeXp(smeltPreviewItem);
          return (
            <div className="space-y-3 text-xs">
              <div className="nw-panel-elevated p-3 rounded-lg space-y-1.5">
                <div className="font-semibold" style={{color: RARITY_COLORS[smeltPreviewItem.rarity]}}>
                  {smeltPreviewItem.name} · Lv.{smeltPreviewItem.level}
                </div>
                <div className="font-mono-num flex flex-wrap gap-3 pt-1">
                  <span style={{color: 'var(--nw-accent)'}}>+{y.gold}g</span>
                  <span style={{color: 'var(--nw-info)'}}>+{y.runeStones} {t(lang, 'cur_runeStones')}</span>
                  <span style={{color: 'var(--nw-heal)'}}>+{xpGain} {t(lang, 'cube_xp')}</span>
                </div>
              </div>
              <p className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'cube_safe_note')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSmeltPreviewItem(null)}
                  className="nw-btn-secondary py-2 rounded-lg"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  disabled={isItemProtected(smeltPreviewItem)}
                  onClick={() => {
                    engine.furnaceItem(smeltPreviewItem.id);
                    setSmeltPreviewItem(null);
                  }}
                  className="nw-btn-primary py-2 rounded-lg"
                >
                  {t(lang, 'cube_confirm_smelt')}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* 3D Cave Forge Scene (Synthesis & Upgrade) */}
      <CaveForgeModal
        open={forgeOpen}
        engine={engine}
        initialMode={forgeInitialMode}
        initialRarity={forgeInitialRarity}
        initialItemId={forgeInitialItemId}
        onClose={() => setForgeOpen(false)}
      />
    </div>
  );
};

