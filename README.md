# Noobs-Ways

A mobile-first stylized low-poly **3D idle RPG** built with TypeScript, Three.js, React, Vite, Tailwind CSS, IndexedDB, Firebase Auth & Cloud Firestore sync, Capacitor, and PWA support. The Android APK and Google Play release are the current platform priority; browser and Windows builds come later.

## Highlights

- **Fully Automated 3D Dungeon**: Party explores, fights, casts skills, heals, collects loot, and climbs endless floors with zero manual combat controls.
- **Dynamic Spectator Camera**: Auto mode transitions from first-person-style (1 hero) toward third-person/isometric as the party grows, with manual override, zoom, and reset.
- **8 Unique Heroes**: Demirkan (Warrior) & Alin (Healer) unlocked at start; Kael (Archer), Lina (Mage), Boran (Tank), Veyra (Assassin), Aurel (Paladin), and Morvane (Necromancer) unlocked via shards or Hero Boxes.
- **Depth Systems**: Max Lv.1000 heroes, star ranks, unique 9-node skill trees (auto-allocate & reset), 7 equipment slots, 8 rarities (including Relic effects), guaranteed upgrades, furnace, combine (3→1), runes, auto-equip, auto-sell filters, overflow protection, collectible pets.
- **Endgame Modes**: 20-section / 60-encounter asynchronous bot PvP (5 attempts, 3h attempt regeneration, and a separate 3h cooldown after the fifth cycle chest is opened), Prestige (+10% permanent additive attack & gold, resets PvP only), simulated offline-capable Clans (boss, war, donations, shop), Main/Daily/Achievement/Event quests.
- **Dual Themes & Bilingual UI**: Royal Purple & Gold / Weathered Quartz & Dark Gold, full English & Turkish localization.
- **Offline-First & PWA**: Persistent IndexedDB with backups and localStorage fallback, offline rewards (1h base → 3h/5h/8h cap, never advances floor), installable PWA manifest & service worker.
- **Cloud Sync (Firebase)**: Integrated with Firebase Auth (Google Sign-In popup) and Cloud Firestore (`firebase-applet-config.json`, `firestore.rules`, `firebase-blueprint.json`). Local IndexedDB guest play continues to work seamlessly offline.
- **Optional Strategy Advisor**: Express endpoint `/api/strategy` uses Gemini 4 Carbon (`thinking_level: 'high'`) when `GEMINI_API_KEY` is provided, falling back to concise local build advice otherwise.

## Commands

```bash
npm install
npm run dev          # Express + Vite at http://localhost:3000
npm run dev:vite     # Vite frontend at http://localhost:3000
npm test             # Run Vitest suite
npm run lint         # TypeScript type check
npm run build        # Production build + PWA service worker
npm run android:sync # Build web assets and sync the Capacitor Android project
npm run android:open # Open the Android project in Android Studio
```

## Firebase Setup

1. Firebase configuration is loaded from `firebase-applet-config.json` (project `gen-lang-client-0890983249`, region `europe-west2`).
2. Security rules live in `firestore.rules` (linted with `@firebase/eslint-plugin-security-rules`) and data contracts live in `firebase-blueprint.json`.
3. Cloud saves are stored under `/users/{uid}`, PII under `/users/{uid}/private/profile`, and save snapshots under `/users/{uid}/saves/main`.

See `docs/` for architecture, balancing, repository research, testing, deployment, and implementation status.

## Android Ads

The Android project already includes `@capacitor-community/admob` and an AdMob application ID in `android/app/src/main/AndroidManifest.xml`. In Vite development, unset ad unit IDs fall back to Google's demo app-open, adaptive banner, and rewarded-interstitial units. In production builds, unset unit IDs keep those formats disabled.

To serve production ads, set these public Vite values before `npm run android:sync`:

- `VITE_ADMOB_APP_OPEN_ID`
- `VITE_ADMOB_BANNER_ID`
- `VITE_ADMOB_REWARDED_INTERSTITIAL_PVP_COOLDOWN`
- `VITE_ADMOB_TESTING=false`

The rewarded-interstitial unit is used only for the PvP chest cooldown reduction. Other rewarded placements stay unavailable until dedicated units are configured. The native adapter requests UMP consent information, shows a consent form when one is available and required, and exposes AdMob's privacy options form from Android settings. Configure the corresponding consent messages in AdMob before release.

## Work Plan

### Completed in this pass

- Corrected the synthesis description from 35% to 15%; the underlying 0.15 chance was already correct.
- Split `useGameEngine.ts` from 2,318 lines into smaller action and simulation hooks; the main hook is now 378 lines.
- Added an opt-in Farm Planner toggle to repeat the current floor. It starts off each app session, and normal defeat retreats still apply.
- Fixed the loot card swipe animation by removing the entrance animation's persistent transform override.
- Connected Android AdMob through the installed Capacitor plugin with development test units, UMP consent, and an in-app privacy options entry point.
- Kept the PvP chest cycle at five opens followed by its existing three-hour cooldown.
- Confirmed the source strings checked for the terminal issue are valid UTF-8. No text encoding changes were made.

### Next work

1. Provide production AdMob unit IDs and validate the native flow on an Android device. Keep the current manifest application ID in sync with the AdMob app.
2. Set a target progression pace and measure hero skill, floor, equipment, and PvP milestones before changing economy numbers or adding content. The current start balance is 420 gold, while the first three hero skill nodes total 380 gold, so early skill access is a pacing point to review.
3. Review the loot card animation in the app, then schedule the equipment and synthesis anvil scene and the requested 3D battle polish.
4. Add the audio service near the final game pass.
5. Prepare the Google Play APK/AAB release first. Revisit browser and Windows support afterward.

## Verification Notes

No test, type-check, or Android build was run for this pass. `node_modules` is not present in this workspace. Android ads still need production unit IDs and device validation before release.
