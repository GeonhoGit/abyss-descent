'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

function slide(game,id,value){
  game.element(id).value=String(value);
  game.dispatch(id,'input');
}

test('display preferences update in both settings menus, persist, and clamp invalid saves',()=>{
  const game=loadGame({savedData:{souls:27}});
  game.element('setBtn').click();
  assert.equal(game.element('shakeV').textContent,'100%');
  assert.equal(game.element('crossV').textContent,'100%');
  slide(game,'shakeS',0);
  slide(game,'crossS',175);
  assert.equal(game.element('crossV').textContent,'175%');
  game.dispatch('crossS','change');
  const reopened=loadGame({sharedStorage:game.storage});
  reopened.run("state='play';locked=false");
  reopened.element('pSetBtn').click();
  assert.equal(reopened.element('shakeV').textContent,'0%');
  assert.equal(reopened.element('crossV').textContent,'175%');
  assert.equal(reopened.run('save.souls'),27);
  reopened.storage.set('abyss_save_v2',JSON.stringify({cameraShake:-3,crosshairScale:9}));
  reopened.run('loadProgress();syncSettings()');
  assert.equal(reopened.element('shakeV').textContent,'0%');
  assert.equal(reopened.element('crossV').textContent,'200%');
});

test('zero camera shake removes both stride bob and impact offset without altering the simulation',()=>{
  const game=loadGame();
  game.run(`state='play';locked=true;infoView=null;p.gait=1;p.bob=0;p.pitch=0;shake=8;
    Math.random=()=>.75;var offsets=[],imageDraw=ctx.drawImage;
    ctx.drawImage=(source,...args)=>{if(source===off)offsets.push(args.slice(0,2));imageDraw(source,...args);};`);
  for(const q of [0,1,2]){
    game.run('setRes('+q+')');
    slide(game,'shakeS',100);game.run('draw()');
    assert.ok(game.run('cHor>H/2&&offsets.at(-1).every(v=>v>0)'));
    const offset=game.run('offsets.at(-1)[0]');
    slide(game,'shakeS',50);game.run('draw()');
    assert.equal(game.run('offsets.at(-1)[0]'),offset/2);
    slide(game,'shakeS',0);game.run('draw()');
    assert.ok(game.run('cHor===H/2&&offsets.at(-1).every(v=>v===0)'));
    assert.equal(game.run('p.gait===1&&shake===8'),true);
  }
});

test('the live HUD and settings preview keep the resized reticle centered in every quality mode',()=>{
  const game=loadGame();
  game.element('crossPreview').width=160;game.element('crossPreview').height=72;
  game.run(`state='play';var reticleCenter=null,lastPreview=null;
    const previewCtx=$('crossPreview').getContext('2d');
    for(const g of [ctx,previewCtx]){
      const fill=g.fillRect;
      g.fillRect=function(x,y,w,h){
        if(g.fillStyle==='#e6eddb'){
          if(g===ctx)reticleCenter=[x+w/2,y+h/2,w,h];
          else lastPreview=[x+w/2,y+h/2,w,h];
        }
        fill.call(g,x,y,w,h);
      };
    }`);
  for(const q of [0,1,2]){
    game.run('setRes('+q+')');
    for(const percent of [50,100,200]){
      slide(game,'crossS',percent);game.run('drawHUD(ctx)');
      const scale=percent/100;
      assert.deepEqual(JSON.parse(game.run('JSON.stringify(reticleCenter)')),[240,135,scale,scale]);
      assert.deepEqual(JSON.parse(game.run('JSON.stringify(lastPreview)')),[80,36,scale,scale]);
    }
  }
});

test('HUD size defaults to half, persists from the slider, clamps saves, and scales corner panels around their anchors',()=>{
  const game=loadGame();
  game.element('setBtn').click();
  assert.equal(game.run('save.hudScale'),.5);
  assert.equal(game.element('hudV').textContent,'50%');
  slide(game,'hudS',80);
  assert.equal(game.element('hudV').textContent,'80%');
  game.dispatch('hudS','change');
  const reopened=loadGame({sharedStorage:game.storage});
  assert.equal(reopened.run('save.hudScale'),.8);
  reopened.storage.set('abyss_save_v2',JSON.stringify({hudScale:7}));
  reopened.run('loadProgress()');
  assert.equal(reopened.run('save.hudScale'),1);
  reopened.storage.set('abyss_save_v2',JSON.stringify({hudScale:.1}));
  reopened.run('loadProgress()');
  assert.equal(reopened.run('save.hudScale'),.5);
  const zones=JSON.parse(reopened.run(`state='play';infoView=null;var zones=[],sc=ctx.scale;ctx.scale=(x,y)=>zones.push(x);drawHUD(ctx);ctx.scale=sc;JSON.stringify(zones)`));
  assert.ok(zones.length>=3);
  assert.ok(zones.every(v=>v===.5));
});

test('wide windows widen the view instead of leaving side bars, within a 16:10 to 21:9 range',()=>{
  const game=loadGame();
  const fit=(w,h)=>JSON.parse(game.run(`window.innerWidth=${w};window.innerHeight=${h};resize();JSON.stringify([cv.width,cv.height,VW,W,H,PL])`));
  let [cw,ch,vw,w,h,pl]=fit(1920,950);
  assert.equal(cw,1920);assert.equal(ch,950);
  assert.ok(Math.abs(vw/270-cw/ch)<.01);
  assert.equal(w,vw);assert.equal(h,270);
  assert.ok(Math.abs(pl-vw/540)<1e-9);
  [cw,ch,vw]=fit(3840,1080);
  assert.equal(vw,630,'beyond 21:9 the view stops widening');
  assert.equal(ch,1080);
  [cw,ch,vw]=fit(1920,1080);
  assert.equal(vw,480);
  assert.deepEqual(JSON.parse(game.run(`state='play';infoView=null;window.innerWidth=1920;window.innerHeight=950;resize();
    var c=[];ctx.drawCrosshair=null;var dc=drawCrosshair;drawCrosshair=(g,x,y)=>c.push(x,y);drawHUD(ctx);drawCrosshair=dc;JSON.stringify(c)`)),[273,135]);
});
