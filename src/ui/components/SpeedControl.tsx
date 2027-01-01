import React, {useEffect, useRef, useState} from 'react';
import {Check, Minus, Plus, Power, X} from 'lucide-react';
import {
  MIN_GAME_SPEED,
  SLIDER_MAX_GAME_SPEED,
  formatSpeedBadge,
  getEffectiveGameSpeed,
  getTargetGameSpeed,
  isGameSpeedEnabled,
  parseSpeedInput,
} from '../../core/speed';
import type {Language} from '../../core/types';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';

interface SpeedControlProps {
  engine: ReturnType<typeof useGameEngine>;
  lang: Language;
  /** Opens popover above (default for bottom HUD bar) or below the trigger button. */
  placement?: 'top' | 'bottom';
}

export const SpeedControl: React.FC<SpeedControlProps> = ({
  engine,
  lang,
  placement = 'top',
}) => {
  const {save} = engine;
  const enabled = isGameSpeedEnabled(save.settings);
  const target = getTargetGameSpeed(save.settings);
  const effective = getEffectiveGameSpeed(save.settings);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => String(target));
  const [editing, setEditing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(String(target));
    }
  }, [target, editing]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setEditing(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setEditing(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const commitDraft = () => {
    const parsed = parseSpeedInput(draft, MIN_GAME_SPEED);
    engine.setGameSpeed(parsed, parsed > 1 ? true : false);
    setDraft(String(parsed));
    setEditing(false);
  };

  const applySliderValue = (val: number) => {
    const clamped = Math.max(MIN_GAME_SPEED, Math.min(SLIDER_MAX_GAME_SPEED, Math.round(val)));
    engine.setGameSpeed(clamped, clamped > 1 ? true : false);
    setDraft(String(clamped));
    setEditing(false);
  };

  const stepTarget = (delta: number) => {
    const base = target > SLIDER_MAX_GAME_SPEED ? SLIDER_MAX_GAME_SPEED : target;
    applySliderValue(base + delta);
  };

  const sliderValue = Math.max(MIN_GAME_SPEED, Math.min(SLIDER_MAX_GAME_SPEED, target));
  const isBoostActive = enabled && effective > 1;
  const badgeText = formatSpeedBadge(effective);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center shrink-0 pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`${t(lang, 'speed_title')}: ${badgeText}`}
        className={`px-2.5 py-1.5 min-h-[34px] rounded-lg font-mono-num text-xs whitespace-nowrap transition-transform active:scale-95 ${
          isBoostActive ? 'nw-btn-primary' : 'nw-hud border'
        }`}
        style={
          isBoostActive
            ? undefined
            : {borderColor: 'var(--nw-border)', color: 'var(--nw-text)'}
        }
      >
        {badgeText}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t(lang, 'speed_title')}
          className={`absolute right-0 z-50 w-[264px] max-w-[calc(100vw-24px)] rounded-xl border p-3 shadow-2xl transition-all duration-150 ${
            placement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
          style={{
            backgroundColor: 'var(--nw-bg-elevated)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-text)',
          }}
        >
          {/* Header with ON/OFF switch and close button */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold tracking-wide whitespace-nowrap">
              {t(lang, 'speed_title')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => engine.toggleGameSpeedEnabled()}
                aria-pressed={enabled}
                className="flex items-center gap-1 px-2.5 py-1 min-h-[30px] rounded-lg border text-[11px] font-semibold whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: isBoostActive ? 'var(--nw-accent)' : 'var(--nw-bg-surface)',
                  borderColor: isBoostActive ? 'var(--nw-accent)' : 'var(--nw-border)',
                  color: isBoostActive ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                }}
              >
                <Power className="w-3 h-3" />
                <span>{isBoostActive ? t(lang, 'speed_active') : t(lang, 'speed_paused_1x')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setEditing(false);
                }}
                aria-label={t(lang, 'close')}
                className="p-1.5 rounded-lg opacity-75 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Direct editable unlimited numeric input */}
          <div
            className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 mb-2.5"
            style={{
              backgroundColor: 'var(--nw-bg-surface)',
              borderColor: editing ? 'var(--nw-accent)' : 'var(--nw-border)',
            }}
          >
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              aria-label={t(lang, 'speed_input_label')}
              value={draft}
              onFocus={() => {
                setEditing(true);
                window.setTimeout(() => inputRef.current?.select(), 0);
              }}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^\d]/g, '');
                setDraft(cleaned);
                setEditing(true);
              }}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft();
                  inputRef.current?.blur();
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setDraft(String(target));
                  setEditing(false);
                  inputRef.current?.blur();
                }
              }}
              className="flex-1 min-w-0 bg-transparent font-mono-num text-sm font-bold outline-none"
              style={{color: 'var(--nw-text)'}}
              placeholder="1"
            />
            <span
              className="font-mono-num text-xs font-semibold shrink-0"
              style={{color: 'var(--nw-text-muted)'}}
            >
              x
            </span>
            {editing && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={commitDraft}
                aria-label={t(lang, 'speed_apply')}
                className="p-1 rounded-md shrink-0"
                style={{
                  backgroundColor: 'var(--nw-accent)',
                  color: 'var(--nw-accent-text)',
                }}
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Draggable / stepped 1x..999x slider */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepTarget(-1)}
              aria-label="-1x"
              className="flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 active:scale-95"
              style={{
                backgroundColor: 'var(--nw-bg-surface)',
                borderColor: 'var(--nw-border)',
              }}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={MIN_GAME_SPEED}
              max={SLIDER_MAX_GAME_SPEED}
              step={1}
              value={sliderValue}
              aria-label={t(lang, 'speed_slider_hint')}
              onChange={(e) => applySliderValue(Number(e.target.value))}
              className="flex-1 min-w-0 h-6 cursor-pointer accent-amber-400"
            />
            <button
              type="button"
              onClick={() => stepTarget(1)}
              aria-label="+1x"
              className="flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 active:scale-95"
              style={{
                backgroundColor: 'var(--nw-bg-surface)',
                borderColor: 'var(--nw-border)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            className="flex items-center justify-between mt-1.5 text-[10.5px]"
            style={{color: 'var(--nw-text-muted)'}}
          >
            <span className="font-mono-num">1x</span>
            <span>{t(lang, 'speed_slider_hint')}</span>
            <span className="font-mono-num">999x</span>
          </div>
        </div>
      )}
    </div>
  );
};
