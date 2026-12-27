import React, {useState} from 'react';
import {Coins, Lock, Moon, RotateCcw, Sparkles, Swords, TrendingUp} from 'lucide-react';
import {
  RUNE_TREE_BRANCHES,
  RUNE_TREE_NODES,
  type RuneTreeBranch,
  type RuneTreeNodeDef,
} from '../../config/runeTree';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {
  canUpgradeRuneTreeNode,
  getAccountRuneTreeBonuses,
  getRuneTreeNodeLevel,
  getRuneTreeResetRefund,
  getRuneTreeTotalRanks,
} from '../../progression/runeTreeSystem';
import {Modal} from './Modal';

function branchColor(branch: RuneTreeBranch): string {
  if (branch === 'combat') return 'var(--nw-danger)';
  if (branch === 'wealth') return 'var(--nw-accent)';
  if (branch === 'growth') return 'var(--nw-heal)';
  return 'var(--nw-info)';
}

function branchIcon(branch: RuneTreeBranch) {
  if (branch === 'combat') return <Swords className="w-3.5 h-3.5" />;
  if (branch === 'wealth') return <Coins className="w-3.5 h-3.5" />;
  if (branch === 'growth') return <TrendingUp className="w-3.5 h-3.5" />;
  return <Moon className="w-3.5 h-3.5" />;
}

function formatNodeEffect(node: RuneTreeNodeDef, level: number, lang: 'en' | 'tr'): string {
  const parts: string[] = [];
  const p = node.perLevel;
  const pct = (val: number) => `${Math.round(val * level * 1000) / 10}%`;
  const isTr = lang === 'tr';
  if (p.atkPct) parts.push(`${isTr ? 'Saldırı' : 'ATK'} +${pct(p.atkPct)}`);
  if (p.defPct) parts.push(`${isTr ? 'Savunma' : 'DEF'} +${pct(p.defPct)}`);
  if (p.hpPct) parts.push(`${isTr ? 'Can' : 'HP'} +${pct(p.hpPct)}`);
  if (p.critChance) parts.push(`${isTr ? 'Kritik' : 'Crit'} +${pct(p.critChance)}`);
  if (p.critDmg) parts.push(`${isTr ? 'Krit. Hasar' : 'Crit DMG'} +${pct(p.critDmg)}`);
  if (p.spdFlat) parts.push(`${isTr ? 'Hız' : 'SPD'} +${p.spdFlat * level}`);
  if (p.goldPct) parts.push(`${isTr ? 'Altın' : 'Gold'} +${pct(p.goldPct)}`);
  if (p.runeStonePct) parts.push(`${isTr ? 'Rün Taşı' : 'Rune Stones'} +${pct(p.runeStonePct)}`);
  if (p.xpPct) parts.push(`${isTr ? 'DP' : 'XP'} +${pct(p.xpPct)}`);
  if (p.cubeXpPct) parts.push(`${isTr ? 'Küp DP' : 'Cube XP'} +${pct(p.cubeXpPct)}`);
  if (p.offlinePct) parts.push(`${isTr ? 'Çevrimdışı' : 'Offline'} +${pct(p.offlinePct)}`);
  return parts.join(' · ');
}

