'use strict';
Arcade.Run = class {
 constructor(oracle){this.oracle=oracle;this.reset()}
 reset(){this.room=1;this.hp=8;this.gold=3;this.team=[{k:0,rank:1,grade:0},{k:2,rank:1,grade:0}];this.focus=null;this.missed=false;this.draws=0;this.applause=0;this.drops=[];this.damageBonus=0;this.shield=0;this.ending='';this.choice=null}
 roll(){let opening=this.draws===0;let r=this.oracle.roll(this.team,this.focus,opening,this.missed);this.draws++;this.missed=!r.lines.length;if(this.missed)this.gold+=2;
  this.recruit(r.recruits);return r}
 recruit(recruits){for(let u of recruits){if(this.team.length<6)this.team.push({...u,rank:1});else{let target=this.team.filter(t=>t.k===u.k).sort((a,b)=>a.rank-b.rank)[0]||this.team[0];target.rank++;target.grade=Math.max(target.grade,u.grade)}}
  this.applause+=recruits.reduce((v,u)=>v+1+u.grade,0)}
 reward(which){this.choice=which;this.drops.push(which);if(which===0){this.hp=Math.min(8,this.hp+3);this.shield++}if(which===1){this.gold+=3;this.damageBonus+=.08}if(which===2){let target=this.team.reduce((a,b)=>a.rank<b.rank?a:b);target.rank++;this.damageBonus+=.04}}
 merge(){
  const index=this.team.findIndex((u,i)=>this.team.some((v,j)=>j>i&&v.k===u.k));
  if(index<0)return false;
  const target=this.team[index], second=this.team.findIndex((u,i)=>i>index&&u.k===target.k);
  const donor=this.team.splice(second,1)[0];
  target.rank+=donor.rank;target.grade=Math.max(target.grade,donor.grade);
  return true;
 }
 completeRoom(){this.gold+=2;this.room++}
};
