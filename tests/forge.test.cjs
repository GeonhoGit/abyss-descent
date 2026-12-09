'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function room(){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};floorN=10;
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);
    enemies=[];shots=[];pshots=[];hazards=[];boss=null;portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    items=[{type:'anvil',x:20.5,y:20.5}];p.x=19.6;p.y=20.5;p.a=0;p.m.crit=0;Math.random=()=>.5;`);
  return game;
}
const use=game=>{game.dispatch('document','keydown',{code:'KeyE'});game.run('p.xp=0;update(1/60)');game.dispatch('document','keyup',{code:'KeyE'});};

test('the anvil upgrades the held weapon up to +3 for growing gold costs',()=>{
  const game=room();
  game.run('p.gold=0;update(1/60);');
  assert.match(game.run('prompt'),/\[E\] 모루 — 검 \+1 강화 · 110골드 \(부족\) — 피해 \+20%/);
  use(game);assert.equal(game.run('p.wlv[0]'),0,'not enough gold, nothing happens');
  game.run('p.gold=1000;');
  use(game);assert.equal(game.run('p.wlv[0]'),1);assert.equal(game.run('p.gold'),890);
  use(game);use(game);
  assert.equal(game.run('p.wlv[0]'),3);assert.equal(game.run('p.gold'),1000-110-180-280);
  const g=game.run('p.gold');use(game);
  assert.equal(game.run('p.gold'),g,'+3 is the cap');
  game.run('update(1/60)');assert.match(game.run('prompt'),/이미 최대 강화/);
  assert.equal(game.run('wName(0)'),'검 +3');
});

test('each level adds 20% damage to that weapon only, for swords, guns and the staff',()=>{
  const game=room();
  const hit=(w)=>game.run(`(()=>{enemies=[];const e=spawnEnemy('ogre',${w===0?'p.x+1.2':'p.x+4'},p.y);e.hp=e.maxhp=1e6;e.awake=true;p.w=${w};p.has[${w}]=true;p.cd=0;p.raise=0;p.ammo.b=99;p.mana=100;
    ${w===0?"swordHit(false);":"attack();"}${w===5?"for(let k=0;k<60&&pshots.length;k++){p.xp=0;update(1/60);}":""}return 1e6-e.hp;})()`);
  const base0=hit(0),base1=hit(1);
  game.run('p.wlv[0]=2;');
  assert.ok(Math.abs(hit(0)-base0*1.4)<1e-6,'sword +2 = +40%');
  assert.ok(Math.abs(hit(1)-base1)<1e-6,'the pistol is untouched');
  game.run('p.wlv[1]=1;');assert.ok(Math.abs(hit(1)-base1*1.2)<1e-6,'pistol +1 = +20%');
});

test('anvils appear on some floors and always in sanctuaries; levels survive save and old saves load',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{let plain=0,n=0,sanct=0,sanctAnvil=0;for(let f=2;f<=99;f++){floorN=f;p=newPlayer();genLevel();if(bossFloor)continue;
    const a=items.some(i=>i.type==='anvil');if(stageId==='sanctuary'){sanct++;if(a)sanctAnvil++;}else{n++;if(a)plain++;}}return JSON.stringify({plain,n,sanct,sanctAnvil});})()`));
  assert.ok(r.plain>r.n*.15&&r.plain<r.n*.6,JSON.stringify(r));
  assert.equal(r.sanctAnvil,r.sanct);
  const g2=room();g2.run('p.wlv[3]=2;p.has[3]=true;');assert.equal(g2.run('saveRun()'),true);
  const next=loadGame({sharedStorage:g2.storage});next.run('resumeRun()');
  assert.equal(next.run('p.wlv[3]'),2);
  assert.equal(next.run(`(()=>{const d=JSON.parse(JSON.stringify(captureRun()));delete d.player.wlv;return validateRun(d).player.wlv.join(',');})()`),'0,0,0,0,0,0,0,0');
});
