const el = id => document.getElementById(id);
const canvasFor = id => /** @type {HTMLCanvasElement} */ (el(id));
const far = canvasFor('far'), near = canvasFor('near'), routes = canvasFor('routes');
const toggle = el('motion'), flag = el('flag');
const smallScreen=matchMedia('(max-width:740px)');
const media = matchMedia('(prefers-reduced-motion: reduce)');
const tau = Math.PI * 2, {sin, cos, min, max} = Math;
let paused = media.matches, target = 1, cross = 1, clock = 0, last = 0, raf = 0;
let filmMode = false;
let heroVisible = true, exampleVisible = false, width = 0, height = 0;
// All positions are in theatre coordinates. Keep scroll sampling and hit testing
// independent from canvas painting so neither forces a layout after DOM writes.
const hero=el('top'), theatre=near.parentElement;
let heroStart=0, heroHeight=1, theatreLeft=0, theatreTop=0;
let scrollBlend=0, flagX=NaN, flagY=NaN, flagSize=0, flagHovered=false, flagFocused=false;
let nextFrame=0;
const damp=(current,goal,rate,dt)=>current+(goal-current)*(1-Math.exp(-rate*dt));
function measureHero(){
  const bounds=hero.getBoundingClientRect(), stage=theatre.getBoundingClientRect();
  heroStart=bounds.top+window.scrollY;heroHeight=Math.max(1,bounds.height);
  theatreLeft=stage.left;theatreTop=stage.top+window.scrollY;
}
function scrollGoal(){
  const progress=clip((window.scrollY-heroStart)/heroHeight);
  return progress*progress*(3-2*progress);
}
let aimX = .5, aimY = .5, mx = .5, my = .5, influence = 0, hovering = false;
const clip = x => min(1, max(0,x));
let seed = 7701;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const deposits = Array.from({length:145},()=>({
  angle:random()*tau, lane:random()-.5, lift:random()+random()-1,
  spin:random()*tau, speed:random()*.65+.75, size: .4+random()**3*1.15
}));
const dust = Array.from({length:280},()=>[random(), random(), random()]);
function disc(c,x,y,r,color) {
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
}
// Cache a turntable of minted faces. The edge and the face have separate reflections.
const tokenFrames = new Map();
function token(angle, alert) {
  const idx = Math.round((.5+.5*cos(angle))*28);
  const key = idx+(alert?32:0);
  if (tokenFrames.has(key))return tokenFrames.get(key);
  const map = document.createElement('canvas');
  map.width = map.height = 192;
  const c = map.getContext('2d');
  const depth = .14+.84*idx/28, bevel = 19*Math.sqrt(1-depth*depth);
  const colors = alert ?
    ['#530900','#b61e13','#ff4937','#ff9c80','#fff5de'] :
    ['#0a0b0b','#484c4f','#989da0','#d7ddda','#ffffff'];
  function metal(a,b,x,y,stops) {
    const g=c.createLinearGradient(a,b,x,y);
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),colors[v]));
    return g;
  }
  c.translate(96,96);
  const rim=metal(0,-82,0,82,[1,4,2,0,1,3,4,2,0]);
  for(let i=0;i<=bevel;i+=1){
    c.beginPath();c.ellipse(i-bevel/2,0,83*depth,83,0,0,tau);
    c.fillStyle=rim;c.fill();
  }
  c.strokeStyle=colors[0];c.lineWidth=1.25;c.globalAlpha=.55;
  for(let i=-1.48;i<1.5;i+=.075) {
    const x=-cos(i)*83*depth, y=sin(i)*83;
    c.beginPath();c.moveTo(x-bevel/2,y);c.lineTo(x+bevel/2,y);c.stroke();
  }
  c.globalAlpha=1;c.translate(bevel/2,0);c.scale(depth,1);
  disc(c,0,0,83,metal(-60,-70,25,85,[4,3,1,4,2,0]));
  disc(c,0,0,78,metal(-55,-58,30,76,[2,4,2,1,3,4]));
  disc(c,0,0,69,metal(-36,-62,42,61,[0,1,3,4]));
  disc(c,0,0,65,metal(-70,-55,76,60,[3,2,1,2,3,2]));
  c.rotate(-.32);
  for(const offset of [3,0]) {
    const color=offset?colors[3]:colors[0];
    c.beginPath();c.moveTo(-43,-21+offset);c.bezierCurveTo(0,-21+offset,0,21+offset,43,21+offset);
    c.moveTo(-43,21+offset);c.bezierCurveTo(0,21+offset,0,-21+offset,43,-21+offset);
    c.lineWidth=12;c.strokeStyle=color;c.stroke();
  }
  const light=c.createLinearGradient(-92,0,92,0);
  const glint=.16+.65*idx/28;
  light.addColorStop(glint-.15,'#ffffff00');light.addColorStop(glint,'#ffffff77');light.addColorStop(glint+.16,'#ffffff00');
  disc(c,0,0,81,light);
  tokenFrames.set(key,map);
  return map;
}
function mint(c,x,y,size,angle,tilt,alert=false) {
  c.save();c.translate(x,y);c.rotate(tilt);c.drawImage(token(angle,alert),-size/2,-size/2,size,size);c.restore();
}
function resize(){
  for(const canvas of [near,far,routes]){
    const ratio = min(devicePixelRatio,1.75,2400/max(1,canvas.clientWidth));
    const cw=Math.round(canvas.clientWidth*ratio),ch=Math.round(canvas.clientHeight*ratio);
    if(canvas.width!==cw||canvas.height!==ch){
      canvas.width=cw;canvas.height=ch;
    }
    canvas.getContext('2d').setTransform(ratio,0,0,ratio,0,0);
  }
  width=near.clientWidth;height=near.clientHeight;
  measureHero();scrollBlend=paused?0:scrollGoal();flagX=flagY=NaN;
  if(!filmMode)paint(true);
}
// A machined token. Cache the engraved face separately from its projected edge.
function engravedFace() {
  const image = document.createElement('canvas');
  image.width=image.height=1024;
  const c=image.getContext('2d');
  c.translate(512,512);
  const steel=c.createLinearGradient(-293,-407,341,374);
  ['#444847','#f6f9f1','#7b8384','#121516','#abb1b4','#424749','#131514','#eff4ed','#636b68'].forEach((v,i)=>steel.addColorStop(i/8,v));
  disc(c,0,0,500,steel);
  disc(c,0,0,488,'#161819');
  for(let i=0;i<160;i++){
    c.rotate(tau/160);c.fillStyle=steel;c.fillRect(-3,463,6,i%5?15:21);
  }
  disc(c,0,0,459,steel);disc(c,0,0,453,'#101212');
  const black=c.createLinearGradient(-120,-468,176,469);
  ['#3b4041','#0a0b0e','#262a2b','#0c0d10','#333834'].forEach((v,i)=>black.addColorStop(i/4,v));
  disc(c,0,0,448,black);
  function inscription(txt,angle){
    const lower=angle!==0;
    c.save();c.rotate(angle);c.font='bold 36px Arial';c.textAlign='center';
    for(let i=0;i<txt.length;i++){
      c.save();c.rotate((i-(txt.length-1)/2)*.089*(lower?-1:1));
      if(lower){c.translate(0,-815);c.rotate(Math.PI);}
      c.fillStyle='#000';c.fillText(txt[i],0,-389);c.fillStyle='#cdd2cd';c.fillText(txt[i],0,-392);c.restore();
    }
    c.restore();
  }
  inscription('CREDITDIFF',0);inscription('STELLAR',Math.PI);
  for(let i=0;i<2;i++){
    c.rotate(Math.PI);disc(c,408,0,12,'#bbff37');
    for(const sign of [-1,1]){
      c.beginPath();c.arc(0,0,408,sign*.12,sign*.95,sign<0);c.strokeStyle='#8a908d';c.lineWidth=3;c.stroke();
    }
  }
  disc(c,0,0,367,steel);disc(c,0,0,359,'#040608');disc(c,0,0,350,black);
  for(let j=0;j<34;j++){
    c.beginPath();c.arc(0,0,345-j*6,0,tau);c.lineWidth=1.6;c.strokeStyle='#bcc4b521';c.stroke();
  }
  for(let i=0;i<64;i++){
    c.beginPath();
    for(let j=0;j<=184;j++){
      const a=tau*j/184, r=277+61*cos(8*a+i*.1);
      c.lineTo(r*cos(a),r*sin(a));
    }
    c.strokeStyle='#a6b3a824';c.lineWidth=1;c.stroke();
  }
  const enamel=c.createLinearGradient(-225,-210,182,196);
  enamel.addColorStop(0,'#edffb9');enamel.addColorStop(.36,'#c2ff40');enamel.addColorStop(.84,'#99e814');enamel.addColorStop(1,'#deff88');
  c.lineWidth=76;
  for(const [j,color] of /** @type {[number, string|CanvasGradient][]} */ ([[24,'#030504'],[16,'#506815'],[9,'#86af1d'],[0,enamel]])){
    c.strokeStyle=color;
    for(const sign of [1,-1]){
      c.beginPath();c.moveTo(-229,j-116*sign);c.bezierCurveTo(-12,j-116*sign,12,j+116*sign,229,j+116*sign);c.stroke();
    }
  }
  return image;
}
const face=engravedFace();
function medal(c,x,y,r,yaw,roll,t){
  c.save();c.translate(x,y);c.rotate(roll);c.scale(r/500,r/500);
  const depth=cos(yaw), edge=100*sin(yaw);
  const chrome=c.createLinearGradient(0,-500,0,500);
  ['#080a08','#cbd4cd','#454949','#111213','#acb2ae','#fff','#a8adaa','#1f2222','#484f50','#ebeee9','#232827'].forEach((v,i)=>chrome.addColorStop(i/10,v));
  c.beginPath();c.ellipse(0,0,500*depth,500,0,-Math.PI/2,Math.PI/2);
  c.ellipse(-edge,0,500*depth,500,0,Math.PI/2,Math.PI*1.5);c.fillStyle=chrome;c.fill();
  for(let i=-64;i<=64;i++){
    const a=i*Math.PI/130,px=-500*depth*cos(a),py=500*sin(a);
    c.fillStyle='#020303a6';c.fillRect(px-edge,py,edge,5*cos(a));
    c.fillStyle='#ffffff54';c.fillRect(px-edge,py+5*cos(a),edge,1.7*cos(a));
  }
  c.scale(depth,1);c.drawImage(face,-512,-512,1024,1024);
  const gx=430*sin(t*.75-.53);const light=c.createLinearGradient(gx-340,-125,gx+340,125);
  light.addColorStop(0,'#ffffff00');light.addColorStop(.45,'#e6f5ff24');light.addColorStop(.55,'#ffffff2a');light.addColorStop(1,'#ffffff00');
  disc(c,0,0,496,light);c.restore();
}
function aura(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,'#00000000');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function flare(c,x,y,s){
  aura(c,x,y,s,'#d1ff68a0');disc(c,x,y,s*.084,'#fff');
  const grad=c.createLinearGradient(x-s,y,x+s,y);
  grad.addColorStop(0,'#cfff5700');grad.addColorStop(.5,'#ffffff');grad.addColorStop(1,'#cfff5700');
  c.fillStyle=grad;c.fillRect(x-s,y-.7,2*s,1.4);
}

