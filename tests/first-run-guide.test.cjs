'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

// 넓은 빈 방, 적 없음. 안내가 켜진 새 원정의 1층.
function fresh(options){
  const game=loadGame(options);
  game.run(`startGame();state='play';locked=true;infoView=null;
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);
    enemies=[];shots=[];pshots=[];hazards=[];boss=null;items=[];portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    p.x=20.5;p.y=20.5;p.a=0;p.inv=99;tut&&(tut.lx=p.x,tut.ly=p.y,tut.la=p.a);`);
  return game;
}
const tick=(game,n=1)=>game.run(`for(let k=0;k<${n};k++)update(1/60);`);
const step=game=>game.run('tut?tut.i:-1');
const settle=game=>tick(game,70);
const walk=(game,turn)=>game.run(`for(let k=0;k<40;k++){p.x+=.1;${turn?'p.a+=.05;':''}update(1/60);}`);

test('a new player gets the five-step guide on floor 1 and it advances as each action is done',()=>{
  const game=fresh();
  assert.equal(step(game),0);
  walk(game,false);settle(game);assert.equal(step(game),0,'moving alone is not enough — look around too');
  walk(game,true);settle(game);assert.equal(step(game),1);
  game.run('p.dashT=.1;');tick(game);game.run('p.dashT=0');settle(game);assert.equal(step(game),2);
  game.run('p.cd=0;attack();');tick(game);settle(game);assert.equal(step(game),3);
  game.dispatch('document','keydown',{code:'Tab'});game.dispatch('document','keyup',{code:'Tab'});
  game.run('infoView=null;');tick(game);settle(game);assert.equal(step(game),4);
  game.run("p.a=0;items=[{x:p.x+.7,y:p.y,type:'anvil'}];");
  game.dispatch('document','keydown',{code:'KeyE'});tick(game);game.dispatch('document','keyup',{code:'KeyE'});
  settle(game);assert.equal(step(game),5,'all steps done');
  assert.equal(game.run('save.tut'),true,'still on until the closing card fades');
  tick(game,60*6);assert.equal(game.run('tut'),null);assert.equal(game.run('save.tut'),false);
});

test('actions done early pass their step as soon as it comes up, and pressing E with nothing to use does not count',()=>{
  const game=fresh();
  game.run('p.cd=0;attack();');
  game.dispatch('document','keydown',{code:'KeyE'});tick(game);game.dispatch('document','keyup',{code:'KeyE'});
  walk(game,true);settle(game);
  game.run('p.dashT=.1;');tick(game);game.run('p.dashT=0');settle(game);settle(game);
  assert.equal(step(game),3,'attack was already done, so the guide skips to the weapon wheel');
  game.run("tut.done.wheel=true;");settle(game);assert.equal(step(game),4,'interact still waits for a real use');
});

test('leaving floor 1 ends the guide, and players with earlier runs or the guide turned off never see it',()=>{
  const game=fresh();game.run('nextFloor();');
  assert.equal(game.run('tut'),null);assert.equal(game.run('save.tut'),false);
  const veteran=loadGame({savedData:{runs:4,souls:10}});veteran.run('startGame()');
  assert.equal(veteran.run('tut'),null);assert.equal(veteran.run('save.tut'),false);
  const off=loadGame({savedData:{tut:false}});off.run('startGame()');assert.equal(off.run('tut'),null);
});

test('the settings button turns the guide back on for the next run',()=>{
  const game=loadGame({savedData:{runs:4,tut:false}});
  assert.match(game.element('tutBtn').textContent,/꺼짐/);
  game.dispatch('tutBtn','click',{});
  assert.equal(game.run('save.tut'),true);assert.match(game.element('tutBtn').textContent,/켜짐/);
  game.run('startGame()');assert.equal(game.run('tut&&tut.i'),0);
});

test('the guide uses the current key bindings',()=>{
  const game=fresh();
  game.run("save.bindings.weapons=['KeyG'];save.bindings.interact=['KeyR'];");
  assert.match(game.run('TUT[3].t()'),/\[G\]/);assert.match(game.run('TUT[4].t()'),/\[R\]/);
});
