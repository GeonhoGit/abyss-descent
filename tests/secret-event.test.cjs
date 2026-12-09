'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

// 방(5~14 × 5~14) 동쪽 벽(x=15, y=9)에 금 간 벽, 그 뒤 x16~19 · y7~10에 비밀 방
function secretRoom(kind='treasure'){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};floorN=6;
    map.fill(1);for(let y=5;y<15;y++)for(let x=5;x<15;x++)map[y*MS+x]=0;
    for(let y=7;y<11;y++)for(let x=16;x<20;x++)map[y*MS+x]=0;map[9*MS+15]=4;seen.fill(1);
    enemies=[];shots=[];pshots=[];hazards=[];boss=null;shopStock=null;portal={x:6.5,y:6.5,cx:6,cy:6,open:false};
    items=[{type:'secret',x:15.5,y:9.5,kind:'${kind}',sx:16,sy:7,sw:4,sh:4}];
    p.x=13.9;p.y=9.5;p.a=0;p.inv=99;p.m.crit=0;p.xp=0;`);
  return game;
}
const press=game=>{game.dispatch('document','keydown',{code:'KeyE'});game.run('p.xp=0;update(1/60)');game.dispatch('document','keyup',{code:'KeyE'});};
function eventRoom(type){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};floorN=10;
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);rooms=[{x:5,y:5,w:30,h:30,cx:20,cy:20}];
    enemies=[];shots=[];pshots=[];hazards=[];boss=null;shopStock=null;portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    items=[{type:'${type}',x:20.5,y:20.5${type==='gambler'?',n:0':''}}];p.x=19.6;p.y=20.5;p.a=0;p.inv=99;p.m.crit=0;p.xp=0;`);
  return game;
}

