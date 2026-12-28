'use strict';
Arcade.Scene=class{
 constructor(canvas,config){this.canvas=canvas;this.g=canvas.getContext('2d');this.c=config;this.images=new Map();this.fx=[];this.t=0;this.shake=0;this.reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
 this.size=null;this.observer=new ResizeObserver(([entry])=>{this.size=entry.contentRect});this.observer.observe(canvas);
 for(let key of [...config.stages,...Array.from({length:6},(_,i)=>config.sprite+i),...Array.from({length:6},(_,i)=>'token'+i)]){if(this.images.has(key))continue;let im=new Image();im.src='assets/'+key+'.webp';this.images.set(key,im)}}
 image(key,x,y,w,h){let im=this.images.get(key);if(im?.naturalWidth)this.g.drawImage(im,x,y,w,h)}
 impact(kind,data){if(kind==='burst'){this.shake=7;this.fx.push({kind,t:0,ttl:.7})}
 else if(['kill','impact'].includes(kind)){this.fx.push({...data,kind,t:0,ttl:kind==='impact'?.45:.65});if(kind==='kill')this.shake=2.1}
 else if(kind==='summon')this.fx.push({...data,kind,t:0,ttl:1.0})}
 ellipse(x,y,rx,ry,color,outline=false){let g=this.g;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);if(outline){g.strokeStyle=color;g.lineWidth=2;g.stroke()}else{g.fillStyle=color;g.fill()}}
 sprite(k,x,y,size,angle,hit=0){let g=this.g;g.save();g.translate(x,y);g.rotate(angle);if(hit>.09)g.filter='brightness(1.6)';this.image(this.c.sprite+k,-size*.5,-size,size,size);g.restore()}
 draw(run,battle,phase,dt){const g=this.g,cv=this.canvas;let bounds=this.size||cv.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.75);let w=Math.max(1,Math.round(bounds.width*dpr)),h=Math.max(1,Math.round(bounds.height*dpr));if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  g.setTransform(w/1000,0,0,h/330,0,0);this.t+=dt;this.shake=Math.max(0,this.shake-dt*24);g.save();if(!this.reduced&&this.shake)g.translate(Math.sin(this.t*68)*this.shake,0);
  g.fillStyle='#171525';g.fillRect(-8,0,1016,330);this.image(this.c.stages[Math.min(run.room-1,5)],-6,-4,1012,338);
  const grad=g.createLinearGradient(0,0,0,330);grad.addColorStop(0,'#0c0b1c88');grad.addColorStop(.42,'#0b0a1408');grad.addColorStop(1,'#08091469');g.fillStyle=grad;g.fillRect(0,0,1000,330);
  for(let i=0;i<22;i++){let x=(i*83+this.t*11)%1020,y=298-(i*59+this.t*(6+i%5))%280;g.fillStyle=i%2?'#ffd78894':'#ffadcf75';g.fillRect(x,y,2,2)}
  let heroes=battle?.heroes??run.team.map((u,i)=>({...u,x:144+i%3*72,y:253+Math.floor(i/3)*28+i%2*9,anim:0}));
  for(let hero of heroes){let size=116+Math.min(4,hero.rank)*3,hit=Math.sin(Math.PI*Math.min(1,hero.anim/.36));let x=hero.x+(hero.k===0?55:8)*hit;
   this.ellipse(hero.x,hero.y,33,6,'#110e1cb0');if(hero.grade)this.ellipse(hero.x,hero.y,33,6,['','#71deff','#d992ff','#ffd172'][hero.grade],true);
   this.sprite(hero.k,x,hero.y+Math.sin(this.t*2.8+hero.x)*1.3,size,hero.anim>0?.06*hit:.008*Math.sin(this.t*2))}
  let enemies=battle?.enemies??[{x:835,y:262,k:run.room%3===0?5:3,boss:run.room%3===0,h:1,max:1,hit:0}];
  for(let e of enemies){if(e.h<=0)continue;let size=e.boss?176:100;let bob=Math.sin(this.t*(battle?8:2)+e.x*.02);this.ellipse(e.x,e.y,32,5,'#130b1d99');this.sprite(e.k,e.x,e.y+bob*2,size,bob*.035,e.hit);if(battle){g.fillStyle='#251722';g.fillRect(e.x-25,e.y-size-6,50,4);g.fillStyle=e.boss?'#ffb653':'#f68599';g.fillRect(e.x-25,e.y-size-6,50*e.h/e.max,4)}}
  if(battle)for(let s of battle.shots){let u=s.age/s.ttl,x=s.x+(s.tx-s.x)*u,y=s.y+(s.ty-s.y)*u-Math.sin(u*Math.PI)*(s.k===2?25:9);g.save();g.translate(x,y);g.rotate(s.k===2?u*6:-.3);g.shadowColor=this.c.colors[s.k];g.shadowBlur=6;this.image('token'+s.k,-16,-16,32,32);g.restore()}
  this.effects(dt);g.restore()}
 effects(dt){let g=this.g;for(let f of this.fx){f.t+=dt;let u=Math.min(1,f.t/f.ttl);g.save();g.globalAlpha=1-u;let col=this.c.colors[(f.k||0)%3];
  if(f.kind==='burst'){g.fillStyle='#ffe7ac55';g.fillRect(0,0,1000,330);for(let j=0;j<5;j++){g.strokeStyle=col;g.lineWidth=5;g.beginPath();g.moveTo(0,200+j*12);g.quadraticCurveTo(500,-50+j*45,1000,260-j*23);g.stroke()}}
  else if(f.kind==='summon'){this.ellipse(f.x,255-70*u,42,7,'#ffe0a6',true);for(let j=0;j<11;j++)this.ellipse(f.x+Math.sin(j*4+u)*36,252-u*127-j%4*8,2,3,'#ffe5ae')}
  else{let x=f.x,y=f.y;for(let j=0;j<9;j++){let a=j*2.4,r=9+u*(f.kind==='kill'?58:31);g.strokeStyle=col;g.lineWidth=2;g.beginPath();g.moveTo(x+Math.cos(a)*r,y+Math.sin(a)*r);g.lineTo(x+Math.cos(a)*(r+8),y+Math.sin(a)*(r+8));g.stroke()}
  if(f.damage){g.font='bold 18px Georgia';g.fillStyle='#fff5d8';g.fillText(f.damage,x+5,y-20-u*35)}}g.restore()}this.fx=this.fx.filter(f=>f.t<f.ttl)}
};
