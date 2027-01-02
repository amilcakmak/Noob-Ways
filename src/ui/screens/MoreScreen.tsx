import React, {useEffect, useRef, useState} from 'react';
import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Database,
  Download,
  Palette,
  ScrollText,
  Settings,
  Shield,
  SlidersHorizontal,
  Terminal,
  Trash2,
  User,
} from 'lucide-react';
import {RARITY_ORDER} from '../../config/balance';
import {CLAN_SHOP_ITEMS, SIMULATED_CLANS} from '../../config/clans';
import {HERO_DEFINITIONS} from '../../config/heroes';
import {PET_DEFINITIONS} from '../../config/pets';
import {
  downloadCloudSave,
  signInWithGoogle,
  signOutCloud,
  uploadCloudSave,
} from '../../cloud/cloudSync';
import {useFirebase} from '../../cloud/FirebaseProvider';
import {adProvider} from '../../ads/adService';
import type {GraphicsQuality, QuestCategory} from '../../core/types';
import {formatCompact, formatDuration} from '../../core/utils';
import type {useGameEngine} from '../../hooks/useGameEngine';
import type {OtaUpdaterState} from '../../hooks/useOtaUpdater';
import {getEquippedItemIds, getResolvedAutoSellRules} from '../../inventory/inventorySystem';
import {t} from '../../localization';
import {OTA_CURRENT_RELEASE_DATE} from '../../ota/otaConfig';
import {
  compareVersions,
  formatBytes,
  formatDisplayVersion,
  formatRelativeReleaseTime,
} from '../../ota/otaLogic';
import {buildFarmPlannerSummary} from '../../progression/farmPlanner';
import {getClaimableQuestCount} from '../../progression/questSystem';
import {getRuneTreeTotalRanks} from '../../progression/runeTreeSystem';
import {exportSaveToJson} from '../../storage/saveService';
import {RARITY_COLORS} from '../../themes';
import {DebugPanel} from '../components/DebugPanel';
import {FarmPlannerPanel} from '../components/FarmPlannerPanel';
import {PWAInstallButton} from '../components/PWAControls';
import {QuestsPanel} from '../components/QuestsPanel';

export type MoreSection =
  | 'overview'
  | 'status'
  | 'quests'
  | 'farm'
  | 'clan'
  | 'profile'
  | 'settings';

type SettingsGroupKey = 'display' | 'loot' | 'updates' | 'cloud' | 'data';

