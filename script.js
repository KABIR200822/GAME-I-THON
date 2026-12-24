'use strict';

// All artwork is drawn locally. Scenery is painted once per viewport, while
// the playing surface and the drifting snow get independent animation layers.
const $ = id => document.getElementById(id);
const app = $('app'), scene = $('scene'), track = $('track'), weather = $('weather');
const bg = scene.getContext('2d'), ctx = track.getContext('2d'), sky = weather.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const {abs, sin, cos, PI, min, max, floor, ceil, round, pow} = Math;
const tau = PI * 2;
const clamp = (x, a, b) => min(b, max(a, x));
let w, h, dpr, tall, unit, horizon, nearY, laneWidth;
let mode = 'home', flakes = [], staticWeather = false;
const ink = '#0b2854';

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function path(c, points, color, stroke, width = 1) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i+1]);
  c.closePath();
  paint(c, color, stroke, width);
}
function paint(c, color, stroke, width) {
  if (color) { c.fillStyle = color; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke() }
}
function oval(c, x, y, rx, ry, color, stroke, width = 1) {
  c.beginPath(); c.ellipse(x,y,rx,ry,0,0,tau); paint(c,color,stroke,width);
}
function rect(c,x,y,a,b,r,color,stroke,width = 1) {
  c.beginPath(); c.roundRect(x,y,a,b,r); paint(c,color,stroke,width);
}
function line(c,x,y,x1,y1,color,width) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(x1,y1); c.strokeStyle=color; c.lineWidth=width; c.stroke();
}
function shape(c,d,color,stroke,width=1) {
  const p = new Path2D(d);
  if(color) { c.fillStyle = color; c.fill(p) }
  if(stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(p) }
}
function grad(c,y0,y1,...colors) {
  const g=c.createLinearGradient(0,y0,0,y1);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
}
function glow(c,x,y,r,color) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
  oval(c,x,y,r,r,g);
}
function star(c,x,y,r,color,stroke,width,rotation = -.14) {
  const pts=[];
  for(let k=0;k<10;k++) {
    const t=PI*k/5+rotation, d=k%2?r*.5:r;
    pts.push(x+sin(t)*d,y-cos(t)*d);
  }
  path(c,pts,color,stroke,width);
}
function crystal(c,x,y,size,angle,color) {
  c.save(); c.translate(x,y); c.rotate(angle); c.scale(size,size);
  for(let i=0;i<6;i++) {
    c.rotate(PI/3);
    line(c,0,0,0,-1,color,.115);
    line(c,0,-.56,.27,-.8,color,.098); line(c,0,-.56,-.27,-.8,color,.098);
  }
  c.restore();
}
function pine(c,x,y,size,level=0,lit=false) {
  c.save(); c.translate(x,y); c.scale(size/100,size/100);
  const dark=['#081f4d','#16427a','#285b99','#5182bd'][level];
  const mid=['#113769','#1a5386','#3976af','#6798d3'][level];
  const snow=['#a1d4ff','#94c8fc','#83b3ea','#81ade3'][level];
  rect(c,-4,-20,8,21,2,dark);
  for (let j=0;j<4;j++) {
    c.save(); c.translate(0,-5-20*j); c.scale(1-j*.18,1-j*.085);
    shape(c,'M0-47 Q-13-18-34-5 L-24-5 -29 0 Q-15 1-7-3 L-10 2 5 0 13 1 12-3 Q22 1 30-1 L25-6 34-4 Q12-21 0-47',dark);
    shape(c,'M0-44 Q11-19 30-6 L20-8 23-4 7-9 9-4 -3-8Z',mid);
    shape(c,'M0-48 Q-11-25-28-13 Q-35-6-17-11 Q-12-8-5-12 Q-4-6 4-12 Q10-8 16-11 Q34-6 29-13 Q12-25 0-48',snow);
    if(level<2) shape(c,'M0-49 Q-9-30-27-15 Q-25-13-11-18 Q-11-13-1-18 L4-15 11-17 Q26-12 28-14 Q10-30 0-49','#ebf9ff');
    if(lit) {
      for(let k=-2;k<=2;k++) {
        const a=k*10, b=-8-k*k*1.7;
        const col=['#ff5c55','#ffd14c','#83fff2','#ff8d57'][(j+k+3)%4];
        glow(c,a,b,10,col+'bb'); oval(c,a,b,2.3,2.5,col); oval(c,a,b,1,1,'white');
      }
    }
    c.restore();
  }
  if (lit) { glow(c,0,-102,18,'#ffff81'); star(c,0,-102,8,'#ffdd48','#fff7bf',1) }
  c.restore();
}
function cabin(c,x,y,size,variant){
  c.save(); c.translate(x,y); c.scale(size/100,size/100);
  const tile=['#bc4053','#663855','#e56a52'][variant%3];
  rect(c,-35,-38,82,40,1,'#582846');
  rect(c,-35,-38,52,40,1,'#9e4d47');
  path(c,[-35,-38,-9,-70,17,-38],'#923c49');
  rect(c,23,-70,11,34,1,'#692b49'); rect(c,21,-72,15,6,3,'#e4faff');
  path(c,[-10,-67,29,-67,54,-35,14,-35],tile);
  path(c,[-10,-70,30,-70,56,-39,14,-39],'#a2d3fb');
  line(c,-41,-35,-10,-70,'#611f36',9);line(c,-10,-70,19,-35,'#611f36',9);
  line(c,-41,-39,-10,-72,'#ffffff',7);line(c,-10,-72,19,-39,'#ffffff',7);
  for(let i=0;i<5;i++) oval(c,20+i*8,-40,5,3,'#c5e9ff');
  for (const [a,b] of [[-23,-20],[4,-20],[-9,-44],[30,-20]]) {
    glow(c,a,b,20,'#ff9920da');rect(c,a-5,b-6,10,13,1,'#ffd84f','#ab4e28',1.8);
    rect(c,a-4,b-5,3,10,1,'#fffa9e'); line(c,a,b-6,a,b+6,'#bc5e29',1);
    line(c,a-5,b,a+5,b,'#bb5529',1);
  }
  rect(c,-15,-19,11,21,1,'#502243');
  for(let k=0;k<6;k++) oval(c,17+k*6,-32,1.4,1.8,k%2?'#fff39a':'#ff9064');
  oval(c,0,2,56,6,'#b5d7fb');
  c.restore();
}
function mountains(rand,base,scale,far) {
  let x=-.08*w;
  while(x<w+.18*w) {
    const height=(.48+rand()*.66)*scale, wide=height*(.89+rand()*.8), y=base-height;
    const left=x-wide, right=x+wide*.87;
    path(bg,[left,base,x-wide*.45,y+height*.4,x-wide*.36,y+height*.39,x,y,x+wide*.26,y+height*.29,x+wide*.39,y+height*.32,right,base],far?'#578bd0':'#2d63a6');
    path(bg,[x,y,x+wide*.26,y+height*.29,x+wide*.39,y+height*.32,right,base,x-wide*.22,base,x+wide*.076,y+height*.52],far?'#4475bb':'#1b4d91');
    path(bg,[x,y,x-wide*.36,y+height*.39,x-wide*.45,y+height*.4,x-wide*.63,y+height*.62,x-wide*.27,y+height*.4,x-wide*.29,y+height*.53,x-wide*.08,y+height*.26,x-wide*.03,y+height*.39,x+wide*.08,y+height*.23,x+wide*.28,y+height*.39,x+wide*.13,y+height*.15],far?'#aad6fd':'#93c9fb');
    path(bg,[x,y,x-wide*.13,y+height*.22,x-wide*.23,y+height*.23,x-wide*.36,y+height*.39,x-wide*.16,y+height*.28], '#e0f5ff');
    x+=wide*(.3+rand()*.56);
  }
}

