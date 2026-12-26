# Game Design Overview — Noobs-Ways

- **Genre**: Portrait-first mobile 3D Idle RPG with automated turn-based combat.
- **Core Loop**: Auto-explore corridor → auto-battle enemies (speed turn order, role-aware AI) → collect gold, XP, shards, rune stones, equipment, hero boxes → upgrade heroes, skill trees, gear, pets → defeat floor bosses (every 10 floors) & grand vault bosses (every 100 floors) → advance endlessly.
- **Defeat & Retreat**: Party wipe retreats 3 floors (floor ≥ 1). After 6 consecutive defeats, a stronger 8-floor retreat triggers and resets the streak.
- **Roster**: 8 distinct heroes (max 3 unique active in party). Starting unlocked: Demirkan & Alin. Others unlocked through shards or weighted Hero Boxes (Rare 42% · Epic 36% · Legendary 17% · Mythic 5%).
- **PvP & Prestige**: 20 sections × 3 encounters = 60 offline-capable bot encounters (+5% power above baseline). Max 5 attempts, 1 regenerated every 3 hours. Clearing all 20 unlocks Prestige: resets PvP only and grants permanent additive +10% Attack & +10% Gold plus higher battle speeds (3x, 4x).
- **Clans**: Local simulated clan ecosystem (explicitly marked `(Sim)`) supporting create/join/leave, donations, Clan Boss, Clan War, and Clan Shop.
