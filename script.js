'use strict';

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// The browser and the optional same-origin scoreboard replay the same fixed
// 60 Hz simulation. A run is identified by its course seed and timed inputs.
function polarRules() {
  const duration=60, hz=60, jumpTicks=50;
  const day = (now=Date.now()) => new Date(now+19800000).toISOString().slice(0,10);
  function dailySeed(date) {
    return Math.imul(Number(date.replaceAll('-','')),2654435761)>>>0;
  }
  function makeCourse(seed) {
    const random=seeded(seed), rows=[];
    const put=(z,lane,kind='gift')=>rows.push({z,lane,kind});
    for(const z of [1,1.53,2.06]) put(z,0);
    let lane=0;
    for(let row=0,z=3.52;z<duration*2+5;row++) {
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
    return {seed,rows:makeCourse(seed),tick:0,time:0,score:0,streak:0,gifts:0,
      lives:3,x:0,lane:0,lean:0,hop:0,z:0,speed:1,hit:0,done:false};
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
    const dx=r.lane-r.x;
    r.lean+=(Math.max(-1,Math.min(1,dx*3))-r.lean)*.23;
    r.x+=Math.max(-.11,Math.min(.11,dx));
    r.time=++r.tick/hz;
    r.hop=Math.max(0,r.hop-1);
    r.hit=Math.max(0,r.hit-1/hz);
    r.z+=r.speed/hz;
    while(r.rows.length && r.rows[r.rows.length-1].z<=r.z) {
      const item=r.rows.pop();
      const aligned=Math.abs(r.x-item.lane)<.5;
      if(item.kind==='gift') {
        if(!aligned) {r.streak=0;continue}
        const value=r.streak>=5?20:10;
        r.gifts++; r.streak++; r.score+=value;
        // Each pickup speeds up the world, approaching twice the starting pace.
        r.speed=1+r.score/(r.score+540);
        if(effect)effect(value);
      } else if(aligned && (item.kind==='wall'||height(r)<.26)) {
        r.lives--; r.hit=.42; r.streak=0; r.lastHit=item.kind;
        if(effect)effect(-1);
        if(!r.lives)break;
      }
    }
    r.done=!r.lives || r.tick>=duration*hz;
  }
  function replay(seed,moves) {
    if(!Array.isArray(moves)||moves.length>900) return null;
    const r=start(seed);
    let i=0;
    while(!r.done) {
      while(i<moves.length && moves[i]?.[0]===r.tick) {
        const action=moves[i++];
        if(!Array.isArray(action)||action.length!==2||![-1,0,1].includes(action[1])||!steer(r,action[1]))return null;
      }
      advance(r);
    }
    return i===moves.length?r:null;
  }
  // Random device tags keep free-form text and real names off public boards.
  function tag(key) {
    const pick=seeded(parseInt(key.slice(0,8),16));
    const word=words=>words.split(' ')[Math.floor(pick()*words.split(' ').length)];
    return word('Snow Frost Pine Merry Icy Cocoa Tinsel Jolly Mint Arctic Cozy Polar')+' '+
           word('Fox Owl Cub Hare Seal Puffin Lynx Otter Elk Finch Bear Orca')+' '+Math.floor(100+pick()*900);
  }
  return {duration,hz,day,dailySeed,start,steer,height,advance,replay,tag};
}

// Optional host adapter. A static copy uses the local board without a server.
// Only an explicit Post score action sends a replay. Moves are never stored.
async function scoreService(request,store) {
  const game=polarRules();
  const url=new URL(request.url), board=url.searchParams.get('board');
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  const today=game.day(), previous=game.day(Date.now()-120000);
  if(board!=='classic' && board!==today && board!==previous)return reply({error:'Day closed'},409);
  if(!store)return reply({error:'Offline'},503);
  const key='polar-v2/'+board+'.json';
  const publicRows=rows=>rows.map(({name,score,gifts})=>({name,score,gifts}));
  if(request.method==='GET') {
    const object=await store.get(key);
    return reply({rows:object?publicRows(await object.json()):[],today});
  }
  if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({},405);
  if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({},403);
  if(Number(request.headers.get('Content-Length'))>15000)return reply({},413);
  let payload;
  try {
    const body=await request.text();
    if(body.length>15000)return reply({},413);
    payload=JSON.parse(body);
  } catch {return reply({},400)}
  const {id,seed,moves,score}=payload||{};
  if(typeof id!=='string'||!(/^[a-f0-9]{32}$/).test(id))return reply({},400);
  const remove=payload.action==='withdraw';
  if(!remove && ((seed>>>0)!==seed || (board!=='classic' && seed!==game.dailySeed(board))))return reply({},400);
  const result=remove?null:game.replay(seed,moves);
  if(!remove && (!result||!result.score||result.score!==score))return reply({},422);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
  const player=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  const entry=remove?null:{name:game.tag(id),player,score,gifts:result.gifts};
  // Conditional writes preserve concurrent finishes. Each device gets one best.
  for(let attempt=0;attempt<6;attempt++) {
    const object=await store.get(key);
    const rows=object?await object.json():[];
    const old=rows.find(row=>row.player===player);
    if(remove){
      if(!old)return reply({rows:publicRows(rows)});
      const remaining=rows.filter(row=>row!==old);
      if(await store.put(key,JSON.stringify(remaining),{onlyIf:{etagMatches:object.etag}}))
        return reply({rows:publicRows(remaining)});
      continue;
    }
    if(old && old.score>=score)return reply({rows:publicRows(rows),rank:rows.indexOf(old)+1,kept:true});
    const updated=rows.filter(row=>row!==old).concat(entry).sort((a,b)=>b.score-a.score).slice(0,20);
    if(!updated.includes(entry))return reply({rows:publicRows(rows),rank:null});
    const onlyIf=object?{etagMatches:object.etag}:{etagDoesNotMatch:'*'};
    if(await store.put(key,JSON.stringify(updated),{onlyIf}))
      return reply({rows:publicRows(updated),rank:updated.indexOf(entry)+1});
  }
  return reply({error:'Busy'},503);
}

const game=polarRules();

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
sprite('gift',c=>{
    const colors=['#63ffbf','#0cce82','#018461'];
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
for (const key of ['gift','barrier','wall']) {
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
    hop:[210,650,.17,.08], finish:[540,1540,.48,.11],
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

function setMode(next) {
  mode=next; app.dataset.mode=mode;
  const home=mode==='home';
  $('home').hidden=$('help').hidden=$('leaders').hidden=!home;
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
  const left=ceil(duration-run.time);
  $('time').textContent=left===60?'1:00':'0:'+String(left).padStart(2,'0');
  $('life').setAttribute('aria-label',run.lives===1?'1 life':run.lives+' lives');
  Array.from($('life').children).forEach((el,i)=>el.classList.toggle('empty',i>=run.lives));
  $('kind').hidden=run.board==='classic';
  $('speed').textContent=run.speed.toFixed(2)+'× speed';
  $('combo').hidden=run.streak<5;
}
function launch(daily=false){
  for(const dialog of [board,challenge,panel]) if(dialog.open) dialog.close();
  unlock(); fx('tap');
  const date=game.day();
  const seed=daily?game.dailySeed(date):floor(Math.random()*4294967296);
  run={...game.start(seed),board:daily?date:'classic',moves:[],count:2.25,particles:[],trail:[],message:0};
  $('guide').textContent=tall||matchMedia('(pointer:coarse)').matches?'Swipe to steer • Swipe up to jump':'←  →  Steer     •     Space to jump';
  setMode('ready'); announce('3',3); hud(); drawScene(); lastFrame=performance.now(); accumulator=0;
}
function home(){
  if(panel.open) panel.close();
  $('best').textContent=best; setMode('home'); drawScene();
  run=null;
}
function move(d) {
  if(mode!=='playing')return;
  if(game.steer(run,d)){
    if(run.moves.length<=900)run.moves.push([run.tick,d]);
    fx(d?'move':'hop');
  }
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
  const daily=run.board!=='classic';
  const before=daily?localBest(run.board):best;
  const record=run.score>before;
  if(!daily&&record) {
    best=run.score;
    save('fp-best',String(best));
  }
  saveRun();
  fx(won?'finish':'stop');
  $('total').textContent=run.score;
  $('record').textContent=record?(daily?'New daily best!':'New personal best!'):(daily?'Daily best ':'Best score ')+max(before,run.score);
  const gifts=run.gifts+(run.gifts===1?' gift':' gifts');
  $('summary').textContent=won?
    'You delivered '+gifts+' with '+run.lives+' heart'+(run.lives===1?'':'s')+' left.':
    'You caught '+gifts+' in '+floor(run.time)+' seconds. '+(run.lastHit==='wall'?'Change lanes at the red X.':'Jump just before the yellow hurdle.');
  const rank=run.gifts>=90?'Polar legend':run.gifts>=50?'Snow ace':'Sled scout';
  $('stamp').textContent=(daily?'Daily':'Classic')+' • '+(won?rank:'Rookie');
  $('share').textContent='Share score';
  $('submitArea').hidden=!online||!run.score||run.moves.length>900;
  $('post').disabled=false;
  $('post').textContent='Post as '+game.tag(player);
  $('postNote').textContent='Share your score on the global '+(daily?'daily':'classic')+' board.';
  announce(''); $('guide').textContent='';
  showPanel(won?'Delivered!':'Out of hearts','Play again');
}
function step() {
  const dt=1/game.hz;
  if(mode==='ready') {
    const prev=ceil(run.count/.75);
    run.count-=dt;
    if(run.count<=0){setMode('playing');announce('Go!',.65);fx('hop')}
    else if(ceil(run.count/.75)!==prev){announce(String(prev-1),1);fx('tap')}
    return;
  }
  const oldTime=run.time, oldZ=run.z, oldStreak=run.streak;
  if(run.message>0 && (run.message-=dt)<=0) announce('');
  game.advance(run,value=>{
    if(value<0) {
      burst(run.x,'−1','#ff5d58',16); fx('hit');
    } else {
      fx('gift'); burst(run.x,'+'+value,'#ffde3b',8);
      if(run.streak===5)announce('2× gifts!',.68);
    }
  });
  if(run.z>=2.2 && oldZ<2.2) $('guide').textContent='';
  if(run.z>=2.48 && oldZ<2.48) announce('Dodge!',.64);
  if(run.z>=5.48 && oldZ<5.48) announce('Jump!',.52);
  if(run.time>=55 && oldTime<55) announce('Final push!',.77);
  if(oldStreak!==run.streak||ceil(duration-oldTime)!==ceil(duration-run.time)||run.hit===.42)hud();
  if(run.done){ finish(run.lives>0); return }
  for(const p of run.particles){
    p.x+=p.dx*dt; p.y+=p.dy*dt; p.life-=dt;
    if(!p.caption) p.dy+=dt*h*.73;
  }
  run.particles=run.particles.filter(p=>p.life>0);
  if(!run.trail.length || run.time-run.trail[0].t>.02) run.trail.unshift({x:run.x,z:run.z,t:run.time,jump:run.hop>0});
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
  const remaining=(duration-t)*run.speed;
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
  const c=ctx, t=run.time, z=run.z, s=heroSize();
  c.clearRect(0,0,w,h);
  road(t,z);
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
  for(const item of run.rows) {
    const delta=item.z-z;
    if(delta>4.72||delta>(duration-t)*run.speed)continue;
    const k=scaleAt(delta), pick=item.kind==='gift';
    const a=w/2+laneWidth*k*item.lane, b=ground(k);
    const scale=k*min(laneWidth*.0086,h*.002);
    c.save();
    if(delta>3.9)c.globalAlpha=clamp((4.72-delta)/.82,0,1);
    if(pick){
      oval(c,a,b,scale*26,scale*7,'#16857e61');
      c.translate(a,b-scale*(10+sin(t*4+item.z)*3));
      c.rotate(.085*sin(t*4+item.z));
      glow(c,0,-34*scale,scale*57,'#b4ff88ee');
      blit(c,'gift',0,0,scale*.71);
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
  if(run.hit>.12 && !reduced.matches){
    c.fillStyle='rgba(247,25,48,'+(run.hit-.12)*.67+')'; c.fillRect(0,0,w,h);
  }
}

// Classic and date-specific boards remain available in all three-file copies.
// Personal runs live in this browser. Global posting is deliberately opt-in.
const board=$('board'), challenge=$('challenge');
const online=location.protocol==='https:' && location.hostname.endsWith('.chatgpt.site');
function load(key,fallback){
  try { return localStorage.getItem(key)||fallback } catch { return fallback }
}
function save(key,value){
  try{ localStorage.setItem(key,value) }catch{}
}
const player=load('fp-player',Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''));
save('fp-player',player);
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
  historyRows.unshift({board:run.board,score:run.score,gifts:run.gifts,stamp:Date.now()});
  historyRows=localRows('classic').concat(localRows(game.day()));
  save('fp-scores',JSON.stringify(historyRows));
}
const formatDay=key=>new Date(key+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
let selected='classic', shared=online, boardRequest=0, currentDay=game.day();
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

async function scoresAPI(key,runData){
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),8500);
  try{
    const options={signal:controller.signal,cache:'no-store',credentials:'omit'};
    if(runData) Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(runData)});
    const response=await fetch('./scores?board='+encodeURIComponent(key),options);
    if(!response.ok)throw new Error(String(response.status));
    const result=await response.json();
    if(!Array.isArray(result.rows))throw new Error('Offline');
    return result;
  }finally{clearTimeout(timeout)}
}
async function post(){
  const target=run;
  $('post').disabled=true;
  $('postNote').textContent='Checking your run…';
  try{
    const {rows,rank,kept}=await scoresAPI(target.board,{seed:target.seed,id:player,moves:target.moves,score:target.score});
    if(target!==run)return;
    $('post').textContent=rank?'Rank #'+rank+' • '+game.tag(player):'Run checked';
    $('postNote').textContent=kept?'Your previous best is still on the board.':rank?'Posted to the global leaderboard.':'You need more points to enter the top 20.';
    if(board.open && shared && selected===target.board)renderBoard(rows);
  }catch(error){
    if(target!==run)return;
    $('postNote').textContent=error.message==='409'?'That challenge has closed.':error.message==='422'?'Run could not be verified.':'Couldn’t reach the leaderboard. Your local score is saved.';
    $('post').disabled=error.message==='409';
  }
}
function mark(id,value){$(id).setAttribute('aria-pressed',String(value))}
async function renderBoard(postedRows){
  const ref=++boardRequest;
  const daily=selected!=='classic';
  const list=$('standings'), status=$('boardStatus');
  mark('dayTab',daily);mark('classicTab',!daily);mark('global',shared);mark('device',!shared);
  $('scope').hidden=!online;
  $('boardDate').textContent=daily?formatDay(selected)+' · Resets at midnight IST':'All-time scores';
  $('boardBest').textContent='Your best · '+(daily?localBest(selected):best);
  $('boardPlay').textContent=daily?'Start daily':'Play classic';
  $('withdraw').hidden=true;
  $('withdraw').textContent='Remove my score';
  list.replaceChildren();
  status.textContent=shared?'Loading scores…':'';
  let rows, globalRows=shared;
  if(shared) {
    try { rows=postedRows||(await scoresAPI(selected)).rows }
    catch {globalRows=false}
  }
  if(ref!==boardRequest || !board.open)return;
  if(!globalRows)rows=localRows(selected);
  const offline=shared && !globalRows;
  status.textContent=offline?'Global board unavailable. Showing this device.':
    rows.length?(globalRows?'Top 20 · Best score per player':'Top runs on this device'):
      (globalRows?'No scores posted yet. Take the first spot!':'Play a round to set your first score.');
  for(const [i,row] of rows.entries()){
    const line=document.createElement('li');
    const mine=globalRows && row.name===game.tag(player);
    if(mine){line.className='mine';$('withdraw').hidden=false}
    const label=globalRows?row.name+(mine?' · You':''):
      !row.stamp?'Previous best':new Date(row.stamp).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    for(const content of [i+1,label,row.score]){
      const span=document.createElement('span');
      span.textContent=content;
      line.append(span);
    }
    list.append(line);
  }
}
function openBoard(key){
  selected=key;
  shared=online;
  board.showModal();
  board.scrollTop=0;
  renderBoard();
}
$('leaders').onclick=()=>openBoard(game.day());
$('daily').onclick=()=>{unlock();fx('tap');setDay();challenge.showModal()};
$('closeDay').onclick=()=>challenge.close();
$('startDay').onclick=()=>launch(true);
$('dailyLeaders').onclick=()=>openBoard(game.day());
$('closeBoard').onclick=()=>board.close();
$('resultsBoard').onclick=()=>openBoard(run.board);
$('post').onclick=post;
$('withdraw').onclick=async()=>{
  const button=$('withdraw');
  if(button.textContent==='Remove my score'){
    button.textContent='Confirm removal';
    return;
  }
  const ref=boardRequest;
  button.disabled=true;
  try{
    const {rows}=await scoresAPI(selected,{action:'withdraw',id:player});
    if(run?.board===selected){
      $('post').disabled=false;
      $('post').textContent='Post as '+game.tag(player);
      $('postNote').textContent='Your score is no longer public.';
    }
    if(ref===boardRequest)renderBoard(rows);
  }catch{
    if(ref===boardRequest)$('boardStatus').textContent='Could not remove your score. Try again.';
  }finally{button.disabled=false}
};
$('dayTab').onclick=()=>{selected=game.day();renderBoard()};
$('classicTab').onclick=()=>{selected='classic';renderBoard()};
$('global').onclick=()=>{shared=true;renderBoard()};
$('device').onclick=()=>{shared=false;renderBoard()};
$('boardPlay').onclick=()=>launch(selected!=='classic');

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
$('start').onclick=()=>launch();
$('mainAction').onclick=()=>mode==='paused'?resume():launch(mode==='end'&&run.board!=='classic');
$('help').onclick=()=>{unlock();fx('tap');showPanel('How to play','Play now')};
$('sound').onclick=()=>{
  soundOn=!soundOn; unlock(); fx('tap'); updateSound();
  try{ localStorage.setItem('fp-sound',soundOn?'on':'off') }catch{}
};
$('share').onclick=async()=>{
  const text='I scored '+run.score+' points in FlurryPost’s Polar Dash'+(run.board==='classic'?'':' daily challenge ('+run.board+')')+'! Can you beat my run?';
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
  if(board.open||challenge.open)return;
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
  const dt=clamp((now-lastFrame)/1000,0,.29);
  lastFrame=now;
  if(mode==='playing'||mode==='ready') {
    accumulator+=dt*game.hz;
    while(accumulator>=1&&mode!=='end'){step();accumulator--}
    showRun();
  }
  if(!panel.open&&!board.open&&!challenge.open)snow(now*.001,dt);
  requestAnimationFrame(frame);
}
setMode('home');
lastFrame=performance.now();
requestAnimationFrame(frame);