function drawScene() {
  const home=mode==='home';
  const rand=seeded(312);
  const base = home ? h*(tall?.732:.817) : horizon;
  bg.fillStyle=grad(bg,0,base,'#091b50','#143c89','#1f62b9','#519edf','#bfedff');
  bg.fillRect(0,0,w,h);
  const mx=w*(home?(tall?.74:.785):.66), my=base*(home?(tall?.56:.425):.53);
  const radius=home?min(w*.151,h*.217):min(w*.085,h*.10);
  glow(bg,mx,my,radius*2.3,'#afeaffad');
  glow(bg,mx,my,radius*1.32,'#fffbda8c');
  for(let k=0;k<min(640,w*h/2700);k++){
    const x=rand()*w,y=rand()*base,r=(.45+pow(rand(),5)*1.15)*unit;
    bg.globalAlpha=.26+rand()*.73;
    if(k%10===0) glow(bg,x,y,6*r,'#cef9ff');
    oval(bg,x,y,r,r,'#fff');
  }
  bg.globalAlpha=1;
  bg.save(); bg.translate(mx,my); bg.scale(radius,radius);
  oval(bg,0,0,1,1,grad(bg,-1,1,'#ffffed','#fff6c7','#ffe7a2'),'#ffffee',.018);
  for(let i=0;i<18;i++){
    const a=rand()*tau,d=rand()*.76,r=rand()*.12+.028;
    oval(bg,cos(a)*d,sin(a)*d,r,r,'#f7d48240');
  }
  bg.restore();
  if(home){
    const scatter=tall?[[.085,.36,14],[.91,.28,10],[.16,.13,7],[.12,.67,8],[.89,.53,14]]:[[.044,.36,14],[.46,.16,11],[.53,.47,13],[.966,.37,15],[.095,.61,8],[.895,.14,8],[.57,.1,6]];
    scatter.forEach(([x,y,r],i)=>crystal(bg,x*w,y*h,(tall?.82:1)*r*unit,i,'#ddf9ffbb'));
    for(const [x,y,r] of (tall?[[.11,.28,11],[.87,.345,14],[.13,.48,9]]:[[.091,.244,13],[.49,.387,14],[.507,.21,11],[.911,.542,9],[.119,.523,8]])){
      glow(bg,x*w,y*h,r*unit*2,'#ffbb2866'); star(bg,x*w,y*h,r*unit,'#ffdb48','#fff19d',1.6,x*10);
    }
  }
  // Thin banks of clouds above the distant ridges.
  for(let i=0;i<16;i++){
    const x=rand()*w,y=base*(.63+rand()*.23),s=rand()*.068*w;
    oval(bg,x,y,s*1.45,s*.042,'#d2f2ff2b');
    oval(bg,x-s*.22,y-s*.026,s*.65,s*.08,'#d2f2ff24');
  }
  mountains(rand,base,(home?.273:.157)*h,true);
  mountains(rand,base,(home?.212:.125)*h,false);
  for(let i=0;i<130;i++) {
    const x=w*i/128, y=base-abs(x/w-.5)*h*.12;
    pine(bg,x,y+h*.035,h*(.047+rand()*.098),2);
  }
  bg.fillStyle=grad(bg,base,h,'#6faae8','#d2edff','#8db6f1');
  bg.fillRect(0,base-1,w,h-base+1);
  if(!home) {
    for(let i=0;i<14;i++) cabin(bg,rand()*w,base+rand()*.012*h,h*(.025+rand()*.039),i);
    return;
  }
  // The snow banks follow the sled from right to left.
  const bank=(start,mid,end,fill)=>{
    bg.beginPath(); bg.moveTo(0,h*start);
    bg.quadraticCurveTo(w*.61,h*mid,w,h*end);
    bg.lineTo(w,h); bg.lineTo(0,h); bg.fillStyle=fill; bg.fill();
  };
  const offset=tall?-.077:0;
  bank(.79+offset,.83+offset,.706+offset,'#81afea');
  for(let i=0;i<29;i++){
    const x=rand()*w, y=base-h*.086*pow(x/w,2);
    pine(bg,x,y,h*(.076+.102*rand()),1);
  }
  for(const [i,x] of [.015,.112,.168,.224,.363,.465,.517,.603,.794,.871,.949].entries()){
    const size=h*(.073+rand()*.085)*(tall?.69:1);
    cabin(bg,w*x,base-h*.076*x*x+size*.18,size,i);
  }
  bank(.856+offset,.804+offset,.746+offset,grad(bg,h*(.73+offset),h,'#dbf4ff','#659bdf'));
  pine(bg,w*.075,base+h*.034,h*.247,0,true);
  pine(bg,w*.429,base+h*.022,h*.13,1);
  pine(bg,w*.881,base-h*.04,h*.161,0,true);
  pine(bg,w*.961,base,h*.308,0);
  pine(bg,w*.01,base+h*.05,h*.407,0);
  pine(bg,w*1.017,base,h*.43,0);
  bank(.818+offset,.935+offset,.677+offset,grad(bg,h*.745,h,'#e2f8ff','#80afe6'));
  bank(.882+offset,.926+offset,.703+offset,grad(bg,h*.783,h,'#90b8ee','#d1efff'));
  bank(.87+offset,1.046+offset,.75+offset,grad(bg,h*(.856+offset),h,'#f1fbff','#acdcff'));
  // Soft blue trail shadow and streaks of powder.
  bg.save();
  bg.translate(w*(tall?.5:.712),h*(tall?.76:.847));
  bg.rotate(-.139);
  const spread=min(w*.22*(tall?1.7:1),h*.36);
  oval(bg,0,0,spread,spread*.095,'#477ccc52');
  oval(bg,-spread*.07,0,spread*.7,spread*.06,'#396ec049');
  bg.restore();
  for(let k=0;k<125;k++) {
    const x=rand(),y=.94+offset+rand()*.13-.16*x*x;
    oval(bg,w*x,h*y,unit*(rand()*4+1),unit*(1+rand()*1.6),rand()>.4?'#fff':'#619bdd7a');
  }
  bank(.919,.97,.9,grad(bg,h*.94,h,'#cbebff','#83baf4'));
  for(let i=0;i<18;i++){
    const x=rand(),y=.951+rand()*.07-.034*x*x;
    oval(bg,w*x,h*y,unit*rand()*14,unit*1.6,'#ecfaff85');
  }
}
function resize() {
  w=app.clientWidth; h=app.clientHeight;
  dpr=min(window.devicePixelRatio||1,2,Math.sqrt(4500000/(w*h)));
  tall=w<h; unit=clamp(min(w/1080,h/700),.72,1.75);
  horizon=h*(tall?.33:.321); nearY=h*(tall?.762:.8);
  laneWidth=min(w*.263,h*.332);
  for (const canvas of [scene,track,weather]) {
    canvas.width=round(w*dpr); canvas.height=round(h*dpr);
    const c=canvas.getContext('2d');
    c.setTransform(dpr,0,0,dpr,0,0); c.lineJoin='round'; c.lineCap='round';
  }
  const rand=seeded(928);
  flakes=Array.from({length:clamp(round(w*h/6700),64,210)},()=>({
    x:rand()*w, y:rand()*h, size:(.6+rand()**2*3.8)*unit, phase:rand()*tau, speed:rand()*22+9
  }));
  staticWeather=false; drawScene();
}
function snow(t,dt) {
  if(reduced.matches&&staticWeather) return;
  staticWeather=true; sky.clearRect(0,0,w,h);
  for(const flake of flakes) {
    const s=flake.size, x=flake.x+sin(t*.6+flake.phase)*16;
    flake.y+=flake.speed*dt;
    if(flake.y>h+7) flake.y=-6;
    const y=flake.y;
    sky.globalAlpha=(.36+(.5+sin(t*.98+flake.phase)*.5)*.58)*(mode==='home'?1:.53);
    if(mode==='home' && y>h*.125 && y<h*.76 && (tall?abs(x/w-.5)<.31:x>w*.12&&x<w*.85)) sky.globalAlpha*=.35;
    if(s>2.9) oval(sky,x,y,s*1.7,s*1.7,'#fff3');
    oval(sky,x,y,s,s,'white');
  }
  sky.globalAlpha=1;
}
resize();
window.addEventListener('resize',resize);

