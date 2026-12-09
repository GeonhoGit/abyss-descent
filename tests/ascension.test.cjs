'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

test('the ascension picker stays hidden until the abyss is first conquered',()=>{
  const game=loadGame();
  assert.equal(game.element('ascRow').classList.contains('hidden'),true);
  assert.equal(game.run('startGame();p.asc'),0);
});

test('winning floor 100 unlocks the next level and selects it for the next run',()=>{
  const game=loadGame();
  game.run('startGame();floorN=FINAL_FLOOR;enterPortal();');
  assert.equal(game.run('state'),'win');
  assert.equal(game.run('save.asc'),1);assert.equal(game.run('save.ascSel'),1);
  assert.match(game.element('winStat').innerHTML,/심연 1단계 해금/);
  game.run('toTitle()');
  assert.equal(game.element('ascRow').classList.contains('hidden'),false);
  assert.match(game.element('ascName').innerHTML,/심연 1단계/);
  assert.match(game.element('ascDesc').textContent,/몬스터 체력 \+15%/);
  game.run('startGame()');assert.equal(game.run('p.asc'),1);
  // a lower level win does not unlock anything new
  game.run('save.asc=5;p.asc=2;floorN=FINAL_FLOOR;p.won=false;enterPortal();');
  assert.equal(game.run('save.asc'),5);
});

test('the picker is clamped to unlocked levels and each level stacks its rule',()=>{
  const game=loadGame({savedData:{asc:3,ascSel:9}});
  assert.equal(game.run('save.ascSel'),3,'selection cannot exceed the unlocked level');
  game.dispatch('ascUp','click',{});assert.equal(game.run('save.ascSel'),3);
  game.dispatch('ascDown','click',{});assert.equal(game.run('save.ascSel'),2);
  assert.equal(game.element('ascDesc').textContent,'몬스터 체력 +15% · 모든 회복량 -25%');
  game.dispatch('ascDown','click',{});game.dispatch('ascDown','click',{});
  assert.equal(game.run('save.ascSel'),0);assert.equal(game.element('ascDown').disabled,true);
});

test('modifiers: tougher foes, weaker healing, pricier stock, less gold, thinner body and more souls',()=>{
  const at=lv=>{const g=loadGame({savedData:{asc:10,ascSel:lv}});g.run('startGame();Math.random=()=>.5;');return g;};
  const base=at(0),max=at(10);
  const foe=g=>JSON.parse(g.run('(()=>{const e=spawnEnemy("ogre",5,5);return JSON.stringify([e.maxhp,e.dm]);})()'));
  const [h0,d0]=foe(base),[h1,d1]=foe(max);
  assert.ok(Math.abs(h1/h0-1.15)<1e-9);assert.ok(Math.abs(d1/d0-1.15*1.2)<1e-9);
  const bossHp=g=>g.run('(()=>{const e=spawnEnemy("warden",5,5);return e.maxhp;})()');
  assert.ok(Math.abs(bossHp(max)/bossHp(base)-1.15*1.3)<1e-9);
  assert.equal(base.run('p.maxhp'),max.run('p.maxhp')+20);
  for(const g of [base,max])g.run('p.hp=10;heal(40);');
  assert.equal(base.run('p.hp'),50);assert.equal(max.run('p.hp'),40);
  assert.equal(max.run('ascPrice(100)'),125);assert.equal(base.run('ascPrice(100)'),100);
  for(const g of [base,max])g.run('floorN=11;p.kills=20;p.bossKills=2;');
  assert.equal(max.run('soulsEarned()'),Math.round(base.run('soulsEarned()')*3));
  assert.match(max.run('ascText(p.asc)'),/심연 10단계/);
});

test('the ascension level survives a run save and old saves default to the base level',()=>{
  const game=loadGame({savedData:{asc:4,ascSel:4}});
  game.run('startGame()');
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});
  assert.match(next.element('runSaveLine').textContent,/심연 4단계/);
  assert.equal(next.run('resumeRun()'),true);assert.equal(next.run('p.asc'),4);
  const old=next.run('(()=>{const d=JSON.parse(JSON.stringify(captureRun()));delete d.player.asc;return validateRun(d).player.asc;})()');
  assert.equal(old,0);
});
