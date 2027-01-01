# Open Voxel World Dungeon Redesign

Replaces the enclosed box-like dungeon room with an endless, open-sky Minecraft-style voxel world where the party marches forward, steers naturally around procedural landmarks, fights wave-based enemies in the open, and experiences dramatic sky-impact biome transformations. The existing classic dungeon scene is safely backed up and remains instantly selectable in Settings so you can compare both or revert at any time.

## User Review & Critical Decisions

> [!IMPORTANT]
> All four key design directions from your answers are locked in below. Approving this plan will first take a complete backup of the classic dungeon before introducing the open voxel world and Settings toggle.

- **Visual Style (Confirmed)**: Crisp instanced voxel block terrain inspired by the live updating screen, keeping your existing composite hero and enemy 3D models.
- **Biome Transitions (Confirmed)**: Dramatic **impact-driven infection waves** — each biome transition triggers a signature sky event (flaming meteors for Nether/Lava, cryo comets for Glacial Ice, spore pods for Emerald Forest, solar strikes for Desert, arcane crystal bolts for Amethyst) whose impact craters spread the new biome block-by-block outward.
- **Camera Angle (Confirmed)**: Elevated **rear-follow RPG chase camera** positioned behind and above the marching squad, looking forward along the horizon toward upcoming obstacles, waterfalls, sky impacts, and enemy waves.
- **Backup & Instant Switch (Confirmed)**: Full standalone backup of the classic dungeon plus an instant **World Style (Voxel / Classic)** toggle in Settings so you can switch back and forth live without losing any save progress. Once you tell me which version to keep, we can either restore the backup or delete it cleanly.

> [!NOTE]
> Because this mode change preserves the exact same combat simulation, damage numbers, health bars, boss HUD, rewarded ad butterfly, loot cards, farm planner, and speed controls, **zero gameplay progression or save data is risked** when switching between Classic and Voxel worlds.

---

## 1. Overview & Core Concept

- **What It Does**: Transforms the main dungeon viewport into a living, forward-scrolling open voxel landscape. Heroes continuously advance from the center of the screen toward the horizon, curving around randomly generated mountains, stone walls, bubbling lava pools, and cascading waterfalls. Enemy waves spawn ahead along the terrain; the squad spreads out to fight, clears the wave, collects loot seamlessly, and resumes marching. Crossing biome bands triggers multi-impact celestial events that visually corrupt the ground into the next biome.
- **Target Experience**: Players who enjoy idle RPGs and want the dungeon to feel like an endless, cinematic journey across a living world rather than standing inside a static box.
- **Key Value**: Dramatic sense of adventure and forward motion, memorable biome-shift spectacles, rock-solid mobile 60 FPS via instanced chunk streaming, and effortless rollback safety.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Continuous Exploration & Pathfinding**: As soon as the dungeon opens in **Open Voxel** mode, the squad marches forward along a gentle terraced voxel valley. Ahead on the horizon, mountains, ruined stone walls, glowing lava basins, and multi-block cliffside waterfalls stream into view and smoothly curve out behind the camera. Heroes detect nearby blocked cells and steer around hazards naturally rather than clipping through walls or stepping into lava.
2. **Wave Encounters in the Open**: When an enemy wave spawns ahead, the squad locks into combat formation on open ground around nearby terrain features. Melee units advance toward the frontline while ranged/healer heroes hold spacing. All existing attack animations, VFX, floating damage numbers, boss bars, and loot drops work identically. After victory, the wave clears with a brief flourish and the heroes smoothly continue their forward march—no teleport portal breaks the flow.
3. **Biome Infection Spectacle**: When entering a new biome (automatically every floor band, plus an optional quick **"Test Biome Shift"** preview trigger inside the same Settings section if you want to watch the meteor/ice/spore transitions on demand), the sky atmosphere deepens and **3 to 5 staggered sky projectiles** streak diagonally into the terrain ahead and around the squad:
   - **Volcanic Nether / Crimson Lava**: Blazing flaming **meteors** crash with glowing ember trails, impact shockwave rings, subtle camera shake, and molten obsidian/netherrack corruption spreading outward from each crater.
   - **Glacial Tundra**: Sharp **cryo comets** slam down, shattering into frost crystals and freezing terrain outward into snowdrifts, blue ice, and frozen spires.
   - **Emerald Meadow / Forest**: Luminous **world-tree spore pods** drift and burst across the valley, blooming grass, moss, wildflowers, and voxel trees outward.
   - **Sunlit Desert / Dunes**: Radiant **solar sandstone strikes** ignite warm dust rings, turning ground blocks into sunlit dunes, terracotta ledges, and carved pillars.
   - **Amethyst Rift / Canyon**: Violet **arcane rift bolts** pierce the ground, spreading glowing amethyst veins and crystal outcrops outward.
