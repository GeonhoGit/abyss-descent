'use strict';

// 도끼·창, 함정·제단·샘·미믹, 보스 추가 패턴, 업적과 이전 저장 변환을 검사한다.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const RUN='abyss_run_v1',META='abyss_save_v2';

function arena(options){
  const game=loadGame(options);
  game.run(`
    p=newPlayer();p.x=10.5;p.y=10.5;p.a=0;
    state='play';floorN=4;map.fill(0);
    for(let i=0;i<MS;i++){map[i]=map[(MS-1)*MS+i]=map[i*MS]=map[i*MS+MS-1]=1;}
    enemies=[];shots=[];pshots=[];items=[];hazards=[];fxs=[];parts=[];dnums=[];msgs=[];
    portal={x:30.5,y:30.5,cx:30,cy:30,open:false};boss=null;bossFloor=false;needK=99;draw=()=>{};
  `);
  return game;
}

test('the battle axe sweeps a wide arc and the spear reaches farther in a narrow line',()=>{
  const game=arena();
  game.run(`
    p.has[6]=p.has[7]=true;
    const side=spawnEnemy('ogre',11.6,11.5);const far=spawnEnemy('ogre',13.2,10.5);side.hp=side.maxhp=far.hp=far.maxhp=1000;
    setW(6);p.cd=0;attack();
  `);
  assert.equal(game.run('enemies[0].hp<1000'),true,'the axe hits an enemy at a wide angle');
  assert.equal(game.run('enemies[1].hp'),1000,'the axe cannot reach three tiles');
  game.run('setW(7);p.cd=0;attack();');
  assert.equal(game.run('enemies[1].hp<1000'),true,'the spear reaches three tiles straight ahead');
  assert.deepEqual(JSON.parse(game.run('JSON.stringify(p.metrics.weaponUses)')),[0,0,0,0,0,0,1,1]);
  assert.equal(game.run('p.shotsFired'),0,'melee weapons do not break the blade-only achievement');
});

test('melee upgrades and life steal apply to every melee weapon',()=>{
  const game=arena();
  game.run(`
    p.has[6]=true;setW(6);p.m.leech=6;p.hp=50;p.m.crit=0;
    const e=spawnEnemy('slime',11.5,10.5);e.hp=e.maxhp=10;p.cd=0;attack();
  `);
  assert.equal(game.run('enemies[0].dead'),true);
  assert.equal(game.run('p.hp'),56);
  assert.match(game.run("upgradeEffect('sword',1)"),/근접 무기/);
});

test('spike traps hurt once per raise, can be dashed through, and name the cause of death',()=>{
  const game=arena();
  game.run(`items.push({x:10.5,y:10.5,type:'spike',ph:0,hitC:-1,up:0});p.time=.1;p.inv=0;update(.016);`);
  const hp=game.run('p.hp');
  assert.ok(hp<100,'a raised spike hurts');
  game.run('p.inv=0;update(.016);');
  assert.equal(game.run('p.hp'),hp,'one raise hurts only once');
  game.run('p.time=2.65;p.inv=0;p.dashT=.1;update(.016);');
  assert.equal(game.run('p.hp'),hp,'dashing passes over a raised spike');
  game.run('p.time=5.25;p.dashT=0;p.inv=0;p.hp=1;p.revive=0;update(.016);');
  assert.equal(game.run('state'),'over');
  assert.equal(game.run('p.metrics.deathCause'),'가시 함정');
});

