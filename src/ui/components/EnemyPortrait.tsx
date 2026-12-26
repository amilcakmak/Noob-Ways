import React, {useState} from 'react';
import {ENEMY_DEFINITIONS} from '../../config/enemies';
import type {EnemyType} from '../../core/types';
import goblinArt from '../../assets/images/enemy_goblin_aaa_1798219744115.jpg';
import skeletonArt from '../../assets/images/enemy_skeleton_aaa_1798219747330.jpg';
import orcArt from '../../assets/images/enemy_orc_aaa_1798219744271.jpg';
import slimeArt from '../../assets/images/enemy_slime_aaa_1798219745335.jpg';
import darkMageArt from '../../assets/images/enemy_dark_mage_aaa_1798219748341.jpg';
import undeadWarriorArt from '../../assets/images/enemy_undead_warrior_aaa_1798217761249.jpg';
import dungeonBeastArt from '../../assets/images/enemy_dungeon_beast_aaa_1798219749328.jpg';
import eliteArt from '../../assets/images/enemy_elite_aaa_1798219748985.jpg';

export const AAA_ENEMY_PORTRAITS: Record<EnemyType, string> = {
  goblin: goblinArt,
  skeleton: skeletonArt,
  orc: orcArt,
  slime: slimeArt,
  dark_mage: darkMageArt,
  undead_warrior: undeadWarriorArt,
  dungeon_beast: dungeonBeastArt,
  elite: eliteArt,
};

interface Props {
  enemyType: EnemyType;
  size?: number;
  className?: string;
}

/**
 * Displays matching anime-fantasy enemy & boss artwork with clean fallback badge.
 */
export const EnemyPortrait: React.FC<Props> = ({enemyType, size = 44, className = ''}) => {
  const def = ENEMY_DEFINITIONS[enemyType];
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <div
        className={`relative shrink-0 rounded-lg overflow-hidden ${className}`}
        style={{
          width: size,
          height: size,
          border: `1.5px solid ${def.accent}bb`,
          backgroundColor: def.primary,
        }}
      >
        <img
          src={AAA_ENEMY_PORTRAITS[enemyType]}
          alt={enemyType}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 rounded-lg ${className}`}
      aria-label={enemyType}
    >
      <rect width="64" height="64" rx="12" fill={def.primary} />
      <rect x="2" y="2" width="60" height="60" rx="10" fill="none" stroke={def.accent} strokeWidth="2" opacity="0.8" />
      <circle cx="24" cy="30" r="4" fill={def.accent} />
      <circle cx="40" cy="30" r="4" fill={def.accent} />
    </svg>
  );
};
