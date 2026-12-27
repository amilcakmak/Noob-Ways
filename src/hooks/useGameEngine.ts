import {useCallback, useEffect, useRef, useState} from 'react';
import {
  BALANCE,
  floorBaseGold,
  heroGoldRequired,
  heroXpRequired,
  profileXpRequired,
  skillNodeUpgradeCost,
  starUpgradeCost,
} from '../config/balance';
import {CLAN_SHOP_ITEMS} from '../config/clans';
import {HERO_DEFINITIONS, HERO_IDS} from '../config/heroes';
import {PET_DEFINITIONS, petUpgradeCost} from '../config/pets';
import {getPvPEncounterMeta} from '../config/pvp';
import {QUEST_DEFINITIONS} from '../config/quests';
import type {RuneTreeNodeDef} from '../config/runeTree';
import {adProvider, canShowInterstitial, type RewardedPlacement} from '../ads/adService';
import {
  createCombatState,
  resolveCombatRewards,
  runCombatToCompletion,
  stepCombatTurn,
} from '../combat/combatEngine';
import {SeededRng} from '../core/rng';
import type {
  AutoSellRules,
  CameraMode,
  CombatState,
  CurrencyKey,
  EquipSlot,
  EquipmentItem,
  GameSaveData,
  GraphicsQuality,
  HeroId,
  Language,
  PvPAdventureState,
  PvPChestOpenState,
  Rarity,
  ThemeId,
} from '../core/types';
import {applyFloorDefeat, applyFloorVictory} from '../dungeon/dungeonSystem';
import {addCurrency, spendCurrency} from '../economy/economy';
import {
  SYNTHESIS_CUBE_CRAFT_LEVEL,
  addCubeXp,
  executeSynthesisFromPreview,
  findBestAutoEquipForHero,
  furnaceYield,
  generateEquipment,
  generateRune,
  getCubeCraftCost,
  getFurnaceCubeXp,
  getNextRarity,
  getUpgradeCost,
  upgradeEquipment,
  type SynthesisMode,
} from '../equipment/equipmentSystem';
import {
  canLevelUpHero,
  canUpgradeStar,
  getHeroPower,
  getSkillResetRefund,
  isSkillNodeUnlocked,
  rollHeroBox,
} from '../heroes/heroSystem';
import {
  enqueuePendingLoot,
  getEquippedItemIds,
  getNextInventoryUpgrade,
  getResolvedAutoSellRules,
  grantLevel5CapacityIfEligible,
  isItemProtected,
} from '../inventory/inventorySystem';
import {
  addClanXp,
  createCustomClan,
  joinSimulatedClan,
  normalizeClanDaily,
} from '../progression/clanSystem';
import {recordFloorClear} from '../progression/farmPlanner';
import {calculateOfflineRewards} from '../progression/offlineSystem';
import {recordOnlineEnemyKills} from '../progression/petSystem';
import {performPrestige} from '../progression/prestigeSystem';
import {
  PVP_BOSS_INTRO_MS,
  PVP_PORTAL_WALK_MS,
  PVP_WARP_TRANSITION_MS,
  createPvPAdventure,
  createPvPStageCombat,
  getPvPStageDef,
} from '../progression/pvpAdventure';
import {
  claimPvPAdventureRewardsOnce,
  claimPvPMilestoneChestOnce,
  generatePvPChestRewards,
} from '../progression/pvpRewardService';
import {
  advancePvPOnVictory,
  getPvPChestStatus,
  isPvPChestCooldownActive,
  reducePvPChestCooldownByAd,
  regeneratePvPAttempts,
  resetPvPChestCycle,
  syncPvPChestCooldown,
} from '../progression/pvpSystem';
import {getQuestProgress, normalizeDailyQuests} from '../progression/questSystem';
import {
  canUpgradeRuneTreeNode,
  getAccountRuneTreeBonuses,
  getRuneTreeResetRefund,
} from '../progression/runeTreeSystem';
import {clearGameLocal, loadGameLocal, saveGameLocal} from '../storage/indexedDb';
import {createDefaultSave, importSaveFromJson} from '../storage/saveService';
import {applyThemeToDocument} from '../themes';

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
  const floorElapsedMsRef = useRef(0);
  const lootDeckVisibleRef = useRef(false);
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

  // Headless automated simulation loop (completely decoupled from Three.js rendering)
  useEffect(() => {
    if (!loaded) return;
    let last = performance.now();
    let playTickAccum = 0;

    const id = window.setInterval(() => {
      const now = performance.now();
      const rawDt = Math.min(250, now - last);
      last = now;

      const s = saveRef.current;
      const speed = s.settings.gameSpeed;
      const dt = rawDt * speed;

      // Play time, PvP regen & ad butterfly cooldown
      playTickAccum += rawDt;
      if (playTickAccum >= 1000) {
        playTickAccum -= 1000;
        const nowMs = Date.now();
        const remSec = Math.max(0, Math.ceil((butterflyCooldownUntilRef.current - nowMs) / 1000));
        setButterflyCooldownSec((prev) => (prev === remSec ? prev : remSec));
        updateSave((prev) => {
          const regen = syncPvPChestCooldown(regeneratePvPAttempts(prev.pvp, nowMs), nowMs);
          return {
            ...prev,
            profile: {...prev.profile, totalPlaySeconds: prev.profile.totalPlaySeconds + 1},
            pvp: regen,
          };
        });
      }

      // Run isolated 5-stage PvP special world adventure loop (normal dungeon stays paused & untouched)
      const activePvp = pvpAdventureRef.current;
      if (activePvp) {
        if (activePvp.phase === 'victory_chest' || activePvp.phase === 'reward_cards') {
          if (activePvp.chestTimer < 6000) {
            const nextAdv: PvPAdventureState = {
              ...activePvp,
              chestTimer: activePvp.chestTimer + rawDt,
            };
            pvpAdventureRef.current = nextAdv;
            setPvpAdventure(nextAdv);
          }
          return;
        }
        if (activePvp.phase === 'defeat') {
          return;
        }

        const nextAdv: PvPAdventureState = {
          ...activePvp,
          combat: {
            ...activePvp.combat,
            units: activePvp.combat.units.map((u) => ({
              ...u,
              stats: {...u.stats},
              statuses: [...u.statuses],
              cooldowns: {...u.cooldowns},
            })),
          },
        };

        if (nextAdv.phase === 'teleport_in' || nextAdv.phase === 'boss_intro') {
          nextAdv.phaseTimer -= rawDt;
          if (nextAdv.phaseTimer <= 0) {
            nextAdv.phase = 'fighting';
            nextAdv.phaseTimer = 0;
          }
        } else if (nextAdv.phase === 'stage_portal') {
          nextAdv.phaseTimer -= dt;
          if (nextAdv.phaseTimer <= 0) {
            nextAdv.phase = 'stage_warp';
            nextAdv.phaseTimer = PVP_WARP_TRANSITION_MS;
            nextAdv.phaseDuration = PVP_WARP_TRANSITION_MS;
          }
        } else if (nextAdv.phase === 'stage_warp') {
          nextAdv.phaseTimer -= rawDt;
          if (nextAdv.phaseTimer <= 0) {
            const nextStage = Math.min(nextAdv.totalStages, nextAdv.stage + 1);
            const stageDef = getPvPStageDef(nextStage);
            const prevHeroes = nextAdv.combat.units.filter((u) => u.isHero);
            nextAdv.stage = nextStage;
            nextAdv.biome = stageDef.biome;
            nextAdv.combat = createPvPStageCombat(
              saveRef.current,
              nextAdv.section,
              nextAdv.encounter,
              nextStage,
              nextAdv.seed,
              prevHeroes,
              nextAdv.difficultySnapshot,
            );
            if (stageDef.isBossStage) {
              nextAdv.phase = 'boss_intro';
              nextAdv.phaseTimer = PVP_BOSS_INTRO_MS;
              nextAdv.phaseDuration = PVP_BOSS_INTRO_MS;
            } else {
              nextAdv.phase = 'fighting';
              nextAdv.phaseTimer = 0;
            }
          }
        } else if (nextAdv.phase === 'fighting') {
          nextAdv.combat.phaseTimer -= dt;
          if (nextAdv.combat.phaseTimer <= 0) {
            stepCombatTurn(nextAdv.combat);
            const cPhase = nextAdv.combat.phase as CombatState['phase'];
            if (cPhase === 'victory') {
              const stageKills = nextAdv.combat.units.filter((u) => !u.isHero).length;
              nextAdv.totalEnemiesDefeated += stageKills;
              if (nextAdv.stage < nextAdv.totalStages) {
                nextAdv.phase = 'stage_portal';
                nextAdv.phaseTimer = PVP_PORTAL_WALK_MS;
                nextAdv.phaseDuration = PVP_PORTAL_WALK_MS;
              } else {
                // Stage 5 Boss + 2 Helpers defeated: generate max 3 cards & commit ONCE atomically
                const cards = generatePvPChestRewards(
                  nextAdv.section,
                  nextAdv.encounter,
                  nextAdv.seed,
                  saveRef.current,
                );
                let autoSold = 0;
                if (!nextAdv.rewardsCommitted) {
                  updateSave((cur) => {
                    const claimed = claimPvPAdventureRewardsOnce(
                      cur,
                      nextAdv.runId,
                      nextAdv.section,
                      nextAdv.encounter,
                      cards,
                      nextAdv.totalEnemiesDefeated,
                      {routeToLootDeck: true},
                    );
                    autoSold = claimed.autoSoldGold;
                    return claimed.save;
                  });
                }
                nextAdv.cards = cards;
                nextAdv.rewardsCommitted = true;
                nextAdv.autoSoldGold = autoSold;
                nextAdv.phase = 'victory_chest';
                nextAdv.chestTimer = 0;
                nextAdv.phaseTimer = 0;
              }
            } else if (cPhase === 'defeat') {
              nextAdv.phase = 'defeat';
              updateSave((cur) => ({
                ...cur,
                pvp: {
                  ...cur.pvp,
                  totalLosses: cur.pvp.totalLosses + 1,
                  battlesSinceAd: cur.pvp.battlesSinceAd + 1,
                },
              }));
            }
          }
        }

        pvpAdventureRef.current = nextAdv;
        setPvpAdventure(nextAdv);
        return;
      }

      // Pause normal PvE dungeon combat only while the loot card deck is visibly active on the dungeon screen
      if (lootDeckVisibleRef.current && (s.inventory.pendingLootQueue?.length ?? 0) > 0) {
        return;
      }

      // Advance normal dungeon combat simulation
      const c = {...combatRef.current, units: combatRef.current.units.map((u) => ({...u, stats: {...u.stats}, statuses: [...u.statuses], cooldowns: {...u.cooldowns}}))};
      c.phaseTimer -= dt;
      if (c.phase === 'exploring' || c.phase === 'fighting') {
        floorElapsedMsRef.current += rawDt;
      }

      if (c.phase === 'exploring') {
        if (c.phaseTimer <= 0) {
          c.phase = 'fighting';
          c.phaseTimer = 280;
        }
        combatRef.current = c;
        setCombat(c);
        return;
      }

      if (c.phase === 'fighting') {
        if (c.phaseTimer <= 0) {
          stepCombatTurn(c);
          const nextPhase = c.phase as CombatState['phase'];
          if (nextPhase === 'victory') {
            const rewards = resolveCombatRewards(c, saveRef.current);
            const killedCount = c.units.filter((u) => !u.isHero).length;
            const measuredClearSec = Math.max(0.5, floorElapsedMsRef.current / 1000);
            floorElapsedMsRef.current = 0;
            let autoSoldMsg = '';

            updateSave((prev) => {
              let econ = addCurrency(prev.economy, 'gold', rewards.gold, `floor_${c.floor}_win`);
              if (rewards.gems > 0) econ = addCurrency(econ, 'gems', rewards.gems, `floor_${c.floor}_win`);
              if (rewards.runeStones > 0) econ = addCurrency(econ, 'runeStones', rewards.runeStones, `floor_${c.floor}_win`);
              if (rewards.shards > 0) econ = addCurrency(econ, 'heroShards', rewards.shards, `floor_${c.floor}_win`);

              // Split XP across active party
              const heroes = {...prev.heroes};
              const partyIds = prev.party.filter((hid) => heroes[hid]?.unlocked);
              const xpEach = Math.max(1, Math.round(rewards.xp / Math.max(1, partyIds.length)));
              for (const hid of partyIds) {
                heroes[hid] = {...heroes[hid], xp: heroes[hid].xp + xpEach};
              }

              // Profile XP & Level 5 inventory unlock
              let pXp = prev.profile.xp + Math.max(8, Math.round(rewards.xp * 0.4));
              let pLvl = prev.profile.level;
              while (pXp >= profileXpRequired(pLvl)) {
                pXp -= profileXpRequired(pLvl);
                pLvl += 1;
              }
              let inv = grantLevel5CapacityIfEligible(prev.inventory, pLvl);
              if (rewards.items.length > 0) {
                inv = enqueuePendingLoot(inv, rewards.items, 'dungeon').inventory;
              }
              rewards.autoSoldCount = 0;
              rewards.autoSoldGold = 0;
              rewards.overflowItems = [];

              // Quest counters & strictly ONLINE pet kill unlock tracking
              const bossKill = c.bossEncounter ? 1 : 0;
              const defeatedEnemyTypes = c.units
                .filter((u) => !u.isHero && u.enemyType)
                .map((u) => u.enemyType!);
              const petKillRes = recordOnlineEnemyKills(
                prev.onlineEnemyKills,
                prev.pets,
                defeatedEnemyTypes,
                bossKill,
              );
              if (petKillRes.newlyUnlockedPetIds.length > 0) {
                const isTr = prev.settings.language === 'tr';
                for (const pid of petKillRes.newlyUnlockedPetIds) {
                  pushToast(
                    isTr
                      ? `Yeni pet açıldı (kalıcı pasif aktif)!`
                      : `New pet unlocked (permanent passive active)!`,
                    'heal',
                  );
                  void pid;
                }
              }
              const dailyCounters = {...prev.quests.dailyCounters};
              dailyCounters.enemies_defeated = (dailyCounters.enemies_defeated ?? 0) + killedCount;

              const nextDungeon = applyFloorVictory(prev.dungeon);
              const nextAds = {
                ...prev.ads,
                dungeonBattlesSinceAd: prev.ads.dungeonBattlesSinceAd + 1,
              };

              // Optional interstitial check (only post-battle, >=90s interval, never in active fight)
              if (canShowInterstitial(prev.ads, 'dungeon', prev.pvp.battlesSinceAd)) {
                nextAds.lastInterstitialAt = Date.now();
                nextAds.dungeonBattlesSinceAd = 0;
                window.setTimeout(() => {
                  setInterstitialBanner('Interstitial slot ready (90s cooldown respected — mock mode)');
                  window.setTimeout(() => setInterstitialBanner(null), 2400);
                }, 0);
              }

              return {
                ...prev,
                economy: econ,
                heroes,
                heroBoxes: prev.heroBoxes + rewards.heroBoxDropped,
                inventory: inv,
                pets: petKillRes.nextPets,
                onlineEnemyKills: petKillRes.nextKills,
                farmStats: recordFloorClear(prev.farmStats, {
                  floor: c.floor,
                  clearSec: measuredClearSec,
                  gold: rewards.gold,
                  xp: rewards.xp,
                  kills: killedCount,
                }),
                profile: {...prev.profile, level: pLvl, xp: pXp},
                dungeon: nextDungeon,
                quests: {
                  ...prev.quests,
                  dailyCounters,
                  stats: {
                    ...prev.quests.stats,
                    enemiesDefeated: prev.quests.stats.enemiesDefeated + killedCount,
                    bossesDefeated: prev.quests.stats.bossesDefeated + bossKill,
                  },
                },
                ads: nextAds,
              };
            });

            c.lastRewards = rewards;
            if (rewards.heroBoxDropped > 0) {
              pushToast(
                saveRef.current.settings.language === 'tr'
                  ? `Kat ${c.floor} temizlendi: +${rewards.gold}a, +1 Sandık${autoSoldMsg}`
                  : `Floor ${c.floor} cleared: +${rewards.gold}g, +1 Box${autoSoldMsg}`,
                'gold',
              );
            }
          } else if (nextPhase === 'defeat') {
            floorElapsedMsRef.current = 0;
            updateSave((prev) => {
              const res = applyFloorDefeat(prev.dungeon);
              pushToast(
                res.heavyRetreat
                  ? `6 defeats — retreated to Floor ${res.retreatedTo}`
                  : `Defeated — retreated to Floor ${res.retreatedTo}`,
                'danger',
              );
              return {...prev, dungeon: res.progress};
            });
          }
        }
        combatRef.current = c;
        setCombat(c);
        return;
      }

      if (c.phase === 'victory' || c.phase === 'defeat') {
        if (c.phaseTimer <= 0) {
          floorElapsedMsRef.current = 0;
          const next = createCombatState(saveRef.current, 'dungeon');
          combatRef.current = next;
          setCombat(next);
        } else {
          combatRef.current = c;
          setCombat(c);
        }
      }
    }, 100);

    return () => window.clearInterval(id);
  }, [loaded, pushToast, updateSave]);

  // Initialize native AdMob SDK and show App Open ad on launch & foreground resume (never during tutorial/PvP)
  useEffect(() => {
    if (!loaded || !adProvider.isLiveNative) return;
    let cancelled = false;

    const tryAppOpen = async () => {
      if (cancelled) return;
      const cur = saveRef.current;
      if (!cur.profile.tutorialCompleted) return;
      if (pvpAdventureRef.current) return;
      await adProvider.initialize();
      await adProvider.showAppOpen();
    };

    void tryAppOpen();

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

  // --- ACTIONS ---
  const setSetting = useCallback(<K extends keyof GameSaveData['settings']>(key: K, value: GameSaveData['settings'][K]) => {
    updateSave((prev) => ({...prev, settings: {...prev.settings, [key]: value}}));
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

  const levelUpHero = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero) return prev;
      const check = canLevelUpHero(hero, prev.economy.currencies.gold);
      if (!check.ok) return prev;
      const res = spendCurrency(prev.economy, 'gold', check.goldCost, `hero_lvl_${heroId}`);
      if (!res.ok) return prev;
      return {
        ...prev,
        economy: res.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {
            ...hero,
            level: hero.level + 1,
            xp: Math.max(0, hero.xp - heroXpRequired(hero.level)),
          },
        },
      };
    });
    pushToast(`${HERO_DEFINITIONS[heroId].name} leveled up!`, 'heal');
  }, [pushToast, updateSave]);

  const unlockHeroWithShards = useCallback((heroId: HeroId) => {
    const def = HERO_DEFINITIONS[heroId];
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero || hero.unlocked) return prev;
      const totalAvailable = hero.shards + prev.economy.currencies.heroShards;
      if (totalAvailable < def.unlockShards) return prev;
      const useHeroShards = Math.min(hero.shards, def.unlockShards);
      const useGlobal = def.unlockShards - useHeroShards;
      const spend = spendCurrency(prev.economy, 'heroShards', useGlobal, `unlock_${heroId}`);
      if (!spend.ok) return prev;
      return {
        ...prev,
        economy: spend.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {...hero, unlocked: true, shards: hero.shards - useHeroShards},
        },
      };
    });
    pushToast(`${def.name} unlocked!`, 'gold');
  }, [pushToast, updateSave]);

  const upgradeHeroStar = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      if (!hero) return prev;
      const check = canUpgradeStar(hero, prev.economy.currencies.gold);
      if (!check.ok) return prev;
      const spend = spendCurrency(prev.economy, 'gold', check.goldCost, `star_${heroId}`);
      if (!spend.ok) return prev;
      return {
        ...prev,
        economy: spend.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {
            ...hero,
            stars: hero.stars + 1,
            shards: hero.shards - check.shardsCost,
          },
        },
      };
    });
    pushToast(`${HERO_DEFINITIONS[heroId].name} ascended!`, 'gold');
  }, [pushToast, updateSave]);

  const buyHeroBox = useCallback(() => {
    updateSave((prev) => {
      const res = spendCurrency(prev.economy, 'gems', BALANCE.heroBoxGemCost, 'buy_hero_box');
      if (!res.ok) return prev;
      return {...prev, economy: res.economy, heroBoxes: prev.heroBoxes + 1};
    });
  }, [updateSave]);

  const openHeroBox = useCallback(() => {
    updateSave((prev) => {
      if (prev.heroBoxes <= 0) return prev;
      const rng = new SeededRng(Date.now() ^ prev.dungeon.totalVictories ^ prev.heroBoxes);
      const roll = rollHeroBox(rng);
      const target = prev.heroes[roll.heroId];
      const isNew = !target.unlocked;
      const nextHero = isNew
        ? {...target, unlocked: true}
        : {...target, shards: target.shards + BALANCE.heroBoxDuplicateShards};
      setBoxResult({
        heroId: roll.heroId,
        isNew,
        shardsGained: isNew ? 0 : BALANCE.heroBoxDuplicateShards,
      });
      return {
        ...prev,
        heroBoxes: prev.heroBoxes - 1,
        heroes: {...prev.heroes, [roll.heroId]: nextHero},
        economy: isNew ? prev.economy : addCurrency(prev.economy, 'heroShards', 5, 'box_dup_bonus'),
      };
    });
  }, [updateSave]);

  const upgradeSkillNode = useCallback((heroId: HeroId, nodeId: string) => {
    updateSave((prev) => {
      const hero = prev.heroes[heroId];
      const def = HERO_DEFINITIONS[heroId];
      const node = def.skillTree.find((n) => n.id === nodeId);
      if (!hero || !node || !isSkillNodeUnlocked(hero, node)) return prev;
      const curLvl = hero.skillLevels[nodeId] ?? 0;
      if (curLvl >= node.maxLevel) return prev;
      const cost = skillNodeUpgradeCost(node.baseCost, node.costScale, curLvl);
      const spend = spendCurrency(prev.economy, 'gold', cost, `skill_${nodeId}`);
      if (!spend.ok) return prev;
      const dailyCounters = {...prev.quests.dailyCounters};
      dailyCounters.skills_upgraded = (dailyCounters.skills_upgraded ?? 0) + 1;
      return {
        ...prev,
        economy: spend.economy,
        heroes: {
          ...prev.heroes,
          [heroId]: {...hero, skillLevels: {...hero.skillLevels, [nodeId]: curLvl + 1}},
        },
        quests: {
          ...prev.quests,
          dailyCounters,
          stats: {...prev.quests.stats, skillsUpgraded: prev.quests.stats.skillsUpgraded + 1},
        },
      };
    });
  }, [updateSave]);

  const autoAllocateSkillTree = useCallback((heroId: HeroId, method: 'gems' | 'ad') => {
    const runAllocate = () => {
      updateSave((prev) => {
        const hero = prev.heroes[heroId];
        const def = HERO_DEFINITIONS[heroId];
        if (!hero) return prev;
        let econ = prev.economy;
        if (method === 'gems') {
          const sp = spendCurrency(econ, 'gems', BALANCE.autoSkillGemCost, 'auto_skill');
          if (!sp.ok) return prev;
          econ = sp.economy;
        }
        const skillLevels = {...hero.skillLevels};
        let spentCount = 0;
        for (let pass = 0; pass < 12; pass++) {
          let progressed = false;
          for (const node of def.skillTree) {
            const tempHero = {...hero, skillLevels};
            if (!isSkillNodeUnlocked(tempHero, node)) continue;
            const lvl = skillLevels[node.id] ?? 0;
            if (lvl >= node.maxLevel) continue;
            const cost = skillNodeUpgradeCost(node.baseCost, node.costScale, lvl);
            const sp = spendCurrency(econ, 'gold', cost, `auto_sk_${node.id}`);
            if (sp.ok) {
              econ = sp.economy;
              skillLevels[node.id] = lvl + 1;
              spentCount += 1;
              progressed = true;
            }
          }
          if (!progressed) break;
        }
        if (spentCount > 0) pushToast(`Auto-allocated ${spentCount} skill points!`, 'heal');
        return {
          ...prev,
          economy: econ,
          heroes: {...prev.heroes, [heroId]: {...hero, skillLevels}},
          quests: {
            ...prev.quests,
            stats: {...prev.quests.stats, skillsUpgraded: prev.quests.stats.skillsUpgraded + spentCount},
          },
        };
      });
    };
    if (method === 'ad') {
      triggerRewardedAd('skill_auto', 'Auto-Allocate Skills', runAllocate);
    } else {
      runAllocate();
    }
  }, [pushToast, triggerRewardedAd, updateSave]);

  const resetSkillTree = useCallback((heroId: HeroId, method: 'gold' | 'gems' | 'ad') => {
    const runReset = () => {
      updateSave((prev) => {
        const hero = prev.heroes[heroId];
        if (!hero) return prev;
        const {points, goldSpent} = getSkillResetRefund(hero);
        if (points === 0) return prev;
        let econ = prev.economy;
        if (method === 'gold') {
          const sp = spendCurrency(econ, 'gold', points * BALANCE.skillResetGoldPerPoint, 'reset_sk_gold');
          if (!sp.ok) return prev;
          econ = sp.economy;
        } else if (method === 'gems') {
          const sp = spendCurrency(econ, 'gems', BALANCE.skillResetGemCost, 'reset_sk_gems');
          if (!sp.ok) return prev;
          econ = sp.economy;
        }
        econ = addCurrency(econ, 'gold', Math.floor(goldSpent * 0.85), 'skill_refund');
        pushToast(`Skill tree reset (+${Math.floor(goldSpent * 0.85)}g refunded)`, 'info');
        return {
          ...prev,
          economy: econ,
          heroes: {...prev.heroes, [heroId]: {...hero, skillLevels: {}}},
        };
      });
    };
    if (method === 'ad') {
      triggerRewardedAd('skill_reset', 'Reset Skill Tree', runReset);
    } else {
      runReset();
    }
  }, [pushToast, triggerRewardedAd, updateSave]);

  // Pets
  const selectOrUnlockPet = useCallback((petId: string) => {
    updateSave((prev) => {
      const def = PET_DEFINITIONS.find((p) => p.id === petId);
      const st = prev.pets[petId];
      if (!def || !st) return prev;
      if (st.unlocked) return {...prev, activePetId: petId};
      const sp = spendCurrency(prev.economy, 'gems', def.unlockCostGems, `unlock_pet_${petId}`);
      if (!sp.ok) return prev;
      pushToast(`Unlocked pet!`, 'gold');
      return {
        ...prev,
        economy: sp.economy,
        pets: {...prev.pets, [petId]: {...st, unlocked: true}},
        activePetId: petId,
      };
    });
  }, [pushToast, updateSave]);

  const upgradePet = useCallback((petId: string) => {
    updateSave((prev) => {
      const def = PET_DEFINITIONS.find((p) => p.id === petId);
      const st = prev.pets[petId];
      if (!def || !st?.unlocked) return prev;
      const cost = petUpgradeCost(def.baseCost, st.level);
      const sp = spendCurrency(prev.economy, 'gold', cost, `up_pet_${petId}`);
      if (!sp.ok) return prev;
      return {...prev, economy: sp.economy, pets: {...prev.pets, [petId]: {...st, level: st.level + 1}}};
    });
  }, [updateSave]);

  // Equipment & Inventory
  const equipItem = useCallback((heroId: HeroId, itemId: string) => {
    updateSave((prev) => {
      const item = prev.inventory.items.find((i) => i.id === itemId);
      const hero = prev.heroes[heroId];
      if (!item || !hero || !hero.unlocked) return prev;
      const nextHeroes = {...prev.heroes};
      // Remove from any other hero wearing it
      for (const id of HERO_IDS) {
        if (nextHeroes[id].equipment[item.slot] === itemId) {
          nextHeroes[id] = {...nextHeroes[id], equipment: {...nextHeroes[id].equipment, [item.slot]: null}};
        }
      }
      nextHeroes[heroId] = {...nextHeroes[heroId], equipment: {...nextHeroes[heroId].equipment, [item.slot]: itemId}};
      return {...prev, heroes: nextHeroes};
    });
  }, [updateSave]);

  const unequipItem = useCallback((heroId: HeroId, slot: EquipSlot) => {
    updateSave((prev) => ({
      ...prev,
      heroes: {
        ...prev.heroes,
        [heroId]: {...prev.heroes[heroId], equipment: {...prev.heroes[heroId].equipment, [slot]: null}},
      },
    }));
  }, [updateSave]);

  const autoEquipHero = useCallback((heroId: HeroId) => {
    updateSave((prev) => {
      const others = new Set<string>();
      for (const [oid, h] of Object.entries(prev.heroes)) {
        if (oid === heroId) continue;
        for (const id of Object.values(h.equipment)) if (id) others.add(id);
      }
      const best = findBestAutoEquipForHero(prev.heroes[heroId], prev.inventory.items, others);
      return {...prev, heroes: {...prev.heroes, [heroId]: {...prev.heroes[heroId], equipment: best}}};
    });
    pushToast('Best available gear equipped (free).', 'heal');
  }, [pushToast, updateSave]);

  const upgradeGearItem = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const item = prev.inventory.items[idx];
      const cost = getUpgradeCost(item);
      const sp = spendCurrency(prev.economy, 'gold', cost, `up_eq_${itemId}`);
      if (!sp.ok) return prev;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = upgradeEquipment(item);
      const dailyCounters = {...prev.quests.dailyCounters};
      dailyCounters.upgrades_done = (dailyCounters.upgrades_done ?? 0) + 1;
      return {
        ...prev,
        economy: sp.economy,
        inventory: {...prev.inventory, items: nextItems},
        quests: {
          ...prev.quests,
          dailyCounters,
          stats: {...prev.quests.stats, equipmentUpgrades: prev.quests.stats.equipmentUpgrades + 1},
        },
      };
    });
  }, [updateSave]);

  const sellItem = useCallback((itemId: string) => {
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      if (eq.has(itemId)) return prev;
      const item = prev.inventory.items.find((i) => i.id === itemId);
      if (!item) return prev;
      if (isItemProtected(item)) {
        const isTr = prev.settings.language === 'tr';
        pushToast(
          isTr ? 'Kilitli veya korunan eşya satılamaz.' : 'Locked or protected item cannot be sold.',
          'danger',
        );
        return prev;
      }
      return {
        ...prev,
        economy: addCurrency(prev.economy, 'gold', item.sellValue, 'sell_item'),
        inventory: {...prev.inventory, items: prev.inventory.items.filter((i) => i.id !== itemId)},
      };
    });
  }, [pushToast, updateSave]);

  const equipPendingLoot = useCallback((itemId: string, heroId: HeroId, isAuto = false) => {
    updateSave((prev) => {
      const queue = prev.inventory.pendingLootQueue ?? [];
      const entry = queue.find((e) => e.id === itemId);
      const hero = prev.heroes[heroId];
      if (!entry || !hero || !hero.unlocked) return prev;

      const item = entry.item;
      const nextQueue = queue.filter((e) => e.id !== itemId);
      const alreadyExists = prev.inventory.items.some((i) => i.id === item.id);
      const nextItems = alreadyExists ? prev.inventory.items : [...prev.inventory.items, item];

      // Preserve the hero's previously equipped item safely inside inventory.items (Energy Vault)
      const nextHeroes = {...prev.heroes};
      for (const id of HERO_IDS) {
        if (nextHeroes[id].equipment[item.slot] === item.id) {
          nextHeroes[id] = {
            ...nextHeroes[id],
            equipment: {...nextHeroes[id].equipment, [item.slot]: null},
          };
        }
      }
      const prevEquippedId = nextHeroes[heroId].equipment[item.slot];
      nextHeroes[heroId] = {
        ...nextHeroes[heroId],
        equipment: {...nextHeroes[heroId].equipment, [item.slot]: item.id},
      };

      const isTr = prev.settings.language === 'tr';
      const heroName = HERO_DEFINITIONS[heroId].name;
      if (isAuto) {
        pushToast(
          isTr
            ? `Oto-Kuşan: ${item.name} → ${heroName}`
            : `Auto-Equip: ${item.name} → ${heroName}`,
          'heal',
        );
      } else {
        pushToast(
          prevEquippedId
            ? isTr
              ? `${item.name} → ${heroName} (eski eşya kasaya aktarıldı)`
              : `${item.name} → ${heroName} (old gear moved to vault)`
            : isTr
              ? `${item.name} → ${heroName}`
              : `${item.name} → ${heroName}`,
          'heal',
        );
      }

      return {
        ...prev,
        heroes: nextHeroes,
        inventory: {
          ...prev.inventory,
          items: nextItems,
          pendingLootQueue: nextQueue,
        },
      };
    });
  }, [pushToast, updateSave]);

  const sellPendingLoot = useCallback((itemId: string, isAuto = false) => {
    updateSave((prev) => {
      const queue = prev.inventory.pendingLootQueue ?? [];
      const entry = queue.find((e) => e.id === itemId);
      if (!entry) return prev;
      const item = entry.item;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isAuto
          ? isTr
            ? `Oto-Satış: ${item.name} (+${item.sellValue}a)`
            : `Auto-Sell: ${item.name} (+${item.sellValue}g)`
          : isTr
            ? `Satıldı: ${item.name} (+${item.sellValue}a)`
            : `Sold: ${item.name} (+${item.sellValue}g)`,
        'gold',
      );
      return {
        ...prev,
        economy: addCurrency(prev.economy, 'gold', item.sellValue, isAuto ? 'auto_sell' : 'loot_sell'),
        inventory: {
          ...prev.inventory,
          pendingLootQueue: queue.filter((e) => e.id !== itemId),
        },
      };
    });
  }, [pushToast, updateSave]);

  const vaultPendingLoot = useCallback((itemId: string, isAuto = false) => {
    updateSave((prev) => {
      const queue = prev.inventory.pendingLootQueue ?? [];
      const entry = queue.find((e) => e.id === itemId);
      if (!entry) return prev;
      const item = entry.item;
      const alreadyExists = prev.inventory.items.some((i) => i.id === item.id);
      const nextItems = alreadyExists ? prev.inventory.items : [...prev.inventory.items, item];
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isAuto
          ? isTr
            ? `Kasaya korundu: ${item.name}`
            : `Stored safely in vault: ${item.name}`
          : isTr
            ? `Kasaya eklendi: ${item.name}`
            : `Added to vault: ${item.name}`,
        'info',
      );
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          items: nextItems,
          pendingLootQueue: queue.filter((e) => e.id !== itemId),
        },
      };
    });
  }, [pushToast, updateSave]);

  const toggleItemLock = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = {...nextItems[idx], locked: !nextItems[idx].locked};
      return {...prev, inventory: {...prev.inventory, items: nextItems}};
    });
  }, [updateSave]);

  const toggleItemProtected = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0) return prev;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = {...nextItems[idx], protected: !nextItems[idx].protected};
      return {...prev, inventory: {...prev.inventory, items: nextItems}};
    });
  }, [updateSave]);

  const bulkSellByMaxRarity = useCallback((rarity: Rarity) => {
    const order: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'divine', 'relic'];
    const maxIdx = order.indexOf(rarity);
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      let gold = 0;
      let count = 0;
      const keep = prev.inventory.items.filter((it) => {
        if (eq.has(it.id) || isItemProtected(it)) return true;
        if (order.indexOf(it.rarity) <= maxIdx) {
          gold += it.sellValue;
          count += 1;
          return false;
        }
        return true;
      });
      if (count === 0) return prev;
      pushToast(`Sold ${count} items (+${gold}g)`, 'gold');
      return {
        ...prev,
        economy: addCurrency(prev.economy, 'gold', gold, 'bulk_sell'),
        inventory: {...prev.inventory, items: keep},
      };
    });
  }, [pushToast, updateSave]);

  const furnaceItem = useCallback((itemId: string) => {
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      if (eq.has(itemId)) return prev;
      const item = prev.inventory.items.find((i) => i.id === itemId);
      if (!item || isItemProtected(item)) {
        const isTr = prev.settings.language === 'tr';
        if (item && isItemProtected(item)) {
          pushToast(
            isTr ? 'Kilitli veya korunan eşya eritilemez.' : 'Locked or protected item cannot be smelted.',
            'danger',
          );
        }
        return prev;
      }
      const y = furnaceYield(item);
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(prev).cubeXpPct;
      const cubeXpGain = Math.max(1, Math.round(getFurnaceCubeXp(item) * cubeXpMult));
      const cubeRes = addCubeXp(prev.inventory.cube, cubeXpGain, {smelted: 1});
      let econ = addCurrency(prev.economy, 'gold', y.gold, 'furnace_gold');
      econ = addCurrency(econ, 'runeStones', y.runeStones, 'furnace_runes');
      const isTr = prev.settings.language === 'tr';
      pushToast(
        cubeRes.leveledUp
          ? (isTr
              ? `Eritildi: +${y.gold}g · +${y.runeStones} Rün Taşı · Küp Sv.${cubeRes.cube.level}!`
              : `Smelted: +${y.gold}g · +${y.runeStones} Rune Stones · Cube Lv.${cubeRes.cube.level}!`)
          : (isTr
              ? `Eritildi: +${y.gold}g · +${y.runeStones} Rün Taşı · +${cubeXpGain} Küp DP`
              : `Smelted: +${y.gold}g · +${y.runeStones} Rune Stones · +${cubeXpGain} Cube XP`),
        cubeRes.leveledUp ? 'heal' : 'gold',
      );
      return {
        ...prev,
        economy: econ,
        inventory: {
          ...prev.inventory,
          items: prev.inventory.items.filter((i) => i.id !== itemId),
          cube: cubeRes.cube,
        },
        quests: {...prev.quests, stats: {...prev.quests.stats, itemsFurnaced: prev.quests.stats.itemsFurnaced + 1}},
      };
    });
  }, [pushToast, updateSave]);

  const combineItems = useCallback((rarity: Rarity, mode: SynthesisMode = 3) => {
    const nextRar = getNextRarity(rarity);
    if (!nextRar) return;
    updateSave((prev) => {
      const eq = getEquippedItemIds(prev.heroes);
      const syn = executeSynthesisFromPreview(
        prev.inventory.items,
        eq,
        rarity,
        mode,
        new SeededRng(Date.now() ^ prev.inventory.items.length ^ mode),
      );
      if (!syn.ok || !syn.crafted) return prev;
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(prev).cubeXpPct;
      const boostedCubeXp = Math.max(1, Math.round(syn.cubeXpGain * cubeXpMult));
      const cubeRes = addCubeXp(prev.inventory.cube, boostedCubeXp, {synthesized: 1});
      const isTr = prev.settings.language === 'tr';
      const jumpTag = syn.jumpedTwoTiers
        ? (isTr ? ' (ÇİFT KADEME!)' : ' (DOUBLE TIER!)')
        : '';
      pushToast(
        isTr
          ? `Sentez tamamlandı: ${syn.crafted.name}${jumpTag} · +${boostedCubeXp} Küp DP`
          : `Synthesized: ${syn.crafted.name}${jumpTag} · +${boostedCubeXp} Cube XP`,
        cubeRes.leveledUp ? 'heal' : 'gold',
      );
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          items: syn.nextItems,
          cube: cubeRes.cube,
        },
        quests: {...prev.quests, stats: {...prev.quests.stats, itemsCombined: prev.quests.stats.itemsCombined + 1}},
      };
    });
  }, [pushToast, updateSave]);

  const combineThreeItems = useCallback((rarity: Rarity) => {
    combineItems(rarity, 3);
  }, [combineItems]);

  const craftCubeEquipment = useCallback((kind: 'any' | 'accessory') => {
    updateSave((prev) => {
      const cubeLevel = prev.inventory.cube?.level ?? 1;
      const isTr = prev.settings.language === 'tr';
      if (cubeLevel < SYNTHESIS_CUBE_CRAFT_LEVEL) {
        pushToast(
          isTr
            ? `Rastgele üretim Küp Sv.${SYNTHESIS_CUBE_CRAFT_LEVEL} ile açılır.`
            : `Random crafting unlocks at Cube Lv.${SYNTHESIS_CUBE_CRAFT_LEVEL}.`,
          'info',
        );
        return prev;
      }
      const cost = getCubeCraftCost(prev.dungeon.highestFloor);
      const spGold = spendCurrency(prev.economy, 'gold', cost.gold, 'cube_craft_gold');
      if (!spGold.ok) return prev;
      const spRune = spendCurrency(spGold.economy, 'runeStones', cost.runeStones, 'cube_craft_runes');
      if (!spRune.ok) return prev;

      const rng = new SeededRng(Date.now() ^ prev.dungeon.highestFloor ^ cubeLevel);
      const forcedSlot: EquipSlot | undefined =
        kind === 'accessory' ? rng.pick(['ring', 'necklace'] as EquipSlot[]) : undefined;
      const crafted = generateEquipment(rng, Math.max(1, prev.dungeon.highestFloor), undefined, forcedSlot);
      const cubeXpMult = 1 + getAccountRuneTreeBonuses(prev).cubeXpPct;
      const cubeXpGain = Math.max(1, Math.round(18 * cubeXpMult));
      const cubeRes = addCubeXp(prev.inventory.cube, cubeXpGain);
      const lootRes = enqueuePendingLoot(
        {...prev.inventory, cube: cubeRes.cube},
        [crafted],
        'dungeon',
      );
      pushToast(
        isTr
          ? `Küp üretimi: ${crafted.name} ganimet kartına gönderildi.`
          : `Cube crafted: ${crafted.name} sent to loot deck.`,
        'gold',
      );
      return {
        ...prev,
        economy: spRune.economy,
        inventory: lootRes.inventory,
      };
    });
  }, [pushToast, updateSave]);

  const craftRune = useCallback((tier = 1) => {
    const cost = 6 * tier;
    updateSave((prev) => {
      const sp = spendCurrency(prev.economy, 'runeStones', cost, 'craft_rune');
      if (!sp.ok) return prev;
      const rune = generateRune(new SeededRng(Date.now() ^ prev.inventory.runes.length), tier);
      pushToast(`Crafted ${rune.name}`, 'heal');
      return {...prev, economy: sp.economy, inventory: {...prev.inventory, runes: [rune, ...prev.inventory.runes]}};
    });
  }, [pushToast, updateSave]);

  const upgradeAccountRuneNode = useCallback((nodeId: RuneTreeNodeDef['id']) => {
    updateSave((prev) => {
      const check = canUpgradeRuneTreeNode(prev.runeTree, prev.economy.currencies.runeStones, nodeId);
      if (!check.ok || !check.node) return prev;
      const sp = spendCurrency(prev.economy, 'runeStones', check.cost, `rune_tree_${nodeId}`);
      if (!sp.ok) return prev;
      const nextTree = {
        ...(prev.runeTree ?? {}),
        [nodeId]: check.currentLevel + 1,
      };
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isTr
          ? `Rün Ağacı yükseltildi (Sv.${check.currentLevel + 1}/${check.node.maxLevel})`
          : `Rune Tree upgraded (Lv.${check.currentLevel + 1}/${check.node.maxLevel})`,
        'heal',
      );
      return {
        ...prev,
        economy: sp.economy,
        runeTree: nextTree,
      };
    });
  }, [pushToast, updateSave]);

  const resetAccountRuneTree = useCallback(() => {
    updateSave((prev) => {
      const refund = getRuneTreeResetRefund(prev.runeTree);
      if (refund.ranks === 0) return prev;
      const econ = refund.refundStones > 0
        ? addCurrency(prev.economy, 'runeStones', refund.refundStones, 'rune_tree_reset_refund')
        : prev.economy;
      const isTr = prev.settings.language === 'tr';
      pushToast(
        isTr
          ? `Rün Ağacı sıfırlandı (+${refund.refundStones} Rün Taşı iade)`
          : `Rune Tree reset (+${refund.refundStones} Rune Stones refunded)`,
        'info',
      );
      return {
        ...prev,
        economy: econ,
        runeTree: {},
      };
    });
  }, [pushToast, updateSave]);

  const selectFarmFloor = useCallback((floor: number) => {
    updateSave((prev) => {
      const target = Math.max(1, Math.min(prev.dungeon.highestFloor, Math.floor(floor)));
      if (target === prev.dungeon.currentFloor) return prev;
      const nextSave: GameSaveData = {
        ...prev,
        dungeon: {...prev.dungeon, currentFloor: target, consecutiveDefeats: 0},
      };
      floorElapsedMsRef.current = 0;
      const nextCombat = createCombatState(nextSave, 'dungeon');
      combatRef.current = nextCombat;
      setCombat(nextCombat);
      const isTr = prev.settings.language === 'tr';
      pushToast(isTr ? `Kat ${target} seçildi.` : `Switched to Floor ${target}.`, 'info');
      return nextSave;
    });
  }, [pushToast, updateSave]);

  const clearFarmStats = useCallback(() => {
    updateSave((prev) => {
      const isTr = prev.settings.language === 'tr';
      pushToast(isTr ? 'Farm ölçümleri sıfırlandı.' : 'Farm planner timings cleared.', 'info');
      return {...prev, farmStats: {}};
    });
  }, [pushToast, updateSave]);

  const socketRune = useCallback((itemId: string, runeId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      const rune = prev.inventory.runes.find((r) => r.id === runeId);
      if (idx < 0 || !rune) return prev;
      const nextItems = [...prev.inventory.items];
      const prevRune = nextItems[idx].rune;
      nextItems[idx] = {...nextItems[idx], rune};
      const nextRunes = prev.inventory.runes.filter((r) => r.id !== runeId);
      if (prevRune) nextRunes.push(prevRune);
      return {...prev, inventory: {...prev.inventory, items: nextItems, runes: nextRunes}};
    });
  }, [updateSave]);

  const removeRune = useCallback((itemId: string) => {
    updateSave((prev) => {
      const idx = prev.inventory.items.findIndex((i) => i.id === itemId);
      if (idx < 0 || !prev.inventory.items[idx].rune) return prev;
      const sp = spendCurrency(prev.economy, 'gold', BALANCE.runeRemoveGoldCost, 'remove_rune');
      if (!sp.ok) return prev;
      const removed = prev.inventory.items[idx].rune!;
      const nextItems = [...prev.inventory.items];
      nextItems[idx] = {...nextItems[idx], rune: null};
      return {
        ...prev,
        economy: sp.economy,
        inventory: {...prev.inventory, items: nextItems, runes: [removed, ...prev.inventory.runes]},
      };
    });
  }, [updateSave]);

  const toggleAutoSellRarity = useCallback((rarity: Rarity) => {
    updateSave((prev) => {
      const rules = getResolvedAutoSellRules(prev.inventory);
      const nextVal = !rules.rarities[rarity];
      const nextRarities = {...rules.rarities, [rarity]: nextVal};
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          autoSellRarities: nextRarities,
          autoSellRules: {...rules, rarities: nextRarities},
        },
      };
    });
  }, [updateSave]);

  const setAutoSellEnabled = useCallback((enabled: boolean) => {
    updateSave((prev) => ({
      ...prev,
      inventory: {
        ...prev.inventory,
        autoSellEnabled: enabled,
        autoSellRules: getResolvedAutoSellRules(prev.inventory),
      },
    }));
  }, [updateSave]);

  const setAutoSellRuleToggle = useCallback(
    (key: Exclude<keyof AutoSellRules, 'rarities'>, value: boolean) => {
      updateSave((prev) => {
        const rules = getResolvedAutoSellRules(prev.inventory);
        return {
          ...prev,
          inventory: {
            ...prev.inventory,
            autoSellRules: {...rules, [key]: value},
          },
        };
      });
    },
    [updateSave],
  );

  const upgradeInventoryCap = useCallback(() => {
    updateSave((prev) => {
      const next = getNextInventoryUpgrade(prev.inventory);
      if (!next.canUpgrade) return prev;
      const sp = spendCurrency(prev.economy, 'gold', next.cost, 'inv_upgrade');
      if (!sp.ok) return prev;
      pushToast(`Inventory expanded to ${next.nextCap} slots`, 'heal');
      return {...prev, economy: sp.economy, inventory: {...prev.inventory, capacity: next.nextCap}};
    });
  }, [pushToast, updateSave]);

  const claimOverflowItems = useCallback(() => {
    updateSave((prev) => {
      if (prev.inventory.overflowQueue.length === 0) return prev;
      const eq = getEquippedItemIds(prev.heroes);
      const bagUsed = prev.inventory.items.filter((i) => !eq.has(i.id)).length;
      const free = Math.max(0, prev.inventory.capacity - bagUsed);
      if (free <= 0) {
        pushToast('Free inventory space first.', 'danger');
        return prev;
      }
      const moved = prev.inventory.overflowQueue.slice(0, free);
      const rest = prev.inventory.overflowQueue.slice(free);
      return {
        ...prev,
        inventory: {
          ...prev.inventory,
          items: [...prev.inventory.items, ...moved],
          overflowQueue: rest,
        },
      };
    });
  }, [pushToast, updateSave]);

  // Offline rewards
  const claimOfflineRewards = useCallback((doubled = false) => {
    updateSave((prev) => {
      const p = prev.offline.pending;
      if (!p || p.claimed) return prev;
      const mult = doubled ? 2 : 1;
      let econ = addCurrency(prev.economy, 'gold', p.gold * mult, 'offline_gold');
      econ = addCurrency(econ, 'runeStones', p.runeStones * mult, 'offline_runes');
      econ = addCurrency(econ, 'heroShards', p.heroShards * mult, 'offline_shards');
      const heroes = {...prev.heroes};
      const partyIds = prev.party.filter((hid) => heroes[hid]?.unlocked);
      const xpEach = Math.max(1, Math.round((p.xp * mult) / Math.max(1, partyIds.length)));
      for (const hid of partyIds) {
        heroes[hid] = {...heroes[hid], xp: heroes[hid].xp + xpEach};
      }
      const nextInv = p.items.length > 0
        ? enqueuePendingLoot(prev.inventory, p.items, 'offline').inventory
        : prev.inventory;
      return {
        ...prev,
        economy: econ,
        heroes,
        inventory: nextInv,
        offline: {...prev.offline, lastClaimedAt: Date.now(), pending: null},
      };
    });
    pushToast(doubled ? 'Claimed 2x offline rewards!' : 'Offline rewards claimed!', 'gold');
  }, [pushToast, updateSave]);

  const upgradeOfflineCap = useCallback((nextHours: 3 | 5 | 8) => {
    const cost = BALANCE.offlineUpgradeCosts[nextHours];
    updateSave((prev) => {
      if (prev.offline.maxHours >= nextHours) return prev;
      const sp = spendCurrency(prev.economy, 'gems', cost, `offline_cap_${nextHours}`);
      if (!sp.ok) return prev;
      pushToast(`Offline cap upgraded to ${nextHours} hours!`, 'heal');
      return {...prev, economy: sp.economy, offline: {...prev.offline, maxHours: nextHours}};
    });
  }, [pushToast, updateSave]);

  // Milestone rewarded ad every 10 floors
  const claimMilestoneReward = useCallback((floor: number) => {
    triggerRewardedAd('dungeon_milestone', `Floor ${floor} Milestone`, () => {
      updateSave((prev) => {
        if (prev.dungeon.milestoneClaimedFloors.includes(floor)) return prev;
        let econ = addCurrency(prev.economy, 'gems', 45 + Math.floor(floor * 0.6), `milestone_${floor}`);
        econ = addCurrency(econ, 'gold', 500 + floor * 120, `milestone_${floor}`);
        return {
          ...prev,
          economy: econ,
          heroBoxes: prev.heroBoxes + 1,
          dungeon: {
            ...prev.dungeon,
            milestoneClaimedFloors: [...prev.dungeon.milestoneClaimedFloors, floor],
          },
        };
      });
      pushToast(`Floor ${floor} milestone claimed (+1 Hero Box)!`, 'gold');
    });
  }, [pushToast, triggerRewardedAd, updateSave]);

  // Ad Butterfly bonus offers (floor-scaled, respects 90s cooldown)
  const claimButterflyOffer = useCallback((kind: 'gold' | 'gems' | 'runes') => {
    const nowMs = Date.now();
    if (butterflyCooldownUntilRef.current > nowMs) return;
    const floor = Math.max(1, combatRef.current.floor || saveRef.current.dungeon.currentFloor);
    const goldAmt = floorBaseGold(floor) * 14;
    const gemsAmt = 35 + Math.floor(floor * 0.4);
    const runesAmt = 6 + Math.floor(floor * 0.15);

    const meta =
      kind === 'gold'
        ? {title: `+${goldAmt} Gold`, currency: 'gold' as const, amount: goldAmt, toast: `Butterfly gift: +${goldAmt} Gold!`}
        : kind === 'gems'
          ? {title: `+${gemsAmt} Gems`, currency: 'gems' as const, amount: gemsAmt, toast: `Butterfly gift: +${gemsAmt} Gems!`}
          : {title: `+${runesAmt} Rune Stones`, currency: 'runeStones' as const, amount: runesAmt, toast: `Butterfly gift: +${runesAmt} Rune Stones!`};

    triggerRewardedAd('ad_butterfly', meta.title, () => {
      updateSave((prev) => ({
        ...prev,
        economy: addCurrency(prev.economy, meta.currency, meta.amount, `ad_butterfly_${kind}`),
      }));
      const nextUntil = Date.now() + BALANCE.interstitialMinIntervalMs;
      butterflyCooldownUntilRef.current = nextUntil;
      setButterflyCooldownSec(Math.ceil(BALANCE.interstitialMinIntervalMs / 1000));
      pushToast(meta.toast, 'gold');
    });
  }, [pushToast, triggerRewardedAd, updateSave]);

  const clearAutoFlipTimers = useCallback(() => {
    for (const id of autoFlipTimersRef.current) window.clearTimeout(id);
    autoFlipTimersRef.current = [];
  }, []);

  const revealAllCardsSequentially = useCallback(() => {
    clearAutoFlipTimers();
    const adv = pvpAdventureRef.current;
    if (!adv) return;
    const unrevealedIndices = adv.cards
      .map((card, idx) => (card.revealed ? -1 : idx))
      .filter((idx) => idx >= 0);

    unrevealedIndices.forEach((cardIdx, step) => {
      const tid = window.setTimeout(() => {
        setPvpAdventure((cur) => {
          if (!cur) return cur;
          const nextCards = cur.cards.map((c, i) => (i === cardIdx ? {...c, revealed: true} : c));
          const updated = {...cur, cards: nextCards};
          pvpAdventureRef.current = updated;
          return updated;
        });
      }, step * 380 + 120);
      autoFlipTimersRef.current.push(tid);
    });
  }, [clearAutoFlipTimers]);

  // Launch isolated 5-stage PvP special world adventure.
  // Cooldown starts strictly after all 5 bottom-bar chests are opened (not after 5 matches).
  const startPvPAdventure = useCallback((section: number, encounter: number) => {
    if (pvpAdventureRef.current || pvpChestModalRef.current) return;
    const now = Date.now();
    const prev = saveRef.current;
    const synced = syncPvPChestCooldown(prev.pvp, now);
    if (isPvPChestCooldownActive(synced, now)) {
      pushToast(
        prev.settings.language === 'tr'
          ? '5 sandık açıldığı için PvP bekleme süresinde.'
          : 'PvP is on cooldown after opening all 5 chests.',
        'danger',
      );
      return;
    }

    if (synced !== prev.pvp) {
      updateSave((cur) => ({...cur, pvp: syncPvPChestCooldown(cur.pvp, now)}));
    }

    clearAutoFlipTimers();
    const adv = createPvPAdventure(saveRef.current, section, encounter);
    pvpAdventureRef.current = adv;
    setPvpAdventure(adv);
  }, [clearAutoFlipTimers, pushToast, updateSave]);

  const onPvPChestCardsReady = useCallback(() => {
    setPvpAdventure((cur) => {
      if (!cur || cur.phase !== 'victory_chest') return cur;
      const updated: PvPAdventureState = {...cur, phase: 'reward_cards'};
      pvpAdventureRef.current = updated;
      if (saveRef.current.pvp.autoOpenRewardCards) {
        window.setTimeout(() => revealAllCardsSequentially(), 520);
      }
      return updated;
    });
  }, [revealAllCardsSequentially]);

  const flipPvPRewardCard = useCallback((cardIndex: number) => {
    setPvpAdventure((cur) => {
      if (!cur || cur.phase !== 'reward_cards') return cur;
      if (!cur.cards[cardIndex] || cur.cards[cardIndex].revealed) return cur;
      const nextCards = cur.cards.map((c, i) => (i === cardIndex ? {...c, revealed: true} : c));
      const updated = {...cur, cards: nextCards};
      pvpAdventureRef.current = updated;
      return updated;
    });
  }, []);

  const autoOpenPvPRewards = useCallback(() => {
    updateSave((cur) => ({
      ...cur,
      pvp: {
        ...cur.pvp,
        autoOpenRewardCards: true,
      },
    }));
    revealAllCardsSequentially();
  }, [revealAllCardsSequentially, updateSave]);

  const togglePvPAutoOpen = useCallback(() => {
    updateSave((cur) => ({
      ...cur,
      pvp: {
        ...cur.pvp,
        autoOpenRewardCards: !cur.pvp.autoOpenRewardCards,
      },
    }));
  }, [updateSave]);

  const abandonPvPAdventure = useCallback(() => {
    clearAutoFlipTimers();
    const adv = pvpAdventureRef.current;
    if (adv && !adv.rewardsCommitted && adv.phase !== 'defeat') {
      updateSave((cur) => ({
        ...cur,
        pvp: {
          ...cur.pvp,
          totalLosses: cur.pvp.totalLosses + 1,
          battlesSinceAd: cur.pvp.battlesSinceAd + 1,
        },
      }));
    }
    pvpAdventureRef.current = null;
    setPvpAdventure(null);
  }, [clearAutoFlipTimers, updateSave]);

  const finishPvPAdventure = useCallback(() => {
    clearAutoFlipTimers();
    const adv = pvpAdventureRef.current;
    if (adv?.rewardsCommitted) {
      updateSave((cur) => {
        if (canShowInterstitial(cur.ads, 'pvp', cur.pvp.battlesSinceAd)) {
          window.setTimeout(() => {
            setInterstitialBanner('Arena interstitial slot ready (every 3 battles, 90s min cooldown)');
            window.setTimeout(() => setInterstitialBanner(null), 2400);
          }, 0);
          return {...cur, pvp: {...cur.pvp, battlesSinceAd: 0}};
        }
        return cur;
      });
    }
    pvpAdventureRef.current = null;
    setPvpAdventure(null);
  }, [clearAutoFlipTimers, updateSave]);

  const clearChestAutoFlipTimers = useCallback(() => {
    for (const id of chestAutoFlipTimersRef.current) window.clearTimeout(id);
    chestAutoFlipTimersRef.current = [];
  }, []);

  const revealAllChestModalCardsSequentially = useCallback(() => {
    clearChestAutoFlipTimers();
    const curModal = pvpChestModalRef.current;
    if (!curModal || curModal.phase !== 'cards') return;
    const pendingIndices = curModal.cards
      .map((c, idx) => (c.revealed ? -1 : idx))
      .filter((idx) => idx >= 0);
    pendingIndices.forEach((cardIdx, step) => {
      const tid = window.setTimeout(() => {
        setPvpChestModal((m) => {
          if (!m || m.phase !== 'cards') return m;
          const nextCards = m.cards.map((c, i) => (i === cardIdx ? {...c, revealed: true} : c));
          const updated = {...m, cards: nextCards};
          pvpChestModalRef.current = updated;
          return updated;
        });
      }, step * 380 + 120);
      chestAutoFlipTimersRef.current.push(tid);
    });
  }, [clearChestAutoFlipTimers]);

  const openPvPMilestoneChest = useCallback((slotIndex: number) => {
    if (pvpChestModalRef.current || pvpAdventureRef.current) return;
    const now = Date.now();
    const curSave = saveRef.current;
    const status = getPvPChestStatus(curSave.pvp, now);
    if (status.cooldownActive || slotIndex < status.opened || slotIndex >= status.earned) {
      return;
    }

    clearChestAutoFlipTimers();
    const section = Math.max(1, Math.min(BALANCE.pvpSections, curSave.pvp.completedSections.length || curSave.pvp.currentSection));
    const seed = (now ^ ((slotIndex + 1) * 7919) ^ (section * 104729)) >>> 0;
    const runId = `pvp_chest_${now}_${slotIndex}_${section}`;
    const cards = generatePvPChestRewards(section, 3, seed, curSave);

    const modal: PvPChestOpenState = {
      runId,
      slotIndex: status.opened,
      section,
      phase: 'opening',
      cards,
      committed: false,
      autoSoldGold: 0,
    };
    pvpChestModalRef.current = modal;
    setPvpChestModal(modal);
  }, [clearChestAutoFlipTimers]);

  const onPvPChestModalCardsReady = useCallback(() => {
    const modal = pvpChestModalRef.current;
    if (!modal || modal.phase !== 'opening') return;

    let autoSoldGold = 0;
    if (!modal.committed) {
      const claimRes = claimPvPMilestoneChestOnce(
        saveRef.current,
        modal.runId,
        modal.cards,
        Date.now(),
        {routeToLootDeck: true},
      );
      autoSoldGold = claimRes.autoSoldGold;
      if (!claimRes.alreadyClaimed) {
        updateSave(() => claimRes.save);
      }
    }

    const updated: PvPChestOpenState = {
      ...modal,
      phase: 'cards',
      committed: true,
      autoSoldGold,
    };
    pvpChestModalRef.current = updated;
    setPvpChestModal(updated);

    if (saveRef.current.pvp.autoOpenRewardCards) {
      window.setTimeout(() => revealAllChestModalCardsSequentially(), 520);
    }
  }, [revealAllChestModalCardsSequentially, updateSave]);

  const flipPvPChestModalCard = useCallback((cardIndex: number) => {
    setPvpChestModal((cur) => {
      if (!cur || cur.phase !== 'cards') return cur;
      if (!cur.cards[cardIndex] || cur.cards[cardIndex].revealed) return cur;
      const nextCards = cur.cards.map((c, i) => (i === cardIndex ? {...c, revealed: true} : c));
      const updated = {...cur, cards: nextCards};
      pvpChestModalRef.current = updated;
      return updated;
    });
  }, []);

  const autoOpenPvPChestModal = useCallback(() => {
    updateSave((cur) => ({
      ...cur,
      pvp: {
        ...cur.pvp,
        autoOpenRewardCards: true,
      },
    }));
    revealAllChestModalCardsSequentially();
  }, [revealAllChestModalCardsSequentially, updateSave]);

  const finishPvPChestModal = useCallback(() => {
    clearChestAutoFlipTimers();
    pvpChestModalRef.current = null;
    setPvpChestModal(null);
  }, [clearChestAutoFlipTimers]);

  const watchPvPCooldownAd = useCallback(() => {
    const now = Date.now();
    const prev = saveRef.current;
    const status = getPvPChestStatus(prev.pvp, now);
    if (!status.cooldownActive || status.adReductionsRemaining <= 0) return;
    const isTr = prev.settings.language === 'tr';
    triggerRewardedAd(
      'pvp_chest_cooldown',
      isTr ? 'PvP Süresini 58 Dk Azalt' : 'Reduce PvP Cooldown (-58m)',
      () => {
        const res = reducePvPChestCooldownByAd(saveRef.current.pvp, Date.now());
        if (!res.ok) return;
        updateSave((cur) => ({
          ...cur,
          pvp: res.pvp,
        }));
        pushToast(
          res.finished
            ? (isTr ? 'PvP bekleme süresi bitti!' : 'PvP cooldown complete!')
            : (isTr ? 'Bekleme süresi 58 dakika azaltıldı!' : 'Cooldown reduced by 58 minutes!'),
          'heal',
        );
      },
    );
  }, [pushToast, triggerRewardedAd, updateSave]);

  useEffect(() => () => {
    clearAutoFlipTimers();
    clearChestAutoFlipTimers();
  }, [clearAutoFlipTimers, clearChestAutoFlipTimers]);

  // Legacy instant PvP challenge retained for compatibility / tests
  const challengePvP = useCallback((section: number, encounter: number) => {
    const prev = saveRef.current;
    const regen = regeneratePvPAttempts(prev.pvp);
    if (regen.attempts <= 0) {
      pushToast('No PvP attempts left.', 'danger');
      return;
    }
    const sim = runCombatToCompletion(createCombatState(prev, 'pvp', {pvpSection: section, pvpEncounter: encounter}));
    const won = sim.phase === 'victory';
    const meta = getPvPEncounterMeta(section, encounter);

    updateSave((cur) => {
      const basePvp = {...regeneratePvPAttempts(cur.pvp), attempts: Math.max(0, regeneratePvPAttempts(cur.pvp).attempts - 1)};
      let econ = cur.economy;
      let nextPvp = basePvp;
      const dailyCounters = {...cur.quests.dailyCounters};
      if (won) {
        nextPvp = advancePvPOnVictory(basePvp, section, encounter);
        econ = addCurrency(econ, 'pvpTokens', meta.rewardTokens, `pvp_${section}_${encounter}`);
        econ = addCurrency(econ, 'gold', meta.rewardGold, `pvp_${section}_${encounter}`);
        econ = addCurrency(econ, 'gems', meta.rewardGems, `pvp_${section}_${encounter}`);
        dailyCounters.pvp_wins = (dailyCounters.pvp_wins ?? 0) + 1;
      } else {
        nextPvp = {...basePvp, totalLosses: basePvp.totalLosses + 1, battlesSinceAd: basePvp.battlesSinceAd + 1};
      }

      if (canShowInterstitial(cur.ads, 'pvp', nextPvp.battlesSinceAd)) {
        nextPvp.battlesSinceAd = 0;
        window.setTimeout(() => {
          setInterstitialBanner('Arena interstitial slot ready (every 3 battles, 90s min cooldown)');
          window.setTimeout(() => setInterstitialBanner(null), 2400);
        }, 0);
      }

      return {...cur, economy: econ, pvp: nextPvp, quests: {...cur.quests, dailyCounters}};
    });

    setPvpSummary({
      section,
      encounter,
      won,
      tokens: won ? meta.rewardTokens : 0,
      gold: won ? meta.rewardGold : 0,
      gems: won ? meta.rewardGems : 0,
      turns: sim.turn,
    });
  }, [pushToast, updateSave]);

  // Prestige
  const executePrestige = useCallback(() => {
    const res = performPrestige(saveRef.current);
    if (!res.ok) {
      pushToast('Complete all 20 PvP sections first.', 'danger');
      return false;
    }
    updateSave(() => res.save);
    pushToast(`Prestige ${res.save.prestige.level} unlocked! (+10% Atk & Gold)`, 'gold');
    return true;
  }, [pushToast, updateSave]);

  // Clan
  const joinClan = useCallback((clanId: string) => {
    updateSave((prev) => {
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      return {...prev, clan: joinSimulatedClan(clanId, prev.profile.username, power)};
    });
    pushToast('Joined clan!', 'heal');
  }, [pushToast, updateSave]);

  const createClan = useCallback((name: string, description: string) => {
    updateSave((prev) => {
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      return {...prev, clan: createCustomClan(name, description, prev.profile.username, power)};
    });
    pushToast('Clan created!', 'gold');
  }, [pushToast, updateSave]);

  const leaveClan = useCallback(() => {
    updateSave((prev) => ({...prev, clan: {...prev.clan, inClan: false, id: null}}));
  }, [updateSave]);

  const donateClan = useCallback(() => {
    updateSave((prev) => {
      if (!prev.clan.inClan) return prev;
      const sp = spendCurrency(prev.economy, 'gold', 250, 'clan_donate');
      if (!sp.ok) return prev;
      const nextClan = addClanXp({...prev.clan, donationsToday: prev.clan.donationsToday + 1}, 65);
      return {
        ...prev,
        economy: addCurrency(sp.economy, 'pvpTokens', 10, 'clan_donate_reward'),
        clan: nextClan,
      };
    });
    pushToast('Donated to clan (+10 PvP Tokens)', 'gold');
  }, [pushToast, updateSave]);

  const attackClanBoss = useCallback(() => {
    updateSave((prev) => {
      if (!prev.clan.inClan || prev.clan.bossAttemptsToday >= 3) return prev;
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      const dmg = Math.max(350, Math.round(power * 2.2));
      let bossHp = Math.max(0, prev.clan.bossHp - dmg);
      let bossLevel = prev.clan.bossLevel;
      let bossMaxHp = prev.clan.bossMaxHp;
      let econ = addCurrency(prev.economy, 'gold', 300 + bossLevel * 90, 'clan_boss_dmg');
      econ = addCurrency(econ, 'pvpTokens', 12, 'clan_boss_tokens');
      if (bossHp === 0) {
        bossLevel += 1;
        bossMaxHp = Math.round(4500 * bossLevel * 1.15);
        bossHp = bossMaxHp;
        econ = addCurrency(econ, 'gems', 45, 'clan_boss_kill');
        pushToast(`Clan Boss defeated! (+45 Gems)`, 'gold');
      } else {
        pushToast(`Dealt ${dmg} damage to Clan Boss`, 'info');
      }
      return {
        ...prev,
        economy: econ,
        clan: addClanXp({...prev.clan, bossHp, bossMaxHp, bossLevel, bossAttemptsToday: prev.clan.bossAttemptsToday + 1}, 90),
      };
    });
  }, [pushToast, updateSave]);

  const warStrikeClan = useCallback(() => {
    updateSave((prev) => {
      if (!prev.clan.inClan) return prev;
      const power = prev.party.reduce((sum, id) => sum + getHeroPower(prev.heroes[id], prev), 0);
      const gain = Math.max(25, Math.round(power / 30));
      let warScore = prev.clan.warScore + gain;
      let enemyWarScore = prev.clan.enemyWarScore + Math.round(gain * 0.45);
      let warWins = prev.clan.warWins;
      let econ = addCurrency(prev.economy, 'pvpTokens', 8, 'clan_war');
      if (warScore >= enemyWarScore + 120) {
        warWins += 1;
        warScore = 0;
        enemyWarScore = 150 + warWins * 30;
        econ = addCurrency(econ, 'gems', 50, 'clan_war_win');
        pushToast('Clan War round won! (+50 Gems)', 'gold');
      }
      return {...prev, economy: econ, clan: {...prev.clan, warScore, enemyWarScore, warWins}};
    });
  }, [pushToast, updateSave]);

  const buyClanShopItem = useCallback((itemId: string) => {
    const def = CLAN_SHOP_ITEMS.find((i) => i.id === itemId);
    if (!def) return;
    updateSave((prev) => {
      const bought = prev.clan.shopPurchases[itemId] ?? 0;
      if (bought >= def.dailyLimit) return prev;
      let econ = prev.economy;
      if (def.costGold > 0) {
        const sp = spendCurrency(econ, 'gold', def.costGold, `shop_${itemId}`);
        if (!sp.ok) return prev;
        econ = sp.economy;
      }
      if (def.costPvpTokens > 0) {
        const sp = spendCurrency(econ, 'pvpTokens', def.costPvpTokens, `shop_${itemId}`);
        if (!sp.ok) return prev;
        econ = sp.economy;
      }
      if (def.reward.gems) econ = addCurrency(econ, 'gems', def.reward.gems, `shop_${itemId}`);
      if (def.reward.runeStones) econ = addCurrency(econ, 'runeStones', def.reward.runeStones, `shop_${itemId}`);
      if (def.reward.heroShards) econ = addCurrency(econ, 'heroShards', def.reward.heroShards, `shop_${itemId}`);
      return {
        ...prev,
        economy: econ,
        heroBoxes: prev.heroBoxes + (def.reward.heroBoxes ?? 0),
        clan: {
          ...prev.clan,
          shopPurchases: {...prev.clan.shopPurchases, [itemId]: bought + 1},
        },
      };
    });
    pushToast('Purchased from Clan Shop!', 'gold');
  }, [pushToast, updateSave]);

  // Quests
  const claimQuest = useCallback((questId: string) => {
    const q = QUEST_DEFINITIONS.find((x) => x.id === questId);
    if (!q) return;
    updateSave((prev) => {
      if (prev.quests.claimedIds.includes(questId)) return prev;
      if (getQuestProgress(q, prev) < q.target) return prev;
      let econ = prev.economy;
      if (q.rewards.gold) econ = addCurrency(econ, 'gold', q.rewards.gold, `q_${questId}`);
      if (q.rewards.gems) econ = addCurrency(econ, 'gems', q.rewards.gems, `q_${questId}`);
      if (q.rewards.runeStones) econ = addCurrency(econ, 'runeStones', q.rewards.runeStones, `q_${questId}`);
      if (q.rewards.shards) econ = addCurrency(econ, 'heroShards', q.rewards.shards, `q_${questId}`);
      if (q.rewards.pvpTokens) econ = addCurrency(econ, 'pvpTokens', q.rewards.pvpTokens, `q_${questId}`);
      return {
        ...prev,
        economy: econ,
        heroBoxes: prev.heroBoxes + (q.rewards.heroBoxes ?? 0),
        quests: {...prev.quests, claimedIds: [...prev.quests.claimedIds, questId]},
      };
    });
    pushToast('Quest reward claimed!', 'gold');
  }, [pushToast, updateSave]);

  // Profile / Tutorial / Save
  const setUsername = useCallback((username: string) => {
    updateSave((prev) => ({...prev, profile: {...prev.profile, username: username.trim().slice(0, 20) || 'Adventurer'}}));
  }, [updateSave]);

  const setTutorialStep = useCallback((step: number, completed = false) => {
    updateSave((prev) => ({...prev, profile: {...prev.profile, tutorialStep: step, tutorialCompleted: completed}}));
  }, [updateSave]);

  const importSaveJson = useCallback((json: string) => {
    const res = importSaveFromJson(json);
    if (!res.ok || !res.save) {
      pushToast(res.error ?? 'Import failed.', 'danger');
      return false;
    }
    updateSave(() => res.save!);
    void saveGameLocal(res.save);
    const next = createCombatState(res.save, 'dungeon');
    combatRef.current = next;
    setCombat(next);
    pushToast('Save imported successfully!', 'heal');
    return true;
  }, [pushToast, updateSave]);

  const replaceSave = useCallback((next: GameSaveData) => {
    updateSave(() => next);
    void saveGameLocal(next);
    const c = createCombatState(next, 'dungeon');
    combatRef.current = c;
    setCombat(c);
  }, [updateSave]);

  const wipeSave = useCallback(async () => {
    await clearGameLocal();
    const fresh = createDefaultSave();
    updateSave(() => fresh);
    const c = createCombatState(fresh, 'dungeon');
    combatRef.current = c;
    setCombat(c);
    pushToast('Local save cleared.', 'info');
  }, [pushToast, updateSave]);

  // Dev-only debug helpers
  const debugAddCurrency = useCallback((key: CurrencyKey, amount: number) => {
    updateSave((prev) => ({...prev, economy: addCurrency(prev.economy, key, amount, 'debug')}));
  }, [updateSave]);

  const debugUnlockAllHeroes = useCallback(() => {
    updateSave((prev) => {
      const heroes = {...prev.heroes};
      for (const id of HERO_IDS) heroes[id] = {...heroes[id], unlocked: true};
      return {...prev, heroes};
    });
    pushToast('Debug: All 8 heroes unlocked.', 'info');
  }, [pushToast, updateSave]);

  const debugSetFloor = useCallback((floor: number) => {
    const f = Math.max(1, Math.floor(floor));
    updateSave((prev) => ({
      ...prev,
      dungeon: {...prev.dungeon, currentFloor: f, highestFloor: Math.max(prev.dungeon.highestFloor, f)},
    }));
    const c = createCombatState({...saveRef.current, dungeon: {...saveRef.current.dungeon, currentFloor: f}}, 'dungeon', {floor: f});
    combatRef.current = c;
    setCombat(c);
  }, [updateSave]);

  const debugSimulateOffline = useCallback((minutes: number) => {
    const pending = calculateOfflineRewards(saveRef.current, Date.now(), minutes * 60);
    if (pending) {
      updateSave((prev) => ({...prev, offline: {...prev.offline, pending}}));
    }
  }, [updateSave]);

  const debugGenerateGear = useCallback((rarity: Rarity) => {
    const item = generateEquipment(new SeededRng(Date.now()), saveRef.current.dungeon.currentFloor, rarity);
    updateSave((prev) => ({
      ...prev,
      inventory: enqueuePendingLoot(prev.inventory, [item], 'debug').inventory,
    }));
    pushToast(`Debug: Generated ${item.name}`, 'gold');
  }, [pushToast, updateSave]);

  const debugSetHeroLevel = useCallback((heroId: HeroId, level: number) => {
    const lvl = Math.max(1, Math.min(BALANCE.maxHeroLevel, level));
    updateSave((prev) => ({
      ...prev,
      heroes: {
        ...prev.heroes,
        [heroId]: {...prev.heroes[heroId], level: lvl, xp: heroXpRequired(lvl)},
      },
    }));
  }, [updateSave]);

  const debugSimulateDefeat = useCallback(() => {
    updateSave((prev) => {
      const res = applyFloorDefeat(prev.dungeon);
      pushToast(`Debug defeat: retreated to Floor ${res.retreatedTo}`, 'danger');
      return {...prev, dungeon: res.progress};
    });
    const next = createCombatState(saveRef.current, 'dungeon');
    combatRef.current = next;
    setCombat(next);
  }, [pushToast, updateSave]);

  const debugResetPvPCooldown = useCallback(() => {
    const now = Date.now();
    updateSave((prev) => ({
      ...prev,
      pvp: resetPvPChestCycle(prev.pvp, now),
    }));
    pushToast(
      saveRef.current.settings.language === 'tr'
        ? 'Debug: PvP sandık döngüsü ve bekleme süresi sıfırlandı.'
        : 'Debug: PvP chest cycle and cooldown reset.',
      'info',
    );
  }, [pushToast, updateSave]);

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
    startPvPAdventure,
    onPvPChestCardsReady,
    flipPvPRewardCard,
    autoOpenPvPRewards,
    togglePvPAutoOpen,
    abandonPvPAdventure,
    finishPvPAdventure,
    pvpChestModal,
    openPvPMilestoneChest,
    onPvPChestModalCardsReady,
    flipPvPChestModalCard,
    autoOpenPvPChestModal,
    finishPvPChestModal,
    watchPvPCooldownAd,
    boxResult,
    setBoxResult,
    pushToast,
    triggerRewardedAd,
    confirmRewardedAd,
    cancelRewardedAd,
    setSetting,
    setLanguage,
    setTheme,
    setCameraMode,
    setQuality,
    togglePartyMember,
    levelUpHero,
    unlockHeroWithShards,
    upgradeHeroStar,
    buyHeroBox,
    openHeroBox,
    upgradeSkillNode,
    autoAllocateSkillTree,
    resetSkillTree,
    selectOrUnlockPet,
    upgradePet,
    equipItem,
    unequipItem,
    autoEquipHero,
    upgradeGearItem,
    sellItem,
    equipPendingLoot,
    sellPendingLoot,
    vaultPendingLoot,
    setLootDeckVisible,
    toggleItemLock,
    toggleItemProtected,
    bulkSellByMaxRarity,
    furnaceItem,
    combineItems,
    combineThreeItems,
    craftCubeEquipment,
    craftRune,
    upgradeAccountRuneNode,
    resetAccountRuneTree,
    selectFarmFloor,
    clearFarmStats,
    socketRune,
    removeRune,
    toggleAutoSellRarity,
    setAutoSellEnabled,
    setAutoSellRuleToggle,
    upgradeInventoryCap,
    claimOverflowItems,
    claimOfflineRewards,
    upgradeOfflineCap,
    claimMilestoneReward,
    adButterflyReady: butterflyCooldownSec <= 0,
    butterflyCooldownSec,
    claimButterflyOffer,
    challengePvP,
    executePrestige,
    joinClan,
    createClan,
    leaveClan,
    donateClan,
    attackClanBoss,
    warStrikeClan,
    buyClanShopItem,
    claimQuest,
    setUsername,
    setTutorialStep,
    importSaveJson,
    replaceSave,
    wipeSave,
    debugAddCurrency,
    debugUnlockAllHeroes,
    debugSetFloor,
    debugSimulateOffline,
    debugGenerateGear,
    debugSetHeroLevel,
    debugSimulateDefeat,
    debugResetPvPCooldown,
    helpers: {heroGoldRequired, heroXpRequired, starUpgradeCost},
  };
}
