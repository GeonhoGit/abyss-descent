'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

test('a floor potion heals 15 and only when hurt',()=>{
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;draw=()=>{};enemies=[];p.hp=50;items=[{type:'hp',x:p.x,y:p.y}];update(1/60);`);
  assert.equal(game.run('p.hp'),65);
  game.run(`p.hp=p.maxhp;items=[{type:'hp',x:p.x,y:p.y}];update(1/60);`);
  assert.equal(game.run('items.filter(i=>i.type==="hp").length'),1,'a full-health player leaves the potion');
});

test('potions drop rarely: about 4% of kills, 20% of elites, 35% of chests, one per boss',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{startGame();state='play';floorN=7;const N=4000,out={};
    const count=()=>items.filter(i=>i.type==='hp').length;
    for(const elite of [false,true]){items=[];for(let i=0;i<N;i++){const e=spawnEnemy('skel',20.5,20.5,elite);e.dead=false;killEnemy(e,'gun');}out[elite?'elite':'normal']=count()/N;}
    items=[];for(let i=0;i<N;i++){const it={type:'chest',x:20.5,y:20.5};openChest(it);}out.chest=count()/N;
    items=[];state='play';const b=spawnEnemy('kslime',20.5,20.5);killEnemy(b,'gun');out.boss=count();
    return JSON.stringify(out);})()`));
  assert.ok(Math.abs(r.normal-.04)<.015,'normal '+r.normal);
  assert.ok(Math.abs(r.elite-.2)<.03,'elite '+r.elite);
  assert.ok(Math.abs(r.chest-.35)<.04,'chest '+r.chest);
  assert.equal(r.boss,1);
});
