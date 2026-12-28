'use strict';
Arcade.Mixer=class{
 constructor(settings){this.settings=settings;this.unlocked=false;this.music=null;this.track='';this.lastVoice=-10000;this.vo=null;this.pool=new Map()}
 unlock(){this.unlocked=true}
 sound(key,volume=.7,pitch=1){if(!this.unlocked||this.settings.muted||document.hidden)return;let list=this.pool.get(key)||[];let a=list.find(s=>s.paused||s.ended);if(!a){if(list.length>=4)return;a=new Audio('assets/'+key+'.mp3');list.push(a);this.pool.set(key,list)}a.currentTime=0;a.volume=Math.min(1,volume*this.settings.fx);a.playbackRate=pitch;a.play().catch(()=>{})}
 score(key){if(!this.unlocked||this.settings.muted||document.hidden){this.music?.pause();return}
  if(key!==this.track){this.music?.pause();this.music=new Audio('assets/'+key+'.mp3');this.music.loop=true;this.track=key}
  this.music.volume=this.settings.music*(this.vo && !this.vo.paused ? .45 : 1);if(this.music.paused)this.music.play().catch(()=>{})}
 voice(id,force=false){if(this.settings.muted||!this.unlocked||this.settings.voice==='off'||document.hidden||(!force&&performance.now()-this.lastVoice<4500))return;
  this.lastVoice=performance.now();this.vo?.pause();let lang=this.settings.voice==='auto'?this.settings.lang:this.settings.voice;
  let a=new Audio('assets/'+lang+id+'.mp3');this.vo=a;a.volume=.8;if(this.music)this.music.volume=this.settings.music*.4;a.onended=()=>{if(this.music&&this.vo===a)this.music.volume=this.settings.music};a.play().catch(()=>{})}
 hush(){this.music?.pause();this.vo?.pause();for(const list of this.pool.values())list.forEach(a=>a.pause())}
};
