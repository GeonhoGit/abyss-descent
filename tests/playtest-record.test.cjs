'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const runKey='abyss_run_v1',metaKey='abyss_save_v2';
const read=(game,code)=>JSON.parse(game.run('JSON.stringify('+code+')'));

test('attacks, empty trigger presses, upgrade choices and the first boss checkpoint survive a reload',()=>{
  const game=loadGame();
  game.run(`startGame();p.has.fill(true);enemies=[];items=[];shots=[];
    attack();setW(2);p.ammo.s=1;attack();
    attack();attack();attack();`);
  game.dispatch('document','mouseup',{button:0});
  game.run(`attack();setW(5);p.mana=22;attack();attack();
    state='upgrade';curChoices=[UPG.find(u=>u.id==='shock')];chooseUpg(0);
    floorN=4;p.time=75.75;infoView='map';update(6);infoView=null;nextFloor();`);
  assert.equal(game.run('currentRunRecord().firstBossSeconds'),75);
  assert.equal(game.run('currentRunRecord().ammoShortages'),2);
  assert.deepEqual(read(game,'currentRunRecord().weaponUses'),[1,0,1,0,0,1,0,0]);
  assert.equal(game.run('currentRunRecord().equipped'),5);
  assert.equal(game.run('currentRunRecord().upgrades.shock'),1);
  assert.equal(game.run('suspendRun()'),true);
  assert.equal(game.run('save.runHistory.length'),0);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  next.run('nextFloor();toTitle()');
  const record=read(next,'save.runHistory[0]');
  assert.equal(record.outcome,'abandon');
  assert.equal(record.floor,6);
  assert.equal(record.firstBossSeconds,75);
  assert.equal(record.ammoShortages,2);
  assert.deepEqual(record.weaponUses,[1,0,1,0,0,1,0,0]);
  assert.equal(record.upgrades.shock,1);
  assert.equal(record.partial,false);
});

test('only lethal hits count after a revive, including a projectile saved before impact',()=>{
  const game=loadGame();
  game.run(`startGame();p.revive=1;p.hp=1;p.inv=0;hurtPlayer(100,'폭발통');
    p.hp=1;p.inv=0;enemies=[];items=[];
    enemyShot({type:'archer',x:p.x,y:p.y},0,99,SP.arrow,0);saveRun();`);
  assert.equal(game.run('save.runHistory.length'),0);
  assert.equal(game.run('p.metrics.deathCause'),null);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  next.run('update(.01);toTitle()');
  const record=read(next,'save.runHistory[0]');
  assert.equal(record.outcome,'death');
  assert.equal(record.deathCause,'해골 궁수 투사체');
  assert.equal(next.run('save.runHistory.length'),1);
  assert.equal(JSON.parse(next.storage.get(metaKey)).runHistory[0].deathCause,record.deathCause);
});

test('older checkpoints start partial metrics, victories settle once, and failed writes roll history back',()=>{
  const original=loadGame();
  original.run('startGame();floorN=8;genLevel();p.time=95;saveRun()');
  const legacy=JSON.parse(original.storage.get(runKey));delete legacy.player.metrics;
  const game=loadGame({savedRun:legacy});
  assert.equal(game.run('resumeRun()'),true);
  assert.equal(game.run('p.metrics.partial'),true);
  assert.equal(game.run('currentRunRecord().firstBossSeconds'),null);
  game.run('floorN=100;enterPortal()');
  assert.equal(game.run('save.runHistory.length'),0);
  game.run('toTitle();endRun()');
  const history=read(game,'save.runHistory');
  assert.equal(history.length,1);
  assert.equal(history[0].outcome,'win');
  assert.equal(history[0].won,true);

  const failed=loadGame({savedData:JSON.parse(game.storage.get(metaKey)),storageError:(op,key)=>op==='set'&&key===metaKey});
  failed.run('startGame();p.hp=1;hurtPlayer(99)');
  assert.deepEqual(read(failed,'save.runHistory'),history);
  assert.ok(failed.storage.has(runKey));
});

test('history keeps the latest ten distinct settlements and rejects invalid records independently',()=>{
  const game=loadGame();
  game.run(`for(let i=0;i<12;i++){startGame();floorN=i+1;toTitle();}`);
  const history=read(game,'save.runHistory');
  assert.deepEqual(history.map(r=>r.floor),[12,11,10,9,8,7,6,5,4,3]);
  assert.equal(new Set(history.map(r=>r.id)).size,10);
  const data=JSON.parse(game.storage.get(metaKey));
  data.runHistory[0].equipped=99;
  const next=loadGame({savedData:data});
  assert.equal(next.run('save.runHistory.length'),9);
  assert.equal(next.run('save.runs'),12);
});