// Split each inclined orbit at the coin plane, drawing its far half behind the token.
function drawOrbit(){
  const back=far.getContext('2d'), front=near.getContext('2d');
  const w=width,h=height,t=clock,phone=smallScreen.matches;
  if(w<1||h<1)return;
  const follow=paused?0:scrollBlend;
  const r=min(h*(phone ? .252 : .266),w*(phone ? .235 : .202));
  const cx=w*(phone?.502:.512)+r*(mx-.5)*.14,cy=h*(phone?.447:.46)+r*(.04*sin(t*1.16)+(my-.5)*.1-.21*follow);
  const axis=(phone?-.33:-.39)+.052*sin(t*.49)+.115*(my-.5)+.09*follow;
  const sz=max(40,r*.42);
  // The flagged coin moves on a short, calm arc. When the pointer leaves the
  // callout, its anchor eases back into motion instead of jumping to the orbit.
  const ax=cx+r*((phone?-.95:-.86)+.075*sin(t*.72)-.20*follow);
  const ay=cy+r*((phone?1.22:1.16)+.045*cos(t*.72)-.07*follow);
  if(!Number.isFinite(flagX)){flagX=ax;flagY=ay;}
  const hold=(flagHovered||flagFocused)&&Math.abs(follow-scrollGoal())<.012;
  const dt=paintDelta;
  if(!hold||paused){flagX=paused?ax:damp(flagX,ax,12,dt);flagY=paused?ay:damp(flagY,ay,12,dt);}
  const xFlag=flagX,yFlag=flagY;
  // Keep silver deposits away from the marked coin and its label.
  const foregroundVisibility=(x,y,size)=>{
    const distance=Math.hypot(x-xFlag,y-yFlag);
    const coinClear=clip((distance-(sz+size)*.48)/max(18,r*.22));
    const labelLeft=xFlag+sz*.60, labelRight=labelLeft+(phone?168:215);
    const dx=max(labelLeft-x,0,x-labelRight);
    const dy=max(Math.abs(y-yFlag)-(phone?24:32),0);
    const labelClear=clip((Math.hypot(dx,dy)-size*.48)/max(12,sz*.45));
    const alpha=coinClear*labelClear;
    return alpha*alpha*(3-2*alpha);
  };
  back.clearRect(0,0,w,h);front.clearRect(0,0,w,h);
  aura(back,cx,cy,r*2.05,'#b1fa3447');aura(back,cx+r*.73,cy-r*.57,r*1.65,'#c4d1ce25');
  for(const [a,b,s] of dust){
    const x=((a+t*.002*s)%1)*w+(mx-.5)*30*s,y=(b*.85+.05)*h+(my-.5)*30*s;
    back.globalAlpha=(.49+.33*sin(a*35+t*1.6))*s;
    back.fillStyle='#f4f4e9';back.fillRect(x,y,1+s,1+s);
    if(s>.973){back.fillRect(x-3,y+.5,8,1);back.fillRect(x+.5,y-3,1,8);}
  }
  back.globalAlpha=1;
  function project(a,lane=0,offset=0){
    const z=sin(a),u=cos(a)*r*(2.19+lane*.84),v=z*r*(.73+lane*.39)+offset*r;
    const tilt=axis+lane*.18;
    return [cx+u*cos(tilt)-v*sin(tilt),cy+u*sin(tilt)+v*cos(tilt),z];
  }
  for(let k=0;k<16;k++){
    const l=(k-7)*.086;
    for(const side of [0,1]){
      const c=side?back:front;
      c.beginPath();
      const tilt=axis+l*.18,offset=.018*sin(t*.66+l*4)*r;
      c.ellipse(cx-offset*sin(tilt),cy+offset*cos(tilt),r*(2.19+l*.84),r*(.73+l*.39),tilt,Math.PI*side,Math.PI*(side+1));
      c.strokeStyle=k===7?'#c3ff5591':k%4===0?'#dde7e039':'#b4f35123';
      c.lineWidth=k===7?1.25:.8;c.stroke();
    }
  }
  for(let j=0;j<160;j++){
    const a=tau*j/160-.057*t,[x,y,z]=project(a,.73);
    const c=z<0?back:front;c.strokeStyle=j%8?'#ebffcb45':'#daffa48a';
    const len=j%8?r*.023:r*.055;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+cos(a+axis)*len,y+sin(a+axis)*len);c.stroke();
  }
  for(let j=0;j<5;j++){
    const a=tau*((j/5+t*.054)%1),lane=(j-2)*.26;
    const [x,y,z]=project(a,lane),c=z<0?back:front;
    for(let i=0;i<31;i++){
      const [qx,qy]=project(a-.009*i,lane);
      c.globalAlpha=(1-i/31)**2;disc(c,qx,qy,1.1,'#caff65');
    }
    c.globalAlpha=1;flare(c,x,y,r*.124);
  }
  for(let i=0;i<(phone?76:145);i++){
    const p=deposits[i],a=p.angle+t*.127*p.speed;
    const [x0,y0,z]=project(a,p.lane*1.36,p.lift*.37);
    if(z>0&&Math.hypot(x0-cx,y0-cy)<r*.59)continue;
    const dx=x0-w*mx,dy=y0-h*my;
    const push=influence*.72*Math.exp(-(dx*dx+dy*dy)/6600);
    const x=x0+dx*push,y=y0+dy*push,c=z<0?back:front;
    const size=r*.079*p.size*(1+z*.4);
    c.globalAlpha=(.57+.27*z)*(z>0?foregroundVisibility(x,y,size):1);
    if(i%5===0&&size>7)mint(c,x,y,size,p.spin+t*p.speed,a+.3*sin(t+p.spin));
    else disc(c,x,y,min(2.35,size*.22),i%3?'#ceff68':'#eaece7');
  }
  front.globalAlpha=back.globalAlpha=1;
  for(let j=0;j<5;j++){
    const a=[.28,1.83,2.86,3.86,5.12][j]+t*.126;
    const [x,y,z]=project(a,[.06,-.3,-.56,.14,.38][j],.14*cos(t*.54+j));
    const size=r*[.54,.32,.53,.67,.41][j]*(1+z*.24);
    if(z>0)front.globalAlpha=(.14+.86*clip((Math.hypot(x-cx,y-cy)/r-.53)*3))*foregroundVisibility(x,y,size);
    mint(z<0?back:front,x,y,size,.9+sin(.83*t+j*1.4),a-.71);front.globalAlpha=1;
  }
  medal(back,cx,cy,r*(1-.06*follow),.54+.19*sin(.81*t)+(mx-.5)*.32,-.24+.107*sin(.59*t)+(my-.5)*.16+follow*.22,t);
  const bad=!flag.classList.contains('good');
  aura(front,xFlag,yFlag,sz*1.48,bad?'#ff4325a6':'#baff367a');
  mint(front,xFlag,yFlag,sz,.48+.22*sin(t*.85),-.32+.10*sin(t*.72),bad);
  // Compositor-friendly translation: the canvas coin and callout use exactly
  // the same subpixel coordinates, with no per-frame left/top layout.
  flag.style.transform='translate3d('+xFlag.toFixed(2)+'px,'+yFlag.toFixed(2)+'px,0) translate(-50%,-50%)';
  if(flagSize!==sz){flagSize=sz;flag.style.setProperty('--ring',sz*1.19+'px');}

}

