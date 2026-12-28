'use strict';
class ArcadeGame {
 constructor(config,store,settings,run,view,mixer,scene,reels){Object.assign(this,{config,store,settings,run,view,mixer,scene,reels});this.phase='ready';this.selection=2;this.bonus=false;this.paused=false;this.battle=null;this.message=null;this.idle=0;this.hidden=false;let saved=store.restore(run);if(saved)this.message=()=>this.view.t('hold');if(saved){this.phase=saved.phase;this.bonus=saved.bonus;this.pending=saved.pending;this.selection=saved.selection??this.selection; if(this.pending)this.reels.paint(this.pending.grid,this.pending.lines)}this.bind();this.refresh();this.last=performance.now();requestAnimationFrame(now=>this.frame(now))}
 refresh(){this.view.render(this);if(this.paused||this.view.el.dialog.open||document.hidden)this.mixer.hush();else this.mixer.score(this.phase==='battle'?'battle':'tavern')}
 checkpoint(){this.store.save(this.run,this.phase,this.bonus,this.pending,this.selection)}
 focus(k){if(this.paused||!['ready','loot'].includes(this.phase))return;this.run.focus=this.run.focus===k?null:k;this.mixer.sound('coin',.3);this.checkpoint();this.refresh()}
 select(i){if(this.phase!=='loot'||this.paused)return;this.selection=i;this.idle=0;this.checkpoint();this.mixer.sound('coin',.38);this.refresh()}
 async roll(extra=false){if(this.paused||this.view.el.dialog.open)return;if(extra){if(this.phase!=='loot'||this.bonus||this.run.gold<3)return;this.run.gold-=3;this.bonus=true}else if(this.phase!=='ready')return;
  this.phase='rolling';this.battle=null;this.message=()=>this.view.t('roll');this.refresh();let res=this.run.roll();await this.reels.spin(res);
  let best=res.recruits.slice().sort((a,b)=>b.grade-a.grade)[0];this.message=()=>best?(res.jackpot?this.view.t('jackpot')+' · ':'')+this.config.cast[best.k]+' · '+this.view.t(['common','rare','epic','legend'][best.grade])+(res.recruits.length>1?' ×'+res.recruits.length:''):this.view.t('nomatch');
  if(best){this.scene.impact('summon',{x:180+(this.run.team.length%3)*65});this.mixer.voice(best.grade>=2?1:0,true)}
  if(extra){this.phase='loot';this.idle=0;this.checkpoint()}else {this.phase='deploy';this.pending={grid:res.grid,lines:res.lines,nudged:false};this.idle=0;this.checkpoint()}
  this.refresh()}
 event(kind,data){this.scene.impact(kind,data);if(kind==='attack'){this.mixer.sound(['sword','ice','bow'][data.k],.46)}
  if(kind==='boss')this.mixer.voice(3);if(kind==='burst'){this.mixer.sound('boom',.84);this.mixer.voice(6+this.run.room%3)}
  if(kind==='breach'){this.mixer.sound('brake',.72,.7);this.view.text('hp','♥ '+this.run.hp+'/8')}
  if(kind==='end'){this.phase=!data.won?'lost':this.run.room===6?'choice':'loot';this.selection=this.run.hp<=4?0:2;this.bonus=false;this.idle=0;
   this.message=()=>this.view.t(data.won?'kills':'lost')+(data.won?' · '+this.battle.kills+'/'+this.battle.count:'');if(data.won)this.run.gold+=1;
   this.mixer.sound(data.won?'coin':'boom');const _avKey=this.run.room+':'+(this.run.draws||0)+':'+(data.won?'w':'l');if(this._lastEmitKey!==_avKey){this._lastEmitKey=_avKey;const _avBoss=Boolean(data.won&&(this.run.room===6||this.run.room%3===0));window.__AMBER_PORTAL__?.emit({type:data.won?'win':'loss',score:this.run.room*100+this.battle.kills*10,won:Boolean(data.won),gp:data.won?(_avBoss?45:20):5,bossDefeated:_avBoss,label:'Encounter '+this.run.room+(data.won?' cleared':' lost')})}this.checkpoint();this.refresh()}}
 deploy(){
  this.phase='battle';this.pending=null;this.idle=0;
  this.battle=new Arcade.Battle(this.run,(kind,data)=>this.event(kind,data));this.refresh();
 }
 nudge(col){
  if(this.paused||this.phase!=='deploy'||!this.pending||this.pending.nudged)return;
  const {grid,lines}=this.pending;
  const previous=new Set(lines.map(line=>line.join(",")+":"+grid[line[0]]));
  [grid[col],grid[col+3],grid[col+6]]=[grid[col+3],grid[col+6],grid[col]];
  const paths=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const extra=paths.filter(p=>p.every(i=>grid[i]===grid[p[0]])&&!previous.has(p.join(",")+":"+grid[p[0]]));
  this.run.recruit(extra.map(p=>({k:grid[p[0]],grade:0})));
  this.pending.nudged=true;this.idle=0;this.pending.lines=extra;this.reels.paint(grid,extra);
  this.message=extra.length?()=>this.config.cast[grid[extra[0][0]]]+' +'+extra.length:()=>this.view.t('saved');
  this.mixer.sound(extra.length?'summon':'brake');this.checkpoint();this.refresh();
 }
 merge(){
  if(this.paused||!['deploy','loot'].includes(this.phase)||!this.run.merge())return;
  this.idle=0;this.mixer.sound('coin');this.checkpoint();this.refresh();
 }
 primary(){if(this.paused||this.view.el.dialog.open)return;if(this.phase==='ready')return this.roll();if(this.phase==='deploy')return this.deploy();if(this.phase==='battle')return this.salvo();if(this.phase==='loot'){this.run.reward(this.selection);this.run.completeRoom();this.phase='ready';this.bonus=false;this.battle=null;this.checkpoint();return this.roll()}
 if(this.phase==='done'){this.run.reset();this.phase='ready'}else if(this.phase==='lost'){this.run.hp=8;this.run.shield=1;this.phase='ready'}else return;
 this.battle=null;this.message=null;this.bonus=false;this.checkpoint();this.refresh()}
 salvo(){if(!this.battle||this.battle.specialUsed)return;this.battle.specialUsed=true;this.battle.specialQueued=true;this.mixer.sound('coin',.55);this.refresh()}
 finish(k){if(this.phase!=='choice'||this.paused)return;this.run.ending=k+'End';this.phase='done';this.message=()=>this.view.t('finished');this.checkpoint();this.mixer.voice(4,true);if(this._lastFinishDraws!==this.run.draws){this._lastFinishDraws=this.run.draws;window.__AMBER_PORTAL__?.emit({type:'complete',score:600+this.run.applause*20+this.run.gold*5+this.run.hp*25,won:true,gp:80,bossDefeated:false,label:'Amber Vigil complete ('+k+')'})}this.refresh()}
 savePrefs(){this.store.write('settings',this.settings)}
 bind(){let e=this.view.el,s=this.settings;
 const wake=()=>{this.mixer.unlock();this.mixer.score(this.phase==='battle'?'battle':'tavern')};
 document.addEventListener('pointerdown',wake,{once:true});document.addEventListener('keydown',wake,{once:true});
 e.primary.onclick=()=>this.primary();e.extra.onclick=()=>this.roll(true);e.burst.onclick=()=>this.battle?.burst();
 e.chain.onclick=()=>{s.chain=!s.chain;this.idle=0;this.savePrefs();this.refresh()};e.speed.onclick=()=>{s.speed=s.speed===1?2:1;this.savePrefs();this.refresh()};
 e.pause.onclick=()=>{if(this.phase==='rolling')return;this.paused=!this.paused;this.refresh();if(this.paused)this.mixer.hush()};
 e.settings.onclick=()=>{e.dialog.showModal();this.mixer.hush()};e.close.onclick=()=>e.dialog.close();e.dialog.onclose=()=>{if(!this.paused)this.refresh()};
 e.lang.onchange=()=>{s.lang=e.lang.value;this.savePrefs();this.refresh()};e.voice.onchange=()=>{s.voice=e.voice.value;this.savePrefs();this.mixer.voice(0,true)};
 e.mute.onclick=()=>{s.muted=!s.muted;if(s.muted)this.mixer.hush();this.savePrefs();this.refresh()};
 for(let k of ['fx','music'])e[k].oninput=()=>{s[k]=+e[k].value/100;this.savePrefs();this.mixer.score(this.phase==='battle'?'battle':'tavern')};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)this.mixer.hush();else if(!this.paused&&!e.dialog.open)this.refresh();this.last=performance.now()});window.addEventListener('blur',()=>{this.mixer.hush()});window.addEventListener('pagehide',()=>{this.mixer.hush()});window.addEventListener('focus',()=>{if(!document.hidden&&!this.paused&&!e.dialog.open)this.refresh();this.last=performance.now()});
 document.addEventListener('keydown',ev=>{if(ev.repeat||e.dialog.open||ev.altKey||ev.ctrlKey||ev.metaKey)return;if((ev.code==='Space'||ev.code==='Enter')&&ev.target.tagName!=='BUTTON'&&ev.target.tagName!=='A'){ev.preventDefault();this.primary()}if(/^Digit[1-3]$/.test(ev.code)&&this.phase==='loot')this.select(Number(ev.code.slice(-1))-1)})}
 frame(now){let dt=Math.min(.05,(now-this.last)/1000);this.last=now;let active=!document.hidden&&!this.paused&&!this.view.el.dialog.open;if(active){let step=dt*this.settings.speed;if(this.phase==='battle'){this.battle.tick(step);this.idle+=step;if(this.phase==='battle'&&this.idle>2.2){this.view.text('cue',this.view.t('kills')+' · '+this.battle.kills+'/'+this.battle.count)}this.view.power(this);this.view.boss(this)}
 else if(this.phase==='deploy'||(this.phase==='loot'&&this.settings.chain)){this.idle+=dt;const delay=this.phase==="deploy"&&!this.settings.chain?4:2.3;const left=Math.ceil(delay-this.idle);if(left!==this.lastCountdown){this.lastCountdown=left;this.view.text('cue',this.view.t('countdown')+' '+Math.max(0,left)+' s')}if(this.idle>=delay)this.primary()}}
 if(!document.hidden)this.scene.draw(this.run,this.battle,this.phase,active?dt:0);requestAnimationFrame(t=>this.frame(t))}
}
{
 const c=Arcade.config,store=new Arcade.Store(c.id),prefs=Object.assign({lang:'en',voice:'auto',muted:false,fx:.75,music:.4,chain:false,speed:1},store.read('settings')||{});
 const mixer=new Arcade.Mixer(prefs),view=new Arcade.View(c,prefs);
 window.game=new ArcadeGame(c,store,prefs,new Arcade.Run(new Arcade.Oracle()),view,mixer,new Arcade.Scene(view.el.canvas,c),new Arcade.Reels(view.el.board,mixer));
}
