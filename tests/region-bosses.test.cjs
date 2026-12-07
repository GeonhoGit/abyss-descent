'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadGame}=require('./game-harness.cjs');

const NEW=['warden','frostgiant','forgelord','tidepriest','bonecolossus','voideye'];

test('nine regular bosses rotate through the regions; each appears at least twice and the lord only on floor 100',()=>{
  const game=loadGame();
  const list=JSON.parse(game.run(`(()=>{const out=[];for(let f=5;f<=100;f+=5){floorN=f;out.push(bossType());}return JSON.stringify(out);})()`));
  assert.equal(list.length,20);assert.equal(list[19],'lord');
  const count={};for(const t of list.slice(0,19))count[t]=(count[t]||0)+1;
  assert.equal(Object.keys(count).length,9,'nine regular bosses');
  assert.ok(Object.values(count).every(n=>n>=2&&n<=3));
  assert.ok(!list.slice(0,19).includes('lord'));
  for(const [f,t] of [[45,'frostgiant'],[55,'forgelord'],[65,'tidepriest'],[75,'bonecolossus'],[35,'voideye'],[15,'warden']])
    assert.equal(list[f/5-1],t,'region boss on floor '+f);
  assert.equal(game.run('(()=>{floorN=105;return bossType();})()'),'kslime','endless floors wrap around');
});

test('every new boss has stats, two-frame art and a name, and fights in a real level without errors',()=>{
  const game=loadGame();
  for(const t of NEW){
    assert.equal(game.run(`!!ET.${t}.boss&&SPF.${t}.length===2&&SPF.${t}[0].size===128`),true,t);
    const r=JSON.parse(game.run(`(()=>{startGame();state='play';floorN=[15,45,55,65,75,35][${NEW.indexOf(t)}];
      Math.random=(()=>{let s=11;return()=>(s=(s*16807)%2147483647)/2147483647;})();
      map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;seen.fill(1);
      rooms=[{x:5,y:5,w:30,h:30,cx:20,cy:20}];exitRoom=rooms[0];portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
      enemies=[];items=[];shots=[];hazards=[];bossFloor=true;boss=spawnEnemy('${t}',20.5,20.5);
      boss.awake=true;boss.hp=boss.maxhp*.4;p.hp=p.maxhp=1e6;p.x=24.5;p.y=20.5;
      let shots0=0,haz=0,minions=0,moved=0;const x0=boss.x,y0=boss.y;
      for(let i=0;i<60*25;i++){p.inv=0;p.dashT=0;update(1/60);if(state!=='play'){state='play';}shots0=Math.max(shots0,shots.length);haz=Math.max(haz,hazards.length);
        minions=Math.max(minions,enemies.filter(e=>!e.dead&&e!==boss&&e.awake).length);moved=Math.max(moved,Math.hypot(boss.x-x0,boss.y-y0));}
      return JSON.stringify({type:boss.type,hp:p.hp,shots0,haz,minions,moved});})()`));
    assert.equal(r.type,t);
    assert.ok(r.hp<1e6,t+' hurts the player '+JSON.stringify(r));
    assert.ok(r.shots0+r.haz+r.minions>0,t+' uses a special attack');
  }
});

test('the warden chain drags the player in front of it, stopping at walls',()=>{
  const game=loadGame();
  const r=JSON.parse(game.run(`(()=>{startGame();state='play';map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;
    enemies=[];const w=spawnEnemy('warden',10.5,20.5);w.awake=true;w.los=true;p.x=18.5;p.y=20.5;
    wardenPull(w);const d=Math.hypot(p.x-w.x,p.y-w.y);
    map[20*MS+14]=1;p.x=18.5;p.y=20.5;wardenPull(w);
    return JSON.stringify({d,blockedX:p.x,wk:w.wk});})()`));
  assert.ok(Math.abs(r.d-1.3)<.15,'ends about 1.3 tiles away');
  assert.ok(r.blockedX>14.9,'a wall in between stops the chain');
  assert.equal(r.wk,'melee','a swing follows the pull');
});

test('a mid-fight save with a new boss resumes cleanly',()=>{
  const game=loadGame();
  game.run(`startGame();floorN=65;genLevel();state='play';boss.awake=true;boss.hp-=100;for(let i=0;i<120;i++){p.inv=9;update(1/60);}`);
  assert.equal(game.run('saveRun()'),true);
  const next=loadGame({sharedStorage:game.storage});
  assert.equal(next.run('resumeRun()'),true);
  assert.equal(next.run('boss.type'),'tidepriest');
});