// The gift, obstacle and scenery sprites are cached canvases. The same artwork
// is used in the instructions and on the course, including at high pixel ratios.
const sprites = {};
function sprite(key,draw) {
  const el=document.createElement('canvas');
  el.width=el.height=384;
  const c=el.getContext('2d');
  c.scale(3,3); c.translate(64,120); c.lineJoin='round'; c.lineCap='round';
  draw(c); sprites[key]=el;
}
function blit(c,key,x,y,s) {
  c.drawImage(sprites[key],x-64*s,y-120*s,128*s,128*s);
}
for(const [index,colors] of [['gift',['#ff6c53','#fa193a','#b0133e']],['mint',['#5bf8d0','#11c498','#038189']]]) {
  sprite(index,c=>{
    const ribbon=grad(c,-70,0,'#fff48d','#ffd32e','#ff9315');
    rect(c,-38,-61,76,59,5,grad(c,-61,0,...colors),ink,4);
    rect(c,-8,-54,16,50,0,ribbon);
    rect(c,-36,-49,72,9,0,'#69173f49');
    shape(c,'M0-68C-60-65-29-114 0-68C60-65 29-114 0-68',null,ink,14);
    shape(c,'M0-68C-60-65-29-114 0-68C60-65 29-114 0-68',null,'#ffc524',8);
    rect(c,-43,-68,86,23,5,grad(c,-68,-45,...colors),ink,4);
    rect(c,-9,-66,18,19,1,ribbon);
    rect(c,-10,-76,20,12,4,'#ffae10',ink,3);
    line(c,-36,-62,34,-62,'#ffffff88',3);
    line(c,-31,-35,-31,-17,'#ffffff77',3);
    star(c,22,-22,9,'#fff6ad');
  });
}
sprite('star',c=>{
  glow(c,0,-57,64,'#fff145');
  star(c,0,-57,51,'#ff9e13','#a4531f',7,0);
  star(c,0,-59,48,grad(c,-111,-26,'#fff67a','#ffcf00','#ffab0b'),'#fffdd3',5,0);
  line(c,-10,-77,-3,-91,'#fff',5);
  oval(c,-10,-59,3.6,6,ink); oval(c,10,-59,3.6,6,ink);
  shape(c,'M-7-48Q0-42 7-48',null,ink,3);
});
sprite('log',c=>{
  rect(c,-53,-43,106,41,16,grad(c,-41,-3,'#cc7a3a','#a6472c','#662942'),ink,4);
  line(c,-43,-20,4,-20,'#7d3629',3); line(c,-19,-12,18,-12,'#c16438',3);
  oval(c,38,-22,17,21,'#ffc474',ink,3.8); oval(c,38,-22,10,14,'#ffd889','#ce7744',2.5);
  oval(c,38,-22,4,7,'#c77444');
  shape(c,'M-52-31Q-52-49-36-47Q-28-52-17-48L24-48Q41-50 47-39L34-35Q19-37 12-31L6-31Q0-26-6-31Q-16-36-23-30Q-29-22-34-30Q-41-36-52-31Z','#eafaff',ink,3);
  shape(c,'M-16-16L-5-24 6-16',null,'#fff5bc',4);
});
sprite('man',c=>{
  const frost=grad(c,-98,0,'#fffef4','#e1f5ff','#85bdec');
  for (const d of [-1,1]) {
    line(c,d*23,-34,d*49,-57,'#603647',5);
    line(c,d*40,-48,d*39,-59,'#603647',4);
  }
  oval(c,0,-30,32,30,frost,ink,4);
  rect(c,9,-53,12,34,4,'#ec1735',ink,3);
  oval(c,0,-54,28,10,'#f43242',ink,3);
  oval(c,0,-72,25,22,grad(c,-93,-48,'#fff','#fffaf1','#95cdfd'),ink,3.7);
  for(const d of [-1,1]) {
    oval(c,d*9,-75,3,4,ink);
    oval(c,d*17,-67,4.5,2.5,'#ffaaa4');
    line(c,d*6,-80,d*12,-83,ink,2.8);
  }
  oval(c,0,-34,3.6,3.6,ink); oval(c,0,-19,3.6,3.6,ink);
  path(c,[-3,-70,17,-67,-3,-64],'#ff9417','#9a4524',1.7);
  rect(c,-18,-115,36,25,4,'#233875',ink,3);
  rect(c,-17,-100,34,10,0,'#ed2942');
  rect(c,-29,-93,58,8,4,'#42487e',ink,3);
});
sprite('post',c=>{
  rect(c,-5,-83,10,83,4,'#fff',ink,2);
  for(let j=-80;j<-4;j+=16) path(c,[-4,j,4,j+5,4,j+12,-4,j+7],'#ee3441');
  glow(c,0,-87,32,'#ffb223');
  oval(c,0,-87,11,12,'#ffc331',ink,2);
  oval(c,-3,-90,5,6,'#fffecd');
});
sprite('pine',c=>pine(c,0,0,103));
sprite('lights',c=>pine(c,0,0,103,0,true));
sprite('house',c=>cabin(c,0,0,112,0));
for (const [id,key] of [['giftIcon','gift'],['logIcon','log'],['starIcon','star']]) {
  blit($(id).getContext('2d'),key,48,id==='logIcon'?70:88,.82);
}

