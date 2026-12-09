'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function room(floor=12){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};floorN=${floor};
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);
    enemies=[];shots=[];pshots=[];items=[];hazards=[];boss=null;portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    p.x=10.5;p.y=20.5;p.a=0;p.inv=0;`);
  return game;
}
const elite=(game,type,affix,x=14.5,y=20.5)=>game.run(`(()=>{const e=spawnEnemy('${type}',${x},${y},true);e.affix=${JSON.stringify(affix)};
  if(e.affix.includes('shield')){e.shMax=e.maxhp*.4;e.sh=e.shMax;e.shT=0;}else{delete e.shMax;delete e.sh;delete e.shT;}e.awake=true;return enemies.indexOf(e);})()`);

test('every elite gets one or two affixes that suit its attack style; normal monsters and bosses get none',()=>{
  const game=room(12);
  const r=JSON.parse(game.run(`(()=>{const out={one:0,ranged:0,two:0};
    for(let i=0;i<300;i++){const e=spawnEnemy(i%2?'skel':'archer',20,20,true);if(e.affix.length===1)out.one++;if(ET[e.type].ai==='ranged'&&e.affix.includes('vamp'))out.ranged++;}
    floorN=60;for(let i=0;i<300;i++){const e=spawnEnemy('skel',20,20,true);if(e.affix.length===2)out.two++;}
    out.normal=spawnEnemy('skel',20,20).affix===undefined;out.boss=spawnEnemy('kslime',20,20).affix===undefined;
    return JSON.stringify(out);})()`));
  assert.equal(r.one,300,'one affix before floor 40');
  assert.equal(r.ranged,0,'archers never get the melee-only vampire affix');
  assert.ok(r.two>60&&r.two<160,'about 35% of deep elites have two affixes: '+r.two);
  assert.ok(r.normal&&r.boss);
  assert.equal(game.run(`eliteName({type:'ogre',affix:['fire','haste']})`),'불타는 날쌘 오우거');
});

test('shield absorbs damage first and recharges after four quiet seconds',()=>{
  const game=room();
  const i=elite(game,'ogre',['shield']);
  const [mx,sh]=JSON.parse(game.run(`JSON.stringify([enemies[${i}].maxhp,enemies[${i}].sh])`));
  assert.ok(Math.abs(sh-mx*.4)<1e-9);
  game.run(`damageEnemy(enemies[${i}],${Math.floor(sh/2)},'other',true);`);
  assert.equal(game.run(`enemies[${i}].hp`),mx,'health untouched while the shield holds');
  game.run(`damageEnemy(enemies[${i}],${sh},'other',true);`);
  assert.ok(game.run(`enemies[${i}].hp`)<mx,'overflow damage reaches health');
  assert.equal(game.run(`enemies[${i}].sh`),0);
  game.run(`p.x=30.5;p.y=30.5;for(let k=0;k<60*7;k++){p.inv=9;enemies[${i}].cd=9;enemies[${i}].wind=0;update(1/60);}`);
  assert.ok(Math.abs(game.run(`enemies[${i}].sh`)-sh)<1e-6,'fully recharged');
});

test('split elites burst into two weaker copies, fire elites leave embers, hasty elites act faster',()=>{
  const game=room();
  const i=elite(game,'skel',['split']);
  game.run(`killEnemy(enemies[${i}],'gun');`);
  const kids=JSON.parse(game.run(`JSON.stringify(enemies.filter(e=>!e.dead&&e.type==='skel').map(e=>({elite:e.elite,hp:e.maxhp})))`));
  assert.equal(kids.length,2);assert.ok(kids.every(k=>!k.elite));
  game.run('enemies=[];hazards=[];');
  elite(game,'skel',['fire'],18.5,20.5);
  game.run(`state='play';for(let k=0;k<60*3;k++){p.inv=9;p.xp=0;update(1/60);}`);
  assert.ok(game.run('hazards.length')>0,'embers are left behind');
  game.run('enemies=[];hazards=[];');
  const h=elite(game,'skel',['haste'],20.5,25.5),n=game.run(`spawnEnemy('skel',20.5,15.5,true)`)&&game.run('enemies.length-1');
  game.run(`state='play';enemies[${n}].affix=[];for(const e of enemies){e.awake=true;e.cd=5;}for(let k=0;k<30;k++){p.inv=9;p.xp=0;update(1/60);}`);
  assert.ok(game.run(`enemies[${h}].cd<enemies[${n}].cd`),'haste drains its attack timer faster');
});

test('vampiric elites heal from their hits; blinking elites jump near the player',()=>{
  const game=room();
  const i=elite(game,'ogre',['vamp'],11.4,20.5);
  game.run(`(()=>{const e=enemies[${i}];e.hp=e.maxhp*.5;e.wind=.01;e.wk='melee';p.inv=0;p.dashT=0;update(.02);})()`);
  assert.ok(game.run(`enemies[${i}].hp>enemies[${i}].maxhp*.5`));
  game.run('enemies=[];');
  const b=elite(game,'skel',['blink'],20.5,20.5);
  game.run(`enemies[${b}].bT=0;enemies[${b}].los=true;enemies[${b}].losT=9;update(1/60);`);
  assert.ok(game.run(`Math.hypot(enemies[${b}].x-p.x,enemies[${b}].y-p.y)`)<3.5);
});

test('bosses always drop a relic, elites sometimes; E picks it up and duplicates never drop',()=>{
  const game=room();
  game.run(`(()=>{const b=spawnEnemy('kslime',14.5,20.5);boss=b;killEnemy(b,'gun');})()`);
  const id=game.run(`items.find(i=>i.type==='relic').id`);
  assert.ok(id);
  game.run(`(()=>{const r=items.find(i=>i.type==='relic');p.x=r.x-.6;p.y=r.y;state='play';p.xp=0;eReq=true;update(1/60);})()`);
  assert.equal(game.run(`p.relics.includes('${id}')`),true);
  assert.equal(game.run(`items.some(i=>i.type==='relic')`),false);
  const ids=JSON.parse(game.run(`(()=>{const out=new Set();for(let k=0;k<200;k++){items=[];dropRelic(1,1);const r=items.find(i=>i.type==='relic');if(r)out.add(r.id);}return JSON.stringify([...out]);})()`));
  assert.ok(!ids.includes(id),'an owned relic never drops again');
  const rate=game.run(`(()=>{let n=0;for(let k=0;k<2000;k++){items=[];const e=spawnEnemy('skel',20,20,true);e.affix=[];killEnemy(e,'gun');if(items.some(i=>i.type==='relic'))n++;}return n/2000;})()`);
  assert.ok(rate>.05&&rate<.11,'elite relic chance about 8%: '+rate);
});

test('relic effects: first blood, killing rush, ammo leech, gold tooth, glass cannon, greed and blood pact',()=>{
  const game=room();
  game.run(`p.relics=['firstblood','killrush','ammoleech','goldtooth'];p.m.crit=0;p.has[1]=true;p.w=1;p.ammo.b=10;`);
  const fb=JSON.parse(game.run(`(()=>{const e=spawnEnemy('ogre',14.5,20.5);damageEnemy(e,10,'gun');const first=e.maxhp-e.hp;damageEnemy(e,10,'gun');return JSON.stringify([first,e.maxhp-e.hp-first]);})()`));
  assert.deepEqual(fb,[20,10]);
  const spd=game.run('p.m.spd');
  game.run(`(()=>{const e=spawnEnemy('slime',14.5,20.5);killEnemy(e,'gun');})()`);
  assert.ok(Math.abs(game.run('p.m.spd')-spd-.3)<1e-9);assert.equal(game.run('p.ammo.b'),12);
  game.run('for(let k=0;k<200;k++){p.inv=9;relicTick(1/60);}');
  assert.ok(Math.abs(game.run('p.m.spd')-spd)<1e-9,'the rush wears off');
  game.run(`state='play';p.xp=0;p.hp=50;items=[{type:'coin',x:p.x,y:p.y,val:1}];update(1/60);`);
  assert.equal(game.run('p.hp'),52);
  const before=JSON.parse(game.run('JSON.stringify({s:p.m.sword,g:p.m.gold,hp:p.maxhp})'));
  game.run(`for(const id of ['glasscannon','greedcurse','bloodpact'])takeRelic({id,x:p.x,y:p.y});`);
  const after=JSON.parse(game.run('JSON.stringify({s:p.m.sword,g:p.m.gold,hp:p.maxhp})'));
  assert.ok(Math.abs(after.s-before.s*1.5)<1e-9&&Math.abs(after.g-before.g*2)<1e-9&&after.hp===Math.round(before.hp*.7));
  game.run('p.hp=p.maxhp;p.inv=0;p.dashT=0;p.m.armor=0;');const h0=game.run('p.hp');
  game.run(`hurtPlayer(20,'test');`);assert.ok(Math.abs(h0-game.run('p.hp')-25)<1e-9,'greed: +25% damage taken');
  game.run(`state='play';p.xp=0;p.hp=20;items=[{type:'hp',x:p.x,y:p.y}];update(1/60);`);
  assert.equal(game.run('p.hp'),28,'blood pact halves potions (15 -> 8)');
});

test('berserk, dash wave, storm crown and the last ward fire under their conditions',()=>{
  const game=room();
  game.run(`p.relics=['berserk','dashwave','stormcrown','lastward'];p.rel.storm=0;`);
  const rate=game.run('p.m.rate');
  game.run('p.hp=p.maxhp*.2;relicTick(.01);');
  assert.ok(Math.abs(game.run('p.m.rate')-rate-.6)<1e-9);
  game.run('p.hp=p.maxhp;relicTick(.01);');
  assert.ok(Math.abs(game.run('p.m.rate')-rate)<1e-9,'berserk turns off when healed');
  const s=game.run(`(()=>{p.rel.storm=0;const e=spawnEnemy('ogre',13.5,20.5);e.awake=true;relicTick(.01);return e.maxhp-e.hp;})()`);
  assert.ok(s>0,'the storm crown strikes the nearest enemy');
  game.run(`(()=>{state='play';enemies=[];spawnEnemy('ogre',11.6,20.5);p.dashT=.05;p.ddx=0;p.ddy=1;for(let k=0;k<10;k++){p.xp=0;update(1/60);}})()`);
  assert.ok(game.run('enemies[0].hp<enemies[0].maxhp'),'dash wave hits nearby enemies');
  game.run(`p.hp=p.maxhp;p.inv=0;p.dashT=0;hurtPlayer(p.maxhp*.8,'test');`);
  assert.equal(game.run('p.rel.ward'),true);assert.ok(game.run('p.inv')>2.5);
  game.run('floorN=13;genLevel();');assert.equal(game.run('p.rel.ward'),false,'the ward resets every floor');
});

test('affixed elites, relics and relic items survive save and resume; old saves still load',()=>{
  const game=room();
  elite(game,'ogre',['shield','fire']);
  game.run(`p.relics=['killrush'];items.push({type:'relic',x:20.5,y:20.5,id:'stormcrown'});`);
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});next.run('resumeRun();');
  assert.equal(next.run('JSON.stringify(enemies[0].affix)'),'["shield","fire"]');
  assert.equal(next.run('p.relics[0]'),'killrush');
  assert.equal(next.run('items.find(i=>i.type==="relic").id'),'stormcrown');
  const legacy=next.run(`(()=>{const d=JSON.parse(JSON.stringify(captureRun()));delete d.player.relics;delete d.player.rel;const v=validateRun(d);return Array.isArray(v.player.relics)&&v.player.relics.length===0;})()`);
  assert.equal(legacy,true);
  const words=next.run(`(()=>{unlock();renderPauseAbilities();return $('pauseAbilityList').innerHTML;})()`);
  assert.match(words,/사냥꾼의 박차/);
});
