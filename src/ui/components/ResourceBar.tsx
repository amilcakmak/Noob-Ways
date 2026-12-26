import React from 'react';
import {Coins, Gem, Shield, Sparkles, Swords} from 'lucide-react';
import type {CurrencyKey, EconomyState} from '../../core/types';
import {formatCompact} from '../../core/utils';

interface Props {
  economy: EconomyState;
  compact?: boolean;
}

const ITEMS: {key: CurrencyKey; icon: React.ComponentType<{className?: string; style?: React.CSSProperties}>; color: string}[] = [
  {key: 'gold', icon: Coins, color: '#eab308'},
  {key: 'gems', icon: Gem, color: '#c084fc'},
  {key: 'runeStones', icon: Sparkles, color: '#38bdf8'},
  {key: 'heroShards', icon: Shield, color: '#fb923c'},
  {key: 'pvpTokens', icon: Swords, color: '#f472b6'},
];

export const ResourceBar: React.FC<Props> = ({economy, compact = false}) => {
  const list = compact ? ITEMS.slice(0, 3) : ITEMS;
  return (
    <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
      {list.map(({key, icon: Icon, color}) => (
        <div key={key} className="flex items-center gap-1 whitespace-nowrap shrink-0">
          <Icon className="w-3.5 h-3.5" style={{color}} />
          <span className="font-mono-num text-xs font-semibold">
            {formatCompact(economy.currencies[key])}
          </span>
        </div>
      ))}
    </div>
  );
};
