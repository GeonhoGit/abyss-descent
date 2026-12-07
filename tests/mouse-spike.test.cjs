'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function playing(){
  const game=loadGame();
  game.run("startGame();state='play';locked=true;infoView=null;draw=()=>{};p.a=0;save.sens=1;");
  return game;
}
const move=(game,x,y=0)=>game.dispatch('document','mousemove',{movementX:x,movementY:y});

test('a sudden one-off jump in mouse movement is ignored instead of spinning the view',()=>{
  const game=playing();
  move(game,4);move(game,5);
  const before=game.run('p.a');
  move(game,900);
  assert.equal(game.run('p.a'),before,'the 900px spike is dropped');
  move(game,-700,300);
  assert.equal(game.run('p.a'),before);
  move(game,6);
  assert.ok(Math.abs(game.run('p.a')-before-6*.0022)<1e-9,'normal motion right after the spike still turns');
});

test('a genuine fast flick that builds up speed still turns the full amount',()=>{
  const game=playing();
  let total=0;for(const x of [20,60,140,260,380,300,160,60]){move(game,x);total+=x;}
  assert.ok(Math.abs(game.run('p.a')-total*.0022)<1e-9);
});

test('the weapon wheel ignores the same spikes, and pointer lock asks for raw mouse input',()=>{
  const game=playing();
  game.run('p.has[1]=true;');
  game.dispatch('document','keydown',{code:'Tab'});
  move(game,0,-90);
  assert.equal(game.run('wheelAim'),0);
  move(game,800,0);
  assert.equal(game.run('wheelAim'),0,'a spike does not flick the wheel to another slice');
  const src=game.run('lock.toString()');
  assert.match(src,/unadjustedMovement:true/);
});
