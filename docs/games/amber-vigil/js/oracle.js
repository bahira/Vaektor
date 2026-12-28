'use strict';
// Pure draw resolution. Simulation tests inject a seeded random source.
Arcade.Oracle = class {
 constructor(random=Math.random){this.random=random}
 roll(team,focus,opening,pity){
  const symbol=()=>Math.floor(this.random()*(focus===null?3:4));
  const grid=Array.from({length:9},()=>{const k=symbol();return k===3?focus:k});
  if(opening||pity){const row=opening?1:Math.floor(this.random()*3);grid.fill(opening?1:grid[row*3],row*3,row*3+3)}
  const paths=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const lines=paths.filter(p=>p.every(i=>grid[i]===grid[p[0]]));
  const jackpot=grid.every(v=>v===grid[0]);
  const recruits=lines.map((p,i)=>{let n=this.random();let grade=jackpot&&i===0?3:opening&&i===0?1:n<.045?3:n<.19?2:n<.49?1:0;return {k:grid[p[0]],grade}});
  return {grid,lines,recruits,jackpot};
 }
};
