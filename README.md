# Noobs-Ways

**Current Version:** `v1.1.0 - 2027-01-01` · See [CHANGELOG.md](./CHANGELOG.md) for full release notes.

A mobile-first stylized low-poly **3D idle RPG** built with TypeScript, Three.js, React, Vite, Tailwind CSS, IndexedDB, Firebase Auth & Cloud Firestore sync, Capacitor, and PWA support. The Android APK and Google Play release are the current platform priority; browser and Windows builds come later.

## Highlights

- **Fully Automated 3D Dungeon**: Party explores, fights, casts skills, heals, collects loot, and climbs endless floors with zero manual combat controls.
- **Dynamic Spectator Camera**: Auto mode transitions from first-person-style (1 hero) toward third-person/isometric as the party grows, with manual override, zoom, and reset.
- **8 Unique Heroes**: Demirkan (Warrior) & Alin (Healer) unlocked at start; Kael (Archer), Lina (Mage), Boran (Tank), Veyra (Assassin), Aurel (Paladin), and Morvane (Necromancer) unlocked via shards or Hero Boxes.
- **Depth Systems**: Max Lv.1000 heroes, star ranks, unique 9-node skill trees (auto-allocate & reset), 7 equipment slots, 8 rarities (including Relic effects), guaranteed upgrades, furnace, combine (3→1), runes, auto-equip, auto-sell filters, overflow protection, collectible pets.
- **Bulk Multipliers & Quick Hero Box Open**: Shared `1x → 5x → 10x → 100x → Max` cycling multiplier for hero leveling, hero boxes (buy/open), and pet upgrades, plus exact `5 / 10 / 15 / 20` quick-open hero box buttons.
- **Loot Card Visibility & Game Speed Control**: Option to hide dungeon loot cards and process them silently in the background, plus an advanced `1x–999x` speed slider, ON/OFF toggle, and unlimited manual speed input (stepped freeze-free simulation) in Dungeon and PvP.
- **Local OTA Live Updates & 3D Voxel Updating Screen**: Built on `@capgo/capacitor-updater`, checks GitHub Releases on launch, downloads updates silently in the background, supports optional & mandatory updates, and showcases a 5-biome block-by-block infection-spreading 3D voxel chunk updating screen with live preview in Settings.
- **Endgame Modes**: 20-section / 60-encounter asynchronous bot PvP (5 attempts, 3h attempt regeneration, and a separate 3h cooldown after the fifth cycle chest is opened), Prestige (+10% permanent additive attack & gold, resets PvP only), simulated offline-capable Clans (boss, war, donations, shop), Main/Daily/Achievement/Event quests.
- **Dual Themes & Bilingual UI**: Royal Purple & Gold / Weathered Quartz & Dark Gold, full English & Turkish localization.
- **Offline-First & PWA**: Persistent IndexedDB with backups and localStorage fallback, offline rewards (1h base → 3h/5h/8h cap, never advances floor), installable PWA manifest & service worker.
- **Cloud Sync (Firebase)**: Integrated with Firebase Auth (Google Sign-In popup) and Cloud Firestore (`firebase-applet-config.json`, `firestore.rules`, `firebase-blueprint.json`). Local IndexedDB guest play continues to work seamlessly offline.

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

## Versioning & OTA Releases (GitHub Actions)

Releases follow **SemVer + Date** (`vX.Y.Z - YYYY-MM-DD`).

1. Add a new top section in [`CHANGELOG.md`](./CHANGELOG.md):
   ```markdown
   ## [v1.2.0 - 2027-01-10]

   ### Türkçe Notlar
   - ...

   ### English Notes
   - ...
   ```
2. Bump `"version"` in `package.json` to match.
3. Push to GitHub. `.github/workflows/ota-release.yml` automatically runs `scripts/extract-changelog.mjs`, builds `dist/` with `VITE_APP_VERSION` and `VITE_APP_RELEASE_DATE`, packages a lean `dist.zip` (excluding unused `assets/aistudio/*` reference screenshots and duplicate `src/assets/*` copies), generates and strictly validates `ota-manifest.json` (`version`, `releaseDate`, `displayVersion`, `zipUrl`, `sha256`, `sizeBytes`, `publishedAt`, `notesTr`, `notesEn`), and publishes a GitHub Release with the extracted changelog body.
4. You can also test extraction locally with:
   ```bash
   node scripts/extract-changelog.mjs --json
   ```

> **Note:** After adding or updating npm packages (such as `@capgo/capacitor-updater`), refresh `package-lock.json` via `npm install --package-lock-only --legacy-peer-deps` before pushing so GitHub Actions `npm ci --legacy-peer-deps` succeeds.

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

## Next Work

1. Push the `v1.1.0 - 2027-01-01` release (with updated `package-lock.json`) and verify live `ota-manifest.json` on an Android device.
2. Provide production AdMob unit IDs and validate the native flow on an Android device. Keep the current manifest application ID in sync with the AdMob app.
3. Set a target progression pace and measure hero skill, floor, equipment, and PvP milestones before changing economy numbers or adding content.
4. Schedule the equipment and synthesis anvil scene, 3D battle polish, and audio service near the final game pass.
5. Prepare the Google Play APK/AAB release first. Revisit browser and Windows support afterward.
