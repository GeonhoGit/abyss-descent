'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function visibleText(node){
  return [node.textContent,...node.children.map(visibleText)].join(' ');
}

test('record menu opens from title, inspects the paused run and returns to the same screen',()=>{
  const game=loadGame();
  game.run('draw=()=>{}');
  game.element('titleRecords').click();
  assert.match(game.element('recordsInfo').textContent,/아직 종료한 원정/);
  game.dispatch('document','keydown',{code:'Escape'});
  assert.equal(game.run("state==='title'&&panel===null"),true);
  game.element('startBtn').click();
  game.run("p.ups.sword=2;p.metrics.weaponUses[0]=3;p.time=72;");
  game.dispatch('document','keydown',{code:'Escape'});
  game.element('pauseRecords').click();
  game.run('frame(10000);frame(12000)');
  const details=visibleText(game.element('recordsList'));
  assert.match(details,/이번 원정 · 지하 1층 · 1분 12초/);
  assert.match(details,/검 3회/);
  assert.match(details,/날카로운 칼날 2단계/);
  assert.equal(game.run('p.time'),72);
  assert.equal(game.element('pause').classList.contains('hidden'),true);
  game.element('recordsBack').click();
  game.run('frame(12100)');
  assert.equal(game.element('pause').classList.contains('hidden'),false);
  assert.equal(game.run('locked'),false);
});
