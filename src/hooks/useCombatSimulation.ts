import {useEffect} from 'react';
import {canShowInterstitial} from '../ads/adService';
import {profileXpRequired} from '../config/balance';
import {createCombatState, resolveCombatRewards, stepCombatTurn} from '../combat/combatEngine';
import {
  MAX_FLOOR_CLEARS_PER_TICK,
  computeSimStepBudget,
  computeVirtualDt,
  getEffectiveGameSpeed,
} from '../core/speed';
import type {CombatState, GameSaveData, PvPAdventureState} from '../core/types';
import {applyFloorDefeat, applyFloorVictory} from '../dungeon/dungeonSystem';
import {addCurrency} from '../economy/economy';
import {
  enqueuePendingLoot,
  grantLevel5CapacityIfEligible,
  processDungeonLootItems,
} from '../inventory/inventorySystem';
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
  debugGodModeRef,
  debugSpeedOverrideRef,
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
  debugGodModeRef?: {current: boolean};
  debugSpeedOverrideRef?: {current: number | null};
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
      const baseSpeed = getEffectiveGameSpeed(s.settings);
      const speed =
        debugSpeedOverrideRef?.current && debugSpeedOverrideRef.current > 1
          ? debugSpeedOverrideRef.current
          : baseSpeed;
      const godMode = Boolean(debugGodModeRef?.current);
      const maxSteps = computeSimStepBudget(speed);
      const dtBudget = computeVirtualDt(rawDt, speed);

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

        let remainingDt = dtBudget;
        let steps = 0;
        while (steps < maxSteps) {
          steps += 1;
          if (nextAdv.phase === 'teleport_in' || nextAdv.phase === 'boss_intro') {
            const slice = speed > 1 ? remainingDt : rawDt;
            nextAdv.phaseTimer -= slice;
            if (nextAdv.phaseTimer <= 0) {
              remainingDt = speed > 1 ? Math.max(0, -nextAdv.phaseTimer) : 0;
              nextAdv.phase = 'fighting';
              nextAdv.phaseTimer = 0;
              if (remainingDt <= 0) break;
              continue;
            }
            break;
          } else if (nextAdv.phase === 'stage_portal') {
            nextAdv.phaseTimer -= remainingDt;
            if (nextAdv.phaseTimer <= 0) {
              remainingDt = Math.max(0, -nextAdv.phaseTimer);
              nextAdv.phase = 'stage_warp';
              nextAdv.phaseTimer = PVP_WARP_TRANSITION_MS;
              nextAdv.phaseDuration = PVP_WARP_TRANSITION_MS;
              if (remainingDt <= 0) break;
              continue;
            }
            break;
          } else if (nextAdv.phase === 'stage_warp') {
            const slice = speed > 1 ? remainingDt : rawDt;
            nextAdv.phaseTimer -= slice;
            if (nextAdv.phaseTimer <= 0) {
              remainingDt = speed > 1 ? Math.max(0, -nextAdv.phaseTimer) : 0;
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
              if (remainingDt <= 0) break;
              continue;
            }
            break;
          } else if (nextAdv.phase === 'fighting') {
            nextAdv.combat.phaseTimer -= remainingDt;
            if (nextAdv.combat.phaseTimer <= 0) {
              remainingDt = Math.max(0, -nextAdv.combat.phaseTimer);
              stepCombatTurn(nextAdv.combat);
              if (godMode) {
                for (const u of nextAdv.combat.units) {
                  if (u.isHero) {
                    u.alive = true;
                    u.stats.hp = Math.max(1, u.stats.maxHp);
                  }
                }
              }
              const cPhase = nextAdv.combat.phase as CombatState['phase'];
              if (cPhase === 'victory') {
                const stageKills = nextAdv.combat.units.filter((u) => !u.isHero).length;
                nextAdv.totalEnemiesDefeated += stageKills;
                if (nextAdv.stage < nextAdv.totalStages) {
                  nextAdv.phase = 'stage_portal';
                  nextAdv.phaseTimer = PVP_PORTAL_WALK_MS;
                  nextAdv.phaseDuration = PVP_PORTAL_WALK_MS;
                  if (remainingDt > 0 && speed > 1) continue;
                  break;
                }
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
                break;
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
                break;
              }
              if (remainingDt <= 0) break;
              continue;
            }
            break;
          } else {
            break;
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

      // Advance normal dungeon combat simulation in bounded micro-steps
      let c: CombatState = {
        ...combatRef.current,
        units: combatRef.current.units.map((u) => ({
          ...u,
          stats: {...u.stats},
          statuses: [...u.statuses],
          cooldowns: {...u.cooldowns},
        })),
      };

      type DungeonVictoryRecord = {
        floor: number;
        rewards: ReturnType<typeof resolveCombatRewards>;
        killedCount: number;
        measuredClearSec: number;
        bossKill: number;
        defeatedEnemyTypes: NonNullable<CombatState['units'][number]['enemyType']>[];
      };
      const pendingVictories: DungeonVictoryRecord[] = [];
      let workingFloor = s.dungeon.currentFloor;
      let defeatTriggered = false;
      let remainingDt = dtBudget;
      let steps = 0;

      while (steps < maxSteps) {
        steps += 1;
        c.phaseTimer -= remainingDt;
        if (c.phase === 'exploring' || c.phase === 'fighting') {
          if (steps === 1) floorElapsedMsRef.current += rawDt;
        }

        if (c.phase === 'exploring') {
          if (c.phaseTimer <= 0) {
            remainingDt = Math.max(0, -c.phaseTimer);
            c.phase = 'fighting';
            c.phaseTimer = 280;
            if (remainingDt > 0 && speed > 1) continue;
          }
          break;
        }

        if (c.phase === 'fighting') {
          if (c.phaseTimer <= 0) {
            remainingDt = Math.max(0, -c.phaseTimer);
            stepCombatTurn(c);
            if (godMode) {
              for (const u of c.units) {
                if (u.isHero) {
                  u.alive = true;
                  u.stats.hp = Math.max(1, u.stats.maxHp);
                }
              }
            }
            const nextPhase = c.phase as CombatState['phase'];
            if (nextPhase === 'victory') {
              const rewards = resolveCombatRewards(c, saveRef.current);
              const killedCount = c.units.filter((u) => !u.isHero).length;
              const measuredClearSec = Math.max(0.5, floorElapsedMsRef.current / 1000);
              floorElapsedMsRef.current = 0;
              const bossKill = c.bossEncounter ? 1 : 0;
              const defeatedEnemyTypes = c.units
                .filter((u) => !u.isHero && u.enemyType)
                .map((u) => u.enemyType!);
              rewards.autoSoldCount = 0;
              rewards.autoSoldGold = 0;
              rewards.overflowItems = [];
              c.lastRewards = rewards;
              pendingVictories.push({
                floor: c.floor,
                rewards,
                killedCount,
                measuredClearSec,
                bossKill,
                defeatedEnemyTypes,
              });
              if (!repeatFarmFloorRef.current) {
                workingFloor = c.floor + 1;
              }
              if (pendingVictories.length >= MAX_FLOOR_CLEARS_PER_TICK) break;
              if (remainingDt > 0 && speed > 1) continue;
              break;
            } else if (nextPhase === 'defeat') {
              floorElapsedMsRef.current = 0;
              defeatTriggered = true;
              break;
            }
            if (remainingDt > 0 && speed > 1) continue;
          }
          break;
        }

        if (c.phase === 'victory' || c.phase === 'defeat') {
          if (c.phaseTimer <= 0) {
            remainingDt = Math.max(0, -c.phaseTimer);
            floorElapsedMsRef.current = 0;
            const nextSaveView: GameSaveData = {
              ...saveRef.current,
              dungeon: {...saveRef.current.dungeon, currentFloor: workingFloor},
            };
            c = createCombatState(nextSaveView, 'dungeon');
            if (remainingDt > 0 && speed > 1 && pendingVictories.length < MAX_FLOOR_CLEARS_PER_TICK) {
              continue;
            }
          }
          break;
        }
        break;
      }

      if (pendingVictories.length > 0) {
        let totalBoxes = 0;
        let lastGold = 0;
        let lastFloor = pendingVictories[pendingVictories.length - 1].floor;
        for (const v of pendingVictories) {
          totalBoxes += v.rewards.heroBoxDropped;
          lastGold += v.rewards.gold;
        }
        updateSave((prev) => {
          let econ = prev.economy;
          const heroes = {...prev.heroes};
          const partyIds = prev.party.filter((hid) => heroes[hid]?.unlocked);
          let inv = prev.inventory;
          let pXp = prev.profile.xp;
          let pLvl = prev.profile.level;
          let heroBoxes = prev.heroBoxes;
          let pets = prev.pets;
          let onlineEnemyKills = prev.onlineEnemyKills;
          let farmStats = prev.farmStats;
          let dungeon = prev.dungeon;
          const dailyCounters = {...prev.quests.dailyCounters};
          let totalEnemies = prev.quests.stats.enemiesDefeated;
          let totalBosses = prev.quests.stats.bossesDefeated;
          let dungeonBattlesSinceAd = prev.ads.dungeonBattlesSinceAd;
          let lastInterstitialAt = prev.ads.lastInterstitialAt;
          const unlockedPetNotices: string[] = [];

          for (const v of pendingVictories) {
            econ = addCurrency(econ, 'gold', v.rewards.gold, `floor_${v.floor}_win`);
            if (v.rewards.gems > 0) econ = addCurrency(econ, 'gems', v.rewards.gems, `floor_${v.floor}_win`);
            if (v.rewards.runeStones > 0) econ = addCurrency(econ, 'runeStones', v.rewards.runeStones, `floor_${v.floor}_win`);
            if (v.rewards.shards > 0) econ = addCurrency(econ, 'heroShards', v.rewards.shards, `floor_${v.floor}_win`);

            const xpEach = Math.max(1, Math.round(v.rewards.xp / Math.max(1, partyIds.length)));
            for (const hid of partyIds) {
              heroes[hid] = {...heroes[hid], xp: heroes[hid].xp + xpEach};
            }

            pXp += Math.max(8, Math.round(v.rewards.xp * 0.4));
            while (pXp >= profileXpRequired(pLvl)) {
              pXp -= profileXpRequired(pLvl);
              pLvl += 1;
            }
            inv = grantLevel5CapacityIfEligible(inv, pLvl);
            if (v.rewards.items.length > 0) {
              if (prev.settings.showLootCards === false) {
                const bgRes = processDungeonLootItems(
                  {
                    ...prev,
                    economy: econ,
                    heroes,
                    inventory: inv,
                  },
                  v.rewards.items,
                );
                econ = bgRes.save.economy;
                for (const hid of Object.keys(bgRes.save.heroes) as Array<keyof typeof heroes>) {
                  heroes[hid] = bgRes.save.heroes[hid];
                }
                inv = bgRes.save.inventory;
              } else {
                inv = enqueuePendingLoot(inv, v.rewards.items, 'dungeon').inventory;
              }
            }

            const petKillRes = recordOnlineEnemyKills(
              onlineEnemyKills,
              pets,
              v.defeatedEnemyTypes,
              v.bossKill,
            );
            pets = petKillRes.nextPets;
            onlineEnemyKills = petKillRes.nextKills;
            if (petKillRes.newlyUnlockedPetIds.length > 0) {
              unlockedPetNotices.push(...petKillRes.newlyUnlockedPetIds);
            }

            dailyCounters.enemies_defeated = (dailyCounters.enemies_defeated ?? 0) + v.killedCount;
            totalEnemies += v.killedCount;
            totalBosses += v.bossKill;
            heroBoxes += v.rewards.heroBoxDropped;

            const victoryProgress = applyFloorVictory(dungeon);
            dungeon = repeatFarmFloorRef.current
              ? {...victoryProgress, currentFloor: v.floor}
              : victoryProgress;

            farmStats = recordFloorClear(farmStats, {
              floor: v.floor,
              clearSec: v.measuredClearSec,
              gold: v.rewards.gold,
              xp: v.rewards.xp,
              kills: v.killedCount,
            });
            dungeonBattlesSinceAd += 1;
          }

          if (unlockedPetNotices.length > 0) {
            const isTr = prev.settings.language === 'tr';
            pushToast(
              isTr
                ? `Yeni pet açıldı (kalıcı pasif aktif)!`
                : `New pet unlocked (permanent passive active)!`,
              'heal',
            );
          }

          // Optional interstitial check (only post-battle, >=90s interval, never in active fight)
          const nextAds = {...prev.ads, dungeonBattlesSinceAd};
          if (canShowInterstitial(nextAds, 'dungeon', prev.pvp.battlesSinceAd)) {
            nextAds.lastInterstitialAt = Date.now();
            nextAds.dungeonBattlesSinceAd = 0;
            lastInterstitialAt = nextAds.lastInterstitialAt;
            window.setTimeout(() => {
              setInterstitialBanner('Interstitial slot ready (90s cooldown respected — mock mode)');
              window.setTimeout(() => setInterstitialBanner(null), 2400);
            }, 0);
          } else {
            nextAds.lastInterstitialAt = lastInterstitialAt;
          }

          return {
            ...prev,
            economy: econ,
            heroes,
            heroBoxes,
            inventory: inv,
            pets,
            onlineEnemyKills,
            farmStats,
            profile: {...prev.profile, level: pLvl, xp: pXp},
            dungeon,
            quests: {
              ...prev.quests,
              dailyCounters,
              stats: {
                ...prev.quests.stats,
                enemiesDefeated: totalEnemies,
                bossesDefeated: totalBosses,
              },
            },
            ads: nextAds,
          };
        });

        if (totalBoxes > 0) {
          pushToast(
            saveRef.current.settings.language === 'tr'
              ? `Kat ${lastFloor} temizlendi: +${lastGold}a, +${totalBoxes} Sandık`
              : `Floor ${lastFloor} cleared: +${lastGold}g, +${totalBoxes} Box`,
            'gold',
          );
        }
      }

      if (defeatTriggered) {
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

      combatRef.current = c;
      setCombat(c);
    }, 100);

    return () => window.clearInterval(id);
  }, [loaded, pushToast, updateSave]);


}
