import React, {useState} from 'react';
import {adProvider} from '../../ads/adService';
import type {AdMobDiagnostics} from '../../ads/admobProvider';
import type {CurrencyKey, HeroId, Rarity} from '../../core/types';
import {exportSaveToJson} from '../../storage/saveService';
import type {useGameEngine} from '../../hooks/useGameEngine';

/** Development by default, with a build-time opt-in for production APKs. */
export const DebugPanel: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const [open, setOpen] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const [diag, setDiag] = useState<AdMobDiagnostics>(() => adProvider.getDiagnostics());
  const enabled =
    import.meta.env.VITE_ENABLE_DEBUG_PANEL === 'true' ||
    (import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEBUG_PANEL !== 'false');
  if (!enabled) return null;

  const add = (k: CurrencyKey, n: number) => engine.debugAddCurrency(k, n);
  const refreshDiag = () => setDiag(adProvider.getDiagnostics());

  const runAdTest = async (label: string, fn: () => Promise<string | boolean | void>) => {
    if (adBusy) return;
    setAdBusy(true);
    try {
      const res = await fn();
      refreshDiag();
      const summary = res === undefined ? 'done' : String(res);
      engine.pushToast(`AdMob ${label}: ${summary}`, 'info');
    } catch {
      refreshDiag();
      engine.pushToast(`AdMob ${label}: error`, 'info');
    } finally {
      setAdBusy(false);
    }
  };

  const flag = (ok: boolean) => (ok ? 'OK' : 'NO');

  return (
    <div className="border-t pt-3 mt-3 space-y-2">
      <button
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) refreshDiag();
        }}
        className="nw-btn-secondary w-full py-2 rounded-lg text-xs"
      >
        {open ? 'Hide Dev Debug Panel' : 'Show Dev Debug Panel'}
      </button>
      {open && (
        <div className="nw-panel-elevated p-3 rounded-lg space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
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
          </div>

          <div className="border-t pt-2.5 space-y-2" style={{borderColor: 'var(--nw-border)'}}>
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span>AdMob Diagnostics</span>
              <span className={diag.isTesting ? 'text-amber-300' : 'text-emerald-300'}>
                {diag.isTesting ? 'TEST MODE' : 'LIVE MODE'} · {adProvider.isLiveNative ? 'Native' : 'Web'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10.5px]" style={{color: 'var(--nw-text-muted)'}}>
              <span>SDK Init: {diag.initialized ? 'YES' : 'NO'}</span>
              <span>AppID: {flag(adProvider.configured.appId)}</span>
              <span>AppOpen: {flag(adProvider.configured.appOpen)}</span>
              <span>Banner: {flag(adProvider.configured.banner)}</span>
              <span>Rewarded: {flag(adProvider.configured.rewarded)}</span>
              <span>PvP-RI: {flag(adProvider.configured.pvpCooldownReducer)}</span>
            </div>
            <div className="text-[10.5px] break-all" style={{color: 'var(--nw-text-muted)'}}>
              Event: {diag.lastEvent}
              {diag.lastError ? ` (${diag.lastError})` : ''}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                disabled={adBusy}
                onClick={() => void runAdTest('Init', () => adProvider.initialize())}
                className="nw-btn-secondary py-1.5 rounded disabled:opacity-50"
              >
                Init SDK
              </button>
              <button
                disabled={adBusy}
                onClick={() => void runAdTest('AppOpen', () => adProvider.showAppOpen(Date.now(), true))}
                className="nw-btn-secondary py-1.5 rounded disabled:opacity-50"
              >
                Test App Open
              </button>
              <button
                disabled={adBusy}
                onClick={() =>
                  void runAdTest('Banner', () =>
                    diag.bannerVisible ? adProvider.hideBanner() : adProvider.showBanner('equipment'),
                  )
                }
                className="nw-btn-secondary py-1.5 rounded disabled:opacity-50"
              >
                {diag.bannerVisible ? 'Hide Banner' : 'Test Banner'}
              </button>
              <button
                disabled={adBusy}
                onClick={() => void runAdTest('Rewarded', () => adProvider.showRewarded('ad_butterfly'))}
                className="nw-btn-secondary py-1.5 rounded disabled:opacity-50"
              >
                Test Rewarded
              </button>
              <button
                disabled={adBusy}
                onClick={() => void runAdTest('PvP RI', () => adProvider.showRewarded('pvp_chest_cooldown'))}
                className="col-span-2 nw-btn-secondary py-1.5 rounded disabled:opacity-50"
              >
                Test PvP Rewarded Interstitial
              </button>
            </div>
          </div>

          <button onClick={() => engine.wipeSave()} className="w-full nw-btn-secondary py-1.5 rounded text-rose-400">
            Reset Save
          </button>
        </div>
      )}
    </div>
  );
};