// The back of the courier is a small articulated drawing. Lean, scarf,
// flippers and powder trails follow lateral motion and jumps independently.
function courier(c,x,y,scale,lean,t,jump,powered,hit) {
  c.save(); c.translate(x,y); c.scale(scale,scale);
  if (powered) {
    glow(c,0,-55,104,'#ffdf30dd');
    oval(c,0,-56,73,79,'#ffef4624','#fff792',3);
    for(let i=0;i<5;i++) star(c,sin(t*4+i*1.257)*73,-55+cos(t*4+i*1.257)*75,7,'#ffcf2e','#fffad6',2,t*3);
  }
  if(hit>0 && floor(hit*9)%2 && !reduced.matches) c.globalAlpha=.51;
  c.rotate(lean*.15);
  c.scale(1,1+sin(t*12)*.009);
  for(const d of [-1,1]) {
    rect(c,d*33-5,-20,11,22,5,'#ffbe27',ink,3);
    line(c,d*30,-16,d*25,-46,ink,7);
  }
  path(c,[-43,-13,-33,-44,33,-44,43,-13],'#ff5532',ink,4);
  rect(c,-46,-17,92,13,6,'#fb263f',ink,4);
  line(c,-40,-13,40,-13,'#ffbb43',3);
  for(const d of [-1,1]) {
    c.save(); c.translate(23*d,-53); c.scale(d,1);
    c.rotate(-jump*.47+.1*sin(t*7)*d-lean*.42*d);
    shape(c,'M-6-10Q29-24 33-12Q38 3 0 13Z','#214678',ink,4);
    c.restore();
  }
  oval(c,0,-44,36,33,'#102b5c',ink,3);
  oval(c,0,-76,41,35,grad(c,-102,-42,'#35517b','#091936'),ink,4);
  rect(c,-34,-59,68,14,7,'#fa2840',ink,3);
  rect(c,-26,-46,52,32,7,'#e41e39',ink,3);
  rect(c,-5,-45,10,30,1,'#ffd431');rect(c,-24,-36,48,7,0,'#ffc327');
  c.save(); c.translate(-23,-55); c.rotate(.32+.14*sin(11*t)-lean*.4);
  shape(c,'M0 0Q-25 9-15 30L-23 36 1 40Q12 31 7 18L14 2Z','#ff3043',ink,3);
  line(c,-14,25,6,28,'#fff6cc',5);
  c.restore();
  c.save(); c.translate(0,-91); c.rotate(.07*sin(t*5)+.1*lean);
  shape(c,'M-38 1Q-21-52 19-38Q39-33 44-12L15-5Z',grad(c,-42,3,'#ff6647','#f8062d','#af123c'),ink,4);
  rect(c,-43,-9,86,18,9,grad(c,-8,8,'#fff','#cce6ff'),ink,3.5);
  oval(c,41,-12,13,13,'white',ink,3.5);
  c.restore(); c.restore();
}

