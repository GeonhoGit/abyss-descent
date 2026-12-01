'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {loadGame} = require('./game-harness.cjs');

test('each boss barrage has a full warning, survives a pause, and releases exactly one volley', () => {
  const game = loadGame();
  for (const [bossType, timer, health, pattern, count] of [
    ['lich','cd2',1,'ring',12], ['lich','cd2',.4,'ring',16],
    ['lord','cd2',1,'fan',5], ['lord','cd2',.4,'fan',7], ['lord','cd5',.4,'ring',14],
  ]) {
    game.run(`
      p=newPlayer();p.x=10;p.y=10;state='play';infoView=null;floorN=10;
      enemies=[];shots=[];map.fill(0);
      var caster=spawnEnemy('${bossType}',15,10);caster.awake=caster.los=true;caster.losT=1;
      caster.cd=caster.cd2=caster.cd3=caster.cd4=caster.cd5=10;
      caster.${timer}=0;caster.hp=caster.maxhp*${health};updEnemy(caster,.01);
    `);
    assert.equal(game.run('caster.wk'),pattern);
    assert.equal(game.run('shots.length'),0);
    const wind=game.run('caster.wind');
    assert.ok(wind>=.4);
    game.run("infoView='weapons';update(1);infoView=null;");
    assert.equal(game.run('caster.wind'),wind);
    game.run('updEnemy(caster,caster.wind-.01);');
    assert.equal(game.run('shots.length'),0);
    game.run('updEnemy(caster,.02);updEnemy(caster,.01);');
    assert.equal(game.run('shots.length'),count);
  }
});

test('a checkpoint taken during a boss warning restores its remaining wind-up before firing', () => {
  const first = loadGame();
  first.run(`
    startGame();floorN=10;genLevel();
    boss.awake=true;boss.cd=boss.cd3=boss.cd4=10;boss.cd2=0;
    updEnemy(boss,.016);updEnemy(boss,.2);
  `);
  assert.equal(first.run('boss.wk'),'ring');
  assert.equal(first.run('saveRun()'),true);
  const continued=loadGame({sharedStorage:first.storage});
  assert.equal(continued.run('resumeRun()'),true);
  assert.equal(continued.run('boss.wind'),first.run('boss.wind'));
  continued.run('updEnemy(boss,boss.wind-.01);');
  assert.equal(continued.run('shots.length'),0);
  continued.run('updEnemy(boss,.02);');
  assert.equal(continued.run('shots.length'),12);
});
