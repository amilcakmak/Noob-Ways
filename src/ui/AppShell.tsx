import React, {useState} from 'react';
import {Castle, Maximize2, Menu, ScrollText, Shield, Swords, Users, X} from 'lucide-react';
import type {HeroId, QuestCategory} from '../core/types';
import {useGameEngine} from '../hooks/useGameEngine';
import {t} from '../localization';
import {getClaimableQuestCount} from '../progression/questSystem';
import {DungeonViewport} from './components/DungeonViewport';
import {LootCardDeckOverlay} from './components/LootCardDeckOverlay';
import {Modal} from './components/Modal';
import {OfflineIndicator} from './components/PWAControls';
import {PvPChestOverlay} from './components/PvPChestOverlay';
import {PvPWorldOverlay} from './components/PvPWorldOverlay';
import {QuestsPanel} from './components/QuestsPanel';
import {ResourceBar} from './components/ResourceBar';
import {TutorialOverlay} from './components/TutorialOverlay';
import {EquipmentScreen} from './screens/EquipmentScreen';
import {HeroesScreen} from './screens/HeroesScreen';
import {MoreScreen, type MoreSection} from './screens/MoreScreen';
import {OfflineRewardModal} from './screens/OfflineRewardModal';
import {PvPScreen} from './screens/PvPScreen';

type TabId = 'dungeon' | 'heroes' | 'equipment' | 'pvp' | 'more';

export const AppShell: React.FC = () => {
  const engine = useGameEngine();
  const [tab, setTab] = useState<TabId>('dungeon');
  const [moreSection, setMoreSection] = useState<MoreSection>('quests');
  const [questCat, setQuestCat] = useState<QuestCategory>('main');
  const [questsFloatingOpen, setQuestsFloatingOpen] = useState(false);
  const [selectedHeroId, setSelectedHeroId] = useState<HeroId | null>(null);
  const {save, loaded} = engine;
  const lang = save.settings.language;
  const isQuartz = save.settings.theme === 'quartz';
  const claimableQuests = getClaimableQuestCount(save);
  const pendingLootCount = save.inventory.pendingLootQueue?.length ?? 0;

  const handleSelectTab = (next: TabId) => {
    if (next !== 'dungeon') {
      setQuestsFloatingOpen(false);
    }
    if (next !== 'heroes') {
      setSelectedHeroId(null);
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

  const navItems: {id: TabId; labelKey: string; icon: React.ComponentType<{className?: string}>; dot?: boolean}[] = [
    {id: 'dungeon', labelKey: 'nav_dungeon', icon: Castle},
    {id: 'heroes', labelKey: 'nav_heroes', icon: Users, dot: save.heroBoxes > 0},
    {id: 'equipment', labelKey: 'nav_equipment', icon: Shield, dot: save.inventory.overflowQueue.length > 0 || pendingLootCount > 0},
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
          <ResourceBar economy={save.economy} compact={true} />
          <OfflineIndicator lang={lang} />
        </header>

        {/* Main Viewport Area */}
        <main className="relative flex-1 overflow-hidden">
          {/* Keep DungeonViewport mounted cleanly across tab switches so WebGL context is never destroyed */}
          <div className={tab === 'dungeon' ? 'w-full h-full' : 'hidden'}>
            <DungeonViewport
              engine={engine}
              paused={Boolean(engine.pvpAdventure) || pendingLootCount > 0}
              questsOpen={questsFloatingOpen}
              onToggleQuests={() => setQuestsFloatingOpen((prev) => !prev)}
              onInspectHero={handleInspectHeroFromBattle}
              onOpenProfile={handleOpenProfile}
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
              section={moreSection}
              onSectionChange={setMoreSection}
              questCat={questCat}
              onQuestCatChange={setQuestCat}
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
          {navItems.map(({id, labelKey, icon: Icon, dot}) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => handleSelectTab(id)}
                className="relative h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors"
                style={{
                  backgroundColor: active ? 'var(--nw-magic-soft)' : 'transparent',
                  color: active ? 'var(--nw-accent)' : 'var(--nw-text-muted)',
                }}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold whitespace-nowrap">
                  {t(lang, labelKey)}
                </span>
                {dot && (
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

        {/* Interactive First-Time Tutorial */}
        <TutorialOverlay
          step={save.profile.tutorialStep}
          completed={save.profile.tutorialCompleted}
          lang={lang}
          onSkip={() => engine.setTutorialStep(5, true)}
          onNext={() => {
            if (save.profile.tutorialStep >= 4) engine.setTutorialStep(5, true);
            else engine.setTutorialStep(save.profile.tutorialStep + 1, false);
          }}
        />
      </div>

      {/* Isolated 5-Stage PvP Special World Overlay */}
      {engine.pvpAdventure && <PvPWorldOverlay engine={engine} />}

      {/* Standalone 3D Milestone Chest Overlay (from bottom chest bar) */}
      {engine.pvpChestModal && <PvPChestOverlay engine={engine} />}

      {/* Centralized Swipeable Loot Card Deck Overlay (pauses dungeon combat until resolved) */}
      {!engine.pvpAdventure && !engine.pvpChestModal && pendingLootCount > 0 && (
        <LootCardDeckOverlay engine={engine} />
      )}
    </div>
  );
};
