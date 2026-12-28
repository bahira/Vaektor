'use strict';
Arcade.View=class{
 constructor(config,settings){this.c=config;this.s=settings;this.el={};for(const n of document.querySelectorAll('[id]'))this.el[n.id]=n}
 t(k){return Arcade.text(k,this.s.lang)}
 btn(text,fn,css){let b=document.createElement('button');b.textContent=text;b.onclick=fn;if(css)b.className=css;return b}
 text(id,s){this.el[id].textContent=s}
 render(game){let {run,phase,battle,bonus,paused}=game,t=k=>this.t(k),e=this.el;
 document.documentElement.lang=this.s.lang==='zh'?'zh-Hans':this.s.lang;
 this.text('room',t('room')+'　'+run.room+' / 6'+(run.room%3===0?' · '+t('danger'):''));this.text('loc',t(this.c.locations[run.room-1]));this.text('hp','♥ '+run.hp+'/8'+(run.shield?' · ⛨ '+run.shield:''));this.text('gold','✦ '+run.gold);
 e.hp.title=t('life')+' · '+t('shield');e.gold.title=t('cash');this.text('reelTitle',t('reels'));this.text('crew',t('crew'));this.text('count',run.team.length+' / 6');this.text('stat',t(({ready:'ready',deploy:'ready',rolling:'roll',battle:'combat',loot:'gift',choice:'victory',done:'finished',lost:'lost'})[phase]));
 this.text('action',t(({ready:'spin',deploy:'launch',rolling:'roll',battle:battle?.specialUsed?'combat':'special',loot:'again',choice:'endChoice',done:'new',lost:'retry'})[phase]));e.primary.disabled=paused||['rolling','choice'].includes(phase)||(phase==='battle'&&battle.specialUsed);
 this.text('speed','×'+this.s.speed);e.speed.title=t('speed');this.text('pause',paused?'▶':'Ⅱ');e.pause.setAttribute('aria-label',t(paused?'resume':'paused'));e.settings.title=t('prefs');e.settings.setAttribute('aria-label',t('prefs'));
 this.text('chain',t('auto')+' · '+t(this.s.chain?'on':'off'));e.chain.setAttribute('aria-pressed',this.s.chain);this.text('extra',t('bonus'));e.extra.title=t('bonusD');e.extra.disabled=paused||phase!=='loot'||bonus||run.gold<3;
 this.text('tip',phase==='ready'?t('prep'):phase==='battle'?t('armed'):phase==='loot'?t('gift'):t('help'));
 this.text('story',t(run.ending||('ab'+(run.room<=2?'':run.room<=4?'2':'3'))));
 this.text('cue',paused?t('paused'):game.message?game.message():t(phase==='ready'?'free':'combat'));e.progress.replaceChildren(...Array.from({length:6},(_,i)=>{let n=document.createElement('i');if(i<run.room)n.className='active';return n}));
 e.roster.replaceChildren();run.team.forEach((u,i)=>{let b=this.btn('',()=>game.focus(u.k),'slot rarity'+u.grade);b.setAttribute('aria-pressed',run.focus===u.k);b.disabled=paused||!['ready','loot'].includes(phase);b.title=t('focus')+' · '+this.c.cast[u.k];let im=new Image();im.src='assets/'+this.c.sprite+u.k+'.webp';im.alt='';let txt=document.createElement('div'),name=document.createElement('b'),rank=document.createElement('span');name.textContent=this.c.cast[u.k];rank.textContent=t(['common','rare','epic','legend'][u.grade])+' · '+u.rank;txt.append(name,rank);b.append(im,txt);e.roster.append(b)});
 e.lootbox.hidden=phase!=='loot';e.loot.replaceChildren();this.text('lootTitle',t('gift'));if(phase==='loot')for(let i=0;i<3;i++){let k=['heal','coin','gem'][i],b=this.btn('',()=>game.select(i));b.disabled=paused;b.setAttribute('aria-pressed',game.selection===i);let im=new Image();im.src='assets/token'+(i+3)+'.webp';im.alt='';let txt=document.createElement('div'),name=document.createElement('b'),desc=document.createElement('span');name.textContent=t(k);desc.textContent=t(k+'D');txt.append(name,desc);b.append(im,txt);e.loot.append(b)}
 e.final.replaceChildren();if(phase==='choice')for(let k of ['ring','cut'])e.final.append(this.btn(t(k),()=>game.finish(k),'gold'));
 e.tactics.hidden=!['deploy','loot'].includes(phase);
 e.nudgeLabel.hidden=phase!=='deploy';this.text('nudgeLabel',t('nudge'));e.nudges.replaceChildren();
 if(phase==='deploy')for(let i=0;i<3;i++){let b=this.btn('↑ '+(i+1),()=>game.nudge(i));b.title=t('nudgeD')+' '+(i+1);b.disabled=paused||game.pending?.nudged;e.nudges.append(b)}
 this.text('merge',t('merge'));e.merge.disabled=paused||new Set(run.team.map(u=>u.k)).size===run.team.length;e.merge.onclick=()=>game.merge();
 e.summary.hidden=phase!=='done';this.text('summary',t('summary')+' · '+t('draws')+' '+run.draws+' · '+t('life')+' '+run.hp+'/8');
 this.power(game);this.boss(game);this.settings()}
 power(game){let b=game.battle,n=b?Math.floor(b.charge):0;if(this.lastPower===n&&this.lastPowerPhase===game.phase&&this.lastPowerPause===game.paused&&this.lastPowerLang===this.s.lang)return;this.lastPower=n;this.lastPowerPhase=game.phase;this.lastPowerPause=game.paused;this.lastPowerLang=this.s.lang;this.el.burst.disabled=game.paused||game.phase!=='battle'||n<100;this.el.burst.style.setProperty('--power',n+'%');this.text('burst','✦ '+this.t('burst')+' '+n+'%');this.el.burst.title=this.t('armed')}
 boss(game){const e=this.el,b=game.phase==='battle'&&game.battle.enemies.find(v=>v.boss&&v.h>0);
 e.bossMeter.hidden=!b;if(b){const hp=Math.max(0,b.h/b.max);if(e.bossHealth.value!==hp)e.bossHealth.value=hp}
 this.text('bossLabel',this.t('bossHP'))}
 settings(){let e=this.el,t=k=>this.t(k);this.text('mix',t('mix'));this.text('langLab',t('lang'));this.text('voiceLab',t('voice'));this.text('soundLab',t('sound'));this.text('rules',t('help'));this.text('mute',t('sound')+' · '+t(this.s.muted?'off':'on'));e.voice.options[0].textContent=t('match');e.voice.options[5].textContent=t('off');e.lang.value=this.s.lang;e.voice.value=this.s.voice;e.fx.value=this.s.fx*100;e.music.value=this.s.music*100;e.close.setAttribute('aria-label',t('close'))}
};