// Course positions are in distance units. Each row gets a safe lane and
// the route only moves one lane at a time, even in the faster final stretch.
const duration=60, jumpDuration=.86;
const distance = time => time+.004*time*time;
let run, pausedFrom, lastFrame, touch, best=0, soundOn=true, audio;
try {
  best=Number(localStorage.getItem('fp-best'))||0;
  soundOn=localStorage.getItem('fp-sound')!=='off';
} catch { /* The game also works when browser storage is disabled. */ }
$('best').textContent=best;
function updateSound() {
  $('sound').setAttribute('aria-pressed',String(soundOn));
  $('sound').setAttribute('aria-label',soundOn?'Mute sound':'Enable sound');
}
updateSound();

// Short, non-musical synthetic game effects. No recordings or downloads.
function unlock() {
  if (!soundOn) return;
  try {
    if(!audio) audio=new (window.AudioContext||window.webkitAudioContext)();
    if(audio.state==='suspended') audio.resume().catch(()=>{});
  } catch { audio=null }
}
function fx(event) {
  if(!soundOn || !audio) return;
  const settings={
    tap:[480,280,.075,.075], gift:[800,1720,.125,.09], hit:[145,28,.29,.19],
    hop:[210,650,.17,.08], star:[440,2200,.33,.085], finish:[540,1540,.48,.11],
    stop:[300,68,.45,.09], move:[180,340,.055,.033]
  };
  const [from,to,length,volume]=settings[event];
  const start=audio.currentTime, source=audio.createOscillator(), env=audio.createGain();
  source.type=event==='hit'?'triangle':'sine';
  source.frequency.setValueAtTime(from,start);
  source.frequency.exponentialRampToValueAtTime(to,start+length);
  env.gain.setValueAtTime(.0001,start); env.gain.exponentialRampToValueAtTime(volume,start+.008);
  env.gain.exponentialRampToValueAtTime(.0001,start+length);
  source.connect(env); env.connect(audio.destination);
  source.start(start); source.stop(start+length+.015);
}

