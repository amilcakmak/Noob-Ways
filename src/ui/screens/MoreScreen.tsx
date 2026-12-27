import React, {useState} from 'react';
import {
  Brain,
  Cloud,
  ScrollText,
  Settings,
  Shield,
  User,
} from 'lucide-react';
import {RARITY_ORDER} from '../../config/balance';
import {CLAN_SHOP_ITEMS, SIMULATED_CLANS} from '../../config/clans';
import {HERO_DEFINITIONS} from '../../config/heroes';
import {
  downloadCloudSave,
  signInWithGoogle,
  signOutCloud,
  uploadCloudSave,
} from '../../cloud/cloudSync';
import {useFirebase} from '../../cloud/FirebaseProvider';
import type {GraphicsQuality, QuestCategory} from '../../core/types';
import {formatCompact, formatDuration} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {getResolvedAutoSellRules} from '../../inventory/inventorySystem';
import {t} from '../../localization';
import {getClaimableQuestCount} from '../../progression/questSystem';
import {exportSaveToJson} from '../../storage/saveService';
import {RARITY_COLORS} from '../../themes';
import {DebugPanel} from '../components/DebugPanel';
import {PWAInstallButton} from '../components/PWAControls';
import {QuestsPanel} from '../components/QuestsPanel';

export type MoreSection = 'quests' | 'clan' | 'profile' | 'strategy' | 'settings';

