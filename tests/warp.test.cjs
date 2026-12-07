'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function room(){
  const game=loadGame();
  game.run(`startGame();state='play';locked=true;infoView=null;draw=()=>{};
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);
    enemies=[];shots=[];pshots=[];boss=null;portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    items=[{x:8.5,y:8.5,type:'warp',id:0,on:false},{x:30.5,y:30.5,type:'warp',id:1,on:false},{x:30.5,y:8.5,type:'warp',id:2,on:false}];
    p.x=8.5;p.y=9.6;p.inv=0;`);
  return game;
}
const press=game=>{game.dispatch('document','keydown',{code:'KeyE'});game.run('update(1/60)');game.dispatch('document','keyup',{code:'KeyE'});};
const at=(game,i)=>game.run(`(()=>{const w=items.find(it=>it.type==='warp'&&it.id===${i});return Math.hypot(p.x-w.x,p.y-w.y)<1.2;})()`);

test('warp stones are placed in the start room, the portal room and far-apart rooms, never on boss floors',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{const out=[];for(let k=0;k<50;k++){floorN=1+k*2;p=newPlayer();genLevel();
    const w=items.filter(it=>it.type==='warp');out.push({boss:bossFloor,n:w.length,ids:w.map(x=>x.id),
      start:w.some(x=>x.id===0&&Math.hypot(x.x-p.x,x.y-p.y)<12),portal:w.some(x=>x.id===1&&exitRoom&&x.x>=exitRoom.x&&x.x<exitRoom.x+exitRoom.w&&x.y>=exitRoom.y&&x.y<exitRoom.y+exitRoom.h),
      spread:w.every((a,i)=>w.every((b,j)=>i===j||Math.hypot(a.x-b.x,a.y-b.y)>4)),offPortal:w.every(x=>Math.hypot(x.x-portal.x,x.y-portal.y)>1.6)});}
    return JSON.stringify(out);})()`));
  for(const f of r){
    if(f.boss){assert.equal(f.n,0);continue;}
    assert.ok(f.n>=2&&f.n<=4,'two to four stones');
    assert.deepEqual(f.ids,[...Array(f.n).keys()],JSON.stringify(f));
    assert.ok(f.start&&f.portal&&f.spread&&f.offPortal);
  }
});

test('walking up to a stone attunes it, and E warps between attuned stones in order',()=>{
  const game=room();
  game.run('update(1/60)');
  assert.equal(game.run('items[0].on'),true,'the nearby stone wakes up');
  assert.match(game.run('prompt'),/다른 워프석을 찾아/);
  press(game);assert.equal(at(game,0),true,'nothing to warp to yet');
  game.run('items[1].on=true;items[2].on=true;p.warpCd=0;update(1/60);');
  assert.match(game.run('prompt'),/\[E\] 워프석 — 포탈 앞\(으\)로 이동/);
  press(game);
  assert.equal(at(game,1),true,'warped to the portal stone');
  assert.equal(game.run('blocked(p.x,p.y,p.r)'),false,'arrives on open floor beside the stone');
  press(game);assert.equal(at(game,1),true,'a short cooldown stops instant ping-pong');
  game.run('for(let i=0;i<70;i++)update(1/60);');
  press(game);assert.equal(at(game,2),true,'next stone in order');
  game.run('for(let i=0;i<70;i++)update(1/60);');
  press(game);assert.equal(at(game,0),true,'wraps around to the start');
});

test('attuned stones and the warp cooldown survive save and resume, and older saves still load',()=>{
  const game=room();
  game.run('update(1/60);items[2].on=true;saveRun();');
  const next=loadGame({sharedStorage:game.storage});next.run('resumeRun();');
  assert.equal(next.run('JSON.stringify(items.filter(it=>it.type==="warp").map(it=>it.on))'),'[true,false,true]');
  const legacy=next.run(`(()=>{const d=captureRun();delete d.player.warpCd;return validateRun(JSON.parse(JSON.stringify(d))).player.warpCd===0;})()`);
  assert.equal(legacy,true);
});