/* The two journal entries stay attached to their source throughout a reroute. */
const panel=el('example'), stations=panel.querySelectorAll('.dest');
const ease=x=>clip(x)**2*(3-2*clip(x));
let from=1, elapsed=5, sequence=0, settled=true, firstVisit=true;
const seconds=2.68;
function announce(){
  const bad=target===1;
  el('outcome').textContent=bad?'2 wrong credits':'All 5 deposits match';
  el('explanation').textContent=bad?'400 CRED credited to the wrong owners.':'Both entries now credit the registered owners.';
  flag.classList.toggle('good',!bad);
  el('flagText').textContent=bad?'Wrong owner':'Matched';
  flag.setAttribute('aria-label',bad?'Trace the swapped entries':'Trace the corrected entries');
  panel.classList.remove('tracing');
  settled=true;
}
function updateTrace(dt){
  if(settled)return;
  elapsed=paused?seconds:min(seconds,elapsed+dt);
  const bend=clip((elapsed-.12)/.91);
  cross=from+(target-from)*(1-(1-bend)**3*Math.cos(4.5*bend));
  for(let j=0;j<2;j++){
    const dest=target?1-j:j;
    if(elapsed>=1.98+j*.42 && !stations[dest].classList.contains('landed')){
      stations[dest].classList.add('landed');
      el(dest?'rowEcho':'rowDelta').textContent=j?'J005':'J004';
    }
  }
  if(elapsed>=seconds)announce();
}
function traceBoard(){
  const c=routes.getContext('2d'),w=routes.clientWidth,h=routes.clientHeight;
  const color=target?'#ff5749':'#baff36',compact=w<290;
  const pad=compact?13:24;
  c.clearRect(0,0,w,h);
  const entries=[0,1].map(j=>{
    const y=h*(.25+.5*j), end=y+(1-2*j)*cross*h*.5;
    const arc=settled?0:(j?-1:1)*h*.07*sin(Math.PI*clip(elapsed/1.16));
    const point=p=>[pad+(w-pad*2)*p,y+(end-y)*ease((p-.12)/.76)+arc*sin(p*tau)];
    // Leave time for each row to travel through the crossing separately.
    const start=.76+j*.42;
    const travel=ease((elapsed-start)/1.22);
    return {j,point,travel,start};
  });
  function segment(at,a,b,col,weight,blur=0){
    const steps=Math.max(2,Math.ceil(80*(b-a)));
    c.beginPath();
    for(let i=0;i<=steps;i++){
      const [x,y]=at(a+(b-a)*i/steps);c.lineTo(x,y);
    }
    c.shadowColor=col;c.shadowBlur=blur;c.strokeStyle=col;c.lineWidth=weight;c.stroke();c.shadowBlur=0;
  }
  c.lineCap='round';
  for(const {point,travel,j} of entries){
    if(j)segment(point,.27,.73,'#101113',12);
    segment(point,0,1,'#383a3b',2);
    if(travel>0){
      segment(point,0,travel,color+'18',compact?7:12);
      for(let i=0;i<19;i++){
        const p=(i/19+clock*.28+j*.37)%1;
        if(p>travel)continue;
        const [xx,yy]=point(p);
        disc(c,xx,yy+sin(14*i+clock*1.4)*12*sin(Math.PI*p),.7+i%3*.34,color+'84');
      }
    }
    // Retract the old posting before bending the two rails into the new pair.
    if(elapsed<.96){
      const previous=from>.5?'#ff5749':'#baff36';
      const retreat=ease(elapsed/.46);
      if(retreat<1)segment(point,0,1-retreat,previous,2,6);
      if(elapsed>.2){
        c.globalAlpha=.65*sin(Math.PI*clip((elapsed-.2)/.76));
        c.setLineDash([4,8]);c.lineDashOffset=-elapsed*42;
        segment(point,0,1,color,1.6);
        c.setLineDash([]);c.globalAlpha=1;
      }
    }
    if(travel>0)segment(point,0,travel,color,2.1,7);
    const [x,y]=point(0),[tx,ty]=point(1);
    disc(c,x,y,5,'#101113');disc(c,x,y,3.4,'#e7eae3');
    if(elapsed>=.95){
      disc(c,tx,ty,5,travel===1?color:'#606266');
      disc(c,tx,ty,2,'#101113');
    }
    if(travel===1){
      const ripple=(elapsed-1.98-j*.42)/.6;
      if(!paused&&ripple>=0&&ripple<1){
        c.globalAlpha=1-ripple;c.beginPath();c.arc(tx,ty,5+ripple*(pad-7),0,tau);c.strokeStyle=color;c.lineWidth=2;c.stroke();c.globalAlpha=1;
      }
    }
  }
  for(const {point,travel,j,start} of entries){
    const loop=(sequence/4.4-j*.33+1)%1;
    const p=settled ? (paused ? (j ? .24 : .76) : loop) : travel;
    const opacity=settled?min(1,p*10,(1-p)*10):min(1,clip((elapsed-start+.22)*6),clip((1-travel)*15));
    if(opacity<=0)continue;
    c.globalAlpha=opacity;
    segment(point,max(0,p-.095),p,'#ffffff',2.6,10);
    const [x,y]=point(p);
    const r=compact?11:16;
    c.save();c.translate(x,y);
    const phase=settled?p:travel;
    c.rotate((j?-1:1)*.21*sin(phase*tau)*cross);
    c.fillStyle=color;c.shadowBlur=14;c.shadowColor=color;
    c.beginPath();c.roundRect(-r,-r,2*r,2*r,r*.85);c.fill();c.shadowBlur=0;
    c.fillStyle='#101113';
    if(j){
      for(let i=-1;i<=1;i++)c.fillRect(-r*.5,r*.36*i-r*.09,r,r*.18);
    }else{
      c.beginPath();c.moveTo(0,-r*.59);c.lineTo(r*.6,r*.46);c.lineTo(-r*.6,r*.46);c.fill();
    }
    c.restore();
    const labelY=y+(j?1:-1)*(r+14);
    const labelX=max(21,min(w-21,x));
    c.fillStyle='#101113';c.fillRect(labelX-20,labelY-8,40,17);
    c.font='bold '+(compact?11:13)+'px Consolas,monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fcfcf6';
    c.fillText(j?'J005':'J004',labelX,labelY);
    c.globalAlpha=1;
  }
}
let paintDelta=1/60;
function paint(all=false){
  if(all||heroVisible)drawOrbit();
  if(all||exampleVisible)traceBoard();
}
function frame(now){
  raf=0;
  if(filmMode||paused||(!heroVisible&&!exampleVisible)||document.hidden)return;
  if(now+1<nextFrame){raf=requestAnimationFrame(frame);return;}
  nextFrame=Math.max(now-16.67,nextFrame+1000/60);
  const dt=min((now-last)/1000,.05);last=now;clock+=dt;paintDelta=dt;
  scrollBlend=damp(scrollBlend,scrollGoal(),10,dt);
  mx=damp(mx,aimX,5,dt);my=damp(my,aimY,5,dt);
  influence=damp(influence,Number(hovering),6,dt);
  if(exampleVisible&&settled)sequence+=dt;
  if(exampleVisible||!firstVisit)updateTrace(dt);
  paint();raf=requestAnimationFrame(frame);
}
function play(){
  toggle.dataset.paused=String(paused);
  el('top').classList.toggle('still',paused);
  toggle.setAttribute('aria-label',paused?'Play animation':'Pause animation');
  el('replay').hidden=paused;
  if(filmMode)return;
  if(paused)updateTrace(0);
  paint(true);
  if(paused&&raf){cancelAnimationFrame(raf);raf=0;}
  if(!raf&&!paused&&(heroVisible||exampleVisible)&&!document.hidden){
    last=performance.now();nextFrame=last;raf=requestAnimationFrame(frame);
  }
}
// Give the video decoder/compositor the rendering budget while the film is open.
export function setFilmMode(active){
  if(filmMode===active)return;
  filmMode=active;
  if(active){
    cancelAnimationFrame(raf);raf=0;
    syncCount();
  }else{
    last=performance.now();
    play();
    syncCount();
  }
}
export function choose(correct){
  firstVisit=false;
  from=cross;target=correct?0:1;elapsed=0;sequence=0;settled=false;
  panel.classList.toggle('clean',correct);
  panel.classList.add('tracing');
  el('swapped').setAttribute('aria-pressed',String(!correct));
  el('corrected').setAttribute('aria-pressed',String(correct));
  for(const station of stations)station.classList.remove('landed');
  el('rowDelta').textContent=el('rowEcho').textContent='—';
  el('outcome').textContent=correct?'Checking corrected entries…':'Tracing swapped entries…';
  el('explanation').textContent='Comparing J004 and J005 with the owner registry.';
  if(!exampleVisible&&!heroVisible){elapsed=seconds;updateTrace(0);}
  play();
}
flag.addEventListener('click',()=>choose(flag.classList.contains('good')));
el('swapped').onclick=()=>choose(false);
el('corrected').onclick=()=>choose(true);
el('replay').onclick=()=>choose(target===0);
toggle.onclick=()=>{paused=!paused;play();syncCount();};
media.onchange=()=>{paused=media.matches;play();syncCount();};
document.addEventListener('visibilitychange',play);

