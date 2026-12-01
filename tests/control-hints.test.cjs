const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

test('saved bindings reach the guide, combat HUD, interaction prompt and cached shop descriptions',()=>{
  const game=loadGame({savedData:{bindings:{
    dash:['KeyZ','Space'],weapons:['KeyR'],map:['KeyG'],interact:['KeyC'],shock:['KeyV']
  }}});
  assert.equal(game.element('hintDash').textContent,'Z / Space');
  assert.equal(game.element('hintWeaponClose').textContent,'R');
  assert.equal(game.element('hintShopClose').textContent,'C');
  game.run(`
    p=newPlayer();state='play';p.m.shock=1;enemies=[];shots=[];pshots=[];hazards=[];
    portal={x:35,y:35,cx:35,cy:35,open:false};
    items=[{type:'merchant',x:p.x,y:p.y}];update(0);
    var hudWords=[];ctx.fillText=t=>hudWords.push(t);
    drawHUD(ctx);
  `);
  assert.equal(game.run('prompt'),'[C] 상인과 거래');
  const hud=JSON.parse(game.run('JSON.stringify(hudWords)'));
  for(const text of ['G','[Z] 회피 준비','[V] 충격파 준비','R 선택'])assert.ok(hud.includes(text),text);
  assert.match(game.run("upgradeEffect('shock',1)"),/^V ·/);
  game.run(`
    state='shop';
    shopStock=[{kind:'tome',art:'shock',n:'비전서: 충격파',d:'[F] 이전 키 설명',cost:100,f(){}}];
    renderShop();
  `);
  assert.match(game.element('shopList').children[0].innerHTML,/\[V\] 주변 적/);
});
