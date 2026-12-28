'use strict';
Arcade.Store=class{
 constructor(id){this.prefix='reel-theatre.1.'+id+'.'}
 read(key){try{return JSON.parse(localStorage.getItem(this.prefix+key))}catch{return null}}
 write(key,value){try{localStorage.setItem(this.prefix+key,JSON.stringify(value))}catch{}}
 save(run,phase,bonus,pending,selection){const {room,hp,team,gold,focus,missed,draws,applause,drops,damageBonus,shield,ending,choice}=run;
 this.write('chapter',{run:{room,hp,team,gold,focus,missed,draws,applause,drops,damageBonus,shield,ending,choice},phase,bonus,pending,selection})}
 restore(run){let s=this.read('chapter');if(!s||!['ready','deploy','loot','choice','done','lost'].includes(s.phase)||!(s.run?.room>=1&&s.run.room<=6)||!Array.isArray(s.run.team)||!s.run.team.length||s.run.team.length>6)return null;
 if(s.run.team.some(u=>![0,1,2].includes(u.k)||!Number.isFinite(u.rank)))return null;
 Object.assign(run,s.run);return s}
};
