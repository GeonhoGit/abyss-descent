'use strict';

// 초반부터 거의 한 층에 한 종씩 등장하는 몬스터 8종의 등장 층과 행동을 검사한다.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const NEW=['golem','eye','wraith','magma','drowned','boneknight','necro','stalker'];

function arena(){
  const game=loadGame();
  game.run(`
    p=newPlayer();p.x=10.5;p.y=10.5;p.a=0;
    state='play';floorN=30;map.fill(0);
    for(let i=0;i<MS;i++){map[i]=map[(MS-1)*MS+i]=map[i*MS]=map[i*MS+MS-1]=1;}
    enemies=[];shots=[];pshots=[];items=[];hazards=[];fxs=[];parts=[];dnums=[];msgs=[];
    portal={x:30.5,y:30.5,cx:30,cy:30,open:false};boss=null;bossFloor=false;stageId='';needK=99;draw=()=>{};
  `);
  return game;
}
const step=(game,dt=.05,n=1)=>{for(let i=0;i<n;i++)game.run(`p.xp=0;update(${dt});`);};

test('each new monster has data and two frames, debuts almost one per floor early on, and floods its debut floor',()=>{
  const game=loadGame();
  for(const t of NEW){
    assert.equal(game.run(`!!ET['${t}']&&SPF['${t}'].length===2&&SPF['${t}'][0].size>0`),true,t);
    assert.match(game.run(`ET['${t}'].name`),/^[가-힣 ]+$/);
  }
  const first={};
  for(let f=1;f<=30;f++)for(const t of NEW)if(first[t]===undefined&&game.run(`poolFor(${f}).includes('${t}')`))first[t]=f;
  assert.deepEqual(first,{golem:4,eye:6,wraith:7,magma:8,drowned:9,boneknight:11,necro:12,stalker:13});
  const share=(f,t)=>game.run(`(()=>{const p=poolFor(${f});return p.filter(x=>x==='${t}').length/p.length;})()`);
  assert.ok(share(6,'eye')>.2,'a debut floor is crowded with the newcomer');
  assert.ok(share(6,'eye')>share(14,'eye')*2,'later floors mix it back in normally');
  assert.deepEqual(JSON.parse(game.run('JSON.stringify(newFoesAt(6))')),['ghost','eye']);
  assert.deepEqual(JSON.parse(game.run('JSON.stringify(newFoesAt(15))')),[]);
  assert.ok(game.run(`poolFor(45).filter(t=>t==='wraith').length`)>game.run(`poolFor(95).filter(t=>t==='wraith').length`),'a region favours its own monster');
});

test('reaching a debut floor announces the new monster',()=>{
  const game=loadGame();
  const words=JSON.parse(game.run(`(()=>{startGame();state='play';floorN=5;msgs=[];Math.random=(()=>{let s=3;return()=>(s=(s*16807)%2147483647)/2147483647;})();nextFloor();return JSON.stringify(msgs.map(m=>m.t));})()`));
  assert.ok(words.some(w=>/새로운 적 출현 — .*심연의 눈/.test(w)),JSON.stringify(words));
});

test('stone golems and bone knights telegraph a charge before rushing in',()=>{
  const game=arena();
  game.run(`const g=spawnEnemy('golem',15.5,10.5);g.awake=true;g.cd2=0;g.losT=0;p.inv=0;`);
  step(game,.02);
  assert.equal(game.run('enemies[0].wk'),'charge');
  assert.equal(game.run('p.hp'),100,'the warning itself does no harm');
  step(game,.05,30);
  assert.ok(game.run('p.hp')<100,'the charge connects');
});

test('frost wraiths throw three shards, the abyss eye one fast shot',()=>{
  const game=arena();
  game.run(`const w=spawnEnemy('wraith',16.5,10.5);w.awake=true;w.wind=.001;w.wk='shot';p.inv=99;`);
  step(game,.01);
  assert.equal(game.run('shots.length'),3);
  game.run(`shots=[];enemies=[];const e=spawnEnemy('eye',16.5,10.5);e.awake=true;e.wind=.001;e.wk='shot';`);
  step(game,.01);
  assert.equal(game.run('shots.length'),1);
  assert.ok(game.run('Math.hypot(shots[0].vx,shots[0].vy)')>=12);
});

test('magma slimes split into two smaller slimes when slain',()=>{
  const game=arena();
  game.run(`const m=spawnEnemy('magma',12.5,10.5);m.awake=true;killEnemy(m,'sword');`);
  assert.equal(game.run("enemies.filter(e=>!e.dead&&e.type==='slime'&&e.awake).length"),2);
  assert.ok(game.run("enemies.find(e=>!e.dead&&e.type==='slime').maxhp<ET.slime.hp*(1+.13*29)"),'the halves are weaker than a normal slime');
});

test('bone priests raise at most three skeletons each',()=>{
  const game=arena();
  game.run(`const n=spawnEnemy('necro',17.5,10.5);n.awake=true;p.inv=99;`);
  for(let i=0;i<6;i++){game.run(`enemies[0].cd3=0;enemies[0].losT=0;enemies[0].wind=0;`);step(game,.02);}
  assert.equal(game.run("enemies.filter(e=>e.type==='skel').length"),3);
});

test('shadow stalkers blink behind the player and give a melee warning before striking',()=>{
  const game=arena();
  game.run(`const s=spawnEnemy('stalker',18.5,10.5);s.awake=true;s.cd3=0;s.losT=0;p.inv=0;`);
  step(game,.02);
  assert.ok(game.run('enemies[0].x')<10.5,'the stalker reappears behind the player');
  assert.equal(game.run('enemies[0].wk'),'melee');
  assert.ok(game.run('enemies[0].wind')>=.5,'there is time to react');
  assert.equal(game.run('p.hp'),100);
});

test('a floor full of new monsters survives save and resume',()=>{
  const game=loadGame();
  game.run(`startGame();floorN=95;genLevel();for(const t of ${JSON.stringify(NEW)}){const e=spawnEnemy(t,p.x+1,p.y);e.awake=true;e.sum=1;}`);
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run(`${JSON.stringify(NEW)}.every(t=>enemies.some(e=>e.type===t))`),true);
});
