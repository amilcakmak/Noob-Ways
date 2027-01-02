import {useCallback, useEffect, useRef, useState} from 'react';
import {
  BALANCE,
  heroGoldRequired,
  heroXpRequired,
  starUpgradeCost,
} from '../config/balance';
import {adProvider, type RewardedPlacement} from '../ads/adService';
import {createCombatState} from '../combat/combatEngine';
import {nextBulkMultiplier, sanitizeBulkMultiplier} from '../core/bulk';
import {isGameSpeedEnabled, sanitizeGameSpeed} from '../core/speed';
import type {
  CameraMode,
  CombatState,
  GameSaveData,
  GraphicsQuality,
  HeroId,
  Language,
  PvPAdventureState,
  PvPChestOpenState,
  ThemeId,
} from '../core/types';
import {normalizeClanDaily} from '../progression/clanSystem';
import {flushPendingDungeonLoot} from '../inventory/inventorySystem';
import {t} from '../localization';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {
  regeneratePvPAttempts,
  syncPvPChestCooldown,
} from '../progression/pvpSystem';
import {normalizeDailyQuests} from '../progression/questSystem';
import {loadGameLocal, saveGameLocal} from '../storage/indexedDb';
import {createDefaultSave} from '../storage/saveService';
import {applyThemeToDocument} from '../themes';
import {useHeroActions} from './useHeroActions';
import {useGearActions} from './useGearActions';
import {useInventoryActions} from './useInventoryActions';
import {useEquipmentCraftingActions} from './useEquipmentCraftingActions';
import {useAccountFarmActions} from './useAccountFarmActions';
import {useInventoryManagementActions} from './useInventoryManagementActions';
import {useRewardActions} from './useRewardActions';
import {usePvPAdventureActions} from './usePvPAdventureActions';
import {usePvPBattleActions} from './usePvPBattleActions';
import {useCommunityActions} from './useCommunityActions';
import {useSaveActions} from './useSaveActions';
import {useDebugActions} from './useDebugActions';
import {useCombatSimulation} from './useCombatSimulation';

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'info' | 'gold' | 'danger' | 'heal';
}

export interface RewardedPromptState {
  placement: RewardedPlacement;
  title: string;
  onComplete: () => void;
}

export interface PvPBattleSummary {
  section: number;
  encounter: number;
  won: boolean;
  tokens: number;
  gold: number;
  gems: number;
  turns: number;
}

export interface BoxOpenResult {
  heroId: HeroId;
  isNew: boolean;
  shardsGained: number;
  totalOpened?: number;
  newCount?: number;
  dupCount?: number;
  bonusShards?: number;
}

let toastSeq = 1;

