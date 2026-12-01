'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

test('ground enemies plant a foot when blocked, and airborne bats keep flapping during an attack',()=>{
  const game=loadGame();
  game.run(`
    state='play';p=newPlayer();p.x=15.5;p.y=10.5;p.a=Math.PI;enemies=[];
    map.fill(1);for(let y=8;y<14;y++)for(let x=8;x<18;x++)map[y*MS+x]=0;
    var walker=spawnEnemy('skel',10.69,10.5);
    walker.awake=walker.los=true;walker.losT=10;walker.anim=.22;
    map[10*MS+11]=1;
    for(let i=0;i<30;i++)updEnemy(walker,1/60);
  `);
  assert.equal(game.run('walker.x'),10.69);
  assert.equal(game.run('walker.anim'),.22,'pushing against a wall does not advance a step');
  assert.equal(game.run('walker.mv'),false);
  game.run('render3D()');
  assert.equal(game.run('sprList.some(s=>s.tex===SPF.skel[1])'),true,'a stop keeps the planted pose');
  game.run('map[10*MS+11]=0;walker.slow=5;updEnemy(walker,.1)');
  const distance=game.run('walker.x-10.69');
  assert.ok(distance>0);
  assert.ok(Math.abs(game.run('walker.anim-.22')-distance/game.run('ET.skel.spd'))<1e-7);

  game.run(`
    var flyer=spawnEnemy('bat',14.8,10.5);flyer.awake=flyer.los=true;
    flyer.anim=0;flyer.wk='melee';flyer.wind=.35;updEnemy(flyer,.13);render3D();
  `);
  assert.equal(game.run('flyer.x'),14.8);
  assert.equal(game.run('sprList.some(s=>s.tex===SPF.bat[1])'),true);
});
