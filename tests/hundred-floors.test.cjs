'use strict';

// 100층 구조: 지역 테마, 컨셉 스테이지, 투기장 파도, 어둠의 미궁, 100층 승리를 검사한다.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

const at=(game,floor)=>game.run(`startGame();floorN=${floor};genLevel();`);

test('ten regions of ten floors each, with concept stages on floors ending in 3 and 8',()=>{
  const game=loadGame();
  const themes=[];
  for(let r=0;r<10;r++){at(game,r*10+1);themes.push(game.run('THEMES[themeI].name'));}
  assert.equal(new Set(themes).size,10,'each region has its own look');
  assert.equal(themes[0],'잿빛 지하묘지');
  assert.equal(themes[9],'군주의 성소','the last region is the lord’s sanctum');
  const stages=[];
  for(let f=1;f<=100;f++)if(game.run(`stageOf(${f})`))stages.push(f);
  assert.equal(stages.length,20);
  assert.ok(stages.every(f=>f%10===3||f%10===8),'concept stages sit on floors ending in 3 and 8');
  assert.equal(game.run('Object.keys(STAGES).every(k=>REGIONS.some(r=>r.st.includes(k)))'),true,'every concept appears somewhere');
  for(let f=5;f<=100;f+=5)assert.equal(game.run(`stageOf(${f})`),'','boss floors stay boss floors');
});

test('bosses: shadows of the lord along the way, the abyss lord himself only on floor 100',()=>{
  const game=loadGame();
  const bossAt=f=>{at(game,f);return game.run('boss.type');};
  assert.equal(bossAt(5),'kslime');assert.equal(bossAt(10),'lich');
  assert.equal(bossAt(15),'warden');assert.equal(bossAt(20),'shade');assert.equal(bossAt(95),'shade');
  assert.equal(bossAt(100),'lord');
  assert.equal(game.run('ET[boss.type].name'),'심연의 군주');
});

test('the arena opens its portal only after three waves are cleared, and the wave survives a reload',()=>{
  const game=loadGame();
  at(game,18);
  assert.equal(game.run('stageId'),'arena');
  assert.equal(game.run('stageWave'),1);
  const clear=()=>game.run(`for(const e of enemies)if(!e.prop&&!e.dead){e.hp=0;killEnemy(e,'sword');}p.xp=0;enemies=enemies.filter(e=>!e.dead);p.inv=99;update(.016);`);
  clear();
  assert.equal(game.run('stageWave'),2);assert.equal(game.run('portal.open'),false);
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run('stageId+":"+stageWave'),'arena:2');
  const clearNext=()=>next.run(`for(const e of enemies)if(!e.prop&&!e.dead){e.hp=0;killEnemy(e,'sword');}p.xp=0;enemies=enemies.filter(e=>!e.dead);p.inv=99;update(.016);`);
  clearNext();
  assert.equal(next.run('stageWave'),3);
  assert.equal(next.run('enemies.filter(e=>!e.prop).every(e=>e.elite)'),true,'the last wave is elites');
  clearNext();
  assert.equal(next.run('portal.open'),true);
});

test('concept floors: horde, elite hunt, vault, trap gauntlet, sanctuary and powder store',()=>{
  const game=loadGame();
  at(game,3);
  assert.equal(game.run('stageId'),'horde');
  assert.equal(game.run("enemies.filter(e=>!e.prop).every(e=>['slime','bat','skel'].includes(e.type)&&!e.elite)"),true);
  at(game,38);
  assert.equal(game.run('stageId'),'sanctuary');
  assert.equal(game.run('enemies.length'),0);assert.equal(game.run('portal.open'),true);
  assert.equal(game.run("['merchant','fountain','altar'].every(t=>items.some(i=>i.type===t))"),true);
  at(game,33);
  assert.equal(game.run('stageId'),'elite');
  assert.equal(game.run('enemies.filter(e=>!e.prop).every(e=>e.elite)'),true);
  at(game,8);
  assert.equal(game.run('stageId'),'vault');
  assert.ok(game.run("items.filter(i=>i.type==='chest').length")>=6);
  assert.equal(game.run("items.some(i=>i.type==='merchant')"),true);
  at(game,13);
  assert.equal(game.run('stageId'),'gauntlet');
  assert.ok(game.run("items.filter(i=>i.type==='spike').length")>=20);
  at(game,53);
  assert.equal(game.run('stageId'),'powder');
  assert.ok(game.run("enemies.filter(e=>e.type==='barrel').length")>=10);
});

test('the dark maze has no torches and a lantern lights the player’s surroundings',()=>{
  const game=loadGame();
  at(game,23);
  assert.equal(game.run('stageId'),'dark');
  let torches=0;for(let i=0;i<46*46;i++)if(game.run(`map[${i}]`)===3)torches++;
  assert.equal(torches,0);
  assert.equal(game.run('light[Math.floor(p.y)*MS+Math.floor(p.x)]'),38);
});

test('the portal on floor 100 wins the run; floor 15 no longer does',()=>{
  const game=loadGame();
  at(game,15);game.run('boss.dead=true;boss.hp=0;portal.open=true;enterPortal();');
  assert.equal(game.run('state'),'play');assert.equal(game.run('floorN'),16);
  at(game,100);game.run('boss.dead=true;boss.hp=0;portal.open=true;enterPortal();');
  assert.equal(game.run('state'),'win');assert.equal(game.run('p.won'),true);
});
