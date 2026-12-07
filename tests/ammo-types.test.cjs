'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function armed(){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;draw=()=>{};enemies=[];items=[];
    p.has=[true,true,true,true,true,true,false,false];p.ammo={b:50,s:20,m:100,c:10};`);
  return game;
}
const fire=(game,w)=>game.run(`(()=>{p.w=${w};p.cd=0;p.raise=0;const before={...p.ammo};attack();return JSON.stringify(Object.fromEntries(Object.keys(before).map(k=>[k,before[k]-p.ammo[k]])));})()`);

test('pistol, shotgun, SMG and crossbow each spend only their own ammo',()=>{
  const game=armed();
  assert.deepEqual(JSON.parse(fire(game,1)),{b:1,s:0,m:0,c:0});
  assert.deepEqual(JSON.parse(fire(game,2)),{b:0,s:1,m:0,c:0});
  assert.deepEqual(JSON.parse(fire(game,3)),{b:0,s:0,m:1,c:0});
  assert.deepEqual(JSON.parse(fire(game,4)),{b:0,s:0,m:0,c:1},'one bolt per crossbow shot');
  game.run('p.ammo.c=0;');
  assert.deepEqual(JSON.parse(fire(game,4)),{b:0,s:0,m:0,c:0},'an empty quiver cannot borrow pistol rounds');
});

test('each ammo pickup fills its own type with its own amount and cap',()=>{
  const game=armed();
  for(const [item,k,n] of [['ammoB','b',12],['ammoS','s',5],['ammoM','m',30],['ammoC','c',3]]){
    const before=game.run(`p.ammo.${k}`);
    game.run(`items=[{type:'${item}',x:p.x,y:p.y}];update(1/60);`);
    assert.equal(game.run(`p.ammo.${k}`),before+n,item);
  }
  game.run(`p.ammo.c=AMAX.c;items=[{type:'ammoC',x:p.x,y:p.y}];update(1/60);`);
  assert.equal(game.run('items.length'),1,'a full quiver leaves the bolts on the floor');
  assert.match(game.run('weaponResource(4)'),/^석궁 볼트 30 \/ 30/);
});

test('drops and new weapons only give ammo for guns you actually carry',()=>{
  const game=loadGame();
  const kinds=JSON.parse(game.run(`(()=>{startGame();state='play';p.has=[true,false,false,true,false,false,false,false];p.w=3;const seen=new Set();
    for(let i=0;i<400;i++){items=[];const e=spawnEnemy('skel',20.5,20.5,true);killEnemy(e,'gun');for(const it of items)if(AMMO_ITEM[it.type])seen.add(it.type);}
    return JSON.stringify([...seen]);})()`));
  assert.deepEqual(kinds,['ammoM'],'only SMG magazines drop when the SMG is the only gun');
  game.run('p.ammo.c=0;giveWeapon(4);');
  assert.equal(game.run('p.ammo.c'),10);
  game.run("p.gold=99;p.ammo={b:0,s:0,m:0,c:0};restoreStock({kind:'ammo',art:'ammo',cost:25,sold:false}).f();");
  assert.equal(game.run('JSON.stringify(p.ammo)'),JSON.stringify({b:0,s:0,m:80,c:8}),'the supply pack refills the carried guns only');
});

test('a save from the shared-bullet days splits its bullets between the guns',()=>{
  const game=armed();
  const v=JSON.parse(game.run(`(()=>{const d=JSON.parse(JSON.stringify(captureRun()));d.player.ammo={b:90,s:12};return JSON.stringify(validateRun(d).player.ammo);})()`));
  assert.deepEqual(v,{b:90,s:12,m:90,c:30});
});
