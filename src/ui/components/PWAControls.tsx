import React, {useState} from 'react';
import {Download, WifiOff} from 'lucide-react';
import type {Language} from '../../core/types';
import {useOnlineStatus} from '../../hooks/useOnlineStatus';
import {usePWAInstall} from '../../hooks/usePWAInstall';
import {t} from '../../localization';
import {Modal} from './Modal';

export const OfflineIndicator: React.FC<{lang: Language}> = ({lang}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div
      className="px-2.5 py-1 text-[11px] font-medium flex items-center gap-1.5 rounded-md"
      style={{backgroundColor: 'rgba(180, 83, 9, 0.9)', color: '#fff'}}
    >
      <WifiOff className="w-3 h-3" />
      <span>{t(lang, 'offline_badge')}</span>
    </div>
  );
};

export const PWAInstallButton: React.FC<{lang: Language}> = ({lang}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOS, setShowIOS] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="nw-btn-primary px-3 py-2 rounded-lg text-xs flex items-center gap-1.5 whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        {t(lang, 'install_app')}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOS(true)}
          className="nw-btn-secondary px-3 py-2 rounded-lg text-xs flex items-center gap-1.5 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          {t(lang, 'install_app')}
        </button>
        <Modal open={showIOS} title={t(lang, 'ios_install_title')} onClose={() => setShowIOS(false)}>
          <p className="text-sm" style={{color: 'var(--nw-text-muted)'}}>
            {t(lang, 'ios_install_steps')}
          </p>
        </Modal>
      </>
    );
  }

  return null;
};