4. **Instant World Mode Switching**: Inside **Settings → Display & Gameplay**, a clean segmented toggle switches immediately between **Open Voxel** (default) and **Classic Dungeon**. Switching disposes the previous WebGL context cleanly and mounts the selected renderer in place—no page refresh and no lost combat state.

### Visual Identity & Theme

- **Aesthetic Direction**: Stylized tactile voxel frontier (clean pixel-grained block edges with crisp bevels) paired with your sculpted low-poly heroes, enemies, and glowing fantasy combat VFX.
- **Atmosphere & Color Palette**:
  - Follows the active UI theme and current biome sky/fog hues so distant chunks dissolve naturally into horizon mist (never an abrupt cliff drop into an empty void).
  - Warm directional sunlight paired with cool sky/ground hemisphere fill and studio environment reflections (`RoomEnvironment`) so metallic armor, weapons, lava, ice, and amethyst crystals read sharply.
  - Lava pools emit warm molten amber-crimson glow (`#ff6b2b` / `#ffaa33`); waterfalls cascade animated bright cyan-white translucent columns (`#6fd8ff` / `#e8faff`) with rising mist particles.
- **HUD & Viewport Hygiene**:
  - Central 3D battlefield stays completely unobstructed.
  - Rear-follow RPG camera sits elevated behind the party looking forward, preserving all existing top/bottom HUD chrome, camera zoom slider, health bars, boss bar, and floating damage text—with zero new side cards, zero `backdrop-blur` over WebGL, and clean static typography.

### Interactive Feedback & Motion

- **Smooth Ground & Steering Motion**: Heroes bob subtly with forward stride, bank smoothly when curving around lava/mountains/walls, and face strictly forward along their velocity vector (never backwards).
- **Animated Landmarks**: Lava surfaces pulse and emit slow rising embers; waterfall strips scroll continuously downward with splashing mist puffs at the basin.
- **Impact Micro-Shake & Shockwaves**: Sky-strike impacts deliver a short damped camera tremor, expanding glowing ground ring, burst particles, and a rippling **block-pop wave** as each voxel flips color and material vertically along the advancing infection frontier.
- **Reduced Motion & Software WebGL Safety**: Respects graphics quality settings, skips multi-pass post-processing on software WebGL, and caps frame delta cleanly during tab switches or high game speeds (`1x–999x`).

---

## 3. Key Product Decisions & Trade-Offs

- **Endless Recycled Voxel Treadmill vs. Fixed Box**
  - *Chosen Approach*: Keep a single pooled `InstancedMesh` grid of terrain columns and props covering a wide corridor ahead and around the camera. As the party advances past each row threshold, the trailing strip behind the camera leaps forward to become new terrain ahead with freshly seeded height, obstacles, waterfalls, and lava pools.
  - *Why*: True infinite journey feeling with **constant memory and very low draw calls** (ideal for Android WebGL at 60 FPS), completely avoiding runtime mesh allocations.
  - *Alternatives Considered*: Spawning/destroying new chunk meshes every few seconds was rejected due to garbage collection spikes and shader stutter on mobile.

- **Local Steering Corridor Around Obstacles vs. Full Grid A\***
  - *Chosen Approach*: Deterministic obstacle footprints (mountain peaks, walls, lava pools, river/waterfall basins) guarantee at least one navigable scenic channel through every row, combined with smooth tangential obstacle avoidance so heroes curve naturally around hazards and regroup cleanly behind/around them.
  - *Why*: Smooth, natural group movement without heroes getting stuck, jittering, or stalling in front of walls—and works cleanly at any party size (1–3 heroes + pet).

- **Sky-Impact Infection Driven by Floor Band (Plus Preview Button)**
  - *Chosen Approach*: Assign each floor band (every 10 floors, cycling across all 5 biomes) a biome theme. Entering a new band triggers the dramatic multi-impact infection event from the sky. To let you immediately inspect every biome transition without grinding 10 floors, Settings will also offer a lightweight one-tap transition preview inside the Display group when Open Voxel mode is active.
  - *Why*: Rewards dungeon progression visually while keeping testing effortless during review.

- **Dual-Mode Architecture + Safe Physical Backup**
  - *Chosen Approach*: Archive the untouched classic dungeon implementation into a dedicated backup snapshot first, keep the classic controller intact, and introduce a separate Open Voxel controller conforming to the exact same scene interface. The viewport simply mounts whichever mode is active in player settings.
  - *Why*: Guarantees instantaneous rollback ("eski haline dön") and effortless side-by-side comparison before you decide which version stays permanently.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────┐