export const MoreScreen: React.FC<{
  engine: ReturnType<typeof useGameEngine>;
  section?: MoreSection;
  onSectionChange?: (section: MoreSection) => void;
  questCat?: QuestCategory;
  onQuestCatChange?: (cat: QuestCategory) => void;
}> = ({engine, section: controlledSection, onSectionChange, questCat: controlledQuestCat, onQuestCatChange}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [localSection, setLocalSection] = useState<MoreSection>('quests');
  const [localQuestCat, setLocalQuestCat] = useState<QuestCategory>('main');
  const section = controlledSection ?? localSection;
  const setSection = onSectionChange ?? setLocalSection;
  const questCat = controlledQuestCat ?? localQuestCat;
  const setQuestCat = onQuestCatChange ?? setLocalQuestCat;
  const [clanNameInput, setClanNameInput] = useState('');
  const [clanDescInput, setClanDescInput] = useState('');
  const [nameInput, setNameInput] = useState(save.profile.username);
  const [importText, setImportText] = useState('');
  const [strategyQ, setStrategyQ] = useState('');
  const [strategyResp, setStrategyResp] = useState<{source?: string; text: string} | null>(null);
  const [strategyBusy, setStrategyBusy] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudConflict, setCloudConflict] = useState(false);
  const {user: cloudUser, configured: firebaseConfigured} = useFirebase();

  const claimable = getClaimableQuestCount(save);

  const runStrategyAnalysis = async () => {
    setStrategyBusy(true);
    setStrategyResp(null);
    const partySummary = save.party
      .map((id) => {
        const h = save.heroes[id];
        return `${HERO_DEFINITIONS[id].name} (${HERO_DEFINITIONS[id].classKey}, Lv.${h.level}, ★${h.stars})`;
      })
      .join(', ');
    const summary = `Floor ${save.dungeon.currentFloor} (Best ${save.dungeon.highestFloor}), Defeats in row: ${save.dungeon.consecutiveDefeats}, Party: ${partySummary}, Gold: ${save.economy.currencies.gold}, Gems: ${save.economy.currencies.gems}, PvP cleared: ${save.pvp.completedSections.length}/20, Prestige: ${save.prestige.level}, Inventory: ${save.inventory.items.length}/${save.inventory.capacity}.`;

    try {
      const res = await fetch('/api/strategy', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({summary, question: strategyQ, language: lang}),
      });
      const data = (await res.json()) as {source?: string; advice?: string; error?: string};
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      setStrategyResp({source: data.source, text: data.advice ?? ''});
    } catch {
      setStrategyResp({
        source: 'local',
        text:
          lang === 'tr'
            ? 'Yerel öneri: Aktif partinizde bir tank/savaşçı, bir şifacı ve bir hasar kahramanı dengesini koruyun. Önce silah ve zırhları yükseltin.'
            : 'Local advice: Keep a balanced frontline (Demirkan/Boran), healer (Alin), and burst/AoE DPS (Lina/Kael/Veyra). Upgrade weapons and armor first since upgrades have a 100% success rate.',
      });
    } finally {
      setStrategyBusy(false);
    }
  };

  const navItems: {id: MoreSection; icon: React.ComponentType<{className?: string}>; label: string}[] = [
    {id: 'quests', icon: ScrollText, label: claimable > 0 ? `${t(lang, 'quests_title').split(' ')[0]} (${claimable})` : t(lang, 'quests_title').split(' ')[0]},
    {id: 'clan', icon: Shield, label: t(lang, 'clan_title').split(' ')[0]},
    {id: 'strategy', icon: Brain, label: 'Advisor'},
    {id: 'profile', icon: User, label: t(lang, 'profile_title').split(' ')[0]},
    {id: 'settings', icon: Settings, label: t(lang, 'settings_title')},
  ];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex gap-1 p-2.5 pb-2 border-b overflow-x-auto shrink-0">
        {navItems.map(({id, icon: Icon, label}) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className="flex-1 min-w-[60px] py-1.5 px-2 rounded-lg text-[10px] font-semibold flex flex-col items-center gap-0.5 whitespace-nowrap"
            style={{
              backgroundColor: section === id ? 'var(--nw-accent)' : 'var(--nw-bg-elevated)',
              color: section === id ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
            }}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="nw-scroll flex-1 p-3 space-y-3">
        {section === 'quests' && (
          <QuestsPanel
            engine={engine}
            category={questCat}
            onCategoryChange={setQuestCat}
          />
        )}

        {section === 'clan' && (
          <div className="space-y-3">
            <div className="text-[11px] px-1" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'clan_sim_notice')}
            </div>

            {!save.clan.inClan ? (
              <>
                <div className="nw-panel rounded-xl p-3 space-y-2">
                  <div className="font-display text-xs font-bold">{t(lang, 'clan_create')}</div>
                  <input
                    value={clanNameInput}
                    onChange={(e) => setClanNameInput(e.target.value)}
                    placeholder={t(lang, 'clan_name')}
                    className="w-full nw-panel-elevated rounded-lg px-3 py-2 text-xs"
                  />
                  <input
                    value={clanDescInput}
                    onChange={(e) => setClanDescInput(e.target.value)}
                    placeholder={t(lang, 'clan_desc')}
                    className="w-full nw-panel-elevated rounded-lg px-3 py-2 text-xs"
                  />
                  <button
                    onClick={() => engine.createClan(clanNameInput, clanDescInput)}
                    className="nw-btn-primary w-full py-2 rounded-lg text-xs"
                  >
                    {t(lang, 'create')}
                  </button>
                </div>

                <div className="space-y-2">
                  {SIMULATED_CLANS.map((c) => (
                    <div key={c.id} className="nw-panel rounded-xl p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-display text-sm font-bold">{c.name} · Lv.{c.level}</div>
                        <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>{c.description}</div>
                      </div>
                      <button onClick={() => engine.joinClan(c.id)} className="nw-btn-primary px-3 py-1.5 rounded-lg text-xs">
                        {t(lang, 'join')}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="nw-panel rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-display text-sm font-bold">{save.clan.name} · Lv.{save.clan.level}</div>
                      <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                        XP {save.clan.xp}/{save.clan.xpToNext}
                      </div>
                    </div>
                    <button onClick={engine.leaveClan} className="nw-btn-secondary px-2.5 py-1 rounded text-[11px]">
                      {t(lang, 'leave')}
                    </button>
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'clan_donate_desc')}</div>
                  <button
                    onClick={engine.donateClan}
                    disabled={save.economy.currencies.gold < 250}
                    className="nw-btn-primary w-full py-2 rounded-lg text-xs"
                  >
                    {t(lang, 'donate')} (250g)
                  </button>
                </div>

                {/* Clan Boss */}
                <div className="nw-panel rounded-xl p-3 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{t(lang, 'clan_boss')} Lv.{save.clan.bossLevel}</span>
                    <span className="font-mono-num">{formatCompact(save.clan.bossHp)}/{formatCompact(save.clan.bossMaxHp)}</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                    <div className="h-full" style={{width: `${(save.clan.bossHp / Math.max(1, save.clan.bossMaxHp)) * 100}%`, backgroundColor: 'var(--nw-danger)'}} />
                  </div>
                  <button
                    onClick={engine.attackClanBoss}
                    disabled={save.clan.bossAttemptsToday >= 3}
                    className="nw-btn-secondary w-full py-2 rounded-lg text-xs"
                  >
                    {t(lang, 'clan_attack_boss')} ({3 - save.clan.bossAttemptsToday}/3)
                  </button>
                </div>

                {/* Clan War */}
                <div className="nw-panel rounded-xl p-3 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{t(lang, 'clan_war')} vs {save.clan.warOpponentName}</span>
                    <span className="font-mono-num">W: {save.clan.warWins}</span>
                  </div>
                  <div className="text-xs font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                    {save.clan.warScore} vs {save.clan.enemyWarScore}
                  </div>
                  <button onClick={engine.warStrikeClan} className="nw-btn-secondary w-full py-2 rounded-lg text-xs">
                    {t(lang, 'clan_war_march')}
                  </button>
                </div>

                {/* Clan Shop */}
                <div className="nw-panel rounded-xl p-3 space-y-2">
                  <div className="font-display text-xs font-bold">{t(lang, 'clan_shop')}</div>
                  {CLAN_SHOP_ITEMS.map((it) => {
                    const bought = save.clan.shopPurchases[it.id] ?? 0;
                    const canBuy =
                      bought < it.dailyLimit &&
                      save.economy.currencies.gold >= it.costGold &&
                      save.economy.currencies.pvpTokens >= it.costPvpTokens;
                    return (
                      <div key={it.id} className="flex items-center justify-between text-xs py-1 border-t first:border-t-0">
                        <div>
                          <div className="font-medium">{t(lang, it.nameKey)}</div>
                          <div className="text-[10px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                            {it.costGold > 0 ? `${it.costGold}g · ` : ''}{it.costPvpTokens} Tokens ({bought}/{it.dailyLimit})
                          </div>
                        </div>
                        <button
                          onClick={() => engine.buyClanShopItem(it.id)}
                          disabled={!canBuy}
                          className="nw-btn-primary px-2.5 py-1 rounded text-[11px]"
                        >
                          {t(lang, 'buy')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {section === 'strategy' && (
          <div className="nw-panel rounded-xl p-4 space-y-3">
            <div>
              <h3 className="font-display text-sm font-bold">{t(lang, 'strategy_title')}</h3>
              <p className="text-xs mt-0.5" style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'strategy_desc')}</p>
            </div>
            <input
              value={strategyQ}
              onChange={(e) => setStrategyQ(e.target.value)}
              placeholder={t(lang, 'strategy_placeholder')}
              className="w-full nw-panel-elevated rounded-lg px-3 py-2 text-xs"
            />
            <button
              onClick={runStrategyAnalysis}
              disabled={strategyBusy}
              className="nw-btn-primary w-full py-2.5 rounded-lg text-xs"
            >
              {strategyBusy ? t(lang, 'strategy_thinking') : t(lang, 'strategy_analyze')}
            </button>
            {strategyResp && (
              <div className="nw-panel-elevated p-3 rounded-lg text-xs leading-relaxed whitespace-pre-wrap">
                {strategyResp.text}
              </div>
            )}
          </div>
        )}

        {section === 'profile' && (
          <div className="space-y-3">
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="text-xs font-semibold">{t(lang, 'prof_username')}</div>
              <div className="flex gap-2">
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 nw-panel-elevated rounded-lg px-3 py-2 text-xs"
                />
                <button onClick={() => engine.setUsername(nameInput)} className="nw-btn-primary px-3 py-2 rounded-lg text-xs">
                  {t(lang, 'save')}
                </button>
              </div>
            </div>

            <div className="nw-panel rounded-xl p-3 grid grid-cols-2 gap-2.5 text-xs">
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_level')}</div><div className="font-mono-num font-bold">{save.profile.level}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'highest_floor')}</div><div className="font-mono-num font-bold">{save.dungeon.highestFloor}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_kills')}</div><div className="font-mono-num font-bold">{formatCompact(save.quests.stats.enemiesDefeated)}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_bosses')}</div><div className="font-mono-num font-bold">{save.quests.stats.bossesDefeated}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_gold')}</div><div className="font-mono-num font-bold">{formatCompact(save.economy.totalGoldEarned)}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_time')}</div><div className="font-mono-num font-bold">{formatDuration(save.profile.totalPlaySeconds)}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prestige_level')}</div><div className="font-mono-num font-bold">{save.prestige.level}</div></div>
              <div><div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_heroes')}</div><div className="font-mono-num font-bold">{Object.values(save.heroes).filter((h) => h.unlocked).length}/8</div></div>
            </div>
          </div>
        )}

        {section === 'settings' && (
          <div className="space-y-3 text-xs">
            {/* Language & Theme */}
            <div className="nw-panel rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span>{t(lang, 'set_language')}</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => engine.setLanguage('en')}
                    className={lang === 'en' ? 'nw-btn-primary px-2.5 py-1 rounded text-[11px]' : 'nw-btn-secondary px-2.5 py-1 rounded text-[11px]'}
                  >
                    EN
                  </button>
                  <button
                    onClick={() => engine.setLanguage('tr')}
                    className={lang === 'tr' ? 'nw-btn-primary px-2.5 py-1 rounded text-[11px]' : 'nw-btn-secondary px-2.5 py-1 rounded text-[11px]'}
                  >
                    TR
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div>{t(lang, 'set_theme')}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => engine.setTheme('royal')}
                    className={save.settings.theme === 'royal' ? 'nw-btn-primary py-2 rounded-lg text-[11px]' : 'nw-btn-secondary py-2 rounded-lg text-[11px]'}
                  >
                    {t(lang, 'theme_royal')}
                  </button>
                  <button
                    onClick={() => engine.setTheme('quartz')}
                    className={save.settings.theme === 'quartz' ? 'nw-btn-primary py-2 rounded-lg text-[11px]' : 'nw-btn-secondary py-2 rounded-lg text-[11px]'}
                  >
                    {t(lang, 'theme_quartz')}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span>{t(lang, 'set_quality')}</span>
                <select
                  value={save.settings.quality}
                  onChange={(e) => engine.setQuality(e.target.value as GraphicsQuality)}
                  className="nw-panel-elevated rounded px-2 py-1 text-[11px]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="ultra">Ultra</option>
                </select>
              </div>

              {(
                [
                  ['autoCameraTransition', 'set_auto_cam'],
                  ['particlesEnabled', 'set_particles'],
                  ['showDamageNumbers', 'set_dmg_nums'],
                ] as const
              ).map(([key, labelKey]) => (
                <label key={key} className="flex items-center justify-between cursor-pointer min-h-[32px]">
                  <span>{t(lang, labelKey)}</span>
                  <input
                    type="checkbox"
                    checked={save.settings[key]}
                    onChange={(e) => engine.setSetting(key, e.target.checked)}
                    className="w-4 h-4 accent-yellow-500"
                  />
                </label>
              ))}

              <div className="pt-1 flex items-center justify-between gap-2">
                <button
                  onClick={() => engine.setTutorialStep(0, false)}
                  className="nw-btn-secondary px-3 py-1.5 rounded-lg text-[11px]"
                >
                  {t(lang, 'set_replay_tutorial')}
                </button>
                <PWAInstallButton lang={lang} />
              </div>
            </div>

            {/* Loot Automation: Auto-Equip & Separate Auto-Sell */}
            {(() => {
              const autoSellRules = getResolvedAutoSellRules(save.inventory);
              const autoSellEnabled = Boolean(save.inventory.autoSellEnabled);
              return (
                <div className="nw-panel rounded-xl p-3 space-y-3">
                  {/* Otomatik Ekipman */}
                  <div className="space-y-1">
                    <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[32px]">
                      <span className="font-display text-xs font-bold">{t(lang, 'set_auto_equip')}</span>
                      <input
                        type="checkbox"
                        checked={save.settings.autoEquipFree}
                        onChange={(e) => engine.setSetting('autoEquipFree', e.target.checked)}
                        className="w-4 h-4 accent-yellow-500 shrink-0"
                      />
                    </label>
                    <p className="text-[11px] leading-snug" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'set_auto_equip_desc')}
                    </p>
                  </div>

                  {/* Otomatik Satış (Ayrı Ayar) */}
                  <div className="pt-2.5 border-t space-y-2" style={{borderColor: 'var(--nw-border)'}}>
                    <div className="space-y-1">
                      <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[32px]">
                        <span className="font-display text-xs font-bold">{t(lang, 'set_auto_sell')}</span>
                        <input
                          type="checkbox"
                          checked={autoSellEnabled}
                          onChange={(e) => engine.setAutoSellEnabled(e.target.checked)}
                          className="w-4 h-4 accent-yellow-500 shrink-0"
                        />
                      </label>
                      <p className="text-[11px] leading-snug" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, 'set_auto_sell_desc')}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold" style={{color: 'var(--nw-text-muted)'}}>
                        {t(lang, 'eq_auto_sell')}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {RARITY_ORDER.map((r) => {
                          const active = Boolean(autoSellRules.rarities[r]);
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => engine.toggleAutoSellRarity(r)}
                              className="px-2.5 py-1.5 min-h-[36px] rounded-lg text-[11px] font-medium border"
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

                    <div className="space-y-1.5 pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
                      {(
                        [
                          ['allowHighRarity', 'eq_allow_high_rarity'],
                          ['allowUniqueOrRelic', 'eq_allow_unique'],
                          ['allowLockedOrProtected', 'eq_allow_protected'],
                        ] as const
                      ).map(([ruleKey, labelKey]) => (
                        <label
                          key={ruleKey}
                          className="flex items-center justify-between gap-2.5 cursor-pointer text-[11px] min-h-[30px]"
                        >
                          <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, labelKey)}</span>
                          <input
                            type="checkbox"
                            checked={autoSellRules[ruleKey]}
                            onChange={(e) => engine.setAutoSellRuleToggle(ruleKey, e.target.checked)}
                            className="w-4 h-4 accent-yellow-500 shrink-0"
                          />
                        </label>
                      ))}
                    </div>

                    <p className="text-[10px] leading-snug" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'eq_auto_sell_note')}
                    </p>
                  </div>
                </div>
              );
            })()}

            {/* Cloud Sync (Firebase Auth + Firestore) */}
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="font-display text-xs font-bold flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                {t(lang, 'set_cloud')}
              </div>
              <p className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                {!firebaseConfigured
                  ? t(lang, 'set_firebase_missing')
                  : cloudUser
                    ? `${t(lang, 'set_firebase_signed_in')} ${cloudUser.displayName || cloudUser.email || cloudUser.uid}`
                    : t(lang, 'set_firebase_ready')}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {!cloudUser ? (
                  <button
                    disabled={cloudBusy}
                    onClick={async () => {
                      setCloudBusy(true);
                      try {
                        const r = await signInWithGoogle();
                        engine.pushToast(r.message, r.ok ? 'heal' : 'info');
                      } finally {
                        setCloudBusy(false);
                      }
                    }}
                    className="nw-btn-primary py-1.5 rounded text-[11px] col-span-2"
                  >
                    {t(lang, 'set_sign_in')}
                  </button>
                ) : (
                  <button
                    disabled={cloudBusy}
                    onClick={async () => {
                      setCloudBusy(true);
                      try {
                        await signOutCloud();
                        setCloudConflict(false);
                        engine.pushToast('Signed out.', 'info');
                      } finally {
                        setCloudBusy(false);
                      }
                    }}
                    className="nw-btn-secondary py-1.5 rounded text-[11px] col-span-2"
                  >
                    {t(lang, 'set_sign_out')}
                  </button>
                )}
                <button
                  disabled={cloudBusy || !cloudUser}
                  onClick={async () => {
                    setCloudBusy(true);
                    try {
                      const r = await uploadCloudSave(save, false);
                      setCloudConflict(Boolean(r.conflict));
                      engine.pushToast(r.message, r.ok ? 'heal' : 'info');
                    } catch (err) {
                      engine.pushToast(err instanceof Error ? err.message : 'Upload failed.', 'danger');
                    } finally {
                      setCloudBusy(false);
                    }
                  }}
                  className="nw-btn-secondary py-1.5 rounded text-[11px] disabled:opacity-50"
                >
                  {t(lang, 'set_sync_up')}
                </button>
                <button
                  disabled={cloudBusy || !cloudUser}
                  onClick={async () => {
                    setCloudBusy(true);
                    try {
                      const r = await downloadCloudSave();
                      if (r.ok && r.save) {
                        engine.replaceSave(r.save);
                        setCloudConflict(false);
                      }
                      engine.pushToast(r.message, r.ok ? 'heal' : 'info');
                    } catch (err) {
                      engine.pushToast(err instanceof Error ? err.message : 'Download failed.', 'danger');
                    } finally {
                      setCloudBusy(false);
                    }
                  }}
                  className="nw-btn-secondary py-1.5 rounded text-[11px] disabled:opacity-50"
                >
                  {t(lang, 'set_sync_down')}
                </button>
              </div>
              {cloudConflict && cloudUser && (
                <button
                  disabled={cloudBusy}
                  onClick={async () => {
                    setCloudBusy(true);
                    try {
                      const r = await uploadCloudSave(save, true);
                      setCloudConflict(false);
                      engine.pushToast(r.message, r.ok ? 'heal' : 'info');
                    } catch (err) {
                      engine.pushToast(err instanceof Error ? err.message : 'Overwrite failed.', 'danger');
                    } finally {
                      setCloudBusy(false);
                    }
                  }}
                  className="nw-btn-secondary w-full py-1.5 rounded text-[11px]"
                  style={{color: 'var(--nw-danger)'}}
                >
                  {lang === 'tr' ? 'Bulut Kaydının Üzerine Yaz' : 'Overwrite Newer Cloud Save'}
                </button>
              )}
            </div>

            {/* Save Export / Import / Wipe */}
            <div className="nw-panel rounded-xl p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    const json = exportSaveToJson(save);
                    setImportText(json);
                    navigator.clipboard?.writeText(json);
                    engine.pushToast('Save JSON exported & copied.', 'info');
                  }}
                  className="nw-btn-secondary py-2 rounded-lg text-[11px]"
                >
                  {t(lang, 'set_export')}
                </button>
                <button
                  onClick={() => engine.importSaveJson(importText)}
                  disabled={!importText.trim()}
                  className="nw-btn-secondary py-2 rounded-lg text-[11px]"
                >
                  {t(lang, 'set_import')}
                </button>
              </div>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={3}
                placeholder="Paste exported save JSON here..."
                className="w-full nw-panel-elevated rounded-lg p-2 text-[10px] font-mono-num"
              />
              <button
                onClick={() => engine.wipeSave()}
                className="nw-btn-secondary w-full py-2 rounded-lg text-[11px]"
                style={{color: 'var(--nw-danger)'}}
              >
                {t(lang, 'set_delete_account')}
              </button>
            </div>

            {/* Strictly dev-only Debug Panel */}
            <DebugPanel engine={engine} />
          </div>
        )}
      </div>
    </div>
  );
};
