import React from 'react';
import {Trophy} from 'lucide-react';

interface GlowingTrophyButtonProps {
  onClick: () => void;
  ariaLabel: string;
  title?: string;
}

export const GlowingTrophyButton: React.FC<GlowingTrophyButtonProps> = ({
  onClick,
  ariaLabel,
  title,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      className="nw-trophy-btn relative min-w-[38px] min-h-[38px] w-[38px] h-[38px] rounded-xl flex items-center justify-center shrink-0 border overflow-visible focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
    >
      {/* Continuous radiant halo ring (compositor-only opacity + transform) */}
      <span aria-hidden="true" className="nw-trophy-halo" />
      {/* Mini rotating sparkle stars around the trophy */}
      <span aria-hidden="true" className="nw-trophy-spark nw-trophy-spark-1" />
      <span aria-hidden="true" className="nw-trophy-spark nw-trophy-spark-2" />
      <span aria-hidden="true" className="nw-trophy-spark nw-trophy-spark-3" />
      {/* Sheen sweep */}
      <span aria-hidden="true" className="nw-trophy-sheen-clip">
        <span className="nw-trophy-sheen" />
      </span>
      <Trophy className="w-[18px] h-[18px] relative z-10" style={{color: '#1b1105'}} strokeWidth={2.4} />
    </button>
  );
};