│                        Settings & Save                         │
│   dungeonWorldMode: 'voxel' | 'classic'  (default: 'voxel')    │
└───────────────────────────────┬────────────────────────────────┘
                                │
┌───────────────────────────────▼────────────────────────────────┐
│                      Dungeon Viewport                          │
│  Mounts ONE controller matching the active world mode          │
│  (Zero changes to HUD, BossBar, LootCards, Ads, CombatSim)     │
└──────────────┬─────────────────────────────────┬───────────────┘
               │                                 │
   ┌───────────▼───────────┐         ┌───────────▼───────────┐
   │ Classic Dungeon Scene │         │  Open Voxel Dungeon   │
   │ (Preserved + Backed Up│         │    World Controller   │
   │  for instant restore) │         └───────────┬───────────┘
   └───────────────────────┘                     │
                     ┌───────────────────────────┼───────────────────────────┐
                     ▼                           ▼                           ▼
         ┌───────────────────────┐   ┌───────────────────────┐   ┌───────────────────────┐
         │ Voxel Terrain Streamer│   │  Obstacle & Steering  │   │  Biome Cataclysm VFX  │
         │ Recycled InstancedMesh│   │  Mountains, Walls,    │   │  Meteors, Cryo Comets,│
         │ strips + animated     │   │  Lava Pools, Water-   │   │  Spore Pods, Solar &  │
         │ lava/waterfall voxels │   │  falls + pathing AI   │   │  Amethyst crater waves│
         └───────────────────────┘   └───────────────────────┘   └───────────────────────┘
```

### Data Model & State

- **Player Setting**: Adds an optional `dungeonWorldMode` preference (`'voxel' | 'classic'`, defaulting to `'voxel'`) persisted seamlessly alongside existing graphics and camera settings.
- **Pure Biome & World Logic Module**: Pure, unit-testable math helpers defining:
  - All 5 biome palettes and their matching sky-impact event signatures (meteor, cryo comet, spore pod, solar strike, amethyst bolt).
  - Floor-to-biome mapping (so every floor band transitions predictably).
  - Multi-origin radial infection sampling (checking distance to *multiple active impact craters* so the new biome spreads from every meteor/comet strike site simultaneously).
  - Deterministic obstacle placement (guaranteed open navigable corridor per row) and smooth tangential steering vector calculation.
- **Backup Snapshot**: Exact pre-change copy of the classic dungeon scene & viewport configuration saved in a standalone rollback backup directory, documented clearly so it can either be restored or deleted on your word.

### Interactive Component & State Mapping

- **Settings → Display & Gameplay**:
  - **World Style segmented button (`Open Voxel` / `Classic`)**: Updates `dungeonWorldMode` immediately in settings, cleanly disposes the active WebGL scene, and mounts the chosen scene without reloading the app or interrupting combat.
  - **Trigger Biome Shift test button (visible when Open Voxel is active)**: Fires a live preview impact transition (cycling to the next biome—Lava Meteor, Ice Comet, Forest Spore, Desert Solar, Amethyst Bolt) inside the live dungeon so you can evaluate all 5 effects immediately.
- **Camera Controls**: Existing camera mode & zoom buttons remain wired in Open Voxel mode, anchored around the elevated rear-follow RPG chase camera by default (`isometric` pulls further back for sweeping views, `first_person` hugs low behind the lead hero, `third_person` / `auto` frames the classic over-the-shoulder RPG chase).
- **Combat & Wave Lifecycle**:
  - `exploring`: Party marches forward along `-Z`; terrain treadmill scrolls, obstacles curve past, next enemy wave approaches.
  - `fighting`: Forward march pauses smoothly at battle range; squad holds tactical formation around nearby clear ground, fighting with full skill animations, VFX, and floating numbers.
  - `victory`: Brief celebration beat, rewards/loot trigger identically, and squad accelerates back into its forward march toward the next wave (or crosses into a new biome triggering sky impacts).
  - `defeat`: Existing retreat logic applies; camera gently resets along the open valley for the retry floor.

### Key Safety & Verification Checks

- Verify steering math keeps heroes outside mountains, walls, lava pools, and waterfall basins across thousands of simulated rows (unit test).
- Verify multi-crater infection math transitions cleanly from 0% to 100% coverage across every biome type (unit test).
- Verify floor-to-biome mapping and Settings world-mode persistence (unit test).
- Verify full TypeScript check (`tsc --noEmit`), production bundle compilation, and all existing + new Vitest suites pass with zero regressions.