test('the blood altar trades a quarter of health for a choice of three abilities, and the spring heals once',()=>{
  const game=arena();
  game.run(`items.push({x:11,y:10.5,type:'altar'});eReq=true;update(.016);`);
  assert.equal(game.run('p.hp'),75);
  assert.equal(game.run('items[0].type'),'altarUsed');
  assert.equal(game.run('state'),'upgrade','the altar opens the ability choice');
  assert.equal(game.run('curChoices.length'),3);
  assert.equal(game.run("curChoices.some(u=>u.id==='heal'||u.id==='hp')"),false,'health cards would undo the offering');
  assert.equal(game.run('Object.values(p.ups).reduce((a,b)=>a+b,0)'),0,'nothing is granted before choosing');
  assert.match(game.element('upgTitle').textContent,/제물/);
  game.run('chooseUpg(1);p.m.regen=0;');
  assert.equal(game.run('Object.values(p.ups).reduce((a,b)=>a+b,0)'),1);
  assert.equal(game.run("state+':'+upgSource"),'play:');
  game.run(`items=[{x:11,y:10.5,type:'altar'}];p.hp=20;eReq=true;update(.016);`);
  assert.equal(game.run('items[0].type'),'altar','too little health keeps the altar unused');
  game.run(`items=[{x:11,y:10.5,type:'fountain'}];p.hp=20;eReq=true;update(.016);`);
  assert.equal(game.run('p.hp'),70);
  assert.equal(game.run('items[0].type'),'fountainDry');
  game.run('eReq=true;update(.016);');
  assert.equal(game.run('p.hp'),70,'a dry spring does nothing');
});

test('a mimic chest becomes an awake enemy instead of opening',()=>{
  const game=arena();
  game.run(`items.push({x:11.5,y:10.5,type:'chest',mimic:true});update(.016);`);
  assert.equal(game.run('items.some(i=>i.type==="chest")'),false);
  assert.equal(game.run('enemies.length===1&&enemies[0].type==="mimic"&&enemies[0].awake'),true);
  assert.equal(game.run('p.has.filter(Boolean).length'),1,'no weapon is handed out by the fake chest');
});

test('boss patterns: slime king ring after a charge, lich spiral warning, abyss lord ground fire',()=>{
  const game=arena();
  game.run(`floorN=5;const k=spawnEnemy('kslime',14.5,10.5);boss=k;k.awake=true;k.chT=.01;update(.02);`);
  assert.equal(game.run('enemies[0].wk'),'ring');
  assert.ok(game.run('ATTACK_SIGILS.ring!==undefined'));
  game.run('update(RING_WIND+.02);');
  assert.equal(game.run('shots.length'),10,'the slime king releases one ring of ten');

  game.run(`enemies=[];shots=[];floorN=10;const l=spawnEnemy('lich',18.5,10.5);boss=l;l.awake=true;l.hp=l.maxhp*.4;l.cd5=0;l.cd2=99;l.cd3=99;l.cd4=99;update(.02);`);
  assert.equal(game.run('enemies[0].wk'),'spiral');
  assert.ok(game.run('ATTACK_SIGILS.spiral.length>0'),'the spiral has its own warning sigil');
  assert.equal(game.run('shots.length'),0,'nothing fires during the warning');
  game.run('update(RING_WIND+.02);update(.5);');
  assert.ok(game.run('shots.length')>=8,'the spiral keeps firing after the warning');

  game.run(`enemies=[];shots=[];floorN=15;const g=spawnEnemy('lord',20.5,10.5);boss=g;g.awake=true;g.cd6=0;g.cd2=g.cd3=g.cd4=g.cd5=99;p.inv=0;update(.02);`);
  assert.equal(game.run('hazards.length'),2);
  assert.equal(game.run('p.hp'),100,'marks do not hurt before they erupt');
  game.run('enemies[0].cd6=99;p.inv=0;update(1.2);');
  assert.ok(game.run('p.hp')<100,'standing on the mark hurts');
  game.run('hazards=[{x:p.x,y:p.y,t:1,rad:1.5,dmg:20}];killEnemy(enemies[0],"sword");');
  assert.equal(game.run('hazards.length'),0,'killing the boss clears pending fire');
});

