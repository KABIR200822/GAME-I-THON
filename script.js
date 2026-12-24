'use strict';

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Fixed 60 Hz steps keep steering and jumps independent of the display refresh rate.
function polarRules() {
  const duration=45, hz=60, jumpTicks=28;
  const startSpeed=2, maxSpeed=3;
  // Score brings some acceleration forward. Every run spends its final second at 3×.
  function speedAt(time,score) {
    const progress=Math.min(1,time/(duration-1));
    const bonus=.4*score/(score+540);
    return startSpeed+(maxSpeed-startSpeed)*(progress+(1-progress)*bonus);
  }
  const day = (now=Date.now()) => new Date(now+19800000).toISOString().slice(0,10);
  function dailySeed(date) {
    return Math.imul(Number(date.replaceAll('-','')),2654435761)>>>0;
  }
  function makeCourse(seed) {
    const random=seeded(seed), rows=[];
    let count=0;
    function put(z,lane,kind='bar') {
      const item={z,lane,kind};
      if(kind==='bar')item.wrapper=count++%2?'crisp':'melt';
      rows.push(item);
    }
    for(const z of [1,1.53,2.06]) put(z,0);
    let lane=0;
    for(let row=0,z=3.52;z<duration*maxSpeed+8;row++) {
      const previous=lane;
      if(row===0) lane=random()<.5?-1:1;
      else if(row===1) lane=0;
      else if(random()>.21) lane=lane===0?(random()<.5?-1:1):0;
      const others=[-1,0,1].filter(i=>i!==lane);
      const jump=row===1||(row>2 && row%3===0);
      if(jump) {
        put(z,lane,'barrier');
        if(row>2) put(z,others[row%2],'wall');
        // Keep rewards clear of the obstacle's silhouette.
        put(z-.86,lane); put(z+.46,lane); put(z+.89,lane);
      } else {
        const blocked=previous!==lane?previous:others[random()<.5?0:1];
        put(z,blocked,row>2&&random()<.28?'barrier':'wall');
        if(row>4 && (row>11||random()<.64))
          put(z,others.find(n=>n!==blocked),random()<.6?'wall':'barrier');
        put(z-.44,lane); put(z,lane); put(z+.48,lane);
      }
      z+=2.54-Math.min(.25,row*.009);
    }
    return rows.sort((a,b)=>b.z-a.z);
  }
  function start(seed) {
    return {seed,rows:makeCourse(seed),tick:0,time:0,score:0,streak:0,bars:0,
      lives:1,x:0,lane:0,lean:0,hop:0,z:0,speed:startSpeed,hit:0,done:false};
  }
  function steer(r,d) {
    if(d===0) {
      if(r.hop) return false;
      r.hop=jumpTicks;
    } else {
      if(Math.abs(r.lane+d)>1) return false;
      r.lane+=d;
    }
    return true;
  }
  function height(r) {
    const u=r.hop/jumpTicks;
    return 4*u*(1-u);
  }
  function advance(r,effect) {
    if(r.done)return;
    const dx=r.lane-r.x;
    r.lean+=(Math.max(-1,Math.min(1,dx*3))-r.lean)*.23;
    r.x+=Math.max(-.2,Math.min(.2,dx));
    r.time=++r.tick/hz;
    r.hop=Math.max(0,r.hop-1);
    r.hit=Math.max(0,r.hit-1/hz);
    r.z+=r.speed/hz;
    while(r.rows.length && r.rows[r.rows.length-1].z<=r.z) {
      const item=r.rows.pop();
      const aligned=Math.abs(r.x-item.lane)<.5;
      if(item.kind==='bar') {
        if(!aligned) {r.streak=0;continue}
        const value=r.streak>=5?20:10;
        r.bars++; r.streak++; r.score+=value;
        if(effect)effect(value);
      } else if(aligned && (item.kind==='wall'||height(r)<.26)) {
        r.lives--; r.hit=.42; r.streak=0; r.lastHit=item.kind;
        if(effect)effect(-1);
        if(!r.lives)break;
      }
    }
    r.speed=speedAt(r.time,r.score);
    r.done=!r.lives || r.tick>=duration*hz;
  }
  // All courses have the same pickup distances. Count a perfect run once
  // so replay targets never ask for more points than the course contains.
  function scoreLimit(){
    const route=start(0);
    route.rows=route.rows.filter(item=>item.kind==='bar');
    for(const bar of route.rows)bar.lane=0;
    while(!route.done)advance(route);
    return route.score;
  }
  return {duration,hz,day,dailySeed,start,steer,height,advance,limit:scoreLimit()};
}

const game=polarRules();
// Presentation timings are separate from the fixed-step competitive rules.
const route={lights:15,village:30,arrival:40,celebration:.95};
const training={jumpLead:14,steerLead:.9,successTicks:32};
let arrivalTime=0;