function makeCourse() {
  const course=[];
  function put(time,lane,kind,high=false) {
    if(time<duration-.65) course.push({time,lane,kind,high,z:distance(time)});
  }
  for(const time of [1,1.52,2.04]) put(time,0,'gift');
  let lane=0, nextStar=9, row=0;
  for(let t=3.35;t<duration-.9;){
    const period=2.38-.86*t/duration;
    const pick=Math.random();
    const lastLane=lane;
    if(row===0) lane=-1;
    else if(row===1) lane=0;
    else if(pick>.24) lane=lane!==0?0:(Math.random()<.5?-1:1);
    const jumpRow=row===1||row%4===3;
    const others=[-1,0,1].filter(n=>n!==lane);
    if(jumpRow) {
      put(t,lane,'log');
      if(row>2) put(t,others[row%2],'man');
    } else {
      const first=lastLane!==lane?lastLane:others[Math.random()<.5?0:1];
      put(t,first,row%3===2?'log':'man');
      if(t>14 && (row%3!==0||t>40)) put(t,others.find(n=>n!==first),Math.random()<.58?'man':'log');
    }
    const gift=row%2===0?'mint':'gift';
    put(t-(jumpRow?.66:.36),lane,gift);
    if(t>=nextStar) {
      put(t,lane,'star',jumpRow); nextStar=t+13;
    } else put(t,lane,gift,jumpRow);
    put(t+period*.24,lane,gift);
    row++; t+=period;
  }
  return course.sort((a,b)=>b.z-a.z);
}
function setMode(next) {
  mode=next; app.dataset.mode=mode;
  const home=mode==='home';
  $('home').hidden=$('help').hidden=!home;
  $('hud').hidden=$('pause').hidden=home;
  $('track').setAttribute('aria-hidden',String(home));
  if (home) ctx.clearRect(0,0,w,h);
  touch=null;
}
function announce(text,seconds=.8) {
  run.message=seconds;
  const el=$('callout');
  el.textContent=text;
  el.classList.remove('pop');
  if(text){ void el.offsetWidth; el.classList.add('pop') }
}
function hud() {
  $('score').textContent=run.score;
  $('time').textContent=run.time<=0?'1:00':'0:'+String(ceil(max(0,duration-run.time))).padStart(2,'0');
  $('life').setAttribute('aria-label',run.lives===1?'1 life':run.lives+' lives');
  Array.from($('life').children).forEach((el,i)=>el.classList.toggle('empty',i>=run.lives));
  $('power').hidden=run.star<=0 && run.streak<5;
  $('powerTime').textContent=[run.star>0?'Magnet '+ceil(run.star)+'s':'',run.streak>=5?'2× gifts':''].filter(Boolean).join(' · ');
}
function launch(){
  if ($('panel').open) $('panel').close();
  unlock(); fx('tap');
  run={time:0,score:0,gifts:0,lives:3,lane:0,x:0,lean:0,hop:0,star:0,hit:0,streak:0,
    rows:makeCourse(),count:2.25,particles:[],trail:[],message:0};
  $('guide').textContent=tall||matchMedia('(pointer:coarse)').matches?'Swipe to steer • Swipe up to jump':'←  →  Steer     •     Space to jump';
  setMode('ready'); announce('3',3); hud(); drawScene(); lastFrame=performance.now();
}
function home(){
  if($('panel').open) $('panel').close();
  $('best').textContent=best; setMode('home'); drawScene();
  run=null;
}
function move(d) {
  if(mode!=='playing' && mode!=='ready') return;
  if(d===0) {
    if(run.hop<=0 && mode==='playing'){run.hop=jumpDuration; fx('hop')}
  } else {
    const target=clamp(run.lane+d,-1,1);
    if (target!==run.lane) fx('move');
    run.lane=target;
  }
}
function jumpHeight() {
  const u=run.hop/jumpDuration;
  return 4*u*(1-u);
}
function burst(lane,caption,color,amount) {
  const x=w/2+lane*laneWidth, y=nearY-heroSize()*.74;
  if(caption) run.particles.push({x,y:y-heroSize()*.33,dy:-h*.24,dx:0,life:.65,caption,color});
  if(!reduced.matches) for(let i=0;i<amount;i++) {
    const a=Math.random()*tau,speed=h*(.09+Math.random()*.27);
    run.particles.push({x,y,dx:cos(a)*speed,dy:sin(a)*speed-h*.07,life:.34+Math.random()*.28,color});
  }
}
function finish(won) {
  setMode('end');
  const record=run.score>best;
  if(record) {
    best=run.score;
    try {localStorage.setItem('fp-best',String(best))} catch {}
  }
  fx(won?'finish':'stop');
  $('total').textContent=run.score;
  $('record').textContent=record?'New personal best!':'Best score '+best;
  $('summary').textContent=won?
    'You delivered '+run.gifts+(run.gifts===1?' gift':' gifts')+' to the village with '+run.lives+' heart'+(run.lives===1?'':'s')+' left.':
    'You collected '+run.gifts+(run.gifts===1?' gift':' gifts')+' in '+floor(run.time)+' seconds. '+(run.lastHit==='man'?'Change lanes to dodge snowmen.':'Jump just before you reach a log.');
  const rank=run.gifts>=72?'Polar legend':run.gifts>=40?'Snow ace':'Sled scout';
  $('stamp').textContent='FlurryPost • '+(won?rank:'Rookie');
  $('share').textContent='Share score';
  announce(''); $('guide').textContent='';
  showPanel(won?'Delivered!':'Out of hearts','Play again');
}
function resolveRow(item) {
  const {kind,lane}=item;
  const aligned=abs(run.x-lane)<.51;
  const power=run.star>0;
  if(kind==='log'||kind==='man') {
    if(aligned && run.hit<=0 && !power && (kind==='man'||jumpHeight()<.28)) {
      run.lives--; run.hit=1.48; run.streak=0; run.lastHit=kind;
      burst(lane,'−1','#ff5d58',16); fx('hit');
    } else if(aligned && power) burst(lane,'','#fff39b',10);
    return;
  }
  if(!power && (!aligned || (item.high && jumpHeight()<.28))) {
    run.streak=0;
    return;
  }
  if(kind==='star') {
    fx('star'); run.star=5; announce('Star rush!',.72); burst(run.x,'','#ffe229',24);
  } else {
    const value=run.streak>=5?20:10;
    run.gifts++; run.streak++; run.score+=value;
    fx('gift'); burst(run.x,'+'+value,'#ffde3b',8);
    if(run.streak===5) announce('2× gifts!',.7);
  }
}
function step(dt) {
  const dx=run.lane-run.x;
  run.lean+=(clamp(dx*3,-1,1)-run.lean)*min(1,dt*14);
  run.x+=clamp(dx,-dt*6.6,dt*6.6);
  if(mode==='ready') {
    const prev=ceil(run.count/.75);
    run.count-=dt;
    if(run.count<=0){setMode('playing');announce('Go!',.65);fx('hop')}
    else if(ceil(run.count/.75)!==prev){announce(String(prev-1),1);fx('tap')}
    return;
  }
  const oldTime=run.time;
  run.time=min(duration,run.time+dt);
  if(run.message>0 && (run.message-=dt)<=0) announce('');
  if(run.time>=2.2 && oldTime<2.2) $('guide').textContent='';
  if(run.time>=2.35 && oldTime<2.35) announce('Dodge!',.72);
  if(run.time>=5.10 && oldTime<5.10) announce('Jump!',.68);
  if(run.time>=55 && oldTime<55) announce('Final push!',.77);
  let changed=ceil(duration-oldTime)!==ceil(duration-run.time);
  const oldStar=run.star;
  for(const key of ['hop','hit','star']) run[key]=max(0,run[key]-dt);
  if(ceil(oldStar)!==ceil(run.star)) changed=true;
  while(run.rows.length && run.rows[run.rows.length-1].time<=run.time) {
    resolveRow(run.rows.pop()); changed=true;
    if(!run.lives) break;
  }
  if (changed) hud();
  if (!run.lives || run.time>=duration) { finish(run.lives>0); return }
  for(const p of run.particles){
    p.x+=p.dx*dt; p.y+=p.dy*dt; p.life-=dt;
    if(!p.caption) p.dy+=dt*h*.73;
  }
  run.particles=run.particles.filter(p=>p.life>0);
  if(!run.trail.length || run.time-run.trail[0].t>.02) run.trail.unshift({x:run.x,t:run.time,jump:run.hop>0});
  if(run.trail.length>24) run.trail.pop();
}

