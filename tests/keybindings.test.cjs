'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');
const {setupRug,aimAt,interact}=require('./rug-helper.cjs');

function controls(game){
  game.element('setBtn').click();
  game.element('controlsTab').click();
}
function slot(game,name,index=0){
  const row=game.element('bindingList').children.find(row=>row.children[0].textContent===name);
  assert.ok(row,'missing key setting '+name);
  return row.children[1].children[index];
}
function key(game,code,extra={}){
  return game.dispatch('document','keydown',{code,...extra});
}
function release(game,code){game.dispatch('document','keyup',{code});}
function rebind(game,name,code,index=0){
  slot(game,name,index).click();
  key(game,code);
  release(game,code);
}

test('rebinding through settings persists and routes movement, menus, shop and combat inputs',()=>{
  const original=loadGame();controls(original);
  for(const [name,code] of [
    ['앞으로 이동','KeyI'],['무기 선택창','KeyB'],['전체 지도','KeyN'],['상호작용','KeyG'],
    ['대시','KeyZ'],['충격파','KeyT'],['다음 무기','KeyX']
  ])rebind(original,name,code);
  const game=loadGame({sharedStorage:original.storage});
  game.element('startBtn').click();
  game.run('p.has.fill(true)');
  key(game,'KeyW');assert.equal(game.run("actionDown('forward')"),false);
  key(game,'KeyI');assert.equal(game.run("actionDown('forward')"),true);
  release(game,'KeyI');
  key(game,'ArrowUp');assert.equal(game.run("actionDown('forward')"),true);
  release(game,'ArrowUp');
  key(game,'Tab');key(game,'KeyM');assert.equal(game.run('infoView'),null);
  key(game,'KeyB');assert.equal(game.run('infoView'),'weapons');
  key(game,'KeyN');assert.equal(game.run('infoView'),'map');
  key(game,'KeyN');assert.equal(game.run('infoView'),null);
  key(game,'KeyQ');assert.equal(game.run('p.w'),0);
  key(game,'KeyX');assert.equal(game.run('p.w'),1);
  key(game,'ShiftLeft');key(game,'KeyF');key(game,'KeyE');
  assert.equal(game.run('dashReq||shockReq||eReq'),false);
  key(game,'KeyZ');key(game,'KeyT');key(game,'KeyG');
  assert.equal(game.run('dashReq&&shockReq&&eReq'),true);
  game.run('eReq=false;p.gold=200;');
  setupRug(game,[{kind:'heal',art:'heal',cost:30}]);aimAt(game,0);
  interact(game,'KeyE');assert.equal(game.run('p.gold'),200,'the old interact key no longer buys');
  interact(game,'KeyG');assert.equal(game.run('p.gold'),170,'the rebound interact key buys from the rug');
});

test('collisions, reserved keys, Escape cancellation and restoring defaults keep keyboard navigation usable',()=>{
  const game=loadGame();controls(game);
  const dash=slot(game,'대시',1);
  dash.click();key(game,'KeyM');
  assert.match(game.element('bindingStatus').textContent,/전체 지도/);
  key(game,'Digit1');
  assert.equal(game.run("bindingLabel('dash')"),'Shift / Space');
  key(game,'Escape');
  assert.equal(game.run('panel'),'settings');
  assert.equal(dash.textContent,'Space');
  assert.equal(key(game,'Tab').defaultPrevented,false);
  rebind(game,'대시','KeyV',1);
  assert.equal(game.run("bindingLabel('dash')"),'Shift / V');
  game.element('bindingReset').click();
  assert.equal(game.run("bindingLabel('dash')"),'Shift / Space');
  key(game,'Escape');assert.equal(game.run('panel'),null);
  game.element('startBtn').click();key(game,'ShiftRight');
  assert.equal(game.run('dashReq'),true,'both Shift keys activate the same binding');
});

test('damaged or missing bindings preserve the rest of the permanent save',()=>{
  const game=loadGame({savedData:{souls:123,bindings:{weapons:['KeyM'],dash:[]}}});
  assert.equal(game.run('save.souls'),123);
  assert.equal(game.run("bindingLabel('weapons')"),'Tab');
  assert.equal(game.run("bindingLabel('map')"),'M');
});

test('punctuation keys can be bound, show their symbol, persist, and drive gameplay and the weapon wheel',()=>{
  const original=loadGame();controls(original);
  for(const [name,code] of [['충격파','Semicolon'],['상호작용','Quote'],['무기 선택창','Slash'],['전체 지도','Period'],['다음 무기','BracketLeft'],['왼쪽 이동','Comma']])
    rebind(original,name,code);
  assert.equal(slot(original,'충격파').textContent,';');
  assert.equal(slot(original,'상호작용').textContent,"'");
  assert.equal(original.run("bindingLabel('weapons')"),'/');
  slot(original,'대시',1).click();key(original,'Digit1');
  assert.match(original.element('bindingStatus').textContent,/특수문자/);
  key(original,'Escape');
  const game=loadGame({sharedStorage:original.storage});
  assert.equal(game.run("bindingLabel('map')+bindingLabel('cycle')+bindingLabel('left')"),'.[,');
  game.element('startBtn').click();
  assert.equal(key(game,'Semicolon').defaultPrevented,true,'a bound symbol key does not reach the browser');
  assert.equal(game.run('shockReq'),true);
  assert.equal(key(game,'Quote').defaultPrevented,true);
  assert.equal(game.run('eReq'),true);
  key(game,'Comma');assert.equal(game.run("actionDown('left')"),true);release(game,'Comma');
  key(game,'Slash');assert.equal(game.run('infoView'),'weapons');
  release(game,'Slash');assert.equal(game.run('infoView'),null,'releasing the symbol key closes the wheel');
  const bad=loadGame({savedData:{bindings:{shock:['Digit5']}}});
  assert.equal(bad.run("bindingLabel('shock')"),'F','digits remain unbindable and fall back to defaults');
});
