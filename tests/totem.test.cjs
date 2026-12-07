'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

// 넓은 빈 방 가운데에 토템 하나만 두고 시작한다.
function room(floor=12){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};floorN=${floor};stageId='';bossFloor=false;
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);
    enemies=[];shots=[];pshots=[];items=[{x:20.5,y:20.5,type:'totem',st:0,wave:0,t:0}];boss=null;portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    p.x=19.5;p.y=20.5;p.a=0;p.inv=0;p.hp=p.maxhp=9999;Math.random=(()=>{let s=7;return ()=>(s=(s*16807)%2147483647)/2147483647;})();`);
  return game;
}
const totem='items.find(it=>it.type==="totem")';
const killWave=game=>game.run('for(const e of enemies.filter(e=>e.totem&&!e.dead))killEnemy(e,"gun");');
// 레벨업 화면은 바로 골라 넘기고, 토템 보상 화면이 뜨면 멈춘다.
const step=(game,sec)=>game.run(`for(let i=0;i<${Math.round(sec*60)};i++){while(state==='upgrade'&&upgSource!=='totem')chooseUpg(0);if(state!=='play')break;p.inv=9;update(1/60);}`);

test('totems appear on ordinary floors but never in sanctuaries, arenas or boss floors',()=>{
  const game=loadGame();
  const seen=JSON.parse(game.run(`(()=>{const out={};for(let f=2;f<=60;f++)for(let k=0;k<4;k++){floorN=f;p=newPlayer();genLevel();const n=items.filter(it=>it.type==='totem').length;out[stageId||(bossFloor?'boss':'plain')]=(out[stageId||(bossFloor?'boss':'plain')]||0)+n;}return JSON.stringify(out);})()`));
  assert.ok(seen.plain>10,'ordinary floors get totems');
  assert.equal(seen.sanctuary||0,0);assert.equal(seen.arena||0,0);assert.equal(seen.boss||0,0);
});

test('activating a totem runs two waves with elites, then pays gold and offers an ability',()=>{
  const game=room(12);
  game.run('eReq=true;update(1/60);');
  assert.equal(game.run(totem+'.st'),1,'E wakes the totem');
  assert.match(game.run('objectiveText()'),/토템의 시련/);
  step(game,1);
  const w1=JSON.parse(game.run('JSON.stringify(enemies.filter(e=>e.totem).map(e=>e.elite))'));
  assert.ok(w1.length>=4,'first wave spawned');
  assert.equal(w1.filter(Boolean).length,1,'first wave carries one elite');
  assert.equal(game.run(totem+'.wave'),1);
  assert.equal(game.run('enemies.filter(e=>e.totem).every(e=>e.awake&&Math.hypot(e.x-p.x,e.y-p.y)>2.5)'),true);
  killWave(game);
  step(game,2);
  assert.equal(game.run(totem+'.wave'),2,'second wave follows once the first is cleared');
  const w2=JSON.parse(game.run('JSON.stringify(enemies.filter(e=>e.totem&&!e.dead).map(e=>e.elite))'));
  assert.equal(w2.filter(Boolean).length,2,'the final wave brings two elites');
  const coins=game.run('items.filter(it=>it.type==="coin").length');
  killWave(game);
  step(game,2);
  assert.equal(game.run(totem+'.st'),2,'the trial is complete');
  assert.equal(game.run('state'),'upgrade');assert.equal(game.run('upgSource'),'totem');
  assert.equal(game.element('upgEyebrow').textContent,'시련의 토템 · TOTEM TRIAL');
  assert.equal(game.run('curChoices.length'),3);
  assert.equal(game.run('curChoices.some(u=>u.id==="heal"||u.id==="hp")'),false);
  assert.ok(game.run('items.filter(it=>it.type==="coin").length')>=coins+6,'gold is dropped at the totem');
  game.run('chooseUpg(0)');
  assert.equal(game.run('state'),'play');assert.equal(game.run('upgSource'),'');
  game.run('eReq=true;update(1/60);');
  assert.equal(game.run(totem+'.st'),2,'a spent totem cannot be used again');
});

test('deeper floors add more elites to each totem wave',()=>{
  const game=room(65);
  assert.equal(game.run('totemElites(false)'),3);
  assert.equal(game.run('totemElites(true)'),4);
});

test('a totem trial in progress and its reward screen survive save and resume',()=>{
  const game=room(8);
  game.run('eReq=true;update(1/60);');step(game,1);
  assert.equal(game.run('saveRun()'),true,game.run('(()=>{try{validateRun(JSON.parse(JSON.stringify(captureRun())));return "ok"}catch(e){return e.message}})()'));
  const next=loadGame({sharedStorage:game.storage});
  next.run('resumeRun();');
  assert.equal(next.run(totem+'.st'),1);
  assert.equal(next.run(totem+'.wave'),1);
  assert.ok(next.run('enemies.filter(e=>e.totem&&!e.dead).length')>0);
  next.run(`items.find(it=>it.type==="totem").wave=${2};for(const e of enemies.filter(e=>e.totem&&!e.dead))killEnemy(e,"gun");`);
  step(next,2);
  assert.equal(next.run('upgSource'),'totem');
  next.run('saveRun();');
  const again=loadGame({sharedStorage:next.storage});
  again.run('resumeRun();');
  assert.equal(again.run('state'),'upgrade');assert.equal(again.run('upgSource'),'totem');
  assert.equal(again.element('upgTitle').textContent,'시련의 보상 — 능력 선택');
});