export function useGameEngine() {
  const [loaded, setLoaded] = useState(false);
  const [save, setSave] = useState<GameSaveData>(() => createDefaultSave());
  const [combat, setCombat] = useState<CombatState>(() => createCombatState(createDefaultSave(), 'dungeon'));
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [rewardedPrompt, setRewardedPrompt] = useState<RewardedPromptState | null>(null);
  const [interstitialBanner, setInterstitialBanner] = useState<string | null>(null);
  const [pvpSummary, setPvpSummary] = useState<PvPBattleSummary | null>(null);
  const [pvpAdventure, setPvpAdventure] = useState<PvPAdventureState | null>(null);
  const [pvpChestModal, setPvpChestModal] = useState<PvPChestOpenState | null>(null);
  const [boxResult, setBoxResult] = useState<BoxOpenResult | null>(null);
  const [butterflyCooldownSec, setButterflyCooldownSec] = useState(0);

  const saveRef = useRef(save);
  const combatRef = useRef(combat);
  const pvpAdventureRef = useRef<PvPAdventureState | null>(null);
  const pvpChestModalRef = useRef<PvPChestOpenState | null>(null);
  const autoFlipTimersRef = useRef<number[]>([]);
  const chestAutoFlipTimersRef = useRef<number[]>([]);
  const butterflyCooldownUntilRef = useRef(0);
  const debugGodModeRef = useRef(false);
  const debugSpeedOverrideRef = useRef<number | null>(null);
  const floorElapsedMsRef = useRef(0);
  const repeatFarmFloorRef = useRef(false);
  const [repeatFarmFloor, setRepeatFarmFloor] = useState(false);
  const lootDeckVisibleRef = useRef(false);
  const toggleRepeatFarmFloor = useCallback(() => {
    const next = !repeatFarmFloorRef.current;
    repeatFarmFloorRef.current = next;
    setRepeatFarmFloor(next);
  }, []);
  const setLootDeckVisible = useCallback((visible: boolean) => {
    lootDeckVisibleRef.current = visible;
  }, []);
  saveRef.current = save;
  combatRef.current = combat;
  pvpAdventureRef.current = pvpAdventure;
  pvpChestModalRef.current = pvpChestModal;

  const pushToast = useCallback((text: string, tone: ToastNotice['tone'] = 'info') => {
    const id = ++toastSeq;
    setToasts((prev) => [...prev.slice(-3), {id, text, tone}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const updateSave = useCallback((updater: (prev: GameSaveData) => GameSaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      return next;
    });
  }, []);

  // Load initial save from IndexedDB & calculate offline rewards
  useEffect(() => {
    let active = true;
    loadGameLocal().then(({save: initial, recovered, isNew}) => {
      if (!active) return;
      const now = Date.now();
      let hydrated = {
        ...initial,
        pvp: syncPvPChestCooldown(regeneratePvPAttempts(initial.pvp, now), now),
        clan: normalizeClanDaily(initial.clan, now),
        quests: normalizeDailyQuests(initial.quests, now),
      };
      if (!isNew) {
        const pending = calculateOfflineRewards(hydrated, now);
        if (pending) {
          hydrated = {...hydrated, offline: {...hydrated.offline, pending}};
        }
      }
      applyThemeToDocument(hydrated.settings.theme);
      setSave(hydrated);
      saveRef.current = hydrated;
      const startCombat = createCombatState(hydrated, 'dungeon');
      setCombat(startCombat);
      combatRef.current = startCombat;
      setLoaded(true);
      if (recovered) {
        pushToast('Recovered save from backup snapshot.', 'info');
      }
    });
    return () => {
      active = false;
    };
  }, [pushToast]);

  // Sync theme class on change
  useEffect(() => {
    applyThemeToDocument(save.settings.theme);
  }, [save.settings.theme]);

  // Autosave every 8 seconds + beforeunload
  useEffect(() => {
    if (!loaded) return;
    const timer = window.setInterval(() => {
      saveGameLocal(saveRef.current);
    }, 8000);
    const onUnload = () => {
      void saveGameLocal(saveRef.current);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [loaded]);

  useCombatSimulation({
    loaded,
    saveRef,
    combatRef,
    pvpAdventureRef,
    floorElapsedMsRef,
    repeatFarmFloorRef,
    lootDeckVisibleRef,
    butterflyCooldownUntilRef,
    debugGodModeRef,
    debugSpeedOverrideRef,
    setCombat,
    setPvpAdventure,
    setButterflyCooldownSec,
    setInterstitialBanner,
    updateSave,
    pushToast,
  });
  // Initialize native AdMob SDK and show App Open ad on launch & foreground resume (never during tutorial/PvP)
  useEffect(() => {
    if (!loaded || !adProvider.isLiveNative) return;
    let cancelled = false;

    const warmUp = async () => {
      if (cancelled) return;
      await adProvider.initialize();
    };

    const tryAppOpen = async () => {
      if (cancelled) return;
      const cur = saveRef.current;
      if (!cur.profile.tutorialCompleted) return;
      if (pvpAdventureRef.current) return;
      await adProvider.initialize();
      await adProvider.showAppOpen();
    };

    void warmUp().then(() => {
      if (!cancelled) void tryAppOpen();
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void tryAppOpen();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loaded]);

  // Rewarded ad flow: invokes live native AdMob SDK when available; never fakes rewards in production web builds.
  const triggerRewardedAd = useCallback((placement: RewardedPlacement, title: string, onComplete: () => void) => {
    if (adProvider.isLiveNative) {
      const isTr = saveRef.current.settings.language === 'tr';
      void adProvider.showRewarded(placement).then((result) => {
        if (result === 'completed') {
          updateSave((prev) => ({
            ...prev,
            ads: {...prev.ads, adsWatchedTotal: prev.ads.adsWatchedTotal + 1},
          }));
          onComplete();
        } else if (result === 'cancelled') {
          pushToast(
            isTr ? 'Reklam iptal edildi — ödül verilmedi.' : 'Ad cancelled — no reward granted.',
            'info',
          );
        } else {
          pushToast(
            isTr ? 'Reklam şu anda hazır değil.' : 'Ad is currently unavailable.',
            'info',
          );
        }
      });
      return;
    }

    setRewardedPrompt({placement, title, onComplete});
  }, [pushToast, updateSave]);

  const confirmRewardedAd = useCallback(() => {
    if (!rewardedPrompt) return;
    const cb = rewardedPrompt.onComplete;
    setRewardedPrompt(null);
    updateSave((prev) => ({
      ...prev,
      ads: {...prev.ads, adsWatchedTotal: prev.ads.adsWatchedTotal + 1},
    }));
    cb();
  }, [rewardedPrompt, updateSave]);

  const cancelRewardedAd = useCallback(() => {
    setRewardedPrompt(null);
    const isTr = saveRef.current.settings.language === 'tr';
    pushToast(
      isTr ? 'Reklam iptal edildi — ödül verilmedi.' : 'Ad cancelled — no reward granted.',
      'info',
    );
  }, [pushToast]);

  const heroActions = useHeroActions({
    updateSave,
    pushToast,
    triggerRewardedAd,
    setBoxResult,
  });
  // --- ACTIONS ---
  const setSetting = useCallback(<K extends keyof GameSaveData['settings']>(key: K, value: GameSaveData['settings'][K]) => {
    updateSave((prev) => {
      if (key === 'gameSpeed') {
        const sanitized = sanitizeGameSpeed(value, 1);
        return {
          ...prev,
          settings: {
            ...prev.settings,
            gameSpeed: sanitized,
            gameSpeedTarget: sanitized,
            gameSpeedEnabled: sanitized > 1,
          },
        };
      }
      if (key === 'showLootCards' && value === false) {
        const updated: GameSaveData = {
          ...prev,
          settings: {...prev.settings, showLootCards: false},
        };
        const flushed = flushPendingDungeonLoot(updated);
        const total = flushed.equipped + flushed.sold + flushed.vaulted;
        if (total > 0) {
          const lang = prev.settings.language;
          const parts: string[] = [];
          if (flushed.equipped > 0) parts.push(`${flushed.equipped} ${t(lang, 'loot_bg_equipped')}`);
          if (flushed.sold > 0) parts.push(`${flushed.sold} ${t(lang, 'loot_bg_sold')}`);
          if (flushed.vaulted > 0) parts.push(`${flushed.vaulted} ${t(lang, 'loot_bg_vaulted')}`);
          pushToast(`${t(lang, 'loot_bg_summary')}: ${parts.join(', ')}`, 'info');
        }
        return flushed.save;
      }
      return {...prev, settings: {...prev.settings, [key]: value}};
    });
  }, [pushToast, updateSave]);

  const setGameSpeed = useCallback((target: number, enabled?: boolean) => {
    const cleanTarget = sanitizeGameSpeed(target, 1);
    updateSave((prev) => {
      const nextEnabled =
        typeof enabled === 'boolean'
          ? enabled
          : cleanTarget > 1
            ? true
            : Boolean(prev.settings.gameSpeedEnabled && cleanTarget > 1);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          gameSpeedTarget: cleanTarget,
          gameSpeedEnabled: nextEnabled,
          gameSpeed: nextEnabled ? cleanTarget : 1,
        },
      };
    });
  }, [updateSave]);

  const toggleGameSpeedEnabled = useCallback(() => {
    updateSave((prev) => {
      const currentlyEnabled = isGameSpeedEnabled(prev.settings);
      const nextEnabled = !currentlyEnabled;
      const storedTarget = sanitizeGameSpeed(prev.settings.gameSpeedTarget ?? prev.settings.gameSpeed ?? 2, 2);
      const nextTarget = nextEnabled && storedTarget <= 1 ? 2 : storedTarget;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          gameSpeedEnabled: nextEnabled,
          gameSpeedTarget: nextTarget,
          gameSpeed: nextEnabled ? nextTarget : 1,
        },
      };
    });
  }, [updateSave]);

  const cycleBulkMultiplier = useCallback(() => {
    updateSave((prev) => {
      const current = sanitizeBulkMultiplier(prev.settings.bulkMultiplier);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          bulkMultiplier: nextBulkMultiplier(current),
        },
      };
    });
  }, [updateSave]);

  const setLanguage = useCallback((language: Language) => setSetting('language', language), [setSetting]);
  const setTheme = useCallback((theme: ThemeId) => setSetting('theme', theme), [setSetting]);
  const setCameraMode = useCallback((mode: CameraMode) => setSetting('cameraMode', mode), [setSetting]);
  const setQuality = useCallback((q: GraphicsQuality) => setSetting('quality', q), [setSetting]);

  const togglePartyMember = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      if (!prev.heroes[heroId]?.unlocked) return prev;
      const inParty = prev.party.includes(heroId);
      if (inParty) {
        if (prev.party.length <= 1) {
          pushToast('At least 1 hero must stay in party.', 'danger');
          return prev;
        }
        return {...prev, party: prev.party.filter((id) => id !== heroId)};
      }
      if (prev.party.length >= BALANCE.maxPartySize) {
        pushToast('Party holds up to 3 heroes.', 'danger');
        return prev;
      }
      return {...prev, party: [...prev.party, heroId]};
    });
    window.setTimeout(() => {
      const next = createCombatState(saveRef.current, 'dungeon');
      combatRef.current = next;
      setCombat(next);
    }, 30);
  }, [pushToast, updateSave]);

  const gearActions = useGearActions({updateSave, pushToast, saveRef});
  // Equipment & Inventory
  const inventoryActions = useInventoryActions({updateSave, pushToast});
  const craftingActions = useEquipmentCraftingActions({updateSave, pushToast, saveRef});
  const accountFarmActions = useAccountFarmActions({
    updateSave,
    pushToast,
    combatRef,
    floorElapsedMsRef,
    setCombat,
  });
  const inventoryManagementActions = useInventoryManagementActions({updateSave, pushToast});
  const rewardActions = useRewardActions({
    updateSave,
    pushToast,
    triggerRewardedAd,
    combatRef,
    saveRef,
    butterflyCooldownUntilRef,
    setButterflyCooldownSec,
  });
  const pvpAdventureActions = usePvPAdventureActions({
    saveRef,
    pvpAdventureRef,
    pvpChestModalRef,
    autoFlipTimersRef,
    chestAutoFlipTimersRef,
    setPvpAdventure,
    setPvpChestModal,
    setInterstitialBanner,
    updateSave,
    pushToast,
    triggerRewardedAd,
  });
  const pvpBattleActions = usePvPBattleActions({
    saveRef,
    updateSave,
    pushToast,
    setInterstitialBanner,
    setPvpSummary,
  });
  const communityActions = useCommunityActions({updateSave, pushToast});
  const saveActions = useSaveActions({updateSave, pushToast, combatRef, setCombat});
  const debugActions = useDebugActions({
    updateSave,
    pushToast,
    saveRef,
    combatRef,
    setCombat,
    debugGodModeRef,
    debugSpeedOverrideRef,
    butterflyCooldownUntilRef,
    setButterflyCooldownSec,
  });
  return {
    loaded,
    save,
    combat,
    toasts,
    rewardedPrompt,
    interstitialBanner,
    pvpSummary,
    setPvpSummary,
    pvpAdventure,

    pvpChestModal,

    boxResult,
    setBoxResult,
    pushToast,
    triggerRewardedAd,
    confirmRewardedAd,
    cancelRewardedAd,
    ...heroActions,
    ...gearActions,
    ...inventoryActions,
    ...craftingActions,
    ...accountFarmActions,
    ...inventoryManagementActions,
    ...rewardActions,
    ...pvpAdventureActions,
    ...pvpBattleActions,
    ...communityActions,
    ...saveActions,
    ...debugActions,
    setSetting,
    setGameSpeed,
    toggleGameSpeedEnabled,
    cycleBulkMultiplier,
    setLanguage,
    setTheme,
    setCameraMode,
    setQuality,
    togglePartyMember,
    setLootDeckVisible,
    repeatFarmFloor,
    toggleRepeatFarmFloor,
    adButterflyReady: butterflyCooldownSec <= 0,
    butterflyCooldownSec,
    helpers: {heroGoldRequired, heroXpRequired, starUpgradeCost},
  };
}
