import React, {useState} from 'react';
import {Shield, Sword, Gem, ArrowDown, Coins, Hand} from 'lucide-react';
import {HERO_DEFINITIONS} from '../../config/heroes';
import {RARITY_COLORS} from '../../themes';
import {computeItemEffectiveStats, getHeroEquipmentScore} from '../../heroes/heroSystem';
import {t} from '../../localization';
import type {EquipmentItem, HeroId} from '../../core/types';
import type {useGameEngine} from '../../hooks/useGameEngine';

export const LootReview: React.FC<{engine: ReturnType<typeof useGameEngine>}> = ({engine}) => {
  const {save} = engine;
  const queue = save.inventory.pendingLoot ?? [];
  const [selected, setSelected] = useState<HeroId | null>(null);
  const [drag, setDrag] = useState(0);
  const pointer = React.useRef<number | null>(null);
  const item = queue[0];
  if (!item) return null;
  const lang = save.settings.language;
  const tr = lang === 'tr';
  const heroId = selected && save.party.includes(selected) ? selected : save.party[0];
  const hero = heroId ? save.heroes[heroId] : undefined;
  const currentId = hero?.equipment[item.slot];
  const current = save.inventory.items.find(i => i.id === currentId);
  const delta = Math.round(getHeroEquipmentScore(item) - (current ? getHeroEquipmentScore(current) : 0));
  const act = (action: 'equip' | 'sell' | 'keep') => {
    engine.resolveLoot(item.id, action, heroId);
    setDrag(0);
  };
  const stats = (it: EquipmentItem) => Object.entries(computeItemEffectiveStats(it))
    .filter(([,v]) => typeof v === 'number' && v > 0)
    .map(([k,v]) => {
      const pct = ['critChance','critDmg','dodgeChance','blockChance','healPower','effectRes'].includes(k);
      return <div key={k} className="flex justify-between gap-2 text-xs"><span>{t(lang, 'stat_' + k)}</span><span>+{pct ? (Number(v)*100).toFixed(1)+'%' : Math.round(Number(v))}</span></div>;
    });
  const card = (it: EquipmentItem, compact: boolean) => <div className="nw-panel-elevated rounded-xl p-3 space-y-2" style={{border: '1px solid '+RARITY_COLORS[it.rarity]}}>
    <div className="font-display font-bold text-center" style={{color: RARITY_COLORS[it.rarity]}}>{it.name}{it.upgradeLevel ? ' +'+it.upgradeLevel : ''}</div>
    <div className="text-center text-xs">{t(lang,'rar_'+it.rarity)} · {t(lang,'slot_'+it.slot)} · Lv.{it.level}</div>
    {!compact && <div className="flex justify-center py-2" style={{color: RARITY_COLORS[it.rarity]}}>{it.slot === 'weapon' ? <Sword size={56}/> : it.slot === 'ring' || it.slot === 'necklace' ? <Gem size={56}/> : <Shield size={56}/>}</div>}
    <div className="space-y-1">{stats(it)}</div>
    {it.rune && <div className="text-xs">{it.rune.name}</div>}
    {it.relicEffect && <div className="text-xs">{t(lang,it.relicEffect.labelKey)}</div>}
  </div>;
  return <div className="absolute inset-0 z-50 flex items-center justify-center p-3" style={{background:'rgba(8,4,16,.82)'}} role="dialog" aria-modal="true" aria-label={tr?'Ganimet':'Loot'}>
    <div className="nw-panel rounded-2xl w-full max-h-full overflow-y-auto p-3 space-y-2" style={{boxShadow:'var(--nw-shadow)'}}>
      <div className="flex justify-between items-center"><strong className="font-display">{tr?'Yeni ganimet':'New loot'}</strong><span className="text-xs">{queue.length} {tr?'bekliyor':'pending'}</span></div>
      <div className="text-xs text-center" style={{color:'var(--nw-text-muted)'}}>{tr?'Şu an kuşanılan':'Currently equipped'}</div>
      {current ? card(current,true) : <div className="text-xs text-center">{tr?'Boş yuva':'Empty slot'}</div>}
      <div className="flex justify-center"><ArrowDown size={16}/></div>
      <div style={{transform:'translateX('+drag+'px)',touchAction:'pan-y',transition:drag?'none':'transform .15s'}}
        onPointerDown={e=>{pointer.current=e.clientX; e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(pointer.current!==null) setDrag(e.clientX-pointer.current);}}
        onPointerUp={e=>{if(pointer.current!==null){const dx=e.clientX-pointer.current;pointer.current=null;if(dx>85) act('equip');else if(dx< -85) act('sell');setDrag(0);}}}
        onPointerCancel={()=>{pointer.current=null;setDrag(0);}}>
        {card(item,false)}
      </div>
      <div className="text-center text-xs font-semibold" style={{color:delta>=0?'var(--nw-heal)':'var(--nw-danger)'}}>{delta>=0?'+':''}{delta} {tr?'güç farkı':'power difference'}</div>
      <div className="grid grid-cols-2 gap-2">
        <button className="nw-btn-secondary rounded-lg py-2 flex items-center justify-center gap-1" onClick={()=>act('sell')}><Coins size={14}/> {tr?'Sat':'Sell'} · {item.sellValue} G</button>
        <button disabled={!hero} className="nw-btn-primary rounded-lg py-2 flex items-center justify-center gap-1" onClick={()=>act('equip')}><Hand size={14}/> {tr?'Kuşan':'Equip'}</button>
      </div>
      <div className="text-xs text-center">{tr?'Kahraman seç':'Select hero'}</div>
      <div className="grid grid-cols-3 gap-1.5">{save.party.map(id=>{
        const h=save.heroes[id]; const old=save.inventory.items.find(i=>i.id===h.equipment[item.slot]);
        const diff=Math.round(getHeroEquipmentScore(item)-(old?getHeroEquipmentScore(old):0));
        return <button key={id} onClick={()=>setSelected(id)} className="nw-panel-elevated rounded-lg p-2 text-xs" style={{border:'1px solid '+(heroId===id?'var(--nw-accent)':'var(--nw-border)')}}>{HERO_DEFINITIONS[id].name}<div style={{color:diff>=0?'var(--nw-heal)':'var(--nw-danger)'}}>{diff>=0?'+':''}{diff}</div></button>;
      })}</div>
      <button className="nw-btn-secondary w-full rounded-lg py-2 text-xs" onClick={()=>act('keep')}>{tr?'Sakla ve sonraki':'Keep and continue'}</button>
    </div>
  </div>;
};