test('an altar choice in progress survives save and resume and keeps its title',()=>{
  const game=loadGame();
  game.run(`startGame();floorN=6;genLevel();items.push({x:p.x+.4,y:p.y,type:'altar'});eReq=true;update(.016);`);
  assert.equal(game.run("state+':'+upgSource"),'upgrade:altar');
  const ids=game.run('curChoices.map(u=>u.id).join()');
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run("state+':'+upgSource"),'upgrade:altar');
  assert.equal(next.run('curChoices.map(u=>u.id).join()'),ids);
  assert.match(next.element('upgEyebrow').textContent,/피의 제단/);
  next.run('chooseUpg(0);');
  next.run('p.xp=needXp();update(.016);');
  assert.equal(next.run('state'),'upgrade');
  assert.match(next.element('upgEyebrow').textContent,/LEVEL UP/,'a later level-up shows the normal title again');
});

test('new floor objects and pending ground fire survive save and resume',()=>{
  const game=loadGame();
  game.run(`startGame();floorN=6;genLevel();p.has[6]=true;
    items.push({x:p.x+1,y:p.y,type:'altarUsed'},{x:p.x,y:p.y+1,type:'spike',ph:1.2,hitC:3,up:2},{x:p.x-1,y:p.y,type:'chest',mimic:true});
    hazards.push({x:p.x,y:p.y,t:.8,rad:1.5,dmg:20});`);
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run('items.some(i=>i.type==="altarUsed")&&items.some(i=>i.type==="spike"&&i.hitC===3)&&items.some(i=>i.mimic===true)'),true);
  assert.equal(next.run('hazards.length'),1);
  assert.equal(next.run('p.has[6]'),true);
});

test('checkpoints and records from the six-weapon version stay usable',()=>{
  const game=loadGame();
  game.run(`startGame();floorN=3;genLevel();p.metrics.weaponUses[0]=4;`);
  game.run('saveRun()');
  const data=JSON.parse(game.storage.get(RUN));
  data.player.has=data.player.has.slice(0,6);data.player.metrics.weaponUses=data.player.metrics.weaponUses.slice(0,6);delete data.player.shotsFired;delete data.hazards;
  for(const it of data.items)delete it.mimic;data.items=data.items.filter(i=>['coin','hp','ammoB','ammoS','chest','chestOpen','merchant'].includes(i.type));
  const legacyRecord={partial:false,firstBossSeconds:null,ammoShortages:0,weaponUses:[3,1,0,0,0,0],deathCause:'가시 함정',
    id:'old-1',outcome:'death',won:false,floor:4,seconds:120,equipped:1,upgrades:{}};
  const storage=new Map([[RUN,JSON.stringify(data)],[META,JSON.stringify({souls:7,runHistory:[legacyRecord]})]]);
  const next=loadGame({sharedStorage:storage});
  assert.equal(next.run('save.runHistory.length'),1,'an old record is kept');
  assert.deepEqual(JSON.parse(next.run('JSON.stringify(save.runHistory[0].weaponUses)')),[3,1,0,0,0,0,0,0]);
  assert.equal(next.run('resumeRun()'),true,'an old checkpoint resumes');
  assert.equal(next.run('p.has.length'),8);
  assert.equal(next.run('p.metrics.weaponUses[0]'),4);
  assert.equal(next.run('p.shotsFired'),0);
});

test('achievements reward souls once and persist across reloads',()=>{
  const game=loadGame();
  game.run(`startGame();p.kills=1;checkAch();`);
  assert.equal(game.run('save.ach.first'),1);
  const souls=game.run('save.souls');
  game.run('checkAch();');
  assert.equal(game.run('save.souls'),souls,'an achievement pays only once');
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('save.ach.first'),1);
  next.run("panel='ach';renderAch();");
  assert.match(next.element('achSum').textContent,/^1 \/ \d+ 달성/);
});

test('melee and shield fights never count toward shots fired; guns and the staff do',()=>{
  const game=arena();
  game.run(`p.has[1]=p.has[5]=true;p.ammo.b=10;setW(1);p.cd=0;attack();setW(5);p.cd=0;attack();setW(0);p.cd=0;attack();`);
  assert.equal(game.run('p.shotsFired'),2);
});
