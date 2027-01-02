import React, {useEffect, useRef, useState} from 'react';
import {Castle, Maximize2, Menu, ScrollText, Shield, Swords, Users, X} from 'lucide-react';
import type {HeroId, QuestCategory} from '../core/types';
import {useGameEngine} from '../hooks/useGameEngine';
import {useOtaUpdater} from '../hooks/useOtaUpdater';
import {t} from '../localization';
import {getClaimableQuestCount} from '../progression/questSystem';
import {DungeonViewport} from './components/DungeonViewport';
import {
  FloatingDebugWindow,
  readDebugChipVisible,
  writeDebugChipVisible,
} from './components/FloatingDebugWindow';
import {GlowingTrophyButton} from './components/GlowingTrophyButton';
import {LaunchAuthModal} from './components/LaunchAuthModal';
import {LeaderboardModal} from './components/LeaderboardModal';
import {LootCardDeckOverlay} from './components/LootCardDeckOverlay';
import {Modal} from './components/Modal';
import {OfflineIndicator} from './components/PWAControls';
import {PvPChestOverlay} from './components/PvPChestOverlay';
import {PvPWorldOverlay} from './components/PvPWorldOverlay';
import {QuestsPanel} from './components/QuestsPanel';
import {ResourceBar} from './components/ResourceBar';
import {TutorialOverlay} from './components/TutorialOverlay';
import {UpdatePromptModal} from './components/UpdatePromptModal';
import {UpdatingScreen} from './components/UpdatingScreen';
import {EquipmentScreen} from './screens/EquipmentScreen';
import {HeroesScreen} from './screens/HeroesScreen';
import {MoreScreen, type MoreSection} from './screens/MoreScreen';
import {OfflineRewardModal} from './screens/OfflineRewardModal';
import {PvPScreen} from './screens/PvPScreen';

type TabId = 'dungeon' | 'heroes' | 'equipment' | 'pvp' | 'more';

