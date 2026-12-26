# Noobs-Ways

A mobile-first stylized low-poly **3D idle RPG** built with TypeScript, Three.js, React, Vite, Tailwind CSS, IndexedDB, Firebase Auth & Cloud Firestore sync, and PWA support.

## Highlights

- **Fully Automated 3D Dungeon**: Party explores, fights, casts skills, heals, collects loot, and climbs endless floors with zero manual combat controls.
- **Dynamic Spectator Camera**: Auto mode transitions from first-person-style (1 hero) toward third-person/isometric as the party grows, with manual override, zoom, and reset.
- **8 Unique Heroes**: Demirkan (Warrior) & Alin (Healer) unlocked at start; Kael (Archer), Lina (Mage), Boran (Tank), Veyra (Assassin), Aurel (Paladin), and Morvane (Necromancer) unlocked via shards or Hero Boxes.
- **Depth Systems**: Max Lv.1000 heroes, star ranks, unique 9-node skill trees (auto-allocate & reset), 7 equipment slots, 8 rarities (including Relic effects), guaranteed upgrades, furnace, combine (3→1), runes, auto-equip, auto-sell filters, overflow protection, collectible pets.
- **Endgame Modes**: 20-section / 60-encounter asynchronous bot PvP (5 attempts, 3h regen), Prestige (+10% permanent additive attack & gold, resets PvP only), simulated offline-capable Clans (boss, war, donations, shop), Main/Daily/Achievement/Event quests.
- **Dual Themes & Bilingual UI**: Royal Purple & Gold / Weathered Quartz & Dark Gold, full English & Turkish localization.
- **Offline-First & PWA**: Persistent IndexedDB with backups and localStorage fallback, offline rewards (1h base → 3h/5h/8h cap, never advances floor), installable PWA manifest & service worker.
- **Cloud Sync (Firebase)**: Integrated with Firebase Auth (Google Sign-In popup) and Cloud Firestore (`firebase-applet-config.json`, `firestore.rules`, `firebase-blueprint.json`). Local IndexedDB guest play continues to work seamlessly offline.
- **Optional Strategy Advisor**: Express endpoint `/api/strategy` uses Gemini 4 Carbon (`thinking_level: 'high'`) when `GEMINI_API_KEY` is provided, falling back to concise local build advice otherwise.

## Commands

```bash
npm install
npm run dev          # Vite frontend dev server (port 3000)
npm run dev:server   # Full-stack Express + Vite + /api/strategy
npm test             # Run Vitest suite
npm run lint         # TypeScript type check
npm run build        # Production build + PWA service worker
```

## Firebase Setup

1. Firebase configuration is loaded from `firebase-applet-config.json` (project `gen-lang-client-0890983249`, region `europe-west2`).
2. Security rules live in `firestore.rules` (linted with `@firebase/eslint-plugin-security-rules`) and data contracts live in `firebase-blueprint.json`.
3. Cloud saves are stored under `/users/{uid}`, PII under `/users/{uid}/private/profile`, and save snapshots under `/users/{uid}/saves/main`.

See `docs/` for architecture, balancing, repository research, testing, deployment, and implementation status.