// Perspective projection. The collision line is the base of the real sled.
// The draw order runs from the horizon to the player.
const scaleAt = delta => 1/(1+1.18*delta);
const ground = s => horizon+(nearY-horizon)*(s-.15)/.85;
const heroSize = () => min(h*.196,laneWidth*.86);
function road(t,z) {
  const c=ctx, mid=w/2, start=.15, end=1.69;
  const plane=(a,b,l,r,color)=>{
    path(c,[mid+a*l*laneWidth,ground(a),mid+a*r*laneWidth,ground(a),
      mid+b*r*laneWidth,ground(b),mid+b*l*laneWidth,ground(b)],color);
  };
  c.fillStyle=grad(c,horizon,h,'#bce4ff','#e8f8ff','#86bbed'); c.fillRect(0,horizon,w,h-horizon);
  plane(start,end,-1.62,1.62,grad(c,horizon,h,'#91c6f4','#cdeeff','#a4cffa'));
  for(const side of [-1,1]){
    plane(start,end,1.49*side,1.62*side,'#77aee5');
    plane(start,end,1.44*side,1.49*side,'#ffffff');
    plane(start,end,1.62*side,1.83*side,'#dff6ff');
    plane(start,end,.48*side,.52*side,'#88bcee88');
  }
  for(let i=floor(z/.126)+41;i>=floor(z/.126)-2;i--) {
    const gap=i*.126-z;
    if(gap<-.35)continue;
    const a=scaleAt(gap), b=scaleAt(gap+.068);
    for(const side of [-1,1]) {
      plane(a,b,.487*side,.513*side,'#fff');
      const x=mid+side*a*laneWidth*(.7+.6*(.5+.5*sin(i*12.53+side)));
      oval(c,x,ground(a),3*a,2*a,'#fff9');
    }
  }
  for(let i=floor(z/.38)+13;i>=floor(z/.38)-1;i--){
    const gap=i*.38-z;
    if(gap<-.36) continue;
    const s=scaleAt(gap), y=ground(s);
    for(const d of [-1,1]){
      const n=abs(i+d*8);
      const size=laneWidth*s*(1.74+sin(i+d)*.41);
      const edge=1.68*laneWidth*s+size*(n%6===0?.6:.38);
      const x=mid+d*(edge+laneWidth*s*.32*(.5+.5*sin(n*563)));
      if(x+size*.6>0 && x-size*.6<w) {
        oval(c,x,y,size*.56,size*.058,'#4f8ec04a');
        blit(c,n%6===0?'house':n%3===1?'lights':'pine',x,y,size/103);
      }
      const postX=mid+d*laneWidth*s*1.631;
      if(postX>-50&&postX<w+50){
        oval(c,postX,y,s*laneWidth*.11,s*laneWidth*.035,'#3574b956');
        blit(c,'post',postX,y,s*laneWidth*.48/100);
      }
    }
  }
  const remaining=distance(duration)-z;
  if(remaining<4.7) {
    const s=scaleAt(remaining), y=ground(s);
    c.save(); c.translate(mid,y); c.scale(s*laneWidth/100,s*laneWidth/100);
    for(const sign of [-1,1]) {
      rect(c,sign*150-5,-166,10,167,4,'white',ink,2);
      for(let k=0;k<10;k++)rect(c,sign*150-4,k*-16-12,8,8,0,'#ec2c46');
    }
    rect(c,-163,-174,326,52,8,'#e42141',ink,4);
    rect(c,-165,-179,330,12,6,'#fff');
    c.fillStyle='white'; c.font='italic 1000 31px system-ui'; c.textAlign='center'; c.fillText('FlurryPost',0,-135);
    for(let i=-10;i<10;i++)for(let j=0;j<2;j++)rect(c,i*15,-j*9,15,9,0,(i+j)%2?'#244b80':'#fff');
    c.restore();
  }
}
function showRun() {
  const c=ctx, t=run.time, z=distance(t), s=heroSize();
  c.clearRect(0,0,w,h);
  road(t,z);
  const jump=jumpHeight(), x=w/2+laneWidth*run.x, y=nearY-jump*s*.94;
  // Curved marks left in the snow by the runners.
  for(let i=1;i<run.trail.length;i++){
    const a=run.trail[i-1], b=run.trail[i]; if(a.jump||b.jump)continue;
    const k=scaleAt(distance(a.t)-z), l=scaleAt(distance(b.t)-z);
    if(k>1.7||l>1.7)break;
    for(const sign of [-1,1]){
      const off=sign*s*.245, xa=w/2+k*(a.x*laneWidth+off), xb=w/2+l*(b.x*laneWidth+off);
      line(c,xa,ground(k),xb,ground(l),'#7db2df',s*.045*k);
      line(c,xa+3,ground(k),xb+3,ground(l),'#e7f8ff',s*.024*k);
    }
  }
  for(const item of run.rows) {
    const delta=item.z-z;
    if(delta>4.72)continue;
    const k=scaleAt(delta), pick=['gift','mint','star'].includes(item.kind);
    const pull=pick && run.star>0 ? max(0,1-delta*2.4)**2 : 0;
    const a=w/2+laneWidth*k*(item.lane+(run.x-item.lane)*pull);
    const b=ground(k);
    const scale=k*min(laneWidth*.0085,h*.00187);
    c.save();
    if(delta>3.9)c.globalAlpha=clamp((4.72-delta)/.82,0,1);
    oval(c,a,b,scale*(pick?25:43),scale*8,'#2569aa45');
    if(pick){
      c.translate(a,b-(item.high?scale*79:0)-scale*(9+sin(t*4+item.z)*3)-pull*(nearY-y));
      c.rotate(.105*sin(t*4+item.z));
      if(item.kind==='star')glow(c,0,-44*scale,scale*87,'#fff528');
      blit(c,item.kind,0,0,scale*.685);
    } else {
      blit(c,item.kind,a,b,scale*(item.kind==='log'?.98:.94));
    }
    c.restore();
  }
  oval(c,x,nearY,s*.46-jump*s*.11,s*.108-jump*s*.035,'#154b964d');
  if(!jump && !reduced.matches){
    for(let i=0;i<18;i++) {
      const u=(i/18+t*3.3)%1;
      const a=x+s*(i%2?1:-1)*(.26+u*.24)-run.lean*u*s*.26;
      const b=nearY+s*(u*.21-sin(u*PI)*.13);
      oval(c,a,b,s*(1-u)*.065,s*(1-u)*.06,'#ffffffe0');
    }
  }
  courier(c,x,y,s/130,run.lean,t,jump,run.star>0,run.hit);
  for(const p of run.particles){
    c.globalAlpha=min(1,p.life*4);
    if(p.caption){
      c.font='1000 '+clamp(s*.25,22,49)+'px system-ui';
      c.textAlign='center';c.lineWidth=5;c.strokeStyle=ink;c.fillStyle=p.color;
      c.strokeText(p.caption,p.x,p.y);c.fillText(p.caption,p.x,p.y);
    }else star(c,p.x,p.y,6*unit,p.color,'#fff8c8',1,t*9);
  }
  c.globalAlpha=1;
  if(run.hit>1.18 && !reduced.matches){
    c.fillStyle='rgba(247,25,48,'+(run.hit-1.18)*.67+')'; c.fillRect(0,0,w,h);
  }
}

