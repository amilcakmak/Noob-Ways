import React, {useState} from 'react';
import {Flame, Package, Sparkles, Wand2} from 'lucide-react';
import {RARITY_ORDER} from '../../config/balance';
import {EQUIP_SLOTS} from '../../config/equipment';
import {HERO_DEFINITIONS} from '../../config/heroes';
import type {EquipSlot, EquipmentItem, HeroId, Rarity} from '../../core/types';
import {formatCompact} from '../../core/utils';
import {furnaceYield, getNextRarity, getUpgradeCost} from '../../equipment/equipmentSystem';
import {computeItemEffectiveStats, getHeroEquipmentScore} from '../../heroes/heroSystem';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {
  filterAndSortInventory,
  getEquippedItemIds,
  getNextInventoryUpgrade,
} from '../../inventory/inventorySystem';
import {t} from '../../localization';
import {RARITY_COLORS} from '../../themes';
import {BannerAdSlot} from '../components/BannerAdSlot';
import {Modal} from '../components/Modal';

export const EquipmentScreen: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [heroId, setHeroId] = useState<HeroId>(save.party[0] ?? 'demirkan');
  const [subTab, setSubTab] = useState<'bag' | 'furnace' | 'runes'>('bag');
  const [slotFilter, setSlotFilter] = useState<EquipSlot | 'all'>('all');
  const [rarityFilter, setRarityFilter] = useState<Rarity | 'all'>('all');
  const [sortBy, setSortBy] = useState<'score' | 'rarity' | 'level'>('score');
  const [inspectItem, setInspectItem] = useState<EquipmentItem | null>(null);

  const unlockedHeroes = Object.values(save.heroes).filter((h) => h.unlocked);
  const currentHero = save.heroes[heroId]?.unlocked ? save.heroes[heroId] : save.heroes[save.party[0] ?? 'demirkan'];
  const equippedIds = getEquippedItemIds(save.heroes);
  const bagItems = save.inventory.items.filter((i) => !equippedIds.has(i.id));
  const filtered = filterAndSortInventory(bagItems, {slot: slotFilter, rarity: rarityFilter, sort: sortBy});
  const invUpgrade = getNextInventoryUpgrade(save.inventory);
  const bagFull = bagItems.length >= save.inventory.capacity;

  const formatStatsLine = (item: EquipmentItem) => {
    const s = computeItemEffectiveStats(item);
    return Object.entries(s)
      .filter(([, v]) => typeof v === 'number' && v > 0)
      .map(([k, v]) => {
        const isPct = k === 'critChance' || k === 'critDmg' || k === 'dodgeChance' || k === 'blockChance' || k === 'healPower' || k === 'effectRes';
        return `${t(lang, `stat_${k}`)} +${isPct ? `${(Number(v) * 100).toFixed(1)}%` : Math.round(Number(v))}`;
      })
      .join(' · ');
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex gap-1.5 p-3 pb-2 border-b shrink-0">
        {(['bag', 'furnace', 'runes'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setSubTab(tab)}
            className="flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1"
            style={{
              backgroundColor: subTab === tab ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
              color: subTab === tab ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
            }}
          >
            {tab === 'bag' && <Package className="w-3.5 h-3.5" />}
            {tab === 'furnace' && <Flame className="w-3.5 h-3.5" />}
            {tab === 'runes' && <Sparkles className="w-3.5 h-3.5" />}
            <span>{tab === 'bag' ? t(lang, 'eq_inventory') : tab === 'furnace' ? t(lang, 'eq_furnace') : t(lang, 'eq_runes')}</span>
          </button>
        ))}
      </div>

      <div className="nw-scroll flex-1 p-3 space-y-3">
        {/* Authorized Banner placement (Equipment screen only) */}
        <BannerAdSlot placement="equipment" lang={lang} />

        {/* Hero Selector + 7 Equipment Slots */}
        <div className="nw-panel rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1 overflow-x-auto">
              {unlockedHeroes.map((h) => (
                <button
                  key={h.id}
                  onClick={() => setHeroId(h.id)}
                  className="px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap"
                  style={{
                    backgroundColor: currentHero.id === h.id ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
                    color: currentHero.id === h.id ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                  }}
                >
                  {HERO_DEFINITIONS[h.id].name}
                </button>
              ))}
            </div>
            <button
              onClick={() => engine.autoEquipHero(currentHero.id)}
              className="nw-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3 h-3" /> {t(lang, 'eq_auto_equip')}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {EQUIP_SLOTS.map((slot) => {
              const id = currentHero.equipment[slot];
              const item = id ? save.inventory.items.find((i) => i.id === id) ?? null : null;
              return (
                <button
                  key={slot}
                  onClick={() => item && setInspectItem(item)}
                  className="nw-panel-elevated rounded-lg p-2 text-left min-h-[54px]"
                  style={{borderColor: item ? RARITY_COLORS[item.rarity] : 'var(--nw-border)'}}
                >
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {t(lang, `slot_${slot}`)}
                  </div>
                  <div className="text-[10px] font-semibold truncate mt-0.5" style={{color: item ? RARITY_COLORS[item.rarity] : 'var(--nw-text-muted)'}}>
                    {item ? `${item.name}${item.upgradeLevel ? ` +${item.upgradeLevel}` : ''}` : '—'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {subTab === 'bag' && (
          <>
            {/* Capacity + Upgrade + Overflow */}
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono-num font-semibold">
                  {bagItems.length} / {save.inventory.capacity}
                </span>
                <div className="flex gap-1.5">
                  {save.inventory.overflowQueue.length > 0 && (
                    <button onClick={engine.claimOverflowItems} className="nw-btn-primary px-2 py-1 rounded text-[10px]">
                      {t(lang, 'eq_claim_overflow')} ({save.inventory.overflowQueue.length})
                    </button>
                  )}
                  <button
                    onClick={engine.upgradeInventoryCap}
                    disabled={!invUpgrade.canUpgrade || save.economy.currencies.gold < invUpgrade.cost}
                    className="nw-btn-secondary px-2.5 py-1 rounded text-[10px] font-mono-num"
                  >
                    {invUpgrade.canUpgrade ? `${t(lang, 'eq_upgrade_inv')} · ${formatCompact(invUpgrade.cost)}g` : 'MAX 64'}
                  </button>
                </div>
              </div>
              {bagFull && (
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
                  className="nw-panel-elevated rounded px-2 py-1.5 text-[11px]"
                >
                  <option value="all">{t(lang, 'eq_filter_all')}</option>
                  {EQUIP_SLOTS.map((s) => <option key={s} value={s}>{t(lang, `slot_${s}`)}</option>)}
                </select>
                <select
                  value={rarityFilter}
                  onChange={(e) => setRarityFilter(e.target.value as Rarity | 'all')}
                  className="nw-panel-elevated rounded px-2 py-1.5 text-[11px]"
                >
                  <option value="all">{t(lang, 'eq_filter_all')}</option>
                  {RARITY_ORDER.map((r) => <option key={r} value={r}>{t(lang, `rar_${r}`)}</option>)}
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'score' | 'rarity' | 'level')}
                  className="nw-panel-elevated rounded px-2 py-1.5 text-[11px]"
                >
                  <option value="score">Score</option>
                  <option value="rarity">Rarity</option>
                  <option value="level">Level</option>
                </select>
              </div>

              <div className="flex gap-1.5">
                <button onClick={() => engine.bulkSellByMaxRarity('common')} className="nw-btn-secondary flex-1 py-1.5 rounded text-[10px]">
                  {t(lang, 'eq_bulk_sell')} ≤ {t(lang, 'rar_common')}
                </button>
                <button onClick={() => engine.bulkSellByMaxRarity('uncommon')} className="nw-btn-secondary flex-1 py-1.5 rounded text-[10px]">
                  {t(lang, 'eq_bulk_sell')} ≤ {t(lang, 'rar_uncommon')}
                </button>
              </div>
            </div>

            {/* Inventory List */}
            {filtered.length === 0 ? (
              <div className="text-center text-xs py-6" style={{color: 'var(--nw-text-muted)'}}>
                {t(lang, 'eq_empty')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filtered.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setInspectItem(item)}
                    className="w-full nw-panel rounded-lg p-2.5 flex items-center justify-between gap-2 text-left"
                    style={{borderColor: RARITY_COLORS[item.rarity]}}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate" style={{color: RARITY_COLORS[item.rarity]}}>
                        {item.name}{item.upgradeLevel ? ` +${item.upgradeLevel}` : ''}
                      </div>
                      <div className="text-[10px] truncate" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, `slot_${item.slot}`)} · Lv.{item.level} · {formatStatsLine(item)}
                      </div>
                    </div>
                    <span className="font-mono-num text-[10px] shrink-0" style={{color: 'var(--nw-accent)'}}>
                      {Math.round(getHeroEquipmentScore(item))}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Auto-sell toggles */}
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="text-xs font-semibold">{t(lang, 'eq_auto_sell')}</div>
              <div className="flex flex-wrap gap-1.5">
                {(['common', 'uncommon', 'rare', 'epic'] as Rarity[]).map((r) => {
                  const active = save.inventory.autoSellRarities[r];
                  return (
                    <button
                      key={r}
                      onClick={() => engine.toggleAutoSellRarity(r)}
                      className="px-2.5 py-1 rounded text-[11px] font-medium border"
                      style={{
                        borderColor: active ? RARITY_COLORS[r] : 'var(--nw-border)',
                        backgroundColor: active ? 'var(--nw-bg-elevated)' : 'transparent',
                        color: active ? RARITY_COLORS[r] : 'var(--nw-text-muted)',
                      }}
                    >
                      {t(lang, `rar_${r}`)} {active ? '✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {subTab === 'furnace' && (
          <div className="space-y-3">
            {/* Combine 3 -> 1 */}
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="font-display text-xs font-bold">{t(lang, 'eq_combine')}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {RARITY_ORDER.filter((r) => getNextRarity(r) !== null).map((r) => {
                  const count = bagItems.filter((i) => i.rarity === r).length;
                  return (
                    <button
                      key={r}
                      onClick={() => engine.combineThreeItems(r)}
                      disabled={count < 3}
                      className="nw-btn-secondary py-2 px-2 rounded-lg text-[11px] flex items-center justify-between"
                    >
                      <span style={{color: RARITY_COLORS[r]}}>{t(lang, `rar_${r}`)}</span>
                      <span className="font-mono-num">{count}/3</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual smelt list */}
            <div className="space-y-1.5">
              {bagItems.map((item) => {
                const y = furnaceYield(item);
                return (
                  <div key={item.id} className="nw-panel rounded-lg p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate" style={{color: RARITY_COLORS[item.rarity]}}>{item.name}</div>
                      <div className="text-[10px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                        +{y.gold}g · +{y.runeStones} Rune Stones
                      </div>
                    </div>
                    <button
                      onClick={() => engine.furnaceItem(item.id)}
                      className="nw-btn-primary px-2.5 py-1.5 rounded text-[11px] shrink-0"
                    >
                      Smelt
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {subTab === 'runes' && (
          <div className="space-y-3">
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold">{t(lang, 'cur_runeStones')}</span>
                <span className="font-mono-num font-bold" style={{color: 'var(--nw-info)'}}>{save.economy.currencies.runeStones}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((tier) => (
                  <button
                    key={tier}
                    onClick={() => engine.craftRune(tier)}
                    disabled={save.economy.currencies.runeStones < tier * 6}
                    className="nw-btn-primary py-2 rounded-lg text-[11px] font-mono-num"
                  >
                    T{tier} · {tier * 6}
                  </button>
                ))}
              </div>
            </div>

            {save.inventory.runes.length === 0 ? (
              <div className="text-center text-xs py-6" style={{color: 'var(--nw-text-muted)'}}>
                No loose runes. Craft one above or smelt gear in the Furnace.
              </div>
            ) : (
              <div className="space-y-1.5">
                {save.inventory.runes.map((rune) => (
                  <div key={rune.id} className="nw-panel rounded-lg p-2.5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold">{rune.name}</div>
                      <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, `stat_${rune.stat}`)} +{rune.stat === 'critChance' || rune.stat === 'healPower' ? `${(rune.value * 100).toFixed(0)}%` : rune.value}
                      </div>
                    </div>
                    <span className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>Open gear to socket</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Item Detail / Upgrade / Compare / Rune Modal */}
      <Modal
        open={Boolean(inspectItem)}
        title={inspectItem ? `${inspectItem.name}${inspectItem.upgradeLevel ? ` +${inspectItem.upgradeLevel}` : ''}` : ''}
        onClose={() => setInspectItem(null)}
      >
        {inspectItem && (() => {
          const live = save.inventory.items.find((i) => i.id === inspectItem.id) ?? inspectItem;
          const isEq = equippedIds.has(live.id);
          const isEqOnCurrent = currentHero.equipment[live.slot] === live.id;
          const upCost = getUpgradeCost(live);
          const currentEquippedItem = currentHero.equipment[live.slot]
            ? save.inventory.items.find((i) => i.id === currentHero.equipment[live.slot])
            : null;
          const scoreDelta =
            Math.round(getHeroEquipmentScore(live)) -
            (currentEquippedItem ? Math.round(getHeroEquipmentScore(currentEquippedItem)) : 0);

          return (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold" style={{color: RARITY_COLORS[live.rarity]}}>
                  {t(lang, `rar_${live.rarity}`)} · {t(lang, `slot_${live.slot}`)} · Lv.{live.level}
                </span>
                <span className="font-mono-num">
                  {t(lang, 'eq_guaranteed')}
                </span>
              </div>

              <div className="nw-panel-elevated p-3 rounded-lg space-y-1">
                <div>{formatStatsLine(live)}</div>
                {live.relicEffect && (
                  <div className="font-semibold pt-1" style={{color: RARITY_COLORS.relic}}>
                    Relic: {t(lang, live.relicEffect.labelKey)}
                  </div>
                )}
                {!isEqOnCurrent && (
                  <div className="font-mono-num pt-1" style={{color: scoreDelta >= 0 ? 'var(--nw-heal)' : 'var(--nw-danger)'}}>
                    Compare vs {HERO_DEFINITIONS[currentHero.id].name}: {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta} score
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {isEqOnCurrent ? (
                  <button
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
                  onClick={() => engine.upgradeGearItem(live.id)}
                  disabled={save.economy.currencies.gold < upCost}
                  className="nw-btn-secondary py-2 rounded-lg font-mono-num"
                >
                  {t(lang, 'upgrade')} · {formatCompact(upCost)}g
                </button>
              </div>

              {/* Rune socketing */}
              <div className="border-t pt-2 space-y-1.5">
                {live.rune ? (
                  <div className="flex items-center justify-between">
                    <span>{live.rune.name}</span>
                    <button onClick={() => engine.removeRune(live.id)} className="nw-btn-secondary px-2 py-1 rounded text-[10px]">
                      {t(lang, 'eq_remove_rune')} (100g)
                    </button>
                  </div>
                ) : save.inventory.runes.length > 0 ? (
                  <div className="space-y-1">
                    <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'eq_insert_rune')}</div>
                    <div className="flex flex-wrap gap-1">
                      {save.inventory.runes.slice(0, 4).map((r) => (
                        <button
                          key={r.id}
                          onClick={() => engine.socketRune(live.id, r.id)}
                          className="nw-btn-secondary px-2 py-1 rounded text-[10px]"
                        >
                          {r.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {!isEq && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t">
                  <button
                    onClick={() => {
                      engine.sellItem(live.id);
                      setInspectItem(null);
                    }}
                    className="nw-btn-secondary py-2 rounded-lg font-mono-num"
                  >
                    {t(lang, 'sell')} (+{live.sellValue}g)
                  </button>
                  <button
                    onClick={() => {
                      engine.furnaceItem(live.id);
                      setInspectItem(null);
                    }}
                    className="nw-btn-secondary py-2 rounded-lg"
                  >
                    Smelt ({t(lang, 'eq_furnace')})
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
