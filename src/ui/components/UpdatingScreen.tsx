import React, {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import type {HeroId, Language} from '../../core/types';
import type {OtaUpdaterState} from '../../hooks/useOtaUpdater';
import {t} from '../../localization';
import {OTA_CURRENT_RELEASE_DATE} from '../../ota/otaConfig';
import {formatDisplayVersion} from '../../ota/otaLogic';
import {VOXEL_BIOMES} from '../../ota/voxelBiomes';
import {mountVoxelUpdateScene, type VoxelBiomeEvent} from '../../rendering/voxelUpdateScene';

interface Props {
  ota: OtaUpdaterState;
  partyIds: HeroId[];
  lang: Language;
}

export const UpdatingScreen: React.FC<Props> = ({ota, partyIds, lang}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [biomeEvt, setBiomeEvt] = useState<VoxelBiomeEvent>({
    currentBiome: VOXEL_BIOMES[0],
    targetBiome: null,
    infecting: false,
    progress: 0,
  });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    return mountVoxelUpdateScene({
      container: el,
      partyIds,
      onBiomeEvent: setBiomeEvt,
    });
    // Mount WebGL scene once while visible so React progress ticks never recreate canvas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stageLabel =
    ota.status === 'applying'
      ? t(lang, 'ota_applying')
      : ota.isForced
        ? t(lang, 'ota_updating_forced')
        : t(lang, 'ota_updating_sub');

  const currentBiomeName = lang === 'tr' ? biomeEvt.currentBiome.nameTr : biomeEvt.currentBiome.nameEn;
  const targetBiomeName = biomeEvt.targetBiome
    ? lang === 'tr'
      ? biomeEvt.targetBiome.nameTr
      : biomeEvt.targetBiome.nameEn
    : null;

  const pct = Math.max(0, Math.min(100, Math.round(ota.progressPct)));

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{backgroundColor: '#120b20', color: '#f6f1ff'}}
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'ota_updating_title')}
    >
      {/* Full-viewport isolated 3D WebGL mount (zero React overlays inside canvas node) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Top Bar — no backdrop-blur over WebGL, no pulsating dots */}
      <div className="relative z-10 px-4 pt-4 flex items-start justify-between gap-3 pointer-events-none">
        <div
          className="px-3.5 py-2 rounded-xl border"
          style={{
            backgroundColor: 'rgba(14, 10, 24, 0.78)',
            borderColor: 'rgba(255, 255, 255, 0.14)',
          }}
        >
          <div className="font-display text-sm font-bold tracking-wide" style={{color: 'var(--nw-accent)'}}>
            {t(lang, 'ota_updating_title')}
          </div>
          <div className="text-[11px] opacity-85">
            {currentBiomeName}
            {biomeEvt.infecting && targetBiomeName ? ` → ${targetBiomeName}` : ''}
            {ota.previewMode ? ` · ${t(lang, 'ota_preview_badge')}` : ''}
          </div>
        </div>

        {ota.previewMode && (
          <button
            type="button"
            onClick={ota.closePreview}
            className="pointer-events-auto min-h-[40px] px-3 rounded-xl border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-transform active:scale-95"
            style={{
              backgroundColor: 'rgba(14, 10, 24, 0.86)',
              borderColor: 'rgba(255, 255, 255, 0.22)',
              color: '#f6f1ff',
            }}
          >
            <X className="w-4 h-4" />
            <span>{t(lang, 'ota_preview_exit')}</span>
          </button>
        )}
      </div>

      {/* Spacer keeps central 3D voxel world 100% unobstructed */}
      <div className="flex-1 pointer-events-none" />

      {/* Compact Bottom Progress Dock */}
      <div className="relative z-10 px-4 pb-6 flex justify-center pointer-events-none">
        <div
          className="w-full max-w-[440px] rounded-2xl border px-4 py-3.5 space-y-2"
          style={{
            backgroundColor: 'rgba(14, 10, 24, 0.84)',
            borderColor: 'rgba(255, 255, 255, 0.16)',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate opacity-90">{stageLabel}</span>
            <span className="font-mono-num font-bold shrink-0" style={{color: 'var(--nw-accent)'}}>
              {pct}%
            </span>
          </div>

          <div
            className="h-2 rounded-full overflow-hidden"
            style={{backgroundColor: 'rgba(255, 255, 255, 0.12)'}}
          >
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{
                width: `${pct}%`,
                backgroundColor: 'var(--nw-accent)',
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono-num opacity-75">
            <span>
              {ota.availableRelease
                ? formatDisplayVersion(
                    ota.availableRelease.version,
                    ota.availableRelease.releaseDate,
                    ota.availableRelease.displayVersion,
                  )
                : formatDisplayVersion(ota.currentVersion, OTA_CURRENT_RELEASE_DATE)}
            </span>
            <span>
              {biomeEvt.infecting
                ? t(lang, 'ota_biome_infecting')
                : currentBiomeName}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
