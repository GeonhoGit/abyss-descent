const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const {setupRug,aimAt}=require('./rug-helper.cjs');

test('saved bindings reach the guide, combat HUD, interaction prompt and rug item descriptions',()=>{
  const game=loadGame({savedData:{bindings:{
    dash:['KeyZ','Space'],weapons:['KeyR'],map:['KeyG'],interact:['KeyC'],shock:['KeyV']
  }}});
  assert.equal(game.element('hintDash').textContent,'Z / Space');
  game.run(`
    p=newPlayer();state='play';p.m.shock=1;enemies=[];shots=[];pshots=[];hazards=[];
    portal={x:35,y:35,cx:35,cy:35,open:false};
    items=[{type:'merchant',x:p.x,y:p.y}];update(0);
    var hudWords=[];ctx.fillText=t=>hudWords.push(t);
    drawHUD(ctx);
  `);
  assert.match(game.run('prompt'),/\[C\] 키로 구매/);
  const hud=JSON.parse(game.run('JSON.stringify(hudWords)'));
  for(const text of ['G','[Z] 회피 준비','[V] 충격파 준비','R 선택'])assert.ok(hud.includes(text),text);
  assert.match(game.run("upgradeEffect('shock',1)"),/^V ·/);
  setupRug(game,[{kind:'tome',art:'shock',cost:100}]);
  game.run('p.gold=0;');aimAt(game,0);game.run('update(1/60)');
  assert.match(game.run('prompt'),/^\[C\] 비전서: 충격파 구매/);
  assert.match(game.run('prompt'),/\[V\] 주변 적/);
});
