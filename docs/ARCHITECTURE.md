# Architecture — Noobs-Ways

The codebase cleanly decouples simulation, rendering, persistence, networking, and UI:

- `src/core/`: Types, deterministic `SeededRng`, safe math/formatting/checksum utilities.
- `src/config/`: Centralized balancing (`balance.ts`), heroes, enemies, equipment, pets, quests, clans, PvP definitions.
- `src/combat/` & `src/dungeon/`: Pure headless simulation (`combatEngine.ts`, `dungeonGenerator.ts`, `dungeonSystem.ts`). Runs independently of Three.js.
- `src/economy/`, `src/heroes/`, `src/equipment/`, `src/inventory/`, `src/progression/`: Pure business-logic modules.
- `src/rendering/`: Three.js procedural `CanvasTexture` pack, composite low-poly hero/enemy/boss/pet rigs, `DungeonSceneController` with `RoomEnvironment`, software-WebGL guard, `InstancedMesh`, damped camera interpolation, and projected screen coordinates.
- `src/storage/` & `src/cloud/`: IndexedDB with backup recovery and localStorage fallback, plus Firebase Auth (`signInWithPopup`) and Cloud Firestore atomic batch sync with conflict detection (`firebase-blueprint.json`, `firestore.rules`).
- `src/ads/` & `src/audio/`: Honest provider abstractions (mock rewarded ad consent modal, banner placement allowlist, deferred audio hooks).
- `src/localization/` & `src/themes/`: Complete EN/TR dictionaries and Royal Purple / Weathered Quartz dual themes.
- `src/ui/`: Portrait-first responsive React shell, 5-tab navigation, modals, tutorial overlay, and dev-only `DebugPanel`.
- `server.ts`: Express host exposing `/api/strategy` (Gemini 4 Carbon `thinking_level: 'high'` with local fallback).
