import React, {useEffect, useState} from 'react';
import {adProvider, canShowBanner, type BannerPlacement} from '../../ads/adService';
import type {Language} from '../../core/types';
import {t} from '../../localization';

interface Props {
  placement: BannerPlacement;
  lang: Language;
}

/**
 * Strictly restricted to Equipment and PvP entry screens per spec.
 * Renders a real AdMob adaptive banner inside a native Android/iOS shell
 * (Capacitor / native bridge) and cleans it up when leaving the screen.
 */
export const BannerAdSlot: React.FC<Props> = ({placement, lang}) => {
  const [nativeActive, setNativeActive] = useState(false);

  useEffect(() => {
    if (!canShowBanner(placement) || !adProvider.isLiveNative) return;
    let active = true;
    adProvider.showBanner(placement).then((shown) => {
      if (active) setNativeActive(shown);
    });
    return () => {
      active = false;
      void adProvider.hideBanner();
    };
  }, [placement]);

  if (!canShowBanner(placement)) return null;

  if (nativeActive) {
    return <div className="h-[52px] shrink-0" aria-hidden="true" />;
  }

  return (
    <div
      className="px-3 py-2 text-center text-[10.5px] rounded-lg border border-dashed"
      style={{
        borderColor: 'var(--nw-border)',
        color: 'var(--nw-text-muted)',
        backgroundColor: 'var(--nw-bg-elevated)',
      }}
    >
      {adProvider.configured.banner
        ? t(lang, 'ad_banner_web_note')
        : t(lang, 'ad_banner_label')}
    </div>
  );
};
