'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

// 넓은 빈 방 한가운데에서 동쪽(+x)을 보고 선 상태를 만든다.
function range(){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;
    enemies=[];shots=[];pshots=[];items=[];fxs=[];boss=null;
    p.x=10.5;p.y=20.5;p.a=0;p.pitch=0;p.has[1]=p.has[5]=true;p.ammo.b=99;p.mana=100;p.m.crit=0;Math.random=()=>.5;`);
  return game;
}
const spawn=(game,type,dist)=>game.run(`(()=>{const e=spawnEnemy('${type}',p.x+${dist},p.y);e.hp=e.maxhp=9999;e.awake=true;return enemies.indexOf(e);})()`);
const shoot=game=>game.run('p.w=1;p.cd=0;attack();');

test('a level shot still hits every monster type at body height',()=>{
  const game=range();
  const types=JSON.parse(game.run('JSON.stringify(Object.keys(ET))'));
  for(const type of types){
    game.run('enemies=[];');const i=spawn(game,type,4);
    shoot(game);
    assert.ok(game.run(`enemies[${i}].hp<enemies[${i}].maxhp`),type+' must be hit by a level shot');
  }
});

test('the shot follows the crosshair up and down instead of flying flat',()=>{
  const game=range();
  const i=spawn(game,'skel',6);
  game.run('p.pitch=80;');shoot(game);
  assert.equal(game.run(`enemies[${i}].hp`),9999,'aiming far above a distant skeleton misses it');
  game.run('p.pitch=-80;');shoot(game);
  assert.equal(game.run(`enemies[${i}].hp`),9999,'aiming into the floor stops short of it');
  const spark=JSON.parse(game.run('JSON.stringify(fxs[fxs.length-1])'));
  assert.ok(spark.x<p_x(game)+3,'the round strikes the floor between the player and the target');
  game.run('p.pitch=10;');shoot(game);
  assert.ok(game.run(`enemies[${i}].hp<9999`),'a small tilt that still crosses the body hits');
  game.run('enemies=[];');const bat=spawn(game,'eye',3);
  game.run('p.pitch=12;');shoot(game);
  assert.ok(game.run(`enemies[${bat}].hp<9999`),'looking slightly up hits a floating eye');
});
function p_x(game){return game.run('p.x');}

test('impact sparks appear at the height the crosshair was pointing',()=>{
  const game=range();
  game.run('p.pitch=0;fxs=[];');shoot(game);
  const level=game.run('fxs[0].lift');
  game.run('p.pitch=40;fxs=[];');shoot(game);
  const high=JSON.parse(game.run('JSON.stringify(fxs[0])'));
  assert.ok(high.lift>level+.3,'looking up raises the impact point');
  assert.ok(high.x<34,'a steep upward shot hits the ceiling before the far wall');
});

test('staff fireballs climb or dip with the aim and burst on the ceiling',()=>{
  const game=range();
  game.run("p.w=5;p.cd=0;p.pitch=60;attack();");
  const ball=JSON.parse(game.run('JSON.stringify(pshots[0])'));
  assert.ok(ball.vz>0&&Math.abs(ball.z-.5)<.2);
  game.run('for(let i=0;i<40&&pshots.length;i++)update(1/60);');
  assert.equal(game.run('pshots.length'),0,'the fireball bursts on the ceiling within a few metres');
  game.run("p.pitch=0;p.cd=0;p.mana=100;attack();");
  assert.equal(game.run('pshots[0].vz'),0,'a level fireball keeps its height');
});
