'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const {setupRug,aimAt,interact}=require('./rug-helper.cjs');

function shop(){
  const game=loadGame();
  game.run("startGame();state='play';locked=true;draw=()=>{};p.gold=5000;p.has[1]=true;p.ammo.b=40;");
  return game;
}
// 보따리 0번 칸에 원하는 상품을 올려 두고 바라본 채 상호작용 키로 산다.
function buy(game,art){
  setupRug(game,[{kind:'goods',art,cost:game.run(`GOODS['${art}'].cost()`)}]);
  aimAt(game,0);interact(game);
}

test('the merchant lays out four items: a supply, gear or a tome, and two merchant-only goods',()=>{
  const game=shop();
  for(let n=0;n<40;n++){
    if(n===20)game.run('p.has.fill(true);');
    const kinds=JSON.parse(game.run('JSON.stringify(rollStock().map(it=>it.kind+":"+it.art))'));
    assert.equal(kinds.length,4);
    assert.match(kinds[0],/^(heal|ammo):/);
    assert.match(kinds[1],/^(weapon|essence|tome):/);
    assert.match(kinds[2],/^goods:/);assert.match(kinds[3],/^goods:/);
    assert.notEqual(kinds[2],kinds[3]);
  }
  assert.equal(game.run('Object.keys(GOODS).some(k=>UPG.some(u=>u.id===k))'),false,'goods never duplicate level-up abilities');
});

test('timed elixirs boost the player for sixty seconds, refresh on rebuy, then wear off exactly',()=>{
  const game=shop();
  const base=JSON.parse(game.run('JSON.stringify(p.m)'));
  buy(game,'rage');buy(game,'haste');buy(game,'stone');
  assert.equal(game.run('p.gold<5000'),true);
  const m=JSON.parse(game.run('JSON.stringify(p.m)'));
  assert.ok(Math.abs(m.sword-base.sword-.35)<1e-9&&Math.abs(m.gun-base.gun-.35)<1e-9);
  assert.ok(Math.abs(m.spd-base.spd-.25)<1e-9&&Math.abs(m.rate-base.rate-.25)<1e-9);
  assert.ok(Math.abs((1-m.armor)-(1-base.armor)*.6)<1e-9);
  game.run("p.buff.rage=60;p.buff.haste=60;p.buff.stone=60;for(let i=0;i<30;i++)tickBuffs(1);");
  assert.equal(game.run('p.buff.rage'),30);
  game.run("startBuff('rage');");
  assert.equal(game.run('p.buff.rage'),60,'buying again restarts the timer without stacking');
  assert.ok(Math.abs(game.run('p.m.sword')-base.sword-.35)<1e-9);
  game.run("for(let i=0;i<61;i++)tickBuffs(1);");
  const after=JSON.parse(game.run('JSON.stringify(p.m)'));
  for(const k of ['sword','gun','spd','rate','armor'])assert.ok(Math.abs(after[k]-base[k])<1e-9,k+' returns to normal');
  assert.equal(game.run('Object.values(p.buff).every(v=>v===0)'),true);
});

test('scroll, charm, ring and soul crystal do their job and stop being offered when they would be wasted',()=>{
  const game=shop();game.run('p.revive=0;');
  buy(game,'reveal');
  assert.equal(game.run('seen.every(v=>v===1)'),true);
  assert.equal(game.run('Array.from({length:20},rollStock).flat().some(it=>it.art==="reveal")'),false,'no scroll once the map is fully revealed');
  buy(game,'charm');assert.equal(game.run('p.revive'),1);
  assert.equal(game.run('Array.from({length:20},rollStock).flat().some(it=>it.art==="charm")'),false);
  buy(game,'magnet');buy(game,'magnet');
  assert.ok(Math.abs(game.run('p.m.magnet')-1.2)<1e-9);
  assert.equal(game.run('shopBlock(goodsEntry("magnet",1))'),'최대 보유');
  const gold=game.run('p.gold');buy(game,'magnet');
  assert.equal(game.run('p.gold'),gold,'a third ring cannot be bought');
  const souls=game.run('save.souls');buy(game,'soul');
  assert.equal(game.run('save.souls'),souls+12);
  game.run(`items=[{type:'coin',x:p.x+3,y:p.y,val:5}];shopStock=null;`);
  game.run('for(let i=0;i<120;i++)update(1/60);');
  assert.equal(game.run('items.length'),0,'the ring pulls in a coin three tiles away');
});

test('rug purchases and active elixirs survive save and resume, and old saves without them still load',()=>{
  const game=shop();
  setupRug(game,[{kind:'goods',art:'haste',cost:50},{kind:'goods',art:'soul',cost:99}]);
  aimAt(game,0);interact(game);
  game.run('saveRun();');
  const next=loadGame({sharedStorage:game.storage});
  next.run('resumeRun();');
  assert.equal(next.run('state'),'play');
  assert.equal(next.run('shopStock[0].sold'),true);
  assert.equal(next.run('shopStock[1].n'),'영혼 결정');
  assert.equal(next.run('p.buff.haste'),60);
  next.run("for(let i=0;i<61;i++)tickBuffs(1);");
  assert.ok(Math.abs(next.run('p.m.spd')-1)<1e-9,'the resumed elixir still wears off cleanly');
  const legacy=next.run(`(()=>{const d=captureRun();delete d.player.buff;delete d.player.m.magnet;const v=validateRun(JSON.parse(JSON.stringify(d)));return v.player.m.magnet===0&&v.player.buff.rage===0;})()`);
  assert.equal(legacy,true);
});

test('merchants always spread their rug on clear floor with four items and nothing else on it',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{let n=0,ok=0;for(let k=0;k<60;k++){floorN=2+(k%40)*2;p=newPlayer();genLevel();const m=items.find(i=>i.type==='merchant');if(!m)continue;n++;
    const cells=[[m.rx-1,m.ry-1],[m.rx,m.ry-1],[m.rx-1,m.ry],[m.rx,m.ry],[m.rx-1,m.ry-2],[m.rx,m.ry-2]].map(([x,y])=>map[y*MS+x]);
    const clash=items.some(i=>i.type!=='merchant'&&Math.abs(i.x-m.rx)<1.15&&Math.abs(i.y-m.ry)<1.15);
    if(cells.every(v=>v===0)&&shopStock.length===4&&!clash)ok++;}return JSON.stringify({n,ok});})()`));
  assert.ok(r.n>20);assert.equal(r.ok,r.n);
});

test('a price tag floats over each item and the item in view shows its name, price and effect',()=>{
  const game=shop();game.run('p.gold=40;');
  setupRug(game,[{kind:'heal',art:'heal',cost:30},{kind:'goods',art:'charm',cost:200}]);
  aimAt(game,1);game.run('p.revive=0;update(1/60);');
  assert.match(game.run('prompt'),/불사의 부적 구매 · 200골드 \(부족\)/);
  interact(game);
  assert.equal(game.run('p.gold'),40,'not enough gold, nothing is taken');
  const words=JSON.parse(game.run(`(()=>{cDX=Math.cos(p.a);cDY=Math.sin(p.a);cHor=H/2;zbuf.fill(99);const w=[];const f=ctx.fillText;ctx.fillText=t=>w.push(t);drawHUD(ctx);ctx.fillText=f;return JSON.stringify(w);})()`));
  assert.ok(words.includes('200G'));
});
