'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

test('a boss floor boss gets the global monster boost too (5F slime king 812.5 HP, x1.15 damage)',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{startGame();floorN=5;genLevel();return JSON.stringify({type:boss.type,hp:boss.maxhp,dm:boss.dm});})()`));
  assert.equal(r.type,'kslime');
  assert.ok(Math.abs(r.hp-812.5)<1e-9,String(r.hp));
  assert.ok(Math.abs(r.dm-1.15)<1e-9,String(r.dm));
  const later=JSON.parse(game.run(`(()=>{floorN=20;genLevel();return JSON.stringify({hp:boss.maxhp,dm:boss.dm,base:ET[boss.type].hp});})()`));
  assert.ok(Math.abs(later.hp-later.base*1.9*1.25)<1e-6,'the per-cycle boss growth stacks on top');
  assert.ok(Math.abs(later.dm-1.5*1.15)<1e-9);
});

test('giving up asks first; cancelling keeps the run, confirming ends it',()=>{
  const game=loadGame();
  game.run("startGame();state='play';unlock();");
  game.element('quitBtn').click();
  assert.equal(game.run('panel'),'confirm');
  assert.equal(game.run('state'),'play','nothing happens before confirming');
  game.element('confirmNo').click();
  assert.equal(game.run('panel'),null);assert.equal(game.run('state'),'play');
  game.element('quitBtn').click();
  game.dispatch('document','keydown',{code:'Escape'});
  assert.equal(game.run('panel'),null,'Esc cancels');
  game.element('quitBtn').click();game.element('confirmYes').click();
  assert.equal(game.run('state'),'title');
});

test('starting a new expedition over a saved one asks before overwriting it',()=>{
  const game=loadGame();
  game.run("startGame();p.gold=321;saveRun();toTitle();");
  // toTitle ended that run, so make a fresh saved run to protect
  game.run("startGame();p.gold=321;saveRun();unlock();state='title';updateRunMenu();");
  assert.equal(game.run('hasSavedRun()'),true);
  game.element('startBtn').click();
  assert.equal(game.run('panel'),'confirm');assert.equal(game.run('state'),'title');
  game.element('confirmNo').click();
  assert.equal(game.run('hasSavedRun()'),true,'the saved run is untouched');
  game.element('startBtn').click();game.element('confirmYes').click();
  assert.equal(game.run('state'),'play');assert.equal(game.run('p.gold'),0);
});

test('with no saved run, the start button begins right away',()=>{
  const game=loadGame();
  game.element('startBtn').click();
  assert.equal(game.run('state'),'play');
});

test('the title screen keeps only a short control list',()=>{
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
  const title=html.slice(html.indexOf('<div id="title"'),html.indexOf('<div id="confirmBox"'));
  assert.ok(!title.includes('<details')&&!title.includes('class="survival"'));
  assert.ok((title.match(/<span><kbd/g)||[]).length<=6);
});
