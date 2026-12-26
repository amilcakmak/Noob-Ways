# Balancing Formulas — Noobs-Ways

All values live centrally in `src/config/balance.ts`:

- **Hero XP Required**: `floor(45 * level^1.48 + 25 * level)` (max level 1000).
- **Hero Gold Required**: `floor(30 * level^1.42 + 20 * level)`.
- **Star Rank Multiplier**: `1 + (stars - 1) * 0.18` (up to 10 stars).
- **Dungeon Scaling**: `1.085^(floor - 1) * (1 + floor((floor - 1) / 25) * 0.22)`. Early floors 1–4 apply a gentle `0.62 + floor * 0.08` scalar so starting heroes clear rapidly.
- **Boss Multipliers**: Floor mod 10 → HP ×2.8, Atk ×1.38, Def ×1.32. Floor mod 100 → HP ×4.4, Atk ×1.75, Def ×1.6.
- **Damage Mitigation**: `100 / (100 + effectiveDef * 1.45)`.
- **Offline Rewards**: Strictly computed from `lastSuccessFloor`; capped at 1h (upgradeable to 3h / 5h / 8h via gems). Never advances floor.
- **Inventory Capacity**: Starts at 8, grants +15 at Profile Lv.5 (23), expandable with gold up to 64.
- **Prestige Bonus**: Additive `+10% Attack` and `+10% Gold` per Prestige level.
