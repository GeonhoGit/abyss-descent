'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function playing(){
  const game=loadGame();
  game.run("p=newPlayer();state='play';enemies=[];items=[];msgs=[];boss=null;draw=()=>{};lock();");
  return game;
}

const move=(game,x,y)=>game.dispatch('document','mousemove',{movementX:x,movementY:y});
const tabDown=(game,extra={})=>game.dispatch('document','keydown',{code:'Tab',...extra});
const tabUp=game=>game.dispatch('document','keyup',{code:'Tab'});

test('holding Tab opens the weapon wheel, aiming with the mouse picks a slice, releasing equips and resumes',()=>{
  const game=playing();
  game.run('startGame();p.has[1]=p.has[2]=true;p.ammo.b=30;');
  const tab=tabDown(game);
  assert.equal(tab.defaultPrevented,true);
  assert.equal(game.run('infoView'),'weapons');
  assert.equal(game.run('locked'),true,'the wheel keeps pointer lock so mouse motion steers it');
  game.advanceTime(600);
  game.run('frame(2000);');
  assert.equal(game.element('pause').classList.contains('hidden'),true,'wheel and pause menu must not overlap');
  const angle=game.run('p.a');
  move(game,60,-35);
  assert.equal(game.run('wheelAim'),1,'up-right points at the pistol slice');
  assert.equal(game.run('p.a'),angle,'the camera does not turn while aiming the wheel');
  assert.equal(game.run('p.w'),0,'aiming alone does not equip');
  tabUp(game);
  assert.equal(game.run('p.w'),1);
  assert.equal(game.run('infoView'),null,'releasing Tab returns straight to the game');
  assert.equal(game.run('locked'),true);
  assert.equal(game.run('!!(mouseL||mouseRReq||dashReq||eReq||shockReq)'),false);
  assert.equal(JSON.parse(game.storage.get('abyss_run_v1')).player.w,1,'selection is checkpointed immediately');
});

test('every slice follows the weapon order clockwise from the top, and locked or centred aims change nothing',()=>{
  const game=playing();
  game.run('p.has.fill(true);');
  for(let i=0;i<8;i++){
    tabDown(game);
    const a=-Math.PI/2+i*Math.PI/4;move(game,Math.cos(a)*80,Math.sin(a)*80);
    assert.equal(game.run('wheelAim'),i);
    tabUp(game);
    assert.equal(game.run('p.w'),i);
  }
  game.run('p.has=[true,false,false,false,false,false,false,false];p.w=0;');
  tabDown(game);move(game,80,0);
  assert.equal(game.run('wheelAim'),2);
  assert.match(game.element('wheelInfo').textContent,/미획득/);
  tabUp(game);
  assert.equal(game.run('p.w'),0,'a locked slice cannot be equipped');
  assert.equal(game.run('infoView'),null);
  game.advanceTime(400);
  tabDown(game);move(game,10,-8);game.advanceTime(400);tabUp(game);
  assert.equal(game.run('p.w'),0,'releasing inside the centre keeps the weapon');
});

test('the wheel only stays open while the key is held; a quick tap closes it without switching',()=>{
  const game=playing();
  game.run('p.has[3]=true;');
  tabDown(game);
  assert.equal(game.run('infoView'),'weapons','pressing opens the wheel');
  tabDown(game,{repeat:true});
  assert.equal(game.run('infoView'),'weapons','key repeat while holding is ignored');
  tabUp(game);
  assert.equal(game.run('infoView'),null,'a quick tap does not leave the wheel open');
  assert.equal(game.run('p.w'),0);
  tabDown(game);
  move(game,0,90);
  assert.equal(game.run('wheelAim'),4);
  move(game,70,-20);
  assert.equal(game.run('wheelAim'),3,'the aim follows accumulated mouse motion');
  tabUp(game);
  assert.equal(game.run('p.w'),3);
  assert.equal(game.run('infoView'),null);
});

test('arrow keys step through owned weapons and Space or Enter equips without dashing',()=>{
  const game=playing();
  game.run('p.has[2]=p.has[5]=true;');
  tabDown(game);
  game.dispatch('document','keydown',{code:'ArrowRight'});
  assert.equal(game.run('wheelAim'),2,'locked weapons are skipped');
  game.dispatch('document','keydown',{code:'Space',repeat:true});
  assert.equal(game.run('infoView'),'weapons');
  game.dispatch('document','keydown',{code:'Space'});
  assert.equal(game.run('p.w'),2);
  assert.equal(game.run('dashReq'),false);
  tabDown(game);
  game.dispatch('document','keydown',{code:'ArrowRight'});game.dispatch('document','keydown',{code:'Enter'});
  assert.equal(game.run('p.w'),5);
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
  assert.ok(!html.includes('weaponCloseBtn')&&!html.includes('wheel-hint'),'the wheel has no close button or hint line under it');
});