export const AccountRuneTreePanel: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [branchFilter, setBranchFilter] = useState<RuneTreeBranch | 'all'>('all');
  const [resetOpen, setResetOpen] = useState(false);

  const runeStones = save.economy.currencies.runeStones;
  const totalRanks = getRuneTreeTotalRanks(save.runeTree);
  const refund = getRuneTreeResetRefund(save.runeTree);
  const bonuses = getAccountRuneTreeBonuses(save);

  const visibleNodes = branchFilter === 'all'
    ? RUNE_TREE_NODES
    : RUNE_TREE_NODES.filter((n) => n.branch === branchFilter);

  const activeSummary: string[] = [];
  const isTr = lang === 'tr';
  if (bonuses.atkPct > 0) activeSummary.push(`${isTr ? 'Saldırı' : 'ATK'} +${Math.round(bonuses.atkPct * 100)}%`);
  if (bonuses.hpPct > 0) activeSummary.push(`${isTr ? 'Can' : 'HP'} +${Math.round(bonuses.hpPct * 100)}%`);
  if (bonuses.defPct > 0) activeSummary.push(`${isTr ? 'Savunma' : 'DEF'} +${Math.round(bonuses.defPct * 100)}%`);
  if (bonuses.critChance > 0) activeSummary.push(`${isTr ? 'Kritik' : 'Crit'} +${(bonuses.critChance * 100).toFixed(1)}%`);
  if (bonuses.spdFlat > 0) activeSummary.push(`${isTr ? 'Hız' : 'SPD'} +${bonuses.spdFlat}`);
  if (bonuses.goldPct > 0) activeSummary.push(`${isTr ? 'Altın' : 'Gold'} +${Math.round(bonuses.goldPct * 100)}%`);
  if (bonuses.xpPct > 0) activeSummary.push(`${isTr ? 'DP' : 'XP'} +${Math.round(bonuses.xpPct * 100)}%`);
  if (bonuses.runeStonePct > 0) activeSummary.push(`${isTr ? 'Rün' : 'Runes'} +${Math.round(bonuses.runeStonePct * 100)}%`);
  if (bonuses.cubeXpPct > 0) activeSummary.push(`${isTr ? 'Küp DP' : 'Cube XP'} +${Math.round(bonuses.cubeXpPct * 100)}%`);
  if (bonuses.offlinePct > 0) activeSummary.push(`${isTr ? 'Çevrimdışı' : 'Offline'} +${Math.round(bonuses.offlinePct * 100)}%`);

  return (
    <div className="space-y-3">
      {/* Header Summary Card */}
      <div className="nw-panel rounded-xl p-3 space-y-2.5" style={{borderColor: 'var(--nw-border-strong)'}}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 shrink-0" style={{color: 'var(--nw-info)'}} />
              <span className="font-display text-sm font-bold">{t(lang, 'rune_tree_title')}</span>
            </div>
            <div className="text-[11px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'rune_tree_subtitle')}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'cur_runeStones')}
            </div>
            <div className="font-mono-num text-base font-bold" style={{color: 'var(--nw-info)'}}>
              {runeStones}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t" style={{borderColor: 'var(--nw-border)'}}>
          <div className="text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
            {t(lang, 'rune_tree_ranks')}:{' '}
            <span className="font-bold" style={{color: 'var(--nw-accent)'}}>{totalRanks}</span>
          </div>
          <button
            type="button"
            disabled={totalRanks === 0}
            onClick={() => setResetOpen(true)}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40"
            style={{
              backgroundColor: 'var(--nw-bg-elevated)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text-muted)',
            }}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t(lang, 'rune_tree_reset')}</span>
          </button>
        </div>

        {activeSummary.length > 0 && (
          <div className="pt-1.5 border-t text-[10px] font-mono-num leading-relaxed" style={{borderColor: 'var(--nw-border)', color: 'var(--nw-heal)'}}>
            {activeSummary.join(' · ')}
          </div>
        )}
      </div>

      {/* Branch Filter Strip */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setBranchFilter('all')}
          className="px-3 min-h-[38px] rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border"
          style={{
            backgroundColor: branchFilter === 'all' ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
            borderColor: branchFilter === 'all' ? 'var(--nw-accent)' : 'var(--nw-border)',
            color: branchFilter === 'all' ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
          }}
        >
          {t(lang, 'rune_tree_all')}
        </button>
        {RUNE_TREE_BRANCHES.map((branch) => {
          const active = branchFilter === branch;
          const color = branchColor(branch);
          return (
            <button
              key={branch}
              type="button"
              onClick={() => setBranchFilter(branch)}
              className="px-2.5 min-h-[38px] rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border flex items-center gap-1"
              style={{
                backgroundColor: active ? color : 'var(--nw-bg-elevated)',
                borderColor: active ? color : 'var(--nw-border)',
                color: active ? '#0b0a12' : 'var(--nw-text-muted)',
              }}
            >
              {branchIcon(branch)}
              <span>{t(lang, `rune_tree_branch_${branch}`)}</span>
            </button>
          );
        })}
      </div>

      {/* Node Cards */}
      <div className="space-y-2">
        {visibleNodes.map((node) => {
          const lvl = getRuneTreeNodeLevel(save.runeTree, node.id);
          const check = canUpgradeRuneTreeNode(save.runeTree, runeStones, node.id);
          const accent = branchColor(node.branch);
          const reqDef = node.requires
            ? RUNE_TREE_NODES.find((n) => n.id === node.requires!.nodeId)
            : undefined;
          const isLocked = check.reason === 'locked';
          const isMaxed = check.reason === 'maxed';
          const pctFill = Math.min(100, Math.round((lvl / node.maxLevel) * 100));

          return (
            <div
              key={node.id}
              className="nw-panel rounded-xl p-3 space-y-2"
              style={{
                borderColor: lvl > 0 ? accent : 'var(--nw-border)',
                opacity: isLocked ? 0.72 : 1,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5"
                    style={{
                      backgroundColor: 'var(--nw-bg-elevated)',
                      borderColor: accent,
                      color: accent,
                    }}
                  >
                    {isLocked ? <Lock className="w-4 h-4" /> : branchIcon(node.branch)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold">{t(lang, node.nameKey)}</span>
                      <span
                        className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded"
                        style={{backgroundColor: 'var(--nw-bg-elevated)', color: accent}}
                      >
                        {lvl}/{node.maxLevel}
                      </span>
                    </div>
                    <div className="text-[10px] mt-0.5" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, node.descKey)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!check.ok}
                  onClick={() => engine.upgradeAccountRuneNode(node.id)}
                  className="nw-btn-primary min-h-[42px] px-3 py-1.5 rounded-lg text-[11px] font-mono-num font-bold shrink-0 disabled:opacity-45"
                >
                  {isMaxed ? (
                    t(lang, 'rune_tree_maxed')
                  ) : isLocked ? (
                    <span className="flex items-center gap-1"><Lock className="w-3 h-3" /> {check.cost}</span>
                  ) : (
                    <span>{t(lang, 'rune_tree_upgrade')} · {check.cost}</span>
                  )}
                </button>
              </div>

              {/* Rank progress bar */}
              <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                <div
                  className="h-full rounded-full transition-all"
                  style={{width: `${pctFill}%`, backgroundColor: accent}}
                />
              </div>

              {/* Current -> Next effect & prerequisite preview */}
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num flex-wrap">
                <div style={{color: lvl > 0 ? 'var(--nw-text)' : 'var(--nw-text-muted)'}}>
                  {t(lang, 'rune_tree_current')}: {lvl > 0 ? formatNodeEffect(node, lvl, lang) : '0'}
                </div>
                {!isMaxed && (
                  <div style={{color: 'var(--nw-heal)'}}>
                    {t(lang, 'rune_tree_next')}: {formatNodeEffect(node, lvl + 1, lang)}
                  </div>
                )}
              </div>

              {isLocked && node.requires && reqDef && (
                <div className="text-[10px]" style={{color: 'var(--nw-accent)'}}>
                  {t(lang, 'rune_tree_requires')}: {t(lang, reqDef.nameKey)} ({node.requires.level})
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Reset Confirmation Preview Modal */}
      {resetOpen && (
        <Modal
          open={resetOpen}
          title={t(lang, 'rune_tree_reset_title')}
          onClose={() => setResetOpen(false)}
        >
          <div className="space-y-3 text-xs">
            <p style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'rune_tree_reset_desc')}</p>
            <div
              className="rounded-lg border p-3 flex items-center justify-between"
              style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}
            >
              <span>{t(lang, 'rune_tree_refund')}</span>
              <span className="font-mono-num text-sm font-bold" style={{color: 'var(--nw-info)'}}>
                +{refund.refundStones} {t(lang, 'cur_runeStones')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="min-h-[42px] rounded-lg border font-semibold"
                style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}
              >
                {t(lang, 'btn_cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  engine.resetAccountRuneTree();
                  setResetOpen(false);
                }}
                className="min-h-[42px] rounded-lg font-bold"
                style={{backgroundColor: 'var(--nw-danger)', color: '#fff'}}
              >
                {t(lang, 'rune_tree_confirm_reset')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
