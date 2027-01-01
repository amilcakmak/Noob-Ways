import React from 'react';
import {Download} from 'lucide-react';
import type {Language} from '../../core/types';
import type {OtaUpdaterState} from '../../hooks/useOtaUpdater';
import {t} from '../../localization';
import {OTA_CURRENT_RELEASE_DATE} from '../../ota/otaConfig';
import {formatBytes, formatDisplayVersion} from '../../ota/otaLogic';
import {Modal} from './Modal';

interface Props {
  ota: OtaUpdaterState;
  lang: Language;
}

export const UpdatePromptModal: React.FC<Props> = ({ota, lang}) => {
  const release = ota.availableRelease;
  if (!release) return null;

  const note = lang === 'tr' ? release.notesTr || release.notesEn : release.notesEn || release.notesTr;
  const sizeLabel = formatBytes(release.sizeBytes);

  return (
    <Modal
      open={ota.promptVisible}
      title={t(lang, 'ota_ready_title')}
      onClose={ota.deferUpdate}
    >
      <div className="space-y-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{backgroundColor: 'var(--nw-bg-elevated)', color: 'var(--nw-accent)'}}
          >
            <Download className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold truncate" style={{color: 'var(--nw-text)'}}>
              {formatDisplayVersion(release.version, release.releaseDate, release.displayVersion)}
              {sizeLabel ? ` · ${sizeLabel}` : ''}
            </div>
            <div className="text-[11px]" style={{color: 'var(--nw-text-muted)'}}>
              {t(lang, 'ota_current_version')}: {formatDisplayVersion(ota.currentVersion, OTA_CURRENT_RELEASE_DATE)}
            </div>
          </div>
        </div>

        <p className="leading-relaxed" style={{color: 'var(--nw-text-muted)'}}>
          {note || t(lang, 'ota_ready_desc')}
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={ota.deferUpdate}
            className="nw-btn-secondary min-h-[42px] rounded-xl text-xs font-semibold whitespace-nowrap"
          >
            {t(lang, 'ota_later')}
          </button>
          <button
            type="button"
            onClick={() => void ota.applyReadyUpdate()}
            className="nw-btn-primary min-h-[42px] rounded-xl text-xs font-semibold whitespace-nowrap"
          >
            {t(lang, 'ota_update_now')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