test('secret rooms are carved behind a single cracked wall and stay sealed until broken',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{const out=[];for(let k=0;k<60;k++){floorN=2+k;p=newPlayer();genLevel();
    const s=items.find(it=>it.type==='secret');if(!s)continue;
    const door=Math.floor(s.y)*MS+Math.floor(s.x);
    // 문을 막은 채로 시작 지점에서 비밀 방 칸에 닿을 수 있으면 안 된다.
    bfs(Math.floor(p.x),Math.floor(p.y));const sealed=flow[(s.sy+1)*MS+s.sx+1]<0;
    const cracks=map.filter(v=>v===4).length;
    map[door]=0;bfs(Math.floor(p.x),Math.floor(p.y));const reach=flow[(s.sy+1)*MS+s.sx+1]>=0;
    out.push({boss:bossFloor,sealed,cracks,reach,kind:s.kind,merchant:items.some(it=>it.type==='merchant')});}
    return JSON.stringify(out);})()`));
  assert.ok(r.length>=10,'about half of the floors get a secret room ('+r.length+')');
  for(const f of r){assert.equal(f.boss,false);assert.equal(f.sealed,true);assert.equal(f.cracks,1);assert.equal(f.reach,true);
    if(f.kind==='merchant')assert.equal(f.merchant,false,'a rare merchant only hides where no other merchant is');}
});

test('a melee swing at the cracked wall opens a treasure room with chests and gold',()=>{
  const game=secretRoom();
  game.run('update(1/60)');assert.match(game.run('prompt'),/금 간 벽/);
  game.run('p.cd=0;p.w=0;attack();');
  assert.equal(game.run('map[9*MS+15]'),0);
  assert.equal(game.run("items.filter(it=>it.type==='chest').length"),2);
  assert.equal(game.run("items.filter(it=>it.type==='coin').length"),5);
  assert.equal(game.run("items.some(it=>it.type==='secret'&&!it.got)"),false);
  assert.equal(game.run("items.filter(it=>it.type==='coin').every(it=>it.x>16&&it.x<20&&it.y>7&&it.y<11)"),true);
});

test('guns do not break cracked walls, but shockwaves and explosions do',()=>{
  const gun=secretRoom();gun.run('p.has[1]=true;p.ammo.b=30;p.w=1;p.cd=0;attack();');
  assert.equal(gun.run('map[9*MS+15]'),4);
  const shock=secretRoom();shock.run('p.x=12.5;p.m.shock=1;p.shockCd=0;shockReq=true;update(1/60);');
  assert.equal(shock.run('map[9*MS+15]'),0);
  const boom=secretRoom();boom.run("p.x=9;explode(14.6,9.5,2,10,'player');");
  assert.equal(boom.run('map[9*MS+15]'),0);
});

test('a rare merchant sells relics and the purchase grants the relic',()=>{
  const game=secretRoom('merchant');
  game.run('p.cd=0;p.w=0;attack();');
  assert.equal(game.run("items.some(it=>it.type==='merchant'&&it.rare)"),true);
  const kinds=JSON.parse(game.run('JSON.stringify(shopStock.map(s=>s.kind))'));
  assert.equal(kinds.length,4);assert.equal(kinds.filter(k=>k==='relic').length,2);
  const id=game.run("shopStock[0].art");
  game.run('p.gold=9999;buyStock(0);');
  assert.equal(game.run(`p.relics.includes('${id}')`),true);
  assert.equal(game.run(`RELICS['${id}'].curse===undefined||!RELICS['${id}'].curse`),true);
});

test('the gambler takes gold up to three times and pays out by the table',()=>{
  const game=eventRoom('gambler');
  game.run('p.gold=0;update(1/60);');assert.match(game.run('prompt'),/도박꾼 — 55골드를 걸고 .*\(부족\)/);
  press(game);assert.equal(game.run("items[0].n"),0);
  game.run('p.gold=1000;Math.random=()=>.4;');press(game);   // 40 → 두 배
  assert.equal(game.run("items[0].n"),1);
  assert.equal(game.run("p.gold+items.filter(it=>it.type==='coin').reduce((a,b)=>a+b.val,0)"),945+110,'55 staked, 110 paid back in coins');
  game.run('Math.random=()=>.1;items=items.filter(it=>it.type!=="coin");');press(game);press(game);    // 꽝
  assert.equal(game.run("items[0].n"),3);
  const g=game.run('p.gold');press(game);assert.equal(game.run('p.gold'),g,'no fourth pull');
  game.run('update(1/60)');assert.match(game.run('prompt'),/여기까지/);
});

test('the cursed chest pays out and summons awake elites',()=>{
  const game=eventRoom('cursed');
  game.run('update(1/60)');assert.match(game.run('prompt'),/저주받은 상자/);
  press(game);
  assert.equal(game.run("items[0].type"),'cursedOpen');
  assert.equal(game.run('enemies.filter(e=>e.elite&&e.awake).length'),2);
  assert.ok(game.run("items.filter(it=>it.type==='coin').reduce((a,b)=>a+b.val,0)")>=105);
  assert.equal(game.run("items.some(it=>it.type==='hp')"),true);
});

test('a freed captive fights beside the player through the next floor, then leaves',()=>{
  const game=eventRoom('captive');
  press(game);
  assert.equal(game.run("items[0].type"),'cageOpen');assert.equal(game.run('p.ally!==null'),true);
  game.run("enemies=[];const e=spawnEnemy('skel',24.5,20.5);e.awake=true;e.cd=99;p.ally.cd=0;allyTick(1/60);");
  assert.ok(game.run('enemies[0].hp<enemies[0].maxhp'),'the ally shoots the nearest visible enemy');
  game.run('p.x=30;p.y=30;allyTick(1/60);');
  assert.ok(game.run('Math.hypot(p.ally.x-p.x,p.ally.y-p.y)<2.5'),'the ally catches up when left behind');
  game.run('nextFloor();state="play";');assert.equal(game.run('p.ally&&p.ally.left'),0);
  assert.ok(game.run('Math.hypot(p.ally.x-p.x,p.ally.y-p.y)<.01'));
  game.run('nextFloor();state="play";');assert.equal(game.run('p.ally'),null);
});

test('events, secret items, rare stock and the ally survive a run save',()=>{
  const game=secretRoom('merchant');
  game.run("p.cd=0;p.w=0;attack();items.push({type:'gambler',x:8.5,y:8.5,n:2},{type:'cursed',x:9.5,y:12.5},{type:'captive',x:11.5,y:12.5});p.ally={x:12.5,y:9.5,left:1,cd:.5,sh:0};map[12*MS+6]=4;items.push({type:'secret',x:6.5,y:12.5,kind:'treasure',sx:1,sy:1,sw:4,sh:4});");
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run("items.find(it=>it.type==='gambler').n"),2);
  assert.equal(next.run("JSON.stringify(shopStock.map(s=>s.kind))"),game.run("JSON.stringify(shopStock.map(s=>s.kind))"));
  assert.equal(next.run('p.ally.left'),1);assert.equal(next.run('map[12*MS+6]'),4);
  const old=next.run('(()=>{const d=JSON.parse(JSON.stringify(captureRun()));delete d.player.ally;return validateRun(d).player.ally;})()');
  assert.equal(old,null);
});

test('event rooms appear from floor 3 on ordinary floors, away from the merchant rug',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{const out=[];for(let k=0;k<80;k++){floorN=1+k;p=newPlayer();genLevel();
    const ev=items.filter(it=>['gambler','cursed','captive'].includes(it.type));const m=merchantItem();
    out.push({f:floorN,boss:bossFloor,stage:stageId,n:ev.length,near:m?ev.some(e=>Math.hypot(e.x-m.rx,e.y-m.ry)<1.5):false});}
    return JSON.stringify(out);})()`));
  for(const f of r){if(f.f<3||f.boss||f.stage==='sanctuary'||f.stage==='arena')assert.equal(f.n,0,'floor '+f.f);else assert.ok(f.n<=1);assert.equal(f.near,false);}
  assert.ok(r.filter(f=>f.n).length>=15,'roughly 45% of eligible floors');
});
