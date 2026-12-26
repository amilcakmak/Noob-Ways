# Testing Guide — Noobs-Ways

Automated unit and simulation tests live in `src/tests/core.test.ts` and execute via Vitest:

```bash
npm test
```

Covered areas:
- Starting unlocked roster (Demirkan & Alin among 8 heroes, 7 abilities each)
- Economy non-negative balance protection and transaction history
- Deterministic seeded dungeon layout, floor-10 boss & floor-100 major boss cadence
- Combat speed turn order and automated battle completion
- Defeat retreat rules (3 floors normal, 8 floors on 6th consecutive defeat, clamped ≥ 1)
- Hero leveling, star ascension scaling, and hero box weighted rolls
- Equipment generation, guaranteed upgrades, furnace yield, inventory Lv.5 expansion, overflow mail, auto-equip
- Offline reward caps, floor-basis guarantee, negative clock rejection, duplicate claim prevention
- PvP 20×3 progression, 3-hour attempt regeneration, and Prestige selective reset
- Save export/import/migration, quest tracking, ad placement allowlist & 90s cooldown, EN/TR localization
