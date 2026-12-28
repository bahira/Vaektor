'use strict';
Arcade.Reels=class{
 constructor(el,mixer){this.el=el;this.mixer=mixer;this.board=[0,1,2,1,2,0,2,0,1];this.paint(this.board,[])}
 cell(k){let tile=document.createElement('div');tile.className='tile';let img=new Image();img.src='assets/token'+k+'.webp';img.alt='';tile.append(img);return tile}
 paint(grid,lines){this.el.replaceChildren();this.board=grid.slice();let won=new Set(lines.flat());for(let col=0;col<3;col++){let box=document.createElement('div');box.className='reel';for(let r=0;r<3;r++){let i=r*3+col,t=this.cell(grid[i]);if(won.has(i))t.classList.add('pay');box.append(t)}this.el.append(box)}}
 async spin(result){let reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;this.mixer.sound('lever');await Promise.all([...this.el.children].map(async(box,col)=>{
  let strip=document.createElement('div');strip.className='strip';let seq=[...Array.from({length:3},(_,r)=>this.board[r*3+col]),...Array.from({length:5+col*2},()=>Math.floor(Math.random()*3)),...Array.from({length:3},(_,r)=>result.grid[r*3+col])];for(let k of seq)strip.append(this.cell(k));box.replaceChildren(strip);
  let frames=strip.animate([{transform:'translateY(0)'},{transform:'translateY(-'+(seq.length-3)/seq.length*100+'%)'}],{duration:reduced?130:580+col*230,easing:'cubic-bezier(.14,.63,.22,1)',fill:'forwards'});await frames.finished;this.mixer.sound('brake',.72,1+.13*col)}));
  this.paint(result.grid,result.lines);if(result.lines.length)this.mixer.sound('summon',.75);return result}
};
