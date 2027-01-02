import React from 'react';
import {Bug, Eye, EyeOff} from 'lucide-react';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {isDebugPanelEnabled} from './FloatingDebugWindow';

/**
 * Compact Settings launcher for the draggable floating Dev Debug Window.
 * Respects the exact same build-time flag (`VITE_ENABLE_DEBUG_PANEL` / `DEV`).
 */
export const DebugPanel: React.FC<{
  engine: ReturnType<typeof useGameEngine>;
  floatingOpen?: boolean;
  onToggleFloating?: () => void;
  chipVisible?: boolean;
  onToggleChipVisible?: () => void;
}> = ({floatingOpen = false, onToggleFloating, chipVisible = true, onToggleChipVisible}) => {
  if (!isDebugPanelEnabled()) return null;

  return (
    <div
      className="border-t pt-3 mt-3 space-y-2"
      style={{borderColor: 'var(--nw-border)'}}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onToggleFloating?.()}
          className="nw-btn-secondary flex-1 py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5"
          style={{
            borderColor: floatingOpen ? 'var(--nw-accent)' : undefined,
            color: floatingOpen ? 'var(--nw-accent)' : undefined,
          }}
        >
          <Bug className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--nw-accent)'}} />
          {floatingOpen ? 'Hide Floating Debug Window' : 'Open Floating Debug Window'}
        </button>
        {onToggleChipVisible && (
          <button
            type="button"
            onClick={() => onToggleChipVisible()}
            title={chipVisible ? 'Hide floating Debug button' : 'Show floating Debug button'}
            aria-label={chipVisible ? 'Hide floating Debug button' : 'Show floating Debug button'}
            className="nw-btn-secondary py-2 px-3 rounded-xl text-xs flex items-center gap-1 shrink-0"
          >
            {chipVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
};