theatre.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch')return;
  aimX=clip((e.clientX-theatreLeft)/width);
  aimY=clip((e.clientY+window.scrollY-theatreTop)/height);
  hovering=true;
});
theatre.addEventListener('pointerleave',()=>{hovering=false;aimX=aimY=.5;});
flag.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')flagHovered=true;});
flag.addEventListener('pointerleave',()=>{flagHovered=false;});
flag.addEventListener('focus',()=>{flagFocused=true;});
flag.addEventListener('blur',()=>{flagFocused=false;});
new IntersectionObserver(([entry])=>{heroVisible=entry.isIntersecting;play();}).observe(near);
new IntersectionObserver(([entry])=>{
  exampleVisible=entry.isIntersecting;
  if(firstVisit&&entry.intersectionRatio>=.74&&!paused)choose(false);
  else play();
},{threshold:[0,.75]}).observe(routes);
const observer=new ResizeObserver(resize);
observer.observe(near);observer.observe(routes);
resize();play();
// The fixed benchmark is distinct from the result of a user's current audit.
const board=el('benchmark'),pixels=board.querySelector('.pixels');
const dots=Array.from({length:225},()=>pixels.appendChild(document.createElement('i')));
let anim=0,prior=0,progress=0,countRaf=0,inView=false;
const count=el('matchedCount');
function showCount(n){
  for(let i=prior;i<n;i++)dots[i].className='hit';
  for(let i=n;i<prior;i++)dots[i].className='';
  prior=n;
  if(count.textContent!==String(n))count.textContent=String(n);
}
function countFrame(now){
  countRaf=0;
  if(!anim)anim=now-progress*2050;
  progress=clip((now-anim)/2050);
  showCount(Math.round(dots.length*progress*progress*(3-2*progress)));
  if(progress<1)countRaf=requestAnimationFrame(countFrame);
}
function syncCount(){
  if(countRaf)cancelAnimationFrame(countRaf);
  countRaf=0; anim=0;
  if(paused||media.matches){progress=1;showCount(dots.length);return;}
  if(!inView){progress=0;showCount(0);return;}
  if(!filmMode&&!document.hidden&&progress<1)countRaf=requestAnimationFrame(countFrame);
}
// Start only once enough of the grid is visible. Rearm after a full exit.
new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting)inView=false;
  else if(entry.intersectionRatio>=.25)inView=true;
  syncCount();
},{threshold:[0,.25]}).observe(pixels);
document.addEventListener('visibilitychange',syncCount);
syncCount();
