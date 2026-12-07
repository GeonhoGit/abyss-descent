'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

test('monsters have 25% more health and hit 15% harder; barrels are unchanged',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{startGame();floorN=1;enemies=[];
    const s=spawnEnemy('skel',20,20),b=spawnEnemy('kslime',22,20),x=spawnEnemy('barrel',24,20);
    floorN=11;const s11=spawnEnemy('skel',20,22);
    return JSON.stringify({hp:s.maxhp,dm:s.dm,boss:b.maxhp,bdm:b.dm,barrel:x.maxhp,bar:x.dm,hp11:s11.maxhp,dm11:s11.dm});})()`));
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
  close(r.hp,62*1.25);close(r.dm,1.15);
  close(r.boss,650*1.25);close(r.bdm,1.15);
  close(r.barrel,game.run("ET.barrel.hp"));close(r.bar,1);
  close(r.hp11,62*1.25*(1+.13*10));close(r.dm11,1.15*(1+.08*10));
});

test('a skeleton hit now lands 15% harder on an unarmored player',()=>{
  const game=loadGame();
  const lost=game.run(`(()=>{startGame();state='play';p.inv=0;p.dashT=0;p.m.armor=0;const e=spawnEnemy('skel',p.x+1,p.y);const hp=p.hp;hurtPlayer(ET.skel.dmg*e.dm,'test');return hp-p.hp;})()`);
  assert.ok(Math.abs(lost-12*1.15)<1e-9);
});
