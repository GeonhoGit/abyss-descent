'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const {setupRug,aimAt,interact}=require('./rug-helper.cjs');
const RUN='abyss_run_v1',META='abyss_save_v2';
const snapshot=game=>JSON.parse(game.run('JSON.stringify(captureRun())'));
const withoutTime=data=>{delete data.savedAt;return data;};
function fresh(options={}){const game=loadGame(options);game.run('startGame()');return game;}

test('a fresh app resumes the same dungeon, boss, player, items and in-flight projectiles',()=>{
  const game=fresh({savedData:{souls:84,best:9,meta:{vigor:2}}});
  game.run(`
    floorN=5;genLevel();p.gold=123;p.hp=51;p.mana=37;p.has=[true,true,true,true,true,true,false,false];p.w=4;p.ammo={b:87,s:11,m:150,c:9};
    UPG.find(u=>u.id==='shock').f();p.ups.shock=1;UPG.find(u=>u.id==='armor').f();p.ups.armor=1;
    boss.awake=true;boss.hp-=123;boss.wind=.21;boss.wk='melee';
    enemyShot(boss,.5,17,SP.orbG,6.5);
    pshots.push({x:p.x,y:p.y,vx:5,vy:0,life:1.7,dmg:91});
    seen[Math.floor(p.y)*MS+Math.floor(p.x)]=1;
    items.push({type:'coin',x:p.x,y:p.y,val:13});
  `);
  assert.equal(game.run('saveRun()'),true);
  const expected=withoutTime(snapshot(game));
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.element('continueBtn').classList.contains('hidden'),false);
  assert.match(next.element('runSaveLine').textContent,/지하 5층/);
  assert.equal(next.run('resumeRun()'),true);
  assert.deepEqual(withoutTime(snapshot(next)),expected);
  assert.equal(next.run('shots[0].tex===SP.orbG&&boss===enemies.find(e=>e.type===boss.type)'),true);
  assert.equal(next.run('save.souls'),84,'resuming does not award or spend permanent souls');
  assert.equal(next.run('locked&&state==="play"'),true);
});

test('rug stock keeps sold flags and restores working purchase effects without rerolling',()=>{
  const game=fresh();game.run('p.gold=500;p.has[1]=true;p.ammo.b=80;');
  setupRug(game,[{kind:'heal',art:'heal',cost:30},{kind:'tome',art:'spd',cost:86},{kind:'goods',art:'rage',cost:50},{kind:'goods',art:'soul',cost:90}]);
  game.run('p.hp=40;');aimAt(game,0);interact(game);
  assert.equal(game.run('p.hp'),90);
  const saved=JSON.parse(game.storage.get(RUN));
  assert.equal(saved.stock[0].sold,true);assert.equal(saved.mode,'play');
  const next=loadGame({sharedStorage:game.storage});assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run('state'),'play');
  assert.deepEqual(snapshot(next).stock,saved.stock);
  const gold=next.run('p.gold');
  aimAt(next,1);interact(next);
  assert.equal(next.run('p.gold'),gold-86);
  assert.equal(next.run("p.ups['spd']"),1);
  assert.equal(next.run('buyStock(1)'),false,'a sold item cannot charge the player again');
  assert.equal(next.run('p.gold'),gold-86);
  assert.equal(JSON.parse(next.storage.get(RUN)).stock[1].sold,true);
});

test('a save made in the old shop window resumes in front of a rug with the same stock',()=>{
  const game=fresh();game.run('floorN=2;');
  game.run(`for(let k=0;k<40&&!items.some(i=>i.type==='merchant');k++)genLevel();`);
  game.run(`const m=items.find(i=>i.type==='merchant');delete m.rx;delete m.ry;state='play';`);
  const legacy=JSON.parse(game.run(`JSON.stringify((()=>{const d=captureRun();d.mode='shop';d.stock=d.stock.slice(0,3);return d;})())`));
  game.storage.set(RUN,JSON.stringify(legacy));
  const next=loadGame({sharedStorage:game.storage});assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run('state'),'play');
  assert.equal(next.run('merchantItem()!==undefined'),true,'the merchant gets a rug');
  assert.equal(next.run('shopStock.length'),3,'the stock is kept as it was');
});

test('a previously offered tome cannot exceed its upgrade cap after a later level-up',()=>{
  const game=fresh();game.run(`p.gold=500;for(let i=0;i<4;i++)UPG.find(u=>u.id==='spd').f();p.ups.spd=4;`);
  setupRug(game,[{kind:'tome',art:'spd',cost:86},{kind:'heal',art:'heal',cost:30}]);
  assert.equal(game.run('shopBlock(shopStock[0])'),'');
  game.run("state='upgrade';curChoices=[UPG.find(u=>u.id==='spd')];chooseUpg(0);state='play';");
  assert.equal(game.run('shopBlock(shopStock[0])'),'최대 강화');
  const before=game.run('JSON.stringify({gold:p.gold,rank:p.ups.spd,spd:p.m.spd})');
  aimAt(game,0);game.run('update(1/60)');
  assert.match(game.run('prompt'),/최대 강화/);
  interact(game);
  assert.equal(game.run('JSON.stringify({gold:p.gold,rank:p.ups.spd,spd:p.m.spd})'),before);
  assert.equal(game.run('p.ups.spd'),5);assert.equal(game.run('saveRun()'),true);
});

test('failed permanent-reward writes preserve the checkpoint and roll back uncommitted souls',()=>{
  const game=fresh({savedData:{souls:20,runs:3},storageError:(op,key)=>op==='set'&&key===META});
  game.run('p.kills=20;p.gold=44;saveRun();');const checkpoint=game.storage.get(RUN),meta=game.storage.get(META);
  game.run('gameOver();');assert.equal(game.storage.get(RUN),checkpoint,'a successful remove must not run after a failed reward write');
  assert.equal(game.storage.get(META),meta);assert.equal(game.run('save.souls'),20);assert.equal(game.run('save.runs'),3);
  assert.equal(game.run('save.lastEndedRun'),undefined);assert.match(game.element('overStat').innerHTML,/영혼 정산을 저장하지 못했습니다/);
  game.run('toTitle();');assert.equal(game.storage.get(RUN),checkpoint);assert.match(game.element('runSaveLine').textContent,/삭제하지 않았습니다/);
  const recovered=loadGame({sharedStorage:game.storage});assert.equal(recovered.run('resumeRun()'),true);
  assert.equal(recovered.run('p.gold'),44);assert.equal(recovered.run('save.souls'),20);
});