test('wheel items are buttons that equip owned weapons when the pointer is free, and choosing the temporary sword cancels its return',()=>{
  const game=playing();
  game.run('startGame();p.has[2]=true;p.ammo.s=0;');
  tabDown(game);
  const items=game.element('weaponCards').children;
  assert.equal(items.length,8,'six original weapons plus the battle axe and spear');
  assert.ok(items.every(item=>item.tagName==='BUTTON'));
  assert.equal(items[1].disabled,true);
  assert.equal(items[2].disabled,false,'an empty owned weapon can still be equipped');
  items[2].click();
  assert.equal(game.run('p.w'),2);
  assert.equal(game.run('infoView'),null);
  game.run('selectWeapon(0);');
  assert.equal(game.run('p.w'),2,'a stale callback cannot equip outside the wheel');
  game.run('p.has[1]=true;p.w=0;p.prevW=1;p.retT=.3;');
  tabDown(game);move(game,0,-80);game.advanceTime(400);tabUp(game);
  assert.equal(game.run('p.w'),0);
  assert.equal(game.run('p.retT'),0,'explicit selection should override quick-sword return');
});

test('map and weapon selector switch directly, while Escape and blur return to a paused game',()=>{
  const game=playing();
  for(const code of ['Tab','KeyM','Tab']){
    game.dispatch('document','keydown',{code});
    assert.equal(game.run('infoView'),code==='Tab'?'weapons':'map');
  }
  game.dispatch('document','keydown',{code:'Escape'});
  assert.equal(game.run('infoView'),null);
  assert.equal(game.run('locked'),false);
  game.advanceTime(600);
  game.run('frame(2000);');
  assert.equal(game.element('pause').classList.contains('hidden'),false);
  for(const code of ['Tab','KeyM']){
    game.run('lock();');
    game.dispatch('document','keydown',{code});
    game.dispatch('window','blur');
    assert.equal(game.run('infoView'),null);
    assert.equal(game.run('locked'),false);
    assert.equal(game.run('!!(keys.Tab||keys.KeyM)'),false);
  }
  game.run('lock();');
  game.dispatch('document','keydown',{code:'Tab'});
  game.run('startGame();');
  assert.equal(game.run('infoView'),null,'a new run clears old menu state');
});

test('a delayed release after switching to the map keeps that map paused and Escape never relocks',()=>{
  const game=playing();
  game.document.exitPointerLock=()=>{game.document.pointerLockElement=null;};
  game.dispatch('document','keydown',{code:'Tab'});
  game.dispatch('document','keydown',{code:'KeyM'});
  game.dispatch('document','pointerlockchange');
  assert.equal(game.run('infoView'),'map');
  assert.equal(game.run('locked'),false);
  game.dispatch('document','keydown',{code:'Escape'});
  assert.equal(game.run('infoView'),null);
  game.dispatch('document','pointerlockchange');
  game.dispatch('document','keydown',{code:'Escape'});
  assert.equal(game.run('locked'),false,'Escape on an already paused game must not immediately capture the pointer');
});

test('number keys no longer switch weapons while wheel and Q still work',()=>{
  const game=playing();
  game.run('p.has.fill(true);p.w=4;');
  for(let i=1;i<=6;i++){
    game.dispatch('document','keydown',{code:'Digit'+i});
    game.dispatch('document','keyup',{code:'Digit'+i});
    assert.equal(game.run('p.w'),4,'Digit'+i+' must not change the weapon');
  }
  game.dispatch('document','keydown',{code:'KeyQ'});
  assert.equal(game.run('p.w'),5);
  game.dispatch('document','wheel',{deltaY:1});
  assert.equal(game.run('p.w'),6,'the wheel continues to the battle axe');
  game.run('p.w=7;');
  game.dispatch('document','wheel',{deltaY:1});
  assert.equal(game.run('p.w'),0,'cycling wraps from the spear back to the sword');
});

test('movement keys and the attack button held before Tab keep working the moment the wheel closes',()=>{
  const game=playing();
  game.run('startGame();p.has[2]=true;p.ammo.s=20;');
  game.dispatch('document','keydown',{code:'KeyW'});
  game.dispatch('c','mousedown',{button:0});
  tabDown(game);
  assert.equal(game.run('infoView'),'weapons');
  assert.equal(game.run('keys.KeyW'),true,'opening the wheel keeps the held key');
  game.dispatch('document','keydown',{code:'KeyD'});
  move(game,90,0);
  tabUp(game);
  assert.equal(game.run('infoView'),null);
  assert.equal(game.run('p.w'),2);
  assert.equal(game.run('keys.KeyW'),true);
  assert.equal(game.run('keys.KeyD'),true,'a key pressed while the wheel was open applies too');
  assert.equal(game.run('mouseL'),true,'the held attack button carries over');
  const before=JSON.parse(game.run('JSON.stringify([p.x,p.y])'));
  game.run('for(let i=0;i<20;i++)update(1/60)');
  const after=JSON.parse(game.run('JSON.stringify([p.x,p.y])'));
  assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])>.1,'the player keeps walking');
  game.dispatch('document','keyup',{code:'KeyW'});
  tabDown(game);game.dispatch('document','keyup',{code:'KeyD'});tabUp(game);
  assert.equal(game.run('keys.KeyD'),false,'a key released while the wheel was open stays released');
  game.run('unlock()');
  assert.equal(game.run('keys.KeyW||keys.KeyD||mouseL'),false,'pausing still clears every held input');
});
