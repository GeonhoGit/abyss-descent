'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {loadGame}=require('./game-harness.cjs');

test('the pause menu no longer has a separate return-to-title button',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  assert.ok(!html.includes('saveQuitBtn')&&!html.includes('타이틀로 돌아가기'));
  assert.ok(html.includes('id="quitBtn"'),'giving up still returns to the title');
});

test('a failed auto-save explains which check blocked it',()=>{
  const game=loadGame();
  game.run("startGame();state='play';p.hp=-5;");
  assert.equal(game.run('saveRun()'),false);
  assert.match(game.element('saveStatus').textContent,/원정 데이터 검사\(생존 수치\)/);
  game.run('p.hp=50;');
  assert.equal(game.run('saveRun()'),true);
});