export const AppShell: React.FC = () => {
  const engine = useGameEngine();
  const ota = useOtaUpdater();
  const [tab, setTab] = useState<TabId>('dungeon');
  const [moreSection, setMoreSection] = useState<MoreSection>('overview');
  const [questCat, setQuestCat] = useState<QuestCategory>('main');
  const [questsFloatingOpen, setQuestsFloatingOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [selectedHeroId, setSelectedHeroId] = useState<HeroId | null>(null);
  const [biomePreviewSignal, setBiomePreviewSignal] = useState(0);
  const [floatingDebugOpen, setFloatingDebugOpen] = useState(false);
  const [floatingDebugChipVisible, setFloatingDebugChipVisible] = useState<boolean>(() =>
    readDebugChipVisible(),
  );
  const mainRef = useRef<HTMLElement | null>(null);
  const {save, loaded} = engine;
  const lang = save.settings.language;
  const isQuartz = save.settings.theme === 'quartz';
  const claimableQuests = getClaimableQuestCount(save);
  const pendingQueue = save.inventory.pendingLootQueue ?? [];
  const showDungeonLootCards = save.settings.showLootCards !== false;
  const pendingLootCount = showDungeonLootCards
    ? pendingQueue.length
    : pendingQueue.filter((e) => e.source !== 'dungeon').length;
  const visiblePendingCount = pendingLootCount;
  const onboardingOpen = !save.profile.onboardingCompleted;
  const tutorialActive =
    !onboardingOpen &&
    !save.profile.tutorialCompleted &&
    save.profile.tutorialStep >= 0 &&
    save.profile.tutorialStep < 5;
  const offlinePending = !onboardingOpen && Boolean(save.offline.pending && !save.offline.pending.claimed);
  const canShowLootDeck =
    tab === 'dungeon' &&
    !onboardingOpen &&
    !leaderboardOpen &&
    !engine.pvpAdventure &&
    !engine.pvpChestModal &&
    !questsFloatingOpen &&
    !tutorialActive &&
    !offlinePending &&
    !engine.rewardedPrompt;
  const isLootDeckVisible = canShowLootDeck && visiblePendingCount > 0;
  const {setLootDeckVisible} = engine;

  useEffect(() => {
    setLootDeckVisible(isLootDeckVisible);
  }, [setLootDeckVisible, isLootDeckVisible]);

  const handleSelectTab = (next: TabId) => {
    if (next !== 'dungeon') {
      setQuestsFloatingOpen(false);
    }
    if (next !== 'heroes') {
      setSelectedHeroId(null);
    }
    if (next === 'more') {
      setMoreSection('overview');
    }
    setTab(next);
  };

  const handleInspectHeroFromBattle = (heroId: HeroId) => {
    setQuestsFloatingOpen(false);
    setSelectedHeroId(heroId);
    setTab('heroes');
  };

  const handleOpenProfile = () => {
    setQuestsFloatingOpen(false);
    setMoreSection('profile');
    setTab('more');
  };

  const handleMaximizeQuests = () => {
    setQuestsFloatingOpen(false);
    setMoreSection('quests');
    setTab('more');
  };

  if (!loaded) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center gap-3"
        style={{backgroundColor: 'var(--nw-bg-base)', color: 'var(--nw-text)'}}
      >
        <div className="font-display text-2xl font-bold tracking-wider" style={{color: 'var(--nw-accent)'}}>
          Noobs-Ways
        </div>
        <div className="text-xs" style={{color: 'var(--nw-text-muted)'}}>
          Entering the ancient dungeon...
        </div>
      </div>
    );
  }

  const navItems: {
    id: TabId;
    labelKey: string;
    icon: React.ComponentType<{className?: string}>;
    dot?: boolean;
    badgeCount?: number;
  }[] = [
    {
      id: 'dungeon',
      labelKey: 'nav_dungeon',
      icon: Castle,
      badgeCount: pendingLootCount > 0 ? pendingLootCount : undefined,
    },
    {id: 'heroes', labelKey: 'nav_heroes', icon: Users, dot: save.heroBoxes > 0},
    {id: 'equipment', labelKey: 'nav_equipment', icon: Shield, dot: save.inventory.overflowQueue.length > 0},
    {id: 'pvp', labelKey: 'nav_pvp', icon: Swords},
    {id: 'more', labelKey: 'nav_more', icon: Menu, dot: claimableQuests > 0},
  ];

  return (
    <div
      className={`w-full h-full flex items-center justify-center overflow-hidden ${
        isQuartz ? 'nw-desktop-backdrop-quartz' : 'nw-desktop-backdrop-royal'
      }`}
    >
      {/* Centered portrait-first game frame (full screen on mobile, framed portrait on desktop) */}
      <div
        className="relative w-full h-full md:w-[430px] md:h-[min(92vh,880px)] md:rounded-2xl md:border flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--nw-bg-base)',
          borderColor: 'var(--nw-border-strong)',
          boxShadow: 'var(--nw-shadow)',
        }}
      >
        {/* Top Compact Resource Header */}
        <header
          className="h-12 px-3 flex items-center justify-between gap-2 border-b shrink-0 z-30"
          style={{backgroundColor: 'var(--nw-bg-surface)', borderColor: 'var(--nw-border)'}}
        >
          <span className="font-display text-sm font-bold tracking-wide whitespace-nowrap shrink-0" style={{color: 'var(--nw-accent)'}}>
            {t(lang, 'app_title')}
          </span>
          <div className="flex items-center gap-2 min-w-0">
            <ResourceBar economy={save.economy} compact={true} />
            <GlowingTrophyButton
              onClick={() => setLeaderboardOpen(true)}
              ariaLabel={t(lang, 'lb_title')}
            />
            <OfflineIndicator lang={lang} />
          </div>
        </header>

        {/* Main Viewport Area */}
        <main ref={mainRef} className="relative flex-1 overflow-hidden">
          {/* Keep DungeonViewport mounted cleanly across tab switches so WebGL context is never destroyed */}
          <div className={tab === 'dungeon' ? 'w-full h-full' : 'hidden'}>
            <DungeonViewport
              engine={engine}
              paused={Boolean(engine.pvpAdventure) || isLootDeckVisible || ota.updatingScreenVisible}
              questsOpen={questsFloatingOpen}
              onToggleQuests={() => setQuestsFloatingOpen((prev) => !prev)}
              onInspectHero={handleInspectHeroFromBattle}
              onOpenProfile={handleOpenProfile}
              biomePreviewSignal={biomePreviewSignal}
            />
          </div>

          {/* Floating Quests overlay window (background 3D combat remains visible & active) */}
          {tab === 'dungeon' && questsFloatingOpen && (
            <div
              className="nw-panel absolute top-14 left-3 right-3 z-30 rounded-2xl flex flex-col overflow-hidden max-h-[62%]"
              style={{
                borderColor: 'var(--nw-border-strong)',
                boxShadow: 'var(--nw-shadow)',
              }}
              role="dialog"
              aria-label={t(lang, 'quests_title')}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b shrink-0"
                style={{
                  backgroundColor: 'var(--nw-bg-elevated)',
                  borderColor: 'var(--nw-border)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ScrollText className="w-4 h-4 shrink-0" style={{color: 'var(--nw-accent)'}} />
                  <span className="font-display text-xs font-bold truncate" style={{color: 'var(--nw-text)'}}>
                    {t(lang, 'quests_title')}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleMaximizeQuests}
                    className="p-1.5 rounded-lg transition-colors hover:bg-white/10"
                    style={{color: 'var(--nw-accent)'}}
                    aria-label={t(lang, 'maximize')}
                    title={t(lang, 'maximize')}
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuestsFloatingOpen(false)}
                    className="p-1.5 rounded-lg transition-colors hover:bg-white/10"
                    style={{color: 'var(--nw-text-muted)'}}
                    aria-label={t(lang, 'close')}
                    title={t(lang, 'close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="nw-scroll flex-1 p-3 overflow-y-auto">
                <QuestsPanel
                  engine={engine}
                  category={questCat}
                  onCategoryChange={setQuestCat}
                  compact
                />
              </div>
            </div>
          )}

          {tab === 'heroes' && (
            <HeroesScreen
              engine={engine}
              selectedHeroId={selectedHeroId}
              onSelectHeroId={setSelectedHeroId}
              onOpenEquipment={() => handleSelectTab('equipment')}
            />
          )}
          {tab === 'equipment' && <EquipmentScreen engine={engine} />}
          {tab === 'pvp' && <PvPScreen engine={engine} />}
          {tab === 'more' && (
            <MoreScreen
              engine={engine}
              ota={ota}
              section={moreSection}
              onSectionChange={setMoreSection}
              questCat={questCat}
              onQuestCatChange={setQuestCat}
              onPreviewBiomeShift={() => {
                setBiomePreviewSignal((n) => n + 1);
                handleSelectTab('dungeon');
              }}
              floatingDebugOpen={floatingDebugOpen}
              onToggleFloatingDebug={() => setFloatingDebugOpen((prev) => !prev)}
              floatingDebugChipVisible={floatingDebugChipVisible}
              onToggleFloatingDebugChip={() => {
                setFloatingDebugChipVisible((prev) => {
                  const next = !prev;
                  writeDebugChipVisible(next);
                  return next;
                });
              }}
            />
          )}

          {/* Floating Toasts */}
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-1.5 w-[90%] pointer-events-none">
            {engine.toasts.map((toast) => (
              <div
                key={toast.id}
                className="nw-hud px-3 py-1.5 rounded-lg text-[11px] font-medium text-center"
                style={{
                  borderColor:
                    toast.tone === 'gold'
                      ? '#eab308'
                      : toast.tone === 'danger'
                        ? '#ef5b72'
                        : toast.tone === 'heal'
                          ? '#4ade80'
                          : 'var(--nw-border-strong)',
                }}
              >
                {toast.text}
              </div>
            ))}
          </div>

          {engine.interstitialBanner && (
            <div className="absolute bottom-3 left-3 right-3 z-40 nw-hud px-3 py-2 rounded-lg text-[11px] text-center">
              {engine.interstitialBanner}
            </div>
          )}

          {/* Dev-only Draggable & Resizable Floating Debug Trigger & Window */}
          <FloatingDebugWindow
            engine={engine}
            ota={ota}
            containerRef={mainRef}
            open={floatingDebugOpen}
            onOpenChange={setFloatingDebugOpen}
            chipVisible={floatingDebugChipVisible}
            onPreviewBiomeShift={() => {
              setBiomePreviewSignal((n) => n + 1);
              handleSelectTab('dungeon');
            }}
            onResetCamera={() => {
              const mode = save.settings.dungeonWorldMode ?? 'voxel';
              engine.setCameraMode('auto');
              engine.setSetting('cameraZoom', mode === 'classic' ? 1.65 : 1.2);
              engine.pushToast('Debug: Camera reset.', 'info');
            }}
          />
        </main>

        {/* Bottom 5-tab Navigation Bar */}
        <nav
          className="h-16 px-1.5 grid grid-cols-5 items-center border-t shrink-0 z-30"
          style={{
            backgroundColor: 'var(--nw-bg-surface)',
            borderColor: 'var(--nw-border)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
        >
          {navItems.map(({id, labelKey, icon: Icon, dot, badgeCount}) => {
            const active = tab === id;
            const badgeText = badgeCount !== undefined ? (badgeCount > 99 ? '99+' : String(badgeCount)) : null;
            return (
              <button
                key={id}
                onClick={() => handleSelectTab(id)}
                aria-label={
                  badgeText
                    ? `${t(lang, labelKey)} (${badgeText})`
                    : t(lang, labelKey)
                }
                className="relative h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors duration-150"
                style={{
                  backgroundColor: active ? 'var(--nw-magic-soft)' : 'transparent',
                  color: active ? 'var(--nw-accent)' : 'var(--nw-text-muted)',
                }}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                  {badgeText && (
                    <span
                      className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-none tabular-nums flex items-center justify-center border"
                      style={{
                        backgroundColor: 'var(--nw-accent)',
                        color: 'var(--nw-accent-text)',
                        borderColor: 'var(--nw-bg-surface)',
                      }}
                    >
                      {badgeText}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-semibold whitespace-nowrap">
                  {t(lang, labelKey)}
                </span>
                {dot && !badgeText && (
                  <span
                    className="absolute top-2 right-4 w-2 h-2 rounded-full"
                    style={{backgroundColor: 'var(--nw-accent)'}}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Offline Rewards Modal */}
        <OfflineRewardModal engine={engine} />

        {/* Rewarded Ad Notice / Dev-Only Simulation Modal (web browsers cannot run native AdMob SDK) */}
        <Modal
          open={Boolean(engine.rewardedPrompt)}
          title={t(lang, 'ad_native_required_title')}
          onClose={engine.cancelRewardedAd}
        >
          <div className="space-y-3 text-xs">
            <div className="font-semibold">{engine.rewardedPrompt?.title}</div>
            <p style={{color: 'var(--nw-text-muted)'}}>{t(lang, 'ad_native_required_desc')}</p>
            <div className={import.meta.env.DEV ? 'grid grid-cols-2 gap-2' : 'flex'}>
              <button onClick={engine.cancelRewardedAd} className="nw-btn-secondary w-full py-2 rounded-lg">
                {import.meta.env.DEV ? t(lang, 'ad_cancel') : t(lang, 'ad_close_ok')}
              </button>
              {import.meta.env.DEV && (
                <button onClick={engine.confirmRewardedAd} className="nw-btn-primary py-2 rounded-lg">
                  {t(lang, 'ad_complete_dev')}
                </button>
              )}
            </div>
          </div>
        </Modal>

        {/* Interactive First-Time Tutorial (after launch onboarding completes) */}
        <TutorialOverlay
          step={save.profile.tutorialStep}
          completed={onboardingOpen || save.profile.tutorialCompleted}
          lang={lang}
          onSkip={() => engine.setTutorialStep(5, true)}
          onNext={() => {
            if (save.profile.tutorialStep >= 4) engine.setTutorialStep(5, true);
            else engine.setTutorialStep(save.profile.tutorialStep + 1, false);
          }}
        />
      </div>

      {/* Online Firebase Leaderboard & Single-Card Player Profile Modal */}
      <LeaderboardModal
        open={leaderboardOpen}
        engine={engine}
        onClose={() => setLeaderboardOpen(false)}
      />

      {/* Immediate Launch Mandatory Username + Google / Guest / Email Auth Modal */}
      <LaunchAuthModal open={onboardingOpen} engine={engine} />

      {/* Isolated 5-Stage PvP Special World Overlay */}
      {engine.pvpAdventure && <PvPWorldOverlay engine={engine} />}

      {/* Standalone 3D Milestone Chest Overlay (from bottom chest bar) */}
      {engine.pvpChestModal && <PvPChestOverlay engine={engine} />}

      {/* Centralized Swipeable Loot Card Deck Overlay (only visible during clean dungeon battle) */}
      {isLootDeckVisible && !ota.updatingScreenVisible && (
        <LootCardDeckOverlay engine={engine} />
      )}

      {/* Optional Background-Downloaded OTA Update Prompt */}
      <UpdatePromptModal ota={ota} lang={lang} />

      {/* Full-Screen Live Minecraft-Style Voxel Chunk Updating / Preview Screen */}
      {ota.updatingScreenVisible && (
        <UpdatingScreen ota={ota} partyIds={save.party} lang={lang} />
      )}
    </div>
  );
};
