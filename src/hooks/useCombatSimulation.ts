import {useEffect} from 'react';
import {canShowInterstitial} from '../ads/adService';
import {profileXpRequired} from '../config/balance';
import {createCombatState, resolveCombatRewards, stepCombatTurn} from '../combat/combatEngine';
import type {CombatState, GameSaveData, PvPAdventureState} from '../core/types';
import {applyFloorDefeat, applyFloorVictory} from '../dungeon/dungeonSystem';
import {addCurrency} from '../economy/economy';
import {enqueuePendingLoot, grantLevel5CapacityIfEligible} from '../inventory/inventorySystem';
import {recordFloorClear} from '../progression/farmPlanner';
import {recordOnlineEnemyKills} from '../progression/petSystem';
import {
  PVP_BOSS_INTRO_MS,
  PVP_PORTAL_WALK_MS,
  PVP_WARP_TRANSITION_MS,
  createPvPStageCombat,
  getPvPStageDef,
} from '../progression/pvpAdventure';
import {claimPvPAdventureRewardsOnce, generatePvPChestRewards} from '../progression/pvpRewardService';
import {regeneratePvPAttempts, syncPvPChestCooldown} from '../progression/pvpSystem';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type StateSetter<T> = (value: T | ((prev: T) => T)) => void;

export function useCombatSimulation({
  loaded,
  saveRef,
  combatRef,
  pvpAdventureRef,
  floorElapsedMsRef,
  repeatFarmFloorRef,
  lootDeckVisibleRef,
  butterflyCooldownUntilRef,
  setCombat,
  setPvpAdventure,
  setButterflyCooldownSec,
  setInterstitialBanner,
  updateSave,
  pushToast,
}: {
  loaded: boolean;
  saveRef: {current: GameSaveData};
  combatRef: {current: CombatState};
  pvpAdventureRef: {current: PvPAdventureState | null};
  floorElapsedMsRef: {current: number};
  repeatFarmFloorRef: {current: boolean};
  lootDeckVisibleRef: {current: boolean};
  butterflyCooldownUntilRef: {current: number};
  setCombat: StateSetter<CombatState>;
  setPvpAdventure: StateSetter<PvPAdventureState | null>;
  setButterflyCooldownSec: StateSetter<number>;
  setInterstitialBanner: (banner: string | null) => void;
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: 'info' | 'gold' | 'danger' | 'heal') => void;
}) {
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

              const victoryProgress = applyFloorVictory(prev.dungeon);
              const nextDungeon = repeatFarmFloorRef.current
                ? {...victoryProgress, currentFloor: c.floor}
                : victoryProgress;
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


}