const panel=$('panel');
function showPanel(title,action) {
  $('heading').textContent=title;
  $('rules').hidden=mode!=='home';
  $('receipt').hidden=mode!=='end';
  $('back').hidden=mode==='home';
  $('mainAction').textContent=action;
  $('close').setAttribute('aria-label',mode==='paused'?'Resume':'Close');
  panel.showModal();
  $('mainAction').focus({preventScroll:true}); panel.scrollTop=0;
}
function pause(){
  if(mode!=='playing' && mode!=='ready') return;
  pausedFrom=mode;
  setMode('paused'); showPanel('Paused','Resume');
}
function resume(){
  panel.close(); setMode(pausedFrom); lastFrame=performance.now();
}
function closePanel(){
  if(mode==='paused') resume();
  else if(mode==='end')home();
  else panel.close();
}
panel.addEventListener('cancel',e=>{ e.preventDefault(); closePanel() });
$('pause').onclick=pause;
$('close').onclick=closePanel;
$('back').onclick=home;
$('start').onclick=launch;
$('mainAction').onclick=()=>mode==='paused'?resume():launch();
$('help').onclick=()=>{unlock();fx('tap');showPanel('How to play','Play now')};
$('sound').onclick=()=>{
  soundOn=!soundOn; unlock(); fx('tap'); updateSound();
  try{ localStorage.setItem('fp-sound',soundOn?'on':'off') }catch{}
};
$('share').onclick=async()=>{
  const text='I scored '+run.score+' points in FlurryPost’s Polar Dash! Can you beat my run?';
  try{
    if (navigator.share) await navigator.share({title:'Polar Dash',text});
    else { await navigator.clipboard.writeText(text); $('share').textContent='Score copied!' }
  } catch (err) {
    if(err.name!=='AbortError'){
      $('share').textContent=text;
      $('share').style.userSelect='text';
    }
  }
};
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey) return;
  if(panel.open) {
    if(mode==='paused'&&e.code==='KeyP'&&!e.repeat) resume();
    return;
  }
  if(mode==='home') {
    if(e.code==='Space'&&document.activeElement===document.body){e.preventDefault();launch()}
    return;
  }
  if(['Escape','KeyP'].includes(e.code)&&!e.repeat){e.preventDefault();pause();return}
  const keys={ArrowLeft:-1,KeyA:-1,ArrowRight:1,KeyD:1,ArrowUp:0,Space:0,KeyW:0};
  if(e.code in keys) {
    e.preventDefault();
    if(!e.repeat) move(keys[e.code]);
  }
});
for(const btn of document.querySelectorAll('[data-move]')) {
  btn.addEventListener('pointerdown',e=>{e.preventDefault();move(Number(btn.dataset.move))});
  btn.addEventListener('click',e=>{if(!e.detail)move(Number(btn.dataset.move))});
}
track.addEventListener('pointerdown',e=>{
  if(!e.isPrimary || (mode!=='playing' && mode!=='ready')) return;
  track.setPointerCapture(e.pointerId);touch={x:e.clientX,y:e.clientY};
});
function swipe(e) {
  if(!touch||!e.isPrimary) return;
  const dx=e.clientX-touch.x,dy=e.clientY-touch.y;
  if(max(abs(dx),abs(dy))<22) return;
  if(abs(dx)>abs(dy)) move(Math.sign(dx));
  else if(dy<0) move(0);
  touch=null;
}
track.addEventListener('pointermove',swipe);
track.addEventListener('pointerup',e=>{
  if(!touch||!e.isPrimary)return;
  swipe(e);
  if(touch)move(e.clientX<w*.32?-1:e.clientX>w*.68?1:0);
  touch=null;
});
track.addEventListener('pointercancel',()=>{touch=null});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('blur',pause);
window.addEventListener('resize',()=>{if(run)showRun()});

function frame(now) {
  const dt=clamp((now-lastFrame)/1000,0,.12);
  lastFrame=now;
  if(mode==='playing'||mode==='ready') {
    // Substeps keep collisions and jumps consistent on slower phones.
    for(let left=dt;left>0 && mode!=='end';left-=1/90)step(min(left,1/90));
    showRun();
  }
  if(!panel.open)snow(now*.001,dt);
  requestAnimationFrame(frame);
}
setMode('home');
lastFrame=performance.now();
requestAnimationFrame(frame);
