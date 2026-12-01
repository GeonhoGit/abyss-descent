'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function playing(){
  const game=loadGame();
  game.run("p=newPlayer();state='play';enemies=[];items=[];msgs=[];boss=null;prompt='';draw=()=>{};lock();");
  return game;
}

function pause(game){
  game.dispatch('document','keydown',{code:'Escape'});
  game.advanceTime(600);
  game.run('frame(2000);');
  assert.equal(game.run('locked'),false);
  assert.equal(game.element('pause').classList.contains('hidden'),false);
  return game.element('pauseAbilityList').innerHTML;
}

test('Escape pause shows an empty ability record and all 19 acquired abilities without stale entries',()=>{
  const game=playing();
  assert.match(pause(game),/아직|없습니다|없음/,'an empty run needs a clear empty state');
  game.run('for(const u of UPG){u.f();p.ups[u.id]=1;}lock();');
  const all=pause(game);
  const names=JSON.parse(game.run('JSON.stringify(UPG.map(u=>u.n))'));
  assert.equal(names.length,19);
  for(const name of names)assert.ok(all.includes(name),name+' must appear in the pause ability record');
  assert.match(game.element('pauseAbilityCount').textContent,/19/);
  game.run('p=newPlayer();lock();');
  const empty=pause(game);
  assert.match(empty,/아직|없습니다|없음/);
  assert.equal(empty.includes('날카로운 칼날'),false,'a new run must not display previous abilities');
});

test('the pause record follows actual selections and merges repeat upgrades by level',()=>{
  const game=playing();
  assert.deepEqual(JSON.parse(game.run('JSON.stringify(getOwnedUpgrades())')),[]);
  game.run(`
    for(const id of ['sword','sword','shock','heal']){
      state='upgrade';curChoices=[UPG.find(u=>u.id===id)];chooseUpg(0);
    }
    p.ups.spd=0;p.ups.unknown=5;
  `);
  const owned=JSON.parse(game.run('JSON.stringify(getOwnedUpgrades())'));
  assert.equal(owned.length,3);
  assert.deepEqual(owned.map(u=>u.id),['sword','shock','heal']);
  assert.deepEqual(owned.map(u=>u.level),[2,1,1]);
  assert.deepEqual(owned.map(u=>u.kind),['upgrade','ability','consumable']);
  assert.match(owned[0].effect,/60/,'two sword upgrades should describe their combined effect');
  assert.match(owned[1].effect,/55/,'level-one shock should describe its current damage');
  assert.ok(owned.every(u=>typeof u.effect==='string'&&u.effect.length>0));
  assert.equal(game.run('p.m.sword'),1.6);
  const html=pause(game);
  for(const u of owned){
    assert.ok(html.includes(u.name));
    assert.ok(html.includes(u.effect));
  }
  assert.equal(html.split('날카로운 칼날').length-1,1,'repeat upgrades share one row');
  assert.match(html,/2/);
  assert.match(html,/1회/,'instant healing is displayed as a consumed reward count');
});

test('native pointer-lock loss opens the same ability record while settings keep keyboard navigation',()=>{
  const game=playing();
  game.run('p.ups.sword=2;');
  game.document.pointerLockElement=null;
  game.dispatch('document','pointerlockchange');
  game.advanceTime(600);
  game.run('frame(2000);');
  assert.equal(game.element('pause').classList.contains('hidden'),false);
  assert.ok(game.element('pauseAbilityList').innerHTML.includes('날카로운 칼날'));
  assert.equal(game.dispatch('document','keydown',{code:'Tab'}).defaultPrevented,false,'pause buttons retain Tab navigation');
  game.run("panel='settings';");
  for(const code of ['Tab','Space','ArrowUp','ArrowDown']){
    assert.equal(game.dispatch('document','keydown',{code}).defaultPrevented,false);
  }
});
