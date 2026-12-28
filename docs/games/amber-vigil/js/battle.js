'use strict';
// World coordinates are independent of the viewport. Events describe contacts to the renderer and mixer.
Arcade.Battle=class{
 constructor(run,emit,random=Math.random){this.run=run;this.emit=emit;this.random=random;this.time=0;this.wave=run.room;this.enemies=[];this.shots=[];this.count=5+this.wave;this.spawned=0;this.spawnAt=0;this.kills=0;this.leaks=0;this.charge=30;this.overdrive=false;this.specialUsed=false;this.specialQueued=false;this.finished=false;this.heroes=run.team.map((u,i)=>({...u,x:144+(i%3)*72,y:253+Math.floor(i/3)*28+(i%2)*9,cd:.16*i,anim:0}));this.boss=this.wave%3===0}
 spawn(){let boss=this.boss&&this.spawned===this.count-1;let k=boss?5:3+(this.spawned%3===1?1:0);
  let max=boss?81+this.wave*22:13+this.wave*3;this.enemies.push({id:this.spawned++,k,boss,x:968,y:250+this.random()*27,h:max,max,v:boss?51:k===4?105:78,hit:0,slow:0,attack:0});this.spawnAt=this.time+.53;if(boss)this.emit('boss',{})}
 impact(hero,enemy){const k=hero.k;const targets=k===1?this.enemies.filter(e=>e.h>0&&Math.abs(e.x-enemy.x)<74):k===2&&hero.grade>1?this.enemies.filter(e=>e.h>0).slice(0,2):[enemy];
  for(const e of targets){const damage=Math.round([10,6,6][k]*(1+.38*(hero.rank-1))*(1+.22*hero.grade)*(1+this.run.damageBonus));e.h-=damage;e.hit=.22;if(k===1)e.slow=.83;this.emit('impact',{x:e.x,y:e.y-40,k,damage});if(e.h<=0){this.kills++;this.charge=Math.min(100,this.charge+13);this.emit('kill',{x:e.x,y:e.y-38,k:e.k})}}
 }
 burst(){if(this.finished||this.charge<100||!this.enemies.some(e=>e.h>0))return false;this.charge=0;this.overdrive=true;this.emit('burst',{});for(let e of this.enemies){if(e.h<=0)continue;e.h-=20+this.wave*2;e.hit=.38;if(e.h<=0){this.kills++;this.emit('kill',{x:e.x,y:e.y-44,k:e.k})}}return true}
 tick(dt){
  if(this.finished)return;this.time+=dt;if(this.spawned<this.count&&this.time>=this.spawnAt)this.spawn();
  for(const e of this.enemies){if(e.h<=0)continue;e.hit=Math.max(0,e.hit-dt);e.slow-=dt;e.x-=dt*e.v*(e.slow>0?.55:1);if(e.x<=106){e.h=0;this.leaks++;if(this.run.shield)this.run.shield--;else this.run.hp=Math.max(0,this.run.hp-(e.boss?3:1));this.emit('breach',{})}}
  if(this.specialQueued&&this.enemies.some(e=>e.h>0)){this.specialQueued=false;this.emit('burst',{});for(const e of this.enemies){if(e.h<=0)continue;e.h-=14+this.wave*2;e.hit=.35;if(e.h<=0){this.kills++;this.emit('kill',{x:e.x,y:e.y-38,k:e.k})}}}
  this.enemies=this.enemies.filter(e=>e.h>0).sort((a,b)=>a.x-b.x);
  this.shots=this.shots.filter(s=>{s.age+=dt;if(s.age<s.ttl)return true;let e=this.enemies.find(e=>e.id===s.target&&e.h>0);if(e)this.impact(s.hero,e);return false});
  for(let hero of this.heroes){hero.anim=Math.max(0,hero.anim-dt);hero.cd-=dt;if(hero.cd>0)continue;let e=this.enemies.find(e=>e.h>0&&e.x-hero.x<[270,465,585][hero.k]);if(!e)continue;
   hero.cd=[.74,1.12,.74][hero.k];hero.anim=.36;
   this.shots.push({hero,k:hero.k,target:e.id,x:hero.x,y:hero.y-43,tx:e.x,ty:e.y-43,age:0,ttl:[.17,.32,.23][hero.k]});this.emit('attack',{k:hero.k})}
  this.charge=Math.min(100,this.charge+dt*7);if(this.charge>=100){this.fullTime=(this.fullTime||0)+dt;if(this.fullTime>.9)this.burst()}else this.fullTime=0;
  if(this.run.hp<=0||(this.spawned===this.count&&!this.enemies.some(e=>e.h>0))){this.finished=true;this.emit('end',{won:this.run.hp>0})}
 }
};