// All artwork is drawn locally. Scenery is painted once per viewport, while
// the playing surface and the drifting snow get independent animation layers.
const $ = id => document.getElementById(id);
const app = $('app'), scene = $('scene'), track = $('track'), weather = $('weather');
const bg = scene.getContext('2d'), ctx = track.getContext('2d'), sky = weather.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointer=matchMedia('(pointer:coarse)');
const {abs, sin, cos, PI, min, max, floor, ceil, round, pow} = Math;
const tau = PI * 2;
const clamp = (x, a, b) => min(b, max(a, x));
let w, h, dpr, tall, unit, horizon, nearY, laneWidth;
let roadSurface, roadLane;
let mode = 'home', flakes = [], staticWeather = false;
// Only decorative rendering scales down. Track clarity and the simulation never change.
const qualityTiers=[
  {name:'ultra',rate:60,density:1,ratio:2,lines:10},
  {name:'balanced',rate:60,density:.8,ratio:2,lines:7},
  {name:'performance',rate:30,density:.55,ratio:1.25,lines:4}
];
let qualityPreference='auto', weatherTier=0, snowElapsed=0;
let hapticsOn=false, tutorialSeen=false;
try {
  const choice=localStorage.getItem('fp-quality');
  if(['auto',...qualityTiers.map(t=>t.name)].includes(choice))qualityPreference=choice;
  hapticsOn=localStorage.getItem('fp-haptics')==='on';
  tutorialSeen=['done','skipped'].includes(localStorage.getItem('fp-tutorial-v3'));
} catch {}
if(qualityPreference!=='auto')weatherTier=qualityTiers.findIndex(t=>t.name===qualityPreference);
let weatherSampleTime=0, weatherFrames=0, slowWindows=0, fastWindows=0;
let weatherCooldown=0, weatherRetryDelay=8;
const ink = '#0b2854';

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
// Reuse the immutable paths used by the courier, cabins and trees.
const paths = new Map();
function shape(c,d,color,stroke,width=1) {
  let p=paths.get(d);
  if(!p) {
    p=new Path2D(d);
    paths.set(d,p);
  }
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
    for(const [x,y,r] of (tall?[[.11,.28,11],[.87,.345,14],[.13,.48,9]]:[[.081,.19,13],[.49,.387,14],[.507,.21,11],[.911,.542,9],[.119,.523,8]])){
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
function resetWeatherSample() {
  weatherSampleTime=weatherFrames=slowWindows=fastWindows=0;
}
function resizeWeather() {
  const tier=qualityTiers[weatherTier], ratio=min(dpr,tier.ratio);
  const width=round(w*ratio), height=round(h*ratio);
  if(weather.width!==width||weather.height!==height){weather.width=width;weather.height=height;}
  sky.setTransform(ratio,0,0,ratio,0,0);
  sky.lineJoin='round'; sky.lineCap='round';
  weather.dataset.quality=tier.name;
  app.dataset.quality=tier.name;
  $('qualityStatus').textContent='Active: '+tier.name[0].toUpperCase()+tier.name.slice(1);
  staticWeather=false;
  snowElapsed=0;
}
function setWeatherQuality(tier) {
  if(weatherTier===tier)return;
  const dropping=tier>weatherTier;
  weatherTier=tier;
  resizeWeather();
  snow(performance.now()*.001,0);
  resetWeatherSample();
  if(dropping) {
    // Back off before trying to restore detail on a marginal device.
    weatherCooldown=weatherRetryDelay;
    weatherRetryDelay=min(32,weatherRetryDelay*2);
  } else weatherCooldown=8;
}
function measureWeather(dt) {
  if(qualityPreference!=='auto'||reduced.matches||dt<=0||dt>.5) {
    resetWeatherSample();
    return;
  }
  weatherCooldown=max(0,weatherCooldown-dt);
  weatherSampleTime+=dt;
  weatherFrames++;
  if(weatherSampleTime<1.5)return;
  const fps=weatherFrames/weatherSampleTime;
  weatherSampleTime=weatherFrames=0;
  slowWindows=fps<48?slowWindows+1:0;
  fastWindows=weatherCooldown===0&&fps>=57?fastWindows+1:0;
  if(slowWindows>=2&&weatherTier<qualityTiers.length-1)setWeatherQuality(weatherTier+1);
  else if(fastWindows>=3&&weatherTier>0)setWeatherQuality(weatherTier-1);
}
function resize() {
  w=app.clientWidth; h=app.clientHeight;
  dpr=min(window.devicePixelRatio||1,2,Math.sqrt(4500000/(w*h)));
  tall=w<h; unit=clamp(min(w/1080,h/700),.72,1.75);
  horizon=h*(tall?.33:.321); nearY=h*(tall?.762:.8);
  laneWidth=min(w*.263,h*.332);
  for (const canvas of [scene,track]) {
    canvas.width=round(w*dpr); canvas.height=round(h*dpr);
    const c=canvas.getContext('2d');
    c.setTransform(dpr,0,0,dpr,0,0); c.lineJoin='round'; c.lineCap='round';
  }
  resizeWeather();
  resetWeatherSample();
  // These gradients depend on viewport geometry, not the game clock.
  roadSurface=grad(ctx,horizon,h,'#bce4ff','#e8f8ff','#86bbed');
  roadLane=grad(ctx,horizon,h,'#91c6f4','#cdeeff','#a4cffa');
  const rand=seeded(928);
  flakes=Array.from({length:clamp(round(w*h/6700),64,210)},()=>({
    x:rand()*w, y:rand()*h, size:(.6+rand()**2*3.8)*unit, phase:rand()*tau, speed:rand()*22+9
  }));
  staticWeather=false; drawScene();
}
function snow(t,dt) {
  if(reduced.matches&&staticWeather) return;
  staticWeather=true; sky.clearRect(0,0,w,h);
  const count=ceil(flakes.length*qualityTiers[weatherTier].density);
  for(let i=0;i<flakes.length;i++) {
    const flake=flakes[i];
    flake.y+=flake.speed*dt;
    if(flake.y>h+7) flake.y=-6;
    if(i>=count)continue;
    const s=flake.size, x=flake.x+sin(t*.6+flake.phase)*16, y=flake.y;
    sky.globalAlpha=(.36+(.5+sin(t*.98+flake.phase)*.5)*.58)*(mode==='home'?1:.53);
    if(mode==='home' && y>h*.125 && y<h*.76 && (tall?abs(x/w-.5)<.31:x>w*.12&&x<w*.85)) sky.globalAlpha*=.35;
    if(s>2.9) oval(sky,x,y,s*1.7,s*1.7,'#fff3');
    oval(sky,x,y,s,s,'white');
  }
  sky.globalAlpha=1;
}
resize();
window.addEventListener('resize',resize);

// The bar, obstacle and scenery sprites are cached canvases. The same artwork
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
// Two FlurryPost wrappers. Both have a gold outline and exposed chocolate.
function chocolate(c,wafer) {
  const wrapper=wafer?['#ff785c','#ef193c','#ac1139']:['#bb7dff','#7934de','#421197'];
  c.save(); c.translate(0,-53); c.rotate(wafer?.34:-.34);
  rect(c,-30,-49,60,99,6,'#ffdb40',ink,4);
  rect(c,-27,-46,54,56,5,'#542333');
  const cols=wafer?2:3, rows=wafer?1:2;
  const dx=50/cols, dy=38/rows;
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++) {
    const x=-25+dx*i, y=-44+dy*j;
    rect(c,x,y,dx-1,dy-1,3,grad(c,y,y+dy,'#de914e','#8e4025','#592031'));
    rect(c,x+3,y+3,dx-7,dy-7,2,'#9b4b2c');
    line(c,x+4,y+3,x+dx-5,y+3,'#ffbf74',1.8);
  }
  path(c,[-29,-17,-16,-11,-6,-15,10,-8,29,-16,29,12,-29,12],'#fff9dc');
  path(c,[-29,-9,-12,-4,0,-8,12,-2,29,-9,29,46,-29,46],grad(c,-9,46,...wrapper));
  line(c,-26,39,26,39,'#ffffff82',2);
  for(let x=-24;x<=24;x+=6)line(c,x,42,x,46,'#ffffff88',2);
  c.rotate(-.12);
  c.fillStyle='white';c.textAlign='center';c.font='italic 900 21px system-ui, sans-serif';
  c.fillText(wafer?'Crisp':'Melt',-2,21,48);
  c.font='900 9px system-ui'; c.fillStyle='#fff4af';
  c.fillText('FlurryPost',-3,34,46);
  c.restore();
  star(c,wafer?-40:40,-77,11,'#fff8a4','#e79909',1.5);
}
sprite('crisp',c=>chocolate(c,true));
sprite('melt',c=>chocolate(c,false));
// A short black-and-yellow hurdle with illuminated upward chevrons.
sprite('barrier',c=>{
  for(const x of [-44,44]){
    rect(c,x-6,-40,12,38,3,'#233354',ink,4);
    rect(c,x-13,-9,26,9,3,'#28324a',ink,3);
    rect(c,x-6,-55,12,14,5,'#ff8b0b',ink,3);
    oval(c,x,-51,4,3,'#fff4b4');
  }
  rect(c,-58,-46,116,34,5,'#ffb20b',ink,5);
  rect(c,-55,-43,110,7,2,'#ffe965');
  for(const side of [-1,1]){
    c.save();c.scale(side,1);
    for(const x of [15,35])path(c,[x,-42,x+11,-42,x+20,-16,x+9,-16],'#222341');
    c.restore();
  }
  rect(c,-21,-58,42,47,6,'#1a2442','#ffcc23',4);
  for(const y of [-39,-23])shape(c,'M-12 '+y+' l12 -10 12 10',null,'#fff365',6);
});
// A tall, jagged ice wall with an octagonal no-entry marker.
sprite('wall',c=>{
  path(c,[-54,-6,-52,-76,-33,-65,-24,-99,-5,-82,8,-116,25,-103,30,-72,50,-89,54,-5],
       grad(c,-116,-5,'#9adaff','#416ca4','#192f61'),ink,5);
  path(c,[-49,-69,-29,-39,-47,-11],'#82c8f8');
  path(c,[-22,-92,-12,-77,-23,-47],'#90d9ff');
  path(c,[-4,-80,10,-110,19,-103,5,-50],'#e3faff');
  path(c,[49,-78,46,-12,28,-55],'#79bae1');
  rect(c,-56,-13,112,13,4,'#961536',ink,4);
  for(let x=-54;x<45;x+=22)path(c,[x,-3,x+7,-10,x+17,-10,x+10,-3],'#ff5558');
  const oct=[-17,-94,17,-94,40,-71,40,-38,17,-15,-17,-15,-40,-38,-40,-71];
  path(c,oct,'#ed143c',ink,10); path(c,oct,grad(c,-95,-17,'#ff4d46','#d70532'),'#fff',4);
  line(c,-17,-71,17,-38,'#fff',11); line(c,17,-71,-17,-38,'#fff',11);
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
const sample=$('barIcon').getContext('2d');
blit(sample,'melt',29,79,.65);
blit(sample,'crisp',66,85,.65);
for (const key of ['barrier','wall']) {
  blit($(key+'Icon').getContext('2d'),key,48,key==='barrier'?73:93,.77);
}

// The back of the courier is a small articulated drawing. Lean, scarf,
// flippers and powder trails follow lateral motion and jumps independently.
function courier(c,x,y,scale,lean,t,jump,hit) {
  c.save(); c.translate(x,y); c.scale(scale,scale);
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

const duration=game.duration;
let accumulator=0;
let run, practice, pausedFrom, lastFrame, touch, best=0, soundOn=true, audio;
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

// Procedural non-musical SFX: short envelopes, icy noise and resonant transients.
let soundBus, noiseBuffer;
function unlock() {
  if(!soundOn)return;
  try {
    if(!audio) {
      audio=new (window.AudioContext||window.webkitAudioContext)();
      soundBus=audio.createGain();
      soundBus.gain.value=.7;
      const limiter=audio.createDynamicsCompressor();
      soundBus.connect(limiter); limiter.connect(audio.destination);
      noiseBuffer=audio.createBuffer(1,ceil(audio.sampleRate*.5),audio.sampleRate);
      const samples=noiseBuffer.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    }
    if(audio.state==='suspended')audio.resume().catch(()=>{});
    soundBus.gain.value=.7;
  } catch { audio=null; soundBus=null }
}
function soundEnvelope(source,start,length,volume,attack=.008) {
  const env=audio.createGain();
  env.gain.setValueAtTime(.0001,start);
  env.gain.exponentialRampToValueAtTime(volume,start+attack);
  env.gain.exponentialRampToValueAtTime(.0001,start+length);
  source.connect(env); env.connect(soundBus);
  source.start(start); source.stop(start+length+.005);
}
function sweep(from,to,length,volume,type='sine') {
  const source=audio.createOscillator(), start=audio.currentTime;
  source.type=type;
  source.frequency.setValueAtTime(from,start);
  source.frequency.exponentialRampToValueAtTime(to,start+length);
  soundEnvelope(source,start,length,volume);
}
function frost(length,volume,frequency,endFrequency,type='bandpass') {
  const source=audio.createBufferSource(), filter=audio.createBiquadFilter();
  const start=audio.currentTime;
  source.buffer=noiseBuffer;
  filter.type=type; filter.Q.value=.8;
  filter.frequency.setValueAtTime(frequency,start);
  filter.frequency.exponentialRampToValueAtTime(endFrequency,start+length);
  source.connect(filter);
  // Envelope connects the filter, but starts and stops the buffer source.
  const env=audio.createGain();
  env.gain.setValueAtTime(.0001,start);
  env.gain.exponentialRampToValueAtTime(volume,start+.006);
  env.gain.exponentialRampToValueAtTime(.0001,start+length);
  filter.connect(env); env.connect(soundBus);
  source.start(start); source.stop(start+length+.005);
}
function bell(strength=1) {
  // Simultaneous inharmonic resonances mimic one struck sleigh bell, not a tune.
  sweep(1480,1450,.19,.12*strength);
  sweep(3380,3260,.12,.045*strength);
  frost(.065,.12*strength,6900,3200);
}
function fx(event) {
  if(!soundOn||!audio||audio.state!=='running')return;
  switch(event) {
    case 'tap': sweep(580,230,.055,.09,'triangle'); break;
    case 'move': frost(.075,.09,1800,420); break;
    case 'hop': sweep(160,820,.15,.11); frost(.14,.1,700,3900); break;
    case 'bar': bell(.8); break;
    case 'combo': bell(1.2); frost(.28,.13,800,8500); break;
    case 'hit': sweep(130,32,.25,.22,'triangle'); frost(.27,.25,2400,300,'lowpass'); break;
    case 'stop': sweep(125,45,.36,.18,'triangle'); break;
    case 'count': sweep(460,390,.08,.12,'triangle'); break;
    case 'go': sweep(170,1050,.25,.15); frost(.25,.12,600,6400); break;
    case 'finish': bell(1.35); frost(.46,.19,950,7200); break;
    case 'spin': frost(.32,.15,400,5300); sweep(120,480,.22,.12); break;
    case 'reward': bell(1.35); frost(.3,.16,6500,1800); break;
  }
}
function haptic(pattern) {
  if(hapticsOn&&typeof navigator.vibrate==='function') {
    try { navigator.vibrate(pattern) } catch {}
  }
}
function setupPreferences() {
  $('graphics').value=qualityPreference;
  $('haptics').checked=hapticsOn;
  $('haptics').disabled=typeof navigator.vibrate!=='function';
  $('hapticStatus').textContent=$('haptics').disabled?'Unavailable in this browser':hapticsOn?'Enabled':'Off by default';
}
$('graphics').onchange=()=>{
  qualityPreference=$('graphics').value;
  save('fp-quality',qualityPreference);
  weatherCooldown=weatherRetryDelay=8;
  resetWeatherSample();
  setWeatherQuality(qualityPreference==='auto'?0:qualityTiers.findIndex(t=>t.name===qualityPreference));
};
$('haptics').onchange=()=>{
  hapticsOn=$('haptics').checked;
  save('fp-haptics',hapticsOn?'on':'off');
  $('hapticStatus').textContent=hapticsOn?'Enabled':'Off by default';
  if(hapticsOn)haptic(18);
  else if(typeof navigator.vibrate==='function'){try{navigator.vibrate(0)}catch{}}
};
setupPreferences();

// Screens, countdown and input routing
function setMode(next) {
  if((mode==='home')!==(next==='home'))staticWeather=false;
  mode=next; app.dataset.mode=mode;
  const home=mode==='home';
  $('home').hidden=$('help').hidden=$('leaders').hidden=!home;
  $('hud').hidden=$('pause').hidden=home||next==='end'||next==='arrival';
  $('delivered').hidden=next!=='arrival';
  const training=next==='training'||(next==='paused'&&!!practice);
  $('practiceTop').hidden=next!=='training';
  if(next!=='training')delete app.dataset.coach;
  else if(practice?.cue)app.dataset.coach=practice.cue.direction;
  $('points').hidden=$('timer').hidden=$('pace').hidden=training;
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
  const target=min(game.limit,run.previous+10);
  $('target').textContent=run.score===game.limit?'Perfect!':run.score>=target?'New best!':'Goal '+target;
  $('meter').value=Math.min(1,run.score/target);
  const left=ceil(duration-run.time);
  $('time').textContent=floor(left/60)+':'+String(left%60).padStart(2,'0');
  $('life').setAttribute('aria-label',run.lives===1?'1 life':run.lives+' lives');
  Array.from($('life').children).forEach((el,i)=>el.classList.toggle('empty',i>=run.lives));
  $('kind').hidden=run.board==='classic';
  $('speed').textContent=run.speed.toFixed(2)+'× speed';
  $('combo').hidden=run.streak<5;
}
function closeMenus(){
  for(const dialog of [skipConfirm,profile,board,challenge,panel]) if(dialog.open)dialog.close();
}
function launch(daily=false){
  if(!tutorialSeen)startPractice(daily);
  else startRun(daily);
}
function startRun(daily=false){
  closeMenus(); unlock(); fx('tap');
  const date=game.day();
  const seed=daily?game.dailySeed(date):floor(Math.random()*4294967296);
  // The competitive run is always freshly seeded and never inherits practice state.
  practice=null; arrivalTime=0;
  run={...game.start(seed),board:daily?date:'classic',previous:daily?localBest(date):best,count:2.25,particles:[],trail:[],message:0};
  $('guide').textContent='Deliver Christmas joy · 45 seconds';
  setMode('ready'); announce('3',3); hud(); drawScene(); lastFrame=performance.now(); accumulator=0;
}
function home(){
  closeMenus();
  $('best').textContent=best; setMode('home'); drawScene();
  run=null; practice=null; accumulator=0;
  $('guide').textContent='';
}
function move(d) {
  if(skipConfirm.open||(mode!=='playing'&&mode!=='training'))return;
  if(mode==='training'){
    if(practice.feedback||practice.accepted)return;
    const jump=practice.stage===2;
    const expected=jump?0:Math.sign(practice.safe-run.lane);
    if(d!==expected||(jump&&!practiceNeedsInput())){
      $('coachInstruction').textContent=jump?(practiceNeedsInput()?'Jump straight up now.':'Wait for JUMP NOW, then jump straight up.'):'Follow the gold arrow. Try '+practice.cue.direction+'.';
      fx('tap');
      return;
    }
    if(!game.steer(run,d))return;
    practice.accepted=true;
    updatePracticeCue();
  }else if(!game.steer(run,d))return;
  fx(d?'move':'hop');
}

// Three unscored lessons use the same movement, jump and collision rules.
// Only the practice clock is slowed. No score or prize is ever saved here.
const lessons=[
  {kind:'bar',distance:1.2},
  {kind:'wall',distance:2.1},
  {kind:'barrier',distance:2.1}
];
function startPractice(nextDaily=null){
  closeMenus(); unlock(); fx('tap');
  practice={nextDaily,stage:0,rate:1,feedback:0};
  run={...game.start(0),particles:[],trail:[],message:0,board:'practice',previous:0};
  setMode('training'); announce('');
  beginLesson(0);
  drawScene(); lastFrame=performance.now(); accumulator=0;
}
function beginLesson(stage,retry=false){
  const lesson=lessons[stage];
  practice.stage=stage; practice.feedback=0; practice.retry=retry; practice.accepted=false;
  const lane=retry?practice.lane:run.lane;
  practice.lane=lane;
  practice.safe=stage===0?1:0;
  practice.z=run.z+lesson.distance;
  // Retry only this obstacle. Keep the scenery and road moving continuously.
  Object.assign(run,{done:false,lives:1,hit:0,hop:0,lane,x:lane,lean:0,score:0,streak:0,bars:0});
  // Long practice retries must never hit the competitive 45-second end condition.
  if(run.tick>=(duration-3)*game.hz){run.tick=0;run.time=0;run.trail.length=0;}
  run.rows=[{kind:lesson.kind,z:practice.z,lane:stage===0?practice.safe:lane,wrapper:'melt'}];
  if(lesson.kind==='wall')run.rows.unshift({kind:'bar',z:practice.z,lane:practice.safe,wrapper:'crisp'});
  $('practiceTitle').textContent='Courier training · '+(stage+1)+'/3';
  $('guide').textContent='';
  updatePracticeCue();
}
function finishPractice(skipped=false){
  const next=practice.nextDaily;
  tutorialSeen=true;
  save('fp-tutorial-v3',skipped?'skipped':'done');

  practice=null;
  if(next===null)home();
  else startRun(next);
}
function practiceCue(){
  const stage=practice.stage;
  if(practice.feedback)return {
    action:stage===2?'TRAINING COMPLETE':'GREAT JOB!',
    text:stage===2?'Ready for your delivery.':'Next lesson coming up.',
    direction:'done'
  };
  if(practice.accepted)return {action:stage===2?'NICE JUMP!':'ON TRACK!',text:stage===2?'Clear the hurdle.':'Hold this lane.',direction:'done'};
  const mobile=coarsePointer.matches;
  if(stage<2){
    const side=practice.safe>run.lane?'right':'left';
    const key=side==='right'?'→':'←';
    const goal=stage===0?'collect the bar':'dodge the red X';
    return {action:'MOVE '+side.toUpperCase(),text:(mobile?'Swipe '+side:'Press '+key)+' to '+goal+'.',direction:side,lane:practice.safe};
  }
  const jumpNow=practiceNeedsInput();
  return {action:jumpNow?'JUMP NOW!':'GET READY TO JUMP',
    text:jumpNow?(mobile?'Swipe up or tap ↑.':'Press Space or ↑ to jump.'):practice.retry?'Try again — wait for the jump signal.':'Wait for the jump signal.',
    direction:jumpNow?'up':'wait',lane:practice.lane};
}
function updatePracticeCue(){
  const cue=practice.cue=practiceCue();
  // Only update the DOM when something actually changes.
  if($('coachAction').textContent!==cue.action)$('coachAction').textContent=cue.action;
  if($('coachInstruction').textContent!==cue.text)$('coachInstruction').textContent=cue.text;
  if($('practiceCoach').dataset.direction!==cue.direction)$('practiceCoach').dataset.direction=cue.direction;
  if(app.dataset.coach!==cue.direction)app.dataset.coach=cue.direction;
}
// Hold safely just before an obstacle until a beginner performs the action.
// The competitive clock never uses this gate.
function practiceNeedsInput(){
  if(practice.feedback||practice.accepted)return false;
  const lead=practice.stage===2?run.speed*training.jumpLead/game.hz:training.steerLead;
  return practice.z-run.z<=lead;
}
function practiceStep(){
  const dt=1/game.hz;
  game.advance(run,value=>{
    if(value>0)burst(run.x,'','#ffde3b',6);
  });
  if(practice.feedback){
    if(--practice.feedback===0){
      const next=practice.stage+1;
      if(next===lessons.length){finishPractice();return}
      beginLesson(next);
    }
  } else if(run.z>=practice.z){
    const passed=practice.accepted&&!run.done&&(practice.stage===2?
      game.height(run)>=.26:run.bars>0&&abs(run.x-practice.safe)<.5);
    if(passed){
      practice.feedback=training.successTicks;
      fx('bar'); haptic(12); updatePracticeCue();
    }else{
      fx('tap'); beginLesson(practice.stage,true);
    }
  }
  if(practiceNeedsInput()&&practice.stage===2&&practice.cue.direction!=='up')updatePracticeCue();
  updateEffects(dt);
}
function practiceTimeScale(dt){
  const target=practice.feedback||practice.accepted ? 1 : (practice.z-run.z<1.6 ? .42 : .72);
  practice.rate+=(target-practice.rate)*min(1,dt*9);
  return practice.rate;
}

function burst(lane,caption,color,amount) {
  const x=w/2+lane*laneWidth, y=nearY-heroSize()*.74;
  if(caption) run.particles.push({x,y:y-heroSize()*.33,dy:-h*.24,dx:0,life:.65,caption,color});
  if(!reduced.matches) for(let i=0;i<amount;i++) {
    const a=Math.random()*tau,speed=h*(.09+Math.random()*.27);
    run.particles.push({x,y,dx:cos(a)*speed,dy:sin(a)*speed-h*.07,life:.34+Math.random()*.28,color});
  }
}
// The pointer stays at twelve o'clock. The first wedge is centered there.
const prizes=[
  {label:'Free',item:'bar',reward:'Free Crisp bar',color:'#db2350'},
  {label:'₹50',item:'off',reward:'₹50 off chocolates',color:'#1268cf'},
  {label:'Free',item:'cocoa',reward:'Free hot cocoa',color:'#008775'},
  {label:'₹100',item:'off',reward:'₹100 off a gift box',color:'#8033c5'},
  {label:'2 for 1',item:'bars',reward:'Two Melt bars for one',color:'#c54318'},
  {label:'Gift',item:'box',reward:'Holiday chocolate box',color:'#17469c'}
];
const wheel=$('wheel');
function drawWheel(){
  const c=wheel.getContext('2d'),slice=tau/prizes.length;
  c.save();c.translate(360,360);
  oval(c,0,0,351,351,grad(c,-350,350,'#fff69c','#f7a00e','#ffe765'),ink,12);
  for(let i=0;i<30;i++){
    const a=i*tau/30;
    oval(c,330*sin(a),330*cos(a),8,8,'#fffde4','#e9981e',2);
  }
  oval(c,0,0,309,309,ink);
  for(const p of prizes){
    c.beginPath();c.moveTo(0,0);
    c.arc(0,0,300,-PI/2-slice/2,-PI/2+slice/2);
    c.closePath();paint(c,p.color,'#fff8da',5);
    c.textAlign='center';c.fillStyle='#fff';
    c.font='900 54px Inter, "Noto Sans Display", system-ui, sans-serif';c.fillText(p.label,0,-197,183);
    c.font='bold 41px Inter, "Noto Sans Display", system-ui, sans-serif';c.fillText(p.item,0,-149,133);
    c.rotate(slice);
  }
  oval(c,0,0,73,73,grad(c,-72,72,'#fff597','#ffb224'),ink,9);
  star(c,0,0,47,'#fffbe1','#de7a16',6,0);
  c.restore();
}
drawWheel();
function resetWheel(){
  wheel.style.transition='none';
  wheel.style.transform='rotate(0deg)';
  $('ticket').hidden=true;
  $('deliveryReward').textContent='Spin to reveal';
  $('spin').hidden=false;
  $('spin').disabled=false;
  $('spin').textContent='Spin to win';
}
$('spin').onclick=()=>{
  if(mode!=='end'||!run.won||run.prize!==undefined)return;
  const winner=run;
  unlock(); fx('spin');
  winner.prize=floor(Math.random()*prizes.length);
  const prize=prizes[winner.prize];
  const turns=5*360-winner.prize*360/prizes.length;
  const ms=reduced.matches?0:3600;
  $('spin').disabled=true;
  $('spin').textContent='Spinning…';
  $('deliveryReward').textContent='Spinning…';
  wheel.style.transition='transform '+ms+'ms cubic-bezier(.13,.66,.14,1)';
  wheel.style.transform='rotate('+turns+'deg)';
  // Keep the reward with the saved run, even if the player leaves during the spin.
  winner.entry.prize=prize.reward;
  save('fp-scores',JSON.stringify(historyRows));
  setTimeout(()=>{
    if(run!==winner||mode!=='end')return;
    $('spin').hidden=true;
    $('ticket').textContent=prize.reward;
    $('ticket').hidden=false;
    $('deliveryReward').textContent=prize.reward;
    fx('reward'); haptic([15,35,20]);
    if(document.activeElement===document.body)$('mainAction').focus({preventScroll:true});
  },ms);
};

// A courier rank is a score-based label, not a new scoring mechanic.
function courierRank(score) {
  const fraction=score/game.limit;
  return fraction>=.8?'Gold':fraction>=.5?'Silver':'Bronze';
}
function renderDeliveryReceipt(won) {
  $('stamp').hidden=won;
  for(const id of ['deliveryHeader','deliveryRoute','deliveryDetails','receiptReward'])
    $(id).hidden=!won;
  if(!won)return;
  $('deliveryRoute').textContent=run.board==='classic'?
    'Classic · North Pole Express':'Daily · '+formatDay(run.board);
  $('deliveryTime').textContent=floor(run.time)+'s';
  $('deliveryBars').textContent=run.bars;
  const rank=courierRank(run.score);
  $('deliveryRank').textContent=rank;
  $('deliveryRank').dataset.rank=rank.toLowerCase();
}
function recordResult() {
  const daily=run.board!=='classic';
  const before=daily?localBest(run.board):best;
  const record=run.score>before;
  if(!daily&&record) {
    best=run.score;
    save('fp-best',String(best));
  }
  saveRun();
  return {daily,before,record};
}
function finish(won) {
  setMode('end');
  const {daily,before,record}=run.result;
  if(!won||!arrivalTime)fx(won?'finish':'stop');
  $('total').textContent=run.score;
  $('record').textContent=record?(daily?'New daily best!':'New personal best!'):(daily?'Daily best ':'Best score ')+max(before,run.score);
  run.won=won;
  $('celebration').hidden=!won;
  if(won)haptic([22,45,30]);
  panel.dataset.result=won?'victory':'defeat';
  $('stamp').textContent=(daily?'Daily':'Classic')+' · '+floor(run.time)+'s · '+run.bars+(run.bars===1?' bar':' bars');
  renderDeliveryReceipt(won);
  $('summary').textContent=won?'Christmas village reached!':
    run.lastHit==='wall'?'You hit the red X. Switch lanes to dodge it.':'You hit a hurdle. Jump just before it or switch lanes.';
  $('shareLabel').textContent=won?'Share receipt':'Share game';
  $('manualShare').hidden=true;
  $('prizes').hidden=!won;
  if(won)resetWheel();
  const high=max(before,run.score);
  const goal=high+10;
  $('nextGoal').textContent=run.score===game.limit?'Perfect score! Every bar collected.':
    high>=game.limit?'Perfect score target · '+game.limit:
    record?'Next target · '+goal+' points':(goal-run.score)+' more points to beat your best';
  updateProfileLabels();
  announce(''); $('guide').textContent='';
  showPanel(won?'Delivery complete!':'Defeat',high>=game.limit?'Play again':high?'Beat '+high:'Try again');
}
// Competitive simulation and transient effects
function step() {
  const dt=1/game.hz;
  if(mode==='ready') {
    const prev=ceil(run.count/.75);
    run.count-=dt;
    if(run.count<=0){setMode('playing');announce('Go!',.65);fx('go')}
    else if(ceil(run.count/.75)!==prev){announce(String(prev-1),1);fx('count')}
    return;
  }
  const oldTime=run.time, oldZ=run.z, oldStreak=run.streak;
  if(run.message>0 && (run.message-=dt)<=0) announce('');
  game.advance(run,value=>{
    if(value<0) {
      burst(run.x,'−1','#ff5d58',16); fx('hit'); haptic(75);
    } else {
      fx(run.streak===5?'combo':'bar'); haptic(run.streak===5?[12,25,18]:8);
      burst(run.x,'+'+value,'#ffde3b',8);
      if(run.previous && run.score>run.previous && run.score-value<=run.previous)announce('New best!',.85);
      else if(run.streak===5)announce('2× bars!',.68);
    }
  });
  // Start each new scenery phase beyond the horizon to avoid visible swaps.
  const horizonRow=floor(run.z/.38)+21;
  if(oldTime<route.lights&&run.time>=route.lights)run.litFrom=horizonRow;
  if(oldTime<route.village&&run.time>=route.village)run.villageFrom=horizonRow;
  if(run.z>=2.1&&oldZ<2.1)$('guide').textContent='';
  if(oldTime<route.arrival&&run.time>=route.arrival)announce('Village ahead!',.85);
  if(run.tick%6===0||oldStreak!==run.streak||ceil(duration-oldTime)!==ceil(duration-run.time)||run.hit===.42)hud();
  if(run.done){
    // Persist immediately even if the tab closes during the celebration.
    run.result=recordResult();
    if(run.lives&&!reduced.matches){
      setMode('arrival');
      burst(run.x,'','#ffffff',26);
      fx('finish');
    }else finish(run.lives>0);
    return;
  }
  updateEffects(dt);
}
function updateParticles(dt){
  for(const p of run.particles){
    p.x+=p.dx*dt; p.y+=p.dy*dt; p.life-=dt;
    if(!p.caption) p.dy+=dt*h*.73;
  }
  // Compact expired particles in place instead of allocating a new array per tick.
  let active=0;
  for(const p of run.particles)if(p.life>0)run.particles[active++]=p;
  run.particles.length=active;
}
function updateEffects(dt){
  updateParticles(dt);
  if(!run.trail.length || run.time-run.trail[0].t>.02) run.trail.unshift({x:run.x,z:run.z,t:run.time,jump:run.hop>0});
  if(run.trail.length>24) run.trail.pop();
}

// Perspective projection. The collision line is the base of the real sled.
// The draw order runs from the horizon to the player.
const scaleAt = delta => 1/(1+.78*delta);
const ground = s => horizon+(nearY-horizon)*(s-.15)/.85;
const heroSize = () => min(h*.196,laneWidth*.86);
// Choose scenery by its position on the course, so visible trees never switch sprites.
function roadside(index,phase){
  if(phase>=route.village)return index%3===0?'house':'lights';
  if(phase>=route.lights)return index%6===0?'house':index%3===0?'pine':'lights';
  return index%6===0?'house':index%3===1?'lights':'pine';
}
function road(t,z) {
  const c=ctx, mid=w/2, start=.15, end=1.69;
  const plane=(a,b,l,r,color)=>{
    path(c,[mid+a*l*laneWidth,ground(a),mid+a*r*laneWidth,ground(a),
      mid+b*r*laneWidth,ground(b),mid+b*l*laneWidth,ground(b)],color);
  };
  c.fillStyle=roadSurface; c.fillRect(0,horizon,w,h-horizon);
  plane(start,end,-1.62,1.62,roadLane);
  for(const side of [-1,1]){
    plane(start,end,1.49*side,1.62*side,'#77aee5');
    plane(start,end,1.44*side,1.49*side,'#ffffff');
    plane(start,end,1.62*side,1.83*side,'#dff6ff');
    plane(start,end,.48*side,.52*side,'#88bcee88');
  }
  for(let i=floor(z/.21)+36;i>=floor(z/.21)-3;i--) {
    const gap=i*.21-z;
    if(gap<-.52)continue;
    const a=scaleAt(gap), b=scaleAt(gap+.108);
    for(const side of [-1,1]) {
      plane(a,b,.487*side,.513*side,'#fff');
      const x=mid+side*a*laneWidth*(.7+.6*(.5+.5*sin(i*12.53+side)));
      oval(c,x,ground(a),3*a,2*a,'#fff9');
    }
  }

  for(let i=floor(z/.38)+20;i>=floor(z/.38)-2;i--){
    const gap=i*.38-z;
    if(gap<-.52) continue;
    const s=scaleAt(gap), y=ground(s);
    for(const d of [-1,1]){
      const n=abs(i+d*8);
      const size=laneWidth*s*(1.74+sin(i+d)*.41);
      const edge=1.68*laneWidth*s+size*(n%6===0?.6:.38);
      const x=mid+d*(edge+laneWidth*s*.32*(.5+.5*sin(n*563)));
      if(x+size*.6>0 && x-size*.6<w) {
        oval(c,x,y,size*.56,size*.058,'#4f8ec04a');
        const phase=i>=run.villageFrom?route.village:i>=run.litFrom?route.lights:0;
        blit(c,roadside(n,phase),x,y,size/103);
      }
      const postX=mid+d*laneWidth*s*1.631;
      if(postX>-50&&postX<w+50){
        oval(c,postX,y,s*laneWidth*.11,s*laneWidth*.035,'#3574b956');
        blit(c,'post',postX,y,s*laneWidth*.48/100);
      }
    }
  }
  const remaining=(duration-t)*run.speed-arrivalTime*.52;
  if(!practice&&t>=route.arrival) {
    const s=scaleAt(remaining), y=ground(s);
    c.save(); c.translate(mid,y);
    c.scale(s*laneWidth/100,s*min(laneWidth,h*.32)/100);
    for(const sign of [-1,1]) {
      rect(c,sign*150-5,-166,10,167,4,'white',ink,2);
      for(let k=0;k<10;k++)rect(c,sign*150-4,k*-16-12,8,8,0,'#ec2c46');
    }
    rect(c,-163,-174,326,52,8,'#e42141',ink,4);
    rect(c,-165,-179,330,12,6,'#fff');
    c.fillStyle='white'; c.font='italic 1000 31px system-ui'; c.textAlign='center'; c.fillText('FlurryPost',0,-135);
    rect(c,-103,-123,206,25,7,'#103465',ink,2);
    c.font='900 17px system-ui';c.fillStyle='#ffed92';c.fillText('Christmas Village',0,-105);
    for(let i=-10;i<10;i++)for(let j=0;j<2;j++)rect(c,i*15,-j*9,15,9,0,(i+j)%2?'#244b80':'#fff');
    c.restore();
  }
}
function speedLines(c,t,speed) {
  if(reduced.matches||speed<2.15)return;
  const count=qualityTiers[weatherTier].lines;
  for(let i=0;i<count;i++) {
    const f=(t*(.66+speed*.16)+i*.618)%1, sign=i%2?1:-1;
    const x=w*.5+sign*w*(.39+.13*f), y=h*(.36+.6*f);
    c.globalAlpha=(speed-2)*sin(f*PI)*.45;
    line(c,x,y,x+sign*w*.026,y+h*(.035+.045*f),'#e9faff',1.2+f*2);
  }
  c.globalAlpha=1;
}
function drawPracticeHint(c){
  if(mode!=='training'||practice.feedback||practice.accepted)return;
  const cue=practice.cue, distance=max(0,practice.z-run.z);
  const a=scaleAt(max(.5,distance+.35)), b=1;
  const mid=w/2, lane=cue.lane, edge=.36;
  path(c,[mid+a*(lane-edge)*laneWidth,ground(a),mid+a*(lane+edge)*laneWidth,ground(a),
    mid+b*(lane+edge)*laneWidth,ground(b),mid+b*(lane-edge)*laneWidth,ground(b)],'#ffdd5260','#ffe161',3);
}
function drawPracticeArrow(c){
  if(mode!=='training'||practice.feedback||practice.accepted)return;
  const cue=practice.cue;
  if(cue.direction==='wait')return;
  const mid=w/2;
  // Outlined arrows stay above or beside the artwork, never on its hit line.
  const size=clamp(laneWidth*.32,25,51);
  const pulse=reduced.matches?1:.93+.07*sin(performance.now()*.009);
  let x=mid+cue.lane*laneWidth, y=nearY-heroSize()*1.45, angle=PI;
  if(cue.direction==='up'){
    x=mid+(run.lane+(run.lane===1?-.57:.57))*laneWidth; y=nearY-heroSize()*.65; angle=0;
  }else {angle=cue.direction==='right'?PI/2:-PI/2;x=mid+practice.lane*laneWidth+(cue.direction==='right'?1:-1)*laneWidth*.55;}
  c.save();c.translate(x,y);c.rotate(angle);c.scale(pulse,pulse);
  path(c,[0,-size*.8,size*.65,0,size*.24,0,size*.24,size*.75,-size*.24,size*.75,-size*.24,0,-size*.65,0],
    '#ffdf46','#081c42',4);
  c.restore();
}
function showRun() {
  const c=ctx, t=run.time, z=run.z, s=heroSize();
  c.clearRect(0,0,w,h);
  road(t,z+arrivalTime*.52);
  if(mode!=='training')speedLines(c,t,run.speed);
  drawPracticeHint(c);
  const jump=game.height(run), x=w/2+laneWidth*run.x, y=nearY-jump*s*.94;
  // Curved marks left in the snow by the runners.
  for(let i=1;i<run.trail.length;i++){
    const a=run.trail[i-1], b=run.trail[i]; if(a.jump||b.jump)continue;
    const k=scaleAt(a.z-z), l=scaleAt(b.z-z);
    if(k>1.7||l>1.7)break;
    for(const sign of [-1,1]){
      const off=sign*s*.245, xa=w/2+k*(a.x*laneWidth+off), xb=w/2+l*(b.x*laneWidth+off);
      line(c,xa,ground(k),xb,ground(l),'#7db2df',s*.045*k);
      line(c,xa+3,ground(k),xb+3,ground(l),'#e7f8ff',s*.024*k);
    }
  }
  // Rows are sorted farthest to nearest. Only visit the visible suffix,
  // retaining the original far-to-near draw order.
  const viewDistance=mode==='training'?7.5:min(7.5,(duration-t)*run.speed);
  let first=run.rows.length;
  while(first>0 && run.rows[first-1].z-z<=viewDistance)first--;
  for(let i=first;i<run.rows.length;i++) {
    const item=run.rows[i], delta=item.z-z;
    const k=scaleAt(delta), pick=item.kind==='bar';
    const a=w/2+laneWidth*k*item.lane, b=ground(k);
    const scale=k*min(laneWidth*.0086,h*.002);
    c.save();
    if(delta>6.4)c.globalAlpha=clamp((7.5-delta)/1.1,0,1);
    if(pick){
      oval(c,a,b,scale*26,scale*7,'#16857e61');
      c.translate(a,b-scale*(10+sin(t*4+item.z)*3));
      c.rotate(.085*sin(t*4+item.z));
      glow(c,0,-34*scale,scale*62,'#ffed77ee');
      blit(c,item.wrapper,0,0,scale*.72);
    } else {
      const wide=scale*60;
      const color=item.kind==='wall'?'#ff164c':'#ffac08';
      oval(c,a,b,wide,scale*10,color+'70');
      // A coloured ground marking remains visible when the sled passes in front.
      for(const side of [-1,1]){
        line(c,a+side*wide*.9,b,a+side*wide*1.1,b+scale*14,color,4*scale);
      }
      blit(c,item.kind,a,b,scale);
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
  if(run.streak>=5) {
    const pulse=reduced.matches?1:.8+.2*sin(t*8);
    oval(c,x,y-s*.19,s*.58,s*.22,'#ffd83c26','#ffdb57b8',2*pulse);
    if(weatherTier<2)glow(c,x,y-s*.42,s*.78,'#ffdd5650');
  }
  courier(c,x,y,s/130,run.lean,t,jump,run.hit);
  for(const p of run.particles){
    c.globalAlpha=min(1,p.life*4);
    if(p.caption){
      c.font='1000 '+clamp(s*.25,22,49)+'px system-ui';
      c.textAlign='center';c.lineWidth=5;c.strokeStyle=ink;c.fillStyle=p.color;
      c.strokeText(p.caption,p.x,p.y);c.fillText(p.caption,p.x,p.y);
    }else star(c,p.x,p.y,6*unit,p.color,'#fff8c8',1,t*9);
  }
  c.globalAlpha=1;
  drawPracticeArrow(c);
  if(run.hit>.12 && !reduced.matches){
    c.fillStyle='rgba(247,25,48,'+(run.hit-.12)*.67+')'; c.fillRect(0,0,w,h);
  }
}

// Both modes keep the top 20 local runs. No account or network is needed.
const board=$('board'), challenge=$('challenge'), profile=$('profile'), skipConfirm=$('skipConfirm');
function load(key,fallback){
  try { return localStorage.getItem(key)||fallback } catch { return fallback }
}
function save(key,value){
  try{ localStorage.setItem(key,value); return true }catch{ return false }
}
// One local arcade profile. Legacy initials remain attached to older scores.
const validName=name=>typeof name==='string'&&/^[A-Za-z0-9_]{3,18}$/.test(name);
function randomName(){
  const prefixes=['Frost','Cocoa','Snow','Jolly','Arctic','Candy','Merry','Winter'];
  const suffixes=['Fox','Penguin','Rider','Elf','Courier','Bear','Dash'];
  return prefixes[floor(Math.random()*prefixes.length)]+suffixes[floor(Math.random()*suffixes.length)]+floor(10+Math.random()*90);
}
let playerName=load('fp-profile','');
if(!validName(playerName)){playerName=randomName();save('fp-profile',playerName);}
function updateProfileLabels(){
  for(const id of ['homeName','pauseName','boardName'])$(id).textContent=playerName;
  $('resultName').textContent=run?.entry?.name||playerName;
}
function openProfile(){
  $('playerName').value=playerName;
  $('nameError').textContent='';
  $('playerName').setAttribute('aria-invalid','false');
  profile.showModal(); $('playerName').focus(); $('playerName').select();
}
function changeName(name){
  if(!validName(name))return false;
  playerName=name;
  // Update records owned by this profile; don't overwrite other old initials.
  for(const row of historyRows)if(row.profile===true)row.name=name;
  if(run?.entry?.profile===true)run.entry.name=name;
  save('fp-profile',name);
  save('fp-scores',JSON.stringify(historyRows));
  updateProfileLabels();
  if(board.open)renderBoard();
  if(run?.entry){$('manualShare').hidden=true;$('shareLabel').textContent=run.won?'Share receipt':'Share game';}
  return true;
}
for(const id of ['profileHome','profilePause','profileResult','profileBoard'])$(id).onclick=openProfile;
$('profileForm').onsubmit=e=>{
  e.preventDefault();
  if(changeName($('playerName').value.trim()))profile.close();
  else{
    $('nameError').textContent='Use 3–18 letters, numbers or underscores.';
    $('playerName').setAttribute('aria-invalid','true');$('playerName').focus();
  }
};
$('closeProfile').onclick=$('cancelProfile').onclick=()=>profile.close();
updateProfileLabels();

let historyRows=[];
try{
  const scores=JSON.parse(load('fp-scores','[]'));
  if(Array.isArray(scores))historyRows=scores.filter(r=>r&&Number.isFinite(r.score));
}catch{}
if(best>0 && !historyRows.some(row=>row.board==='classic' && row.score>=best)){
  historyRows.push({board:'classic',score:best,stamp:null});
}
const localRows=key=>historyRows.filter(row=>row.board===key).sort((a,b)=>b.score-a.score).slice(0,20);
const localBest=key=>localRows(key)[0]?.score||0;
function saveRun(){
  run.entry={name:playerName,profile:true,board:run.board,score:run.score,bars:run.bars,stamp:Date.now()};
  historyRows.unshift(run.entry);
  historyRows=localRows('classic').concat(localRows(game.day()));
  if(run.board!=='classic' && run.board!==game.day()) historyRows.push(run.entry);
  return save('fp-scores',JSON.stringify(historyRows));
}
const formatDay=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
let selected='classic', currentDay=game.day();
function setDay(){
  currentDay=game.day();
  $('dateLabel').textContent=formatDay(currentDay);
  $('dayScore').textContent=localBest(currentDay);
}
setInterval(()=>{
  if(currentDay===game.day())return;
  setDay();
  if(board.open && selected!=='classic'){selected=currentDay;renderBoard()}
},10000);

function mark(id,value){$(id).setAttribute('aria-pressed',String(value))}
function renderBoard(){
  const daily=selected!=='classic';
  const list=$('standings'), status=$('boardStatus');
  mark('dayTab',daily);mark('classicTab',!daily);
  $('boardDate').textContent=daily?formatDay(selected)+' · Resets at midnight IST':'All-time scores';
  $('boardBest').textContent='Your best · '+(daily?localBest(selected):best);
  $('boardPlay').textContent=daily?'Start daily':'Play classic';
  list.replaceChildren();
  const rows=localRows(selected);
  status.textContent=rows.length?'Top 20 runs on this device':'Play a round to set your first score.';
  for(const [i,row] of rows.entries()){
    const line=document.createElement('li');
    if(row===run?.entry)line.className='mine';
    const label=(row.name||'YOU')+'  ·  '+(row.stamp?new Date(row.stamp).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Previous best');
    for(const content of [i+1,label,row.score]){
      const span=document.createElement('span');
      span.textContent=content;
      if(content===label && row.prize){
        const reward=document.createElement('small');
        reward.textContent='Demo prize · '+row.prize;
        span.append(reward);
      }
      line.append(span);
    }
    list.append(line);
  }
}
function openBoard(key){
  selected=key;

  board.showModal();
  board.scrollTop=0;
  renderBoard();
}
$('leaders').onclick=()=>openBoard('classic');
$('daily').onclick=()=>{unlock();fx('tap');setDay();challenge.showModal()};
$('closeDay').onclick=()=>challenge.close();
$('startDay').onclick=()=>launch(true);
$('dailyLeaders').onclick=()=>openBoard(game.day());
$('closeBoard').onclick=()=>board.close();
$('resultsBoard').onclick=()=>openBoard(run.board);
$('dayTab').onclick=()=>{selected=game.day();renderBoard()};
$('classicTab').onclick=()=>{selected='classic';renderBoard()};
$('boardPlay').onclick=()=>launch(selected!=='classic');

// Dialogs, sharing and device controls
const panel=$('panel');
function showPanel(title,action) {
  $('heading').textContent=title;
  $('rules').hidden=mode!=='home';
  $('polishSettings').hidden=mode==='end';
  $('replayTutorial').hidden=mode!=='home';
  if(mode!=='end')$('celebration').hidden=true;
  if(mode!=='end') {
    delete panel.dataset.result;
    $('prizes').hidden=true;
  }
  $('receipt').hidden=$('outcomeArt').hidden=$('resultLinks').hidden=mode!=='end';
  $('manualShare').hidden=true;
  $('back').hidden=mode==='home';
  $('mainAction').textContent=action;
  $('close').setAttribute('aria-label',mode==='paused'?'Resume':'Close');
  panel.showModal();
  $(mode==='end'&&run.won?'spin':'mainAction').focus({preventScroll:true}); panel.scrollTop=0;
}
function pause(){
  if(skipConfirm.open)return;
  if(mode!=='playing'&&mode!=='ready'&&mode!=='training')return;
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
$('start').onclick=()=>launch();
$('skipTutorial').onclick=()=>{
  if(mode!=='training')return;
  skipConfirm.showModal();
  $('keepPracticing').focus();
};
function cancelSkip(){
  skipConfirm.close();
  track.focus({preventScroll:true});
}
$('keepPracticing').onclick=cancelSkip;
skipConfirm.addEventListener('cancel',e=>{e.preventDefault();cancelSkip()});
$('confirmSkip').onclick=()=>{if(mode==='training')finishPractice(true)};
$('replayTutorial').onclick=()=>startPractice(null);
$('mainAction').onclick=()=>mode==='paused'?resume():launch(mode==='end'&&run.board!=='classic');
$('help').onclick=()=>{unlock();fx('tap');showPanel('How to play','Play now')};
$('sound').onclick=()=>{
  soundOn=!soundOn;
  if(!soundOn&&soundBus)soundBus.gain.value=0;
  unlock(); fx('tap'); updateSound();
  try{ localStorage.setItem('fp-sound',soundOn?'on':'off') }catch{}
};
// Share the result without including private query strings or local file paths.
$('share').onclick=async()=>{
  const finished=run;
  const course=run.board==='classic'?'Classic':'Daily '+run.board;
  let text=run.entry.name+' scored '+run.score+' in FlurryPost’s Polar Dash ('+course+'). Can you beat me?';
  if(run.won) {
    text='FlurryPost delivery complete! '+run.entry.name+' · '+courierRank(run.score)+' courier · '+run.score+
      ' points · '+run.bars+' chocolate bars · '+floor(run.time)+'s ('+course+').';
    if(!$('ticket').hidden)text+=' Demo reward: '+$('deliveryReward').textContent+'.';
    text+=' Can you beat my delivery?';
  }
  const data={title:'Polar Dash',text};
  if(location.protocol==='https:'||location.protocol==='http:')data.url=location.origin+location.pathname;
  if(navigator.share){
    try{await navigator.share(data);return}
    catch(err){if(err.name==='AbortError')return}
  }
  const message=data.url?text+' '+data.url:text;
  if(run!==finished)return;
  try{
    await navigator.clipboard.writeText(message);
    if(run===finished)$('shareLabel').textContent=run.won?'Receipt copied!':data.url?'Link copied!':'Score copied!';
  }catch{
    if(run!==finished)return;
    const field=$('manualShare');
    field.hidden=false;field.value=message;field.focus();field.select();
  }
};
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey) return;
  if(skipConfirm.open||profile.open||board.open||challenge.open)return;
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
    if(e.code==='Space'&&document.activeElement===$('skipTutorial'))return;
    e.preventDefault();
    if(!e.repeat) move(keys[e.code]);
  }
});
for(const btn of document.querySelectorAll('[data-move]')) {
  btn.addEventListener('pointerdown',e=>{e.preventDefault();move(Number(btn.dataset.move))});
  btn.addEventListener('click',e=>{if(!e.detail)move(Number(btn.dataset.move))});
}
track.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||(mode!=='playing'&&mode!=='ready'&&mode!=='training'))return;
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

// The display frame rate can vary; the simulation always uses game.hz.
function frame(now) {
  const rawDt=(now-lastFrame)/1000;
  const dt=clamp(rawDt,0,.29);
  lastFrame=now;
  // The finish animation advances only decorative effects after the last scored tick.
  if(mode==='arrival'){
    arrivalTime=min(route.celebration,arrivalTime+dt);
    updateParticles(dt);
    showRun();
    if(arrivalTime>=route.celebration)finish(true);
  }else if(mode==='training'&&!skipConfirm.open){
    if(practiceNeedsInput())accumulator=0;
    else {
      accumulator+=dt*game.hz*practiceTimeScale(dt);
      while(accumulator>=1&&mode==='training'&&!practiceNeedsInput()){
        accumulator--;practiceStep();
      }
    }
    if(run&&mode!=='home')showRun();
  }else if(mode==='playing'||mode==='ready'){
    accumulator+=dt*game.hz;
    while(accumulator>=1&&(mode==='ready'||mode==='playing')){accumulator--;step();}
    if(run)showRun();
  }
  if(!document.hidden&&!panel.open&&!board.open&&!challenge.open&&!profile.open&&!skipConfirm.open) {
    measureWeather(rawDt);
    if(!reduced.matches || !staticWeather) {
      const rate=qualityTiers[weatherTier].rate;
      snowElapsed+=dt;
      // Keep the fractional time so flakes move at the same speed in both tiers.
      const elapsed=floor(snowElapsed*rate+1e-6)/rate;
      if(!staticWeather || elapsed>0) {
        snow(now*.001,elapsed);
        snowElapsed=max(0,snowElapsed-elapsed);
      }
    }
  } else {
    snowElapsed=0;
    resetWeatherSample();
  }
  requestAnimationFrame(frame);
}
setMode('home');
lastFrame=performance.now();
requestAnimationFrame(frame);
