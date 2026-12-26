import React, {useState} from 'react';
import type {CurrencyKey, HeroId, Rarity} from '../../core/types';
import {exportSaveToJson} from '../../storage/saveService';
import type {useGameEngine} from '../../hooks/useGameEngine';

/** Development by default, with a build-time opt-in for production APKs. */
export const DebugPanel: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const [open, setOpen] = useState(false);
  const enabled =
    import.meta.env.VITE_ENABLE_DEBUG_PANEL === 'true' ||
    (import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEBUG_PANEL !== 'false');
  if (!enabled) return null;

  const add = (k: CurrencyKey, n: number) => engine.debugAddCurrency(k, n);

  return (
    <div className="border-t pt-3 mt-3 space-y-2">
      <button onClick={() => setOpen(!open)} className="nw-btn-secondary w-full py-2 rounded-lg text-xs">
        {open ? 'Hide Dev Debug Panel' : 'Show Dev Debug Panel'}
      </button>
      {open && (
        <div className="nw-panel-elevated p-3 rounded-lg grid grid-cols-2 gap-2 text-xs">
          <button onClick={() => add('gold', 50000)} className="nw-btn-secondary py-1.5 rounded">+50K Gold</button>
          <button onClick={() => add('gems', 1000)} className="nw-btn-secondary py-1.5 rounded">+1K Gems</button>
          <button onClick={() => add('heroShards', 100)} className="nw-btn-secondary py-1.5 rounded">+100 Shards</button>
          <button onClick={() => add('runeStones', 50)} className="nw-btn-secondary py-1.5 rounded">+50 Runes</button>
          <button onClick={() => engine.debugUnlockAllHeroes()} className="nw-btn-secondary py-1.5 rounded">Unlock 8 Heroes</button>
          <button onClick={() => engine.debugSetFloor(10)} className="nw-btn-secondary py-1.5 rounded">Floor 10 (Boss)</button>
          <button onClick={() => engine.debugSetFloor(100)} className="nw-btn-secondary py-1.5 rounded">Floor 100 (Major)</button>
          <button onClick={() => engine.debugSetHeroLevel('demirkan' as HeroId, 50)} className="nw-btn-secondary py-1.5 rounded">Demirkan Lv.50</button>
          <button onClick={() => engine.debugGenerateGear('relic' as Rarity)} className="nw-btn-secondary py-1.5 rounded">Spawn Relic Gear</button>
          <button onClick={() => engine.debugSimulateDefeat()} className="nw-btn-secondary py-1.5 rounded">Simulate Defeat</button>
          <button onClick={() => engine.debugSimulateOffline(90)} className="nw-btn-secondary py-1.5 rounded">Sim 90m Offline</button>
          <button
            onClick={() => {
              const json = exportSaveToJson(engine.save);
              navigator.clipboard?.writeText(json);
              engine.pushToast('Save JSON copied.', 'info');
            }}
            className="nw-btn-secondary py-1.5 rounded"
          >
            Copy Save JSON
          </button>
          <button onClick={() => engine.debugResetPvPCooldown()} className="col-span-2 nw-btn-secondary py-1.5 rounded text-amber-300">
            Reset PvP Cooldown &amp; Chests
          </button>
          <button onClick={() => engine.wipeSave()} className="col-span-2 nw-btn-secondary py-1.5 rounded text-rose-400">
            Reset Save
          </button>
        </div>
      )}
    </div>
  );
};