export const MoreScreen: React.FC<{
  engine: ReturnType<typeof useGameEngine>;
  ota?: OtaUpdaterState;
  section?: MoreSection;
  onSectionChange?: (section: MoreSection) => void;
  questCat?: QuestCategory;
  onQuestCatChange?: (cat: QuestCategory) => void;
  onPreviewBiomeShift?: () => void;
  floatingDebugOpen?: boolean;
  onToggleFloatingDebug?: () => void;
  floatingDebugChipVisible?: boolean;
  onToggleFloatingDebugChip?: () => void;
}> = ({
  engine,
  ota,
  section: controlledSection,
  onSectionChange,
  questCat: controlledQuestCat,
  onQuestCatChange,
  onPreviewBiomeShift,
  floatingDebugOpen,
  onToggleFloatingDebug,
  floatingDebugChipVisible,
  onToggleFloatingDebugChip,
}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const [localSection, setLocalSection] = useState<MoreSection>('overview');
  const [localQuestCat, setLocalQuestCat] = useState<QuestCategory>('main');
  const section = controlledSection ?? localSection;
  const setSection = onSectionChange ?? setLocalSection;
  const questCat = controlledQuestCat ?? localQuestCat;
  const setQuestCat = onQuestCatChange ?? setLocalQuestCat;

  const [clanNameInput, setClanNameInput] = useState('');
  const [clanDescInput, setClanDescInput] = useState('');
  const [nameInput, setNameInput] = useState(save.profile.username);
  const [importText, setImportText] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudConflict, setCloudConflict] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<SettingsGroupKey, boolean>>({
    display: true,
    loot: false,
    updates: false,
    cloud: false,
    data: false,
  });
  const [otaNowMs, setOtaNowMs] = useState(() => Date.now());
  const [otaDiagOpen, setOtaDiagOpen] = useState(false);
  const historyAutoFetchedRef = useRef(false);

  const {user: cloudUser, configured: firebaseConfigured} = useFirebase();

  const otaManifestConfigured = ota?.manifestConfigured ?? false;
  const otaRefreshHistory = ota?.refreshReleaseHistory;
  const otaHistoryCount = ota?.releaseHistory.length ?? 0;
  const otaHistoryLoading = ota?.historyLoading ?? false;

  useEffect(() => {
    if (!openGroups.updates || !otaRefreshHistory) return;
    setOtaNowMs(Date.now());
    const timer = window.setInterval(() => {
      setOtaNowMs(Date.now());
    }, 30_000);

    if (
      otaManifestConfigured &&
      !historyAutoFetchedRef.current &&
      otaHistoryCount === 0 &&
      !otaHistoryLoading
    ) {
      historyAutoFetchedRef.current = true;
      void otaRefreshHistory();
    }

    return () => window.clearInterval(timer);
  }, [
    openGroups.updates,
    otaManifestConfigured,
    otaRefreshHistory,
    otaHistoryCount,
    otaHistoryLoading,
  ]);

  const toggleGroup = (key: SettingsGroupKey) => {
    setOpenGroups((prev) => ({...prev, [key]: !prev[key]}));
  };

  // Real derived account telemetry (zero fabricated values)
  const claimable = getClaimableQuestCount(save);
  const cubeLevel = save.inventory.cube?.level ?? 1;
  const runeRanks = getRuneTreeTotalRanks(save.runeTree);
  const unlockedPets = PET_DEFINITIONS.filter((p) => save.pets[p.id]?.unlocked).length;
  const unlockedHeroes = Object.values(save.heroes).filter((h) => h.unlocked).length;
  const equippedIds = getEquippedItemIds(save.heroes);
  const vaultCount = save.inventory.items.filter((i) => !equippedIds.has(i.id)).length;
  const pendingLootCount = save.inventory.pendingLootQueue?.length ?? 0;
  const farmSummary = buildFarmPlannerSummary(save.farmStats, 'gold');
  const autoSellEnabled = Boolean(save.inventory.autoSellEnabled);
  const cloudStatusLabel = cloudUser
    ? t(lang, 'hub_cloud_connected')
    : t(lang, 'hub_cloud_guest');

  const sectionTitleMap: Record<Exclude<MoreSection, 'overview'>, string> = {
    status: t(lang, 'hub_overview_detail'),
    quests: t(lang, 'quests_title'),
    farm: t(lang, 'farm_title'),
    clan: t(lang, 'clan_title'),
    profile: t(lang, 'profile_title'),
    settings: t(lang, 'settings_title'),
  };

  const moduleCards: {
    id: Exclude<MoreSection, 'overview'>;
    icon: React.ComponentType<{className?: string}>;
    title: string;
    subtitle: string;
    metric: string;
    accent: string;
  }[] = [
    {
      id: 'status',
      icon: Activity,
      title: t(lang, 'hub_status_title'),
      subtitle: t(lang, 'hub_status_sub'),
      metric: `${t(lang, 'hub_cube_lv')} ${cubeLevel} · ${runeRanks} ${t(lang, 'hub_rune_ranks')}`,
      accent: 'var(--nw-info)',
    },
    {
      id: 'quests',
      icon: ScrollText,
      title: t(lang, 'quests_short'),
      subtitle: t(lang, 'hub_quests_sub'),
      metric:
        claimable > 0
          ? `${claimable} ${t(lang, 'hub_claimable')}`
          : `${save.quests.claimedIds.length} ${t(lang, 'pvp_completed')}`,
      accent: claimable > 0 ? 'var(--nw-heal)' : 'var(--nw-accent)',
    },
    {
      id: 'farm',
      icon: BarChart3,
      title: t(lang, 'farm_tab'),
      subtitle: t(lang, 'hub_farm_sub'),
      metric: farmSummary.bestGold
        ? `${t(lang, 'floor')} ${farmSummary.bestGold.floor} · ${formatCompact(farmSummary.bestGold.goldPerHour)}g/h`
        : `${t(lang, 'floor')} ${save.dungeon.currentFloor}`,
      accent: 'var(--nw-accent)',
    },
    {
      id: 'clan',
      icon: Shield,
      title: t(lang, 'clan_title').split(' ')[0],
      subtitle: t(lang, 'hub_clan_sub'),
      metric: save.clan.inClan
        ? `${save.clan.name} · Lv.${save.clan.level}`
        : t(lang, 'hub_no_clan'),
      accent: 'var(--nw-magic)',
    },
    {
      id: 'profile',
      icon: User,
      title: t(lang, 'profile_title').split(' ')[0],
      subtitle: t(lang, 'hub_profile_sub'),
      metric: `${formatCompact(save.quests.stats.enemiesDefeated)} · ${unlockedHeroes}/8`,
      accent: 'var(--nw-text)',
    },
    {
      id: 'settings',
      icon: Settings,
      title: t(lang, 'settings_title'),
      subtitle: t(lang, 'hub_settings_sub'),
      metric: `${lang.toUpperCase()} · ${save.settings.theme === 'royal' ? 'Royal' : 'Quartz'} · ${cloudStatusLabel}`,
      accent: 'var(--nw-text-muted)',
    },
  ];

  const renderCollapsibleHeader = (
    key: SettingsGroupKey,
    icon: React.ComponentType<{className?: string}>,
    title: string,
    summary: string,
  ) => {
    const Icon = icon;
    const isOpen = openGroups[key];
    return (
      <button
        type="button"
        onClick={() => toggleGroup(key)}
        aria-expanded={isOpen}
        className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--nw-bg-elevated)',
              color: isOpen ? 'var(--nw-accent)' : 'var(--nw-text-muted)',
            }}
          >
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-xs font-bold truncate">{title}</div>
            <div
              className="text-[11px] font-mono-num truncate"
              style={{color: 'var(--nw-text-muted)'}}
            >
              {summary}
            </div>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
          style={{color: 'var(--nw-text-muted)'}}
        />
      </button>
    );
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Sub-view Compact Back Header (no cramped horizontal pill tabs) */}
      {section !== 'overview' && (
        <header
          className="h-12 px-2.5 flex items-center justify-between gap-2 border-b shrink-0"
          style={{
            backgroundColor: 'var(--nw-bg-surface)',
            borderColor: 'var(--nw-border)',
          }}
        >
          <button
            type="button"
            onClick={() => setSection('overview')}
            className="min-h-[44px] px-2.5 rounded-lg flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            style={{color: 'var(--nw-accent)'}}
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{t(lang, 'hub_back')}</span>
          </button>
          <h2 className="font-display text-sm font-bold truncate text-center flex-1">
            {sectionTitleMap[section]}
          </h2>
          <div className="w-[72px] shrink-0" aria-hidden="true" />
        </header>
      )}

      <div className="nw-scroll flex-1 p-4 space-y-4">
        {/* COMMAND HUB OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-4">
            {/* Top Summary Command Panel */}
            <section
              className="nw-panel rounded-2xl p-4 space-y-3"
              style={{borderColor: 'var(--nw-border-strong)'}}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-bold tracking-wide truncate">
                    {save.profile.username}
                  </h1>
                  <div
                    className="text-xs font-mono-num mt-0.5 flex flex-wrap items-center gap-1.5"
                    style={{color: 'var(--nw-text-muted)'}}
                  >
                    <span>Lv.{save.profile.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>P{save.prestige.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t(lang, 'hub_party')} {save.party.length}/3</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                    {t(lang, 'hub_active_floor')}
                  </div>
                  <div
                    className="font-mono-num text-xl font-bold leading-tight"
                    style={{color: 'var(--nw-accent)'}}
                  >
                    {save.dungeon.currentFloor}
                  </div>
                </div>
              </div>

              <div
                className="pt-2.5 border-t flex items-center justify-between gap-2 text-[11px] font-mono-num"
                style={{borderColor: 'var(--nw-border)', color: 'var(--nw-text-muted)'}}
              >
                <span>
                  {t(lang, 'hub_best_floor')}:{' '}
                  <strong style={{color: 'var(--nw-text)'}}>{save.dungeon.highestFloor}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t(lang, 'hub_pvp_progress')}:{' '}
                  <strong style={{color: 'var(--nw-text)'}}>
                    {save.pvp.completedSections.length}/20
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t(lang, 'hub_pets_unlocked')}:{' '}
                  <strong style={{color: 'var(--nw-heal)'}}>
                    {unlockedPets}/{PET_DEFINITIONS.length}
                  </strong>
                </span>
              </div>
            </section>

            {/* Module Card Grid (2 columns mobile-first, 3 columns wide) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="font-display text-xs font-bold tracking-wide" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_title')}
                </h2>
                <span className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_open_tab_hint')}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {moduleCards.map(({id, icon: Icon, title, subtitle, metric, accent}) => {
                  const showClaimAll = id === 'quests' && claimable > 0;
                  if (showClaimAll) {
                    return (
                      <div
                        key={id}
                        className="nw-panel rounded-2xl p-3.5 text-left flex flex-col justify-between gap-3 min-h-[126px]"
                        style={{borderColor: 'var(--nw-heal)'}}
                      >
                        <button
                          type="button"
                          onClick={() => setSection(id)}
                          className="w-full text-left flex flex-col gap-3 flex-1 min-w-0 transition-opacity duration-150 active:opacity-80"
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--nw-bg-elevated)',
                                color: accent,
                              }}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <ChevronRight
                              className="w-4 h-4 shrink-0"
                              style={{color: 'var(--nw-text-muted)'}}
                            />
                          </div>

                          <div className="space-y-1 min-w-0 w-full">
                            <div className="font-display text-sm font-bold truncate">
                              {title}
                            </div>
                            <div
                              className="text-[11px] leading-snug line-clamp-2"
                              style={{color: 'var(--nw-text-muted)'}}
                            >
                              {subtitle}
                            </div>
                          </div>
                        </button>

                        <div
                          className="pt-2 border-t w-full flex items-center justify-between gap-1.5"
                          style={{borderColor: 'var(--nw-border)'}}
                        >
                          <span
                            className="font-mono-num text-[10.5px] font-semibold truncate"
                            style={{color: 'var(--nw-heal)'}}
                          >
                            {metric}
                          </span>
                          <button
                            type="button"
                            onClick={() => engine.claimAllQuests()}
                            className="nw-btn-primary px-2 py-1 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0"
                          >
                            {t(lang, 'q_claim_all')}
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSection(id)}
                      className="nw-panel rounded-2xl p-3.5 text-left flex flex-col justify-between gap-3 min-h-[126px] transition-transform duration-150 active:scale-[0.98]"
                      style={{borderColor: 'var(--nw-border)'}}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--nw-bg-elevated)',
                            color: accent,
                          }}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <ChevronRight
                          className="w-4 h-4 shrink-0"
                          style={{color: 'var(--nw-text-muted)'}}
                        />
                      </div>

                      <div className="space-y-1 min-w-0 w-full">
                        <div className="font-display text-sm font-bold truncate">
                          {title}
                        </div>
                        <div
                          className="text-[11px] leading-snug line-clamp-2"
                          style={{color: 'var(--nw-text-muted)'}}
                        >
                          {subtitle}
                        </div>
                      </div>

                      <div
                        className="font-mono-num text-[11px] font-semibold truncate pt-2 border-t w-full"
                        style={{
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-accent)',
                        }}
                      >
                        {metric}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SYSTEM STATUS OVERVIEW (Replaces AI Strategy Advisor) */}
        {section === 'status' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="nw-panel rounded-2xl p-3.5 space-y-1">
                <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_cube_lv')}
                </div>
                <div className="font-mono-num text-xl font-bold" style={{color: 'var(--nw-accent)'}}>
                  Lv.{cubeLevel}
                </div>
                <div className="text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                  {save.inventory.cube?.totalSynthesized ?? 0} · {save.inventory.cube?.totalSmelted ?? 0}
                </div>
              </div>
              <div className="nw-panel rounded-2xl p-3.5 space-y-1">
                <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_rune_ranks')}
                </div>
                <div className="font-mono-num text-xl font-bold" style={{color: 'var(--nw-info)'}}>
                  {runeRanks}
                </div>
                <div className="text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                  {save.economy.currencies.runeStones} {t(lang, 'cur_runeStones')}
                </div>
              </div>
              <div className="nw-panel rounded-2xl p-3.5 space-y-1">
                <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_pets_unlocked')}
                </div>
                <div className="font-mono-num text-xl font-bold" style={{color: 'var(--nw-heal)'}}>
                  {unlockedPets}/{PET_DEFINITIONS.length}
                </div>
                <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {unlockedHeroes}/8 {t(lang, 'prof_heroes')}
                </div>
              </div>
              <div className="nw-panel rounded-2xl p-3.5 space-y-1">
                <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_vault_items')}
                </div>
                <div className="font-mono-num text-xl font-bold">
                  {vaultCount}/{save.inventory.capacity}
                </div>
                <div className="text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                  {t(lang, 'hub_pending_loot')}: {pendingLootCount}
                </div>
              </div>
            </div>

            <div className="nw-panel rounded-2xl p-4 space-y-2.5">
              <div className="font-display text-xs font-bold">{t(lang, 'your_team')}</div>
              <div className="divide-y" style={{borderColor: 'var(--nw-border)'}}>
                {save.party.map((hid) => {
                  const h = save.heroes[hid];
                  const def = HERO_DEFINITIONS[hid];
                  if (!h || !def) return null;
                  return (
                    <div
                      key={hid}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold">{def.name}</span>
                      <span className="font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                        Lv.{h.level} · ★{h.stars}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="nw-panel rounded-2xl p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'hub_pvp_progress')}</span>
                <span className="font-mono-num font-bold">
                  {save.pvp.completedSections.length}/20 · P{save.prestige.level}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'set_auto_equip')}</span>
                <span className="font-mono-num font-bold">
                  {t(lang, save.settings.autoEquipFree ? 'on' : 'off')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'set_show_loot_cards')}</span>
                <span className="font-mono-num font-bold">
                  {t(lang, save.settings.showLootCards !== false ? 'on' : 'off')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'set_auto_sell')}</span>
                <span className="font-mono-num font-bold">
                  {t(lang, autoSellEnabled ? 'on' : 'off')}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* QUESTS */}
        {section === 'quests' && (
          <QuestsPanel
            engine={engine}
            category={questCat}
            onCategoryChange={setQuestCat}
          />
        )}

        {/* FARM PLANNER */}
        {section === 'farm' && <FarmPlannerPanel engine={engine} />}

        {/* CLAN */}
        {section === 'clan' && (
          <div className="space-y-3">
            <div className="text-[11px] px-1" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'clan_sim_notice')}
            </div>

            {!save.clan.inClan ? (
              <>
                <div className="nw-panel rounded-2xl p-4 space-y-2.5">
                  <div className="font-display text-xs font-bold">{t(lang, 'clan_create')}</div>
                  <input
                    value={clanNameInput}
                    onChange={(e) => setClanNameInput(e.target.value)}
                    placeholder={t(lang, 'clan_name')}
                    className="w-full nw-panel-elevated rounded-xl px-3 min-h-[44px] text-xs"
                  />
                  <input
                    value={clanDescInput}
                    onChange={(e) => setClanDescInput(e.target.value)}
                    placeholder={t(lang, 'clan_desc')}
                    className="w-full nw-panel-elevated rounded-xl px-3 min-h-[44px] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => engine.createClan(clanNameInput, clanDescInput)}
                    className="nw-btn-primary w-full min-h-[44px] rounded-xl text-xs"
                  >
                    {t(lang, 'create')}
                  </button>
                </div>

                <div className="space-y-2">
                  {SIMULATED_CLANS.map((c) => (
                    <div key={c.id} className="nw-panel rounded-2xl p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold truncate">
                          {c.name} · Lv.{c.level}
                        </div>
                        <div className="text-[11px] truncate" style={{color: 'var(--nw-text-muted)'}}>
                          {c.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => engine.joinClan(c.id)}
                        className="nw-btn-primary px-4 min-h-[40px] rounded-xl text-xs shrink-0"
                      >
                        {t(lang, 'join')}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="nw-panel rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold truncate">
                        {save.clan.name} · Lv.{save.clan.level}
                      </div>
                      <div className="text-[11px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                        XP {save.clan.xp}/{save.clan.xpToNext}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={engine.leaveClan}
                      className="nw-btn-secondary px-3 min-h-[38px] rounded-xl text-[11px] shrink-0"
                    >
                      {t(lang, 'leave')}
                    </button>
                  </div>
                  <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                    {t(lang, 'clan_donate_desc')}
                  </div>
                  <button
                    type="button"
                    onClick={engine.donateClan}
                    disabled={save.economy.currencies.gold < 250}
                    className="nw-btn-primary w-full min-h-[44px] rounded-xl text-xs"
                  >
                    {t(lang, 'donate')} (250g)
                  </button>
                </div>

                {/* Clan Boss */}
                <div className="nw-panel rounded-2xl p-4 space-y-2.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{t(lang, 'clan_boss')} Lv.{save.clan.bossLevel}</span>
                    <span className="font-mono-num">
                      {formatCompact(save.clan.bossHp)}/{formatCompact(save.clan.bossMaxHp)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{backgroundColor: 'var(--nw-bg-elevated)'}}>
                    <div
                      className="h-full"
                      style={{
                        width: `${(save.clan.bossHp / Math.max(1, save.clan.bossMaxHp)) * 100}%`,
                        backgroundColor: 'var(--nw-danger)',
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={engine.attackClanBoss}
                    disabled={save.clan.bossAttemptsToday >= 3}
                    className="nw-btn-secondary w-full min-h-[42px] rounded-xl text-xs"
                  >
                    {t(lang, 'clan_attack_boss')} ({3 - save.clan.bossAttemptsToday}/3)
                  </button>
                </div>

                {/* Clan War */}
                <div className="nw-panel rounded-2xl p-4 space-y-2.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{t(lang, 'clan_war')} vs {save.clan.warOpponentName}</span>
                    <span className="font-mono-num">W: {save.clan.warWins}</span>
                  </div>
                  <div className="text-xs font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                    {save.clan.warScore} vs {save.clan.enemyWarScore}
                  </div>
                  <button
                    type="button"
                    onClick={engine.warStrikeClan}
                    className="nw-btn-secondary w-full min-h-[42px] rounded-xl text-xs"
                  >
                    {t(lang, 'clan_war_march')}
                  </button>
                </div>

                {/* Clan Shop */}
                <div className="nw-panel rounded-2xl p-4 space-y-2">
                  <div className="font-display text-xs font-bold">{t(lang, 'clan_shop')}</div>
                  {CLAN_SHOP_ITEMS.map((it) => {
                    const bought = save.clan.shopPurchases[it.id] ?? 0;
                    const canBuy =
                      bought < it.dailyLimit &&
                      save.economy.currencies.gold >= it.costGold &&
                      save.economy.currencies.pvpTokens >= it.costPvpTokens;
                    return (
                      <div
                        key={it.id}
                        className="flex items-center justify-between gap-2 text-xs py-2 border-t first:border-t-0"
                        style={{borderColor: 'var(--nw-border)'}}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{t(lang, it.nameKey)}</div>
                          <div className="text-[10px] font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                            {it.costGold > 0 ? `${it.costGold}g · ` : ''}
                            {it.costPvpTokens} Tokens ({bought}/{it.dailyLimit})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => engine.buyClanShopItem(it.id)}
                          disabled={!canBuy}
                          className="nw-btn-primary px-3 min-h-[38px] rounded-xl text-[11px] shrink-0"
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

        {/* PROFILE */}
        {section === 'profile' && (
          <div className="space-y-3">
            <div className="nw-panel rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-semibold">{t(lang, 'prof_username')}</div>
              <div className="flex gap-2">
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 nw-panel-elevated rounded-xl px-3 min-h-[44px] text-xs"
                />
                <button
                  type="button"
                  onClick={() => engine.setUsername(nameInput)}
                  className="nw-btn-primary px-4 min-h-[44px] rounded-xl text-xs shrink-0"
                >
                  {t(lang, 'save')}
                </button>
              </div>
            </div>

            <div className="nw-panel rounded-2xl p-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_level')}</div>
                <div className="font-mono-num text-base font-bold">{save.profile.level}</div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'highest_floor')}</div>
                <div className="font-mono-num text-base font-bold">{save.dungeon.highestFloor}</div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_kills')}</div>
                <div className="font-mono-num text-base font-bold">
                  {formatCompact(save.quests.stats.enemiesDefeated)}
                </div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_bosses')}</div>
                <div className="font-mono-num text-base font-bold">{save.quests.stats.bossesDefeated}</div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_gold')}</div>
                <div className="font-mono-num text-base font-bold">
                  {formatCompact(save.economy.totalGoldEarned)}
                </div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_time')}</div>
                <div className="font-mono-num text-base font-bold">
                  {formatDuration(save.profile.totalPlaySeconds)}
                </div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prestige_level')}</div>
                <div className="font-mono-num text-base font-bold">{save.prestige.level}</div>
              </div>
              <div>
                <div style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'prof_heroes')}</div>
                <div className="font-mono-num text-base font-bold">{unlockedHeroes}/8</div>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS — 4 Collapsible Groups */}
        {section === 'settings' && (
          <div className="space-y-3 text-xs">
            {/* Group 1: Display & Gameplay */}
            <div className="nw-panel rounded-2xl overflow-hidden">
              {renderCollapsibleHeader(
                'display',
                Palette,
                t(lang, 'hub_set_display'),
                `${lang.toUpperCase()} · ${save.settings.theme === 'royal' ? 'Royal' : 'Quartz'} · ${save.settings.quality}`,
              )}
              {openGroups.display && (
                <div
                  className="px-4 pb-4 pt-3 border-t space-y-3"
                  style={{borderColor: 'var(--nw-border)'}}
                >
                  <div className="flex items-center justify-between">
                    <span>{t(lang, 'set_language')}</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine.setLanguage('en')}
                        className={lang === 'en' ? 'nw-btn-primary px-3 min-h-[38px] rounded-lg text-[11px]' : 'nw-btn-secondary px-3 min-h-[38px] rounded-lg text-[11px]'}
                      >
                        EN
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.setLanguage('tr')}
                        className={lang === 'tr' ? 'nw-btn-primary px-3 min-h-[38px] rounded-lg text-[11px]' : 'nw-btn-secondary px-3 min-h-[38px] rounded-lg text-[11px]'}
                      >
                        TR
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div>{t(lang, 'set_theme')}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine.setTheme('royal')}
                        className={save.settings.theme === 'royal' ? 'nw-btn-primary min-h-[40px] rounded-xl text-[11px]' : 'nw-btn-secondary min-h-[40px] rounded-xl text-[11px]'}
                      >
                        {t(lang, 'theme_royal')}
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.setTheme('quartz')}
                        className={save.settings.theme === 'quartz' ? 'nw-btn-primary min-h-[40px] rounded-xl text-[11px]' : 'nw-btn-secondary min-h-[40px] rounded-xl text-[11px]'}
                      >
                        {t(lang, 'theme_quartz')}
                      </button>
                    </div>
                  </div>

                  {/* Open Voxel World / Classic Boxed Dungeon instant toggle */}
                  <div className="space-y-1.5 pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
                    <div className="font-semibold">{t(lang, 'set_world_mode')}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine.setSetting('dungeonWorldMode', 'voxel')}
                        className={(save.settings.dungeonWorldMode ?? 'voxel') === 'voxel' ? 'nw-btn-primary min-h-[40px] rounded-xl text-[11px] whitespace-nowrap' : 'nw-btn-secondary min-h-[40px] rounded-xl text-[11px] whitespace-nowrap'}
                      >
                        {t(lang, 'world_mode_voxel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.setSetting('dungeonWorldMode', 'classic')}
                        className={save.settings.dungeonWorldMode === 'classic' ? 'nw-btn-primary min-h-[40px] rounded-xl text-[11px] whitespace-nowrap' : 'nw-btn-secondary min-h-[40px] rounded-xl text-[11px] whitespace-nowrap'}
                      >
                        {t(lang, 'world_mode_classic')}
                      </button>
                    </div>
                    <p className="text-[11px] leading-snug" style={{color: 'var(--nw-text-muted)'}}>
                      {t(lang, 'world_mode_desc')}
                    </p>
                    {onPreviewBiomeShift && (save.settings.dungeonWorldMode ?? 'voxel') === 'voxel' && (
                      <button
                        type="button"
                        onClick={onPreviewBiomeShift}
                        className="nw-btn-secondary w-full min-h-[40px] rounded-xl text-[11px] font-semibold"
                      >
                        {t(lang, 'world_preview_biome')}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span>{t(lang, 'set_quality')}</span>
                    <select
                      value={save.settings.quality}
                      onChange={(e) => engine.setQuality(e.target.value as GraphicsQuality)}
                      className="nw-panel-elevated rounded-lg px-2.5 min-h-[38px] text-[11px]"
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
                      ['showUnitHealthBars', 'set_unit_hp_bars'],
                    ] as const
                  ).map(([key, labelKey]) => (
                    <label
                      key={key}
                      className="flex items-center justify-between cursor-pointer min-h-[40px]"
                    >
                      <span>{t(lang, labelKey)}</span>
                      <input
                        type="checkbox"
                        checked={save.settings[key] !== false}
                        onChange={(e) => engine.setSetting(key, e.target.checked)}
                        className="w-4 h-4 accent-yellow-500"
                      />
                    </label>
                  ))}

                  <div className="pt-1 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => engine.setTutorialStep(0, false)}
                      className="nw-btn-secondary px-3 min-h-[40px] rounded-xl text-[11px]"
                    >
                      {t(lang, 'set_replay_tutorial')}
                    </button>
                    <PWAInstallButton lang={lang} />
                  </div>
                  {adProvider.isLiveNative && (
                    <button
                      type="button"
                      onClick={() => void adProvider.showPrivacyOptionsForm()}
                      className="nw-btn-secondary w-full min-h-[40px] rounded-xl text-[11px] font-semibold flex items-center justify-center gap-2"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      {t(lang, 'set_privacy_options')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Group 2: Loot Automation */}
            {(() => {
              const autoSellRules = getResolvedAutoSellRules(save.inventory);
              return (
                <div className="nw-panel rounded-2xl overflow-hidden">
                  {renderCollapsibleHeader(
                    'loot',
                    SlidersHorizontal,
                    t(lang, 'hub_set_loot'),
                    `${t(lang, 'set_auto_equip')}: ${t(lang, save.settings.autoEquipFree ? 'on' : 'off')} · ${t(lang, 'set_show_loot_cards')}: ${t(lang, save.settings.showLootCards !== false ? 'on' : 'off')} · ${t(lang, 'set_auto_sell')}: ${t(lang, autoSellEnabled ? 'on' : 'off')}`,
                  )}
                  {openGroups.loot && (
                    <div
                      className="px-4 pb-4 pt-3 border-t space-y-3"
                      style={{borderColor: 'var(--nw-border)'}}
                    >
                      {/* Otomatik Ekipman */}
                      <div className="space-y-1">
                        <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                          <span className="font-display text-xs font-bold">
                            {t(lang, 'set_auto_equip')}
                          </span>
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

                      {/* Zindan Ganimet Kartlarını Göster / Gizle */}
                      <div className="pt-2.5 border-t space-y-1" style={{borderColor: 'var(--nw-border)'}}>
                        <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                          <span className="font-display text-xs font-bold">
                            {t(lang, 'set_show_loot_cards')}
                          </span>
                          <input
                            type="checkbox"
                            checked={save.settings.showLootCards !== false}
                            onChange={(e) => engine.setSetting('showLootCards', e.target.checked)}
                            className="w-4 h-4 accent-yellow-500 shrink-0"
                          />
                        </label>
                        <p className="text-[11px] leading-snug" style={{color: 'var(--nw-text-muted)'}}>
                          {t(lang, 'set_show_loot_cards_desc')}
                        </p>
                      </div>

                      {/* Otomatik Satış */}
                      <div className="pt-2.5 border-t space-y-2.5" style={{borderColor: 'var(--nw-border)'}}>
                        <div className="space-y-1">
                          <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                            <span className="font-display text-xs font-bold">
                              {t(lang, 'set_auto_sell')}
                            </span>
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
                                  className="px-2.5 py-1.5 min-h-[38px] rounded-xl text-[11px] font-medium border"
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

                        <div className="space-y-1.5 pt-2 border-t" style={{borderColor: 'var(--nw-border)'}}>
                          {(
                            [
                              ['allowHighRarity', 'eq_allow_high_rarity'],
                              ['allowUniqueOrRelic', 'eq_allow_unique'],
                              ['allowLockedOrProtected', 'eq_allow_protected'],
                            ] as const
                          ).map(([ruleKey, labelKey]) => (
                            <label
                              key={ruleKey}
                              className="flex items-center justify-between gap-2.5 cursor-pointer text-[11px] min-h-[36px]"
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
                  )}
                </div>
              );
            })()}

            {/* Group 3: Cloud Sync */}
            <div className="nw-panel rounded-2xl overflow-hidden">
              {renderCollapsibleHeader(
                'cloud',
                Cloud,
                t(lang, 'hub_set_cloud'),
                cloudUser
                  ? cloudUser.displayName || cloudUser.email || cloudStatusLabel
                  : cloudStatusLabel,
              )}
              {openGroups.cloud && (
                <div
                  className="px-4 pb-4 pt-3 border-t space-y-2.5"
                  style={{borderColor: 'var(--nw-border)'}}
                >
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
                        type="button"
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
                        className="nw-btn-primary min-h-[42px] rounded-xl text-[11px] col-span-2"
                      >
                        {t(lang, 'set_sign_in')}
                      </button>
                    ) : (
                      <button
                        type="button"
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
                        className="nw-btn-secondary min-h-[42px] rounded-xl text-[11px] col-span-2"
                      >
                        {t(lang, 'set_sign_out')}
                      </button>
                    )}
                    <button
                      type="button"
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
                      className="nw-btn-secondary min-h-[40px] rounded-xl text-[11px] disabled:opacity-50"
                    >
                      {t(lang, 'set_sync_up')}
                    </button>
                    <button
                      type="button"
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
                      className="nw-btn-secondary min-h-[40px] rounded-xl text-[11px] disabled:opacity-50"
                    >
                      {t(lang, 'set_sync_down')}
                    </button>
                  </div>
                  {cloudConflict && cloudUser && (
                    <button
                      type="button"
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
                      className="nw-btn-secondary w-full min-h-[40px] rounded-xl text-[11px]"
                      style={{color: 'var(--nw-danger)'}}
                    >
                      {lang === 'tr' ? 'Bulut Kaydının Üzerine Yaz' : 'Overwrite Newer Cloud Save'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Group 3.5: App Updates (OTA Live Updates + 3D Voxel Preview) */}
            {ota && (
              <div className="nw-panel rounded-2xl overflow-hidden">
                {renderCollapsibleHeader(
                  'updates',
                  Download,
                  t(lang, 'ota_group_title'),
                  `${formatDisplayVersion(ota.currentVersion, OTA_CURRENT_RELEASE_DATE)} · ${
                    ota.status === 'checking'
                      ? t(lang, 'ota_checking')
                      : ota.status === 'downloading'
                        ? `${Math.round(ota.progressPct)}%`
                        : ota.status === 'ready'
                          ? t(lang, 'ota_ready_title')
                          : ota.status === 'upToDate'
                            ? t(lang, 'ota_up_to_date')
                            : ota.status === 'error'
                              ? t(lang, 'ota_error')
                              : t(lang, 'ota_current_version')
                  }`,
                )}
                {openGroups.updates && (
                  <div
                    className="px-4 pb-4 pt-3 border-t space-y-2.5"
                    style={{borderColor: 'var(--nw-border)'}}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'ota_current_version')}</span>
                      <span className="font-mono-num font-bold" style={{color: 'var(--nw-accent)'}}>
                        {formatDisplayVersion(ota.currentVersion, OTA_CURRENT_RELEASE_DATE)}
                      </span>
                    </div>

                    {ota.lastCheckedAt && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'ota_last_check')}</span>
                        <span className="font-mono-num" style={{color: 'var(--nw-text-muted)'}}>
                          {new Date(ota.lastCheckedAt).toLocaleTimeString(lang === 'tr' ? 'tr-TR' : 'en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}

                    <p className="text-[11px] leading-relaxed" style={{color: 'var(--nw-text-muted)'}}>
                      {!ota.isNativeOta
                        ? t(lang, 'ota_web_note')
                        : !ota.manifestConfigured
                          ? t(lang, 'ota_manifest_missing')
                          : ota.status === 'downloading'
                            ? `${t(lang, 'ota_downloading')} (${Math.round(ota.progressPct)}%)`
                            : ota.status === 'error' && ota.errorMessage
                              ? `${t(lang, 'ota_error')}: ${ota.errorMessage}`
                              : ota.status === 'upToDate'
                                ? t(lang, 'ota_up_to_date')
                                : ota.status === 'ready' && ota.availableRelease
                                  ? `${t(lang, 'ota_ready_title')}: ${formatDisplayVersion(ota.availableRelease.version, ota.availableRelease.releaseDate, ota.availableRelease.displayVersion)}`
                                  : t(lang, 'ota_updating_sub')}
                    </p>

                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        disabled={ota.status === 'checking' || ota.status === 'downloading'}
                        onClick={async () => {
                          const res = await ota.checkForUpdates({manual: true});
                          if (res === 'upToDate') engine.pushToast(t(lang, 'ota_up_to_date'), 'heal');
                          else if (res === 'error') engine.pushToast(t(lang, 'ota_error'), 'danger');
                          else if (res === 'unsupported') engine.pushToast(t(lang, 'ota_web_note'), 'info');
                        }}
                        className="nw-btn-primary w-full min-h-[42px] rounded-xl text-[11px] font-semibold"
                      >
                        {ota.status === 'checking' ? t(lang, 'ota_checking') : t(lang, 'ota_check_btn')}
                      </button>

                      <button
                        type="button"
                        onClick={ota.openPreview}
                        className="nw-btn-secondary w-full min-h-[42px] rounded-xl text-[11px] font-semibold"
                      >
                        {t(lang, 'ota_preview_btn')}
                      </button>
                    </div>

                    {/* Selectable Last 10 Published OTA Releases with relative timestamps */}
                    <div
                      className="pt-3 border-t space-y-2"
                      style={{borderColor: 'var(--nw-border)'}}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-display font-bold" style={{color: 'var(--nw-text)'}}>
                          {t(lang, 'ota_history_title')}
                        </span>
                        {ota.releaseHistory.length > 0 && (
                          <span className="font-mono-num text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                            {ota.releaseHistory.length}
                          </span>
                        )}
                      </div>

                      {ota.historyLoading && ota.releaseHistory.length === 0 ? (
                        <p className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                          {t(lang, 'ota_history_loading')}
                        </p>
                      ) : ota.historyError && ota.releaseHistory.length === 0 ? (
                        <p className="text-[11px] break-words" style={{color: 'var(--nw-danger)'}}>
                          {`${t(lang, 'ota_history_error')} (${ota.historyError})`}
                        </p>
                      ) : ota.releaseHistory.length === 0 ? (
                        <p className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
                          {ota.manifestConfigured
                            ? t(lang, 'ota_history_empty')
                            : t(lang, 'ota_manifest_missing')}
                        </p>
                      ) : (
                        <>
                          <div className="nw-scroll max-h-[260px] space-y-1.5 pr-1">
                            {ota.releaseHistory.map((rel) => {
                              const cmp = compareVersions(rel.version, ota.currentVersion);
                              const isCurrent = cmp === 0;
                              const isNewer = cmp > 0;
                              const isSelected = ota.selectedVersion === rel.version;
                              const relTime = formatRelativeReleaseTime(rel.publishedAt, lang, otaNowMs);
                              const sizeLabel = formatBytes(rel.sizeBytes);
                              const note =
                                lang === 'tr'
                                  ? rel.notesTr || rel.notesEn
                                  : rel.notesEn || rel.notesTr;
                              const badgeLabel = isCurrent
                                ? t(lang, 'ota_badge_current')
                                : isNewer
                                  ? t(lang, 'ota_badge_new')
                                  : t(lang, 'ota_badge_older');
                              const badgeColor = isCurrent
                                ? 'var(--nw-accent)'
                                : isNewer
                                  ? 'var(--nw-heal)'
                                  : 'var(--nw-text-muted)';

                              return (
                                <button
                                  key={rel.version}
                                  type="button"
                                  onClick={() => ota.selectRelease(rel.version)}
                                  className="w-full text-left rounded-xl p-2.5 border transition-colors"
                                  style={{
                                    backgroundColor: isSelected
                                      ? 'var(--nw-magic-soft)'
                                      : 'var(--nw-bg-elevated)',
                                    borderColor: isSelected
                                      ? 'var(--nw-border-strong)'
                                      : 'var(--nw-border)',
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono-num text-[11px] font-bold truncate" style={{color: 'var(--nw-text)'}}>
                                      {formatDisplayVersion(rel.version, rel.releaseDate, rel.displayVersion)}
                                    </span>
                                    <span
                                      className="text-[10px] font-semibold shrink-0"
                                      style={{color: badgeColor}}
                                    >
                                      {badgeLabel}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px]" style={{color: 'var(--nw-text-muted)'}}>
                                    <span className="truncate">
                                      {relTime || rel.releaseDate || ''}
                                    </span>
                                    {sizeLabel && (
                                      <span className="font-mono-num shrink-0">{sizeLabel}</span>
                                    )}
                                  </div>

                                  {note && (
                                    <p
                                      className="text-[10px] leading-snug mt-1 line-clamp-2"
                                      style={{color: 'var(--nw-text-muted)'}}
                                    >
                                      {note}
                                    </p>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {(() => {
                            const selectedEntry = ota.releaseHistory.find(
                              (e) => e.version === ota.selectedVersion,
                            );
                            if (!selectedEntry) return null;
                            const cmp = compareVersions(selectedEntry.version, ota.currentVersion);
                            const isCurrent = cmp === 0;
                            const isOlder = cmp < 0;
                            const isBusy =
                              ota.status === 'downloading' || ota.status === 'applying';
                            const btnLabel = isBusy
                              ? `${t(lang, 'ota_downloading')} (${Math.round(ota.progressPct)}%)`
                              : isCurrent
                                ? t(lang, 'ota_installed_selected')
                                : isOlder
                                  ? `${t(lang, 'ota_rollback_selected')} (v${selectedEntry.version})`
                                  : `${t(lang, 'ota_install_selected')} (v${selectedEntry.version})`;

                            return (
                              <button
                                type="button"
                                disabled={isCurrent || isBusy}
                                onClick={async () => {
                                  if (!ota.isNativeOta) {
                                    engine.pushToast(t(lang, 'ota_install_native_only'), 'info');
                                    return;
                                  }
                                  const ok = await ota.installRelease(selectedEntry);
                                  if (!ok) engine.pushToast(t(lang, 'ota_error'), 'danger');
                                }}
                                className={
                                  isOlder
                                    ? 'nw-btn-secondary w-full min-h-[40px] rounded-xl text-[11px] font-semibold'
                                    : 'nw-btn-primary w-full min-h-[40px] rounded-xl text-[11px] font-semibold'
                                }
                              >
                                {btnLabel}
                              </button>
                            );
                          })()}
                        </>
                      )}
                    </div>

                    {/* Collapsible Live OTA Diagnostic Log */}
                    <div
                      className="pt-3 border-t space-y-2"
                      style={{borderColor: 'var(--nw-border)'}}
                    >
                      <button
                        type="button"
                        onClick={() => setOtaDiagOpen((prev) => !prev)}
                        className="w-full flex items-center justify-between gap-2 text-[11px] min-h-[34px]"
                      >
                        <span className="flex items-center gap-1.5 font-display font-bold" style={{color: 'var(--nw-text)'}}>
                          <Terminal className="w-3.5 h-3.5" style={{color: 'var(--nw-accent)'}} />
                          {t(lang, 'ota_diag_title')}
                          {ota.logs.length > 0 && (
                            <span className="font-mono-num text-[10px] font-normal" style={{color: 'var(--nw-text-muted)'}}>
                              ({ota.logs.length})
                            </span>
                          )}
                        </span>
                        {otaDiagOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--nw-text-muted)'}} />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--nw-text-muted)'}} />
                        )}
                      </button>

                      {otaDiagOpen && (
                        <div className="space-y-2">
                          <div
                            className="rounded-xl p-2.5 border text-[10px] space-y-1 font-mono-num"
                            style={{
                              backgroundColor: 'var(--nw-bg-elevated)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-text-muted)',
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span>{t(lang, 'ota_diag_bundle_id')}</span>
                              <span style={{color: 'var(--nw-text)'}}>{ota.diagnostics.bundleId}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span>{t(lang, 'ota_diag_native_ver')}</span>
                              <span style={{color: 'var(--nw-text)'}}>{ota.diagnostics.nativeVersion}</span>
                            </div>
                            <div className="space-y-0.5 pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
                              <div className="flex items-center justify-between gap-2">
                                <span>{t(lang, 'ota_diag_manifest_url')}</span>
                                <span style={{color: 'var(--nw-accent)'}}>
                                  {ota.diagnostics.manifestSource === 'env'
                                    ? t(lang, 'ota_diag_source_env')
                                    : t(lang, 'ota_diag_source_default')}
                                </span>
                              </div>
                              <div className="break-all text-[9px] leading-snug" style={{color: 'var(--nw-text)'}}>
                                {ota.diagnostics.manifestUrl || '(empty)'}
                              </div>
                            </div>
                            {ota.diagnostics.historyUrl && (
                              <div className="space-y-0.5 pt-1 border-t" style={{borderColor: 'var(--nw-border)'}}>
                                <div>{t(lang, 'ota_diag_history_url')}</div>
                                <div className="break-all text-[9px] leading-snug" style={{color: 'var(--nw-text)'}}>
                                  {ota.diagnostics.historyUrl}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await ota.copyDiagnostics();
                                engine.pushToast(
                                  t(lang, ok ? 'ota_diag_copied' : 'ota_diag_copy_fail'),
                                  ok ? 'heal' : 'danger',
                                );
                              }}
                              className="nw-btn-secondary min-h-[34px] rounded-xl text-[10px] font-semibold flex items-center justify-center gap-1.5"
                            >
                              <Copy className="w-3 h-3" />
                              {t(lang, 'ota_diag_copy')}
                            </button>
                            <button
                              type="button"
                              disabled={ota.logs.length === 0}
                              onClick={ota.clearLogs}
                              className="nw-btn-secondary min-h-[34px] rounded-xl text-[10px] font-semibold flex items-center justify-center gap-1.5"
                            >
                              <Trash2 className="w-3 h-3" />
                              {t(lang, 'ota_diag_clear')}
                            </button>
                          </div>

                          <div
                            className="nw-scroll max-h-[180px] rounded-xl p-2 border font-mono-num text-[9.5px] leading-relaxed space-y-1"
                            style={{
                              backgroundColor: 'var(--nw-bg-elevated)',
                              borderColor: 'var(--nw-border)',
                            }}
                          >
                            {ota.logs.length === 0 ? (
                              <div style={{color: 'var(--nw-text-muted)'}}>
                                {t(lang, 'ota_diag_empty')}
                              </div>
                            ) : (
                              ota.logs
                                .slice()
                                .reverse()
                                .map((entry) => {
                                  const color =
                                    entry.level === 'error'
                                      ? 'var(--nw-danger)'
                                      : entry.level === 'warn'
                                        ? 'var(--nw-accent)'
                                        : 'var(--nw-text-muted)';
                                  return (
                                    <div key={entry.id} className="break-words" style={{color}}>
                                      <span className="opacity-70">{entry.timestamp}</span>{' '}
                                      <span className="font-semibold">[{entry.tag}]</span>{' '}
                                      <span>{entry.message}</span>
                                    </div>
                                  );
                                })
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Group 4: Save & Data */}
            <div className="nw-panel rounded-2xl overflow-hidden">
              {renderCollapsibleHeader(
                'data',
                Database,
                t(lang, 'hub_set_data'),
                `${t(lang, 'set_export')} · ${t(lang, 'set_import')}`,
              )}
              {openGroups.data && (
                <div
                  className="px-4 pb-4 pt-3 border-t space-y-2.5"
                  style={{borderColor: 'var(--nw-border)'}}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const json = exportSaveToJson(save);
                        setImportText(json);
                        navigator.clipboard?.writeText(json);
                        engine.pushToast('Save JSON exported & copied.', 'info');
                      }}
                      className="nw-btn-secondary min-h-[42px] rounded-xl text-[11px]"
                    >
                      {t(lang, 'set_export')}
                    </button>
                    <button
                      type="button"
                      onClick={() => engine.importSaveJson(importText)}
                      disabled={!importText.trim()}
                      className="nw-btn-secondary min-h-[42px] rounded-xl text-[11px]"
                    >
                      {t(lang, 'set_import')}
                    </button>
                  </div>
                  <textarea
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    rows={3}
                    placeholder="Paste exported save JSON here..."
                    className="w-full nw-panel-elevated rounded-xl p-2.5 text-[10px] font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => engine.wipeSave()}
                    className="nw-btn-secondary w-full min-h-[42px] rounded-xl text-[11px]"
                    style={{color: 'var(--nw-danger)'}}
                  >
                    {t(lang, 'set_delete_account')}
                  </button>

                  {/* Strictly dev-only Debug Panel launcher */}
                  <DebugPanel
                    engine={engine}
                    floatingOpen={floatingDebugOpen}
                    onToggleFloating={onToggleFloatingDebug}
                    chipVisible={floatingDebugChipVisible}
                    onToggleChipVisible={onToggleFloatingDebugChip}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
