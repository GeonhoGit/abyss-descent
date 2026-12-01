'use strict';

// Offline capture of live combat states in a dim, repeatable test chamber.
// node tools/render-combat-cues.cjs [path-to-@napi-rs/canvas]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createCanvas } = require(process.argv[2] || '@napi-rs/canvas');
const { loadGame } = require('../tests/game-harness.cjs');

let seed = 421;
const game = loadGame({
  createCanvas,
  runSaveEnabled: false,
  random: () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
});
game.window.innerWidth = 640;
game.window.innerHeight = 360;
game.run(`
  p=newPlayer();state='play';locked=true;p.has[1]=true;p.w=1;p.ammo.b=44;
  themeI=1;floorN=5;items=[];shots=[];pshots=[];parts=[];fxs=[];dnums=[];msgs=[];
  map.fill(1);seen.fill(0);light.fill(85);
  for(let y=17;y<=23;y++)for(let x=15;x<=25;x++)map[y*MS+x]=0;
  map[18*MS+26]=3;map[22*MS+26]=2;map[16*MS+22]=3;
  addLight(25,18,260,3);addLight(22,17,245,3);
  p.x=18.5;p.y=20.5;p.a=0;p.time=3;p.pitch=0;
  portal={x:15.5,y:20.5,cx:15,cy:20,open:false};
  resize();setRes(2);let specimen,barrierX;
  function prepareSpecimen(type,distance){
    enemies=[];shots=[];parts=[];fxs=[];dnums=[];msgs=[];shake=0;hitT=0;
    floorN=type==='lich'?10:type==='kslime'?5:4;
    themeI=(Math.floor((floorN-1)/3))%4;
    p.x=18.5;p.y=20.5;p.time=3;bossFloor=!!ET[type].boss;
    specimen=spawnEnemy(type,p.x+distance,p.y-.17);
    specimen.awake=true;specimen.los=true;specimen.losT=1;
    boss=bossFloor?specimen:null;
  }
`);

const scenes = [
  { title:'해골 병사의 근접 공격', type:'skel', range:1.03, action:"specimen.cd=0;updEnemy(specimen,.016);p.x-=.4;updEnemy(specimen,.16);", check:"specimen.wk==='melee' && specimen.wind>0" },
  { title:'슬라임 왕의 돌진', type:'kslime', range:3, action:"specimen.cd2=0;updEnemy(specimen,.016);updEnemy(specimen,.32);", check:"specimen.wk==='charge' && specimen.wind>0 && specimen.chT<=0" },
  { title:'리치의 원형 탄막', type:'lich', range:3.3, action:"specimen.cd=4;specimen.cd2=0;updEnemy(specimen,.016);updEnemy(specimen,.31);", check:"specimen.wk==='ring' && specimen.wind>0 && !shots.length" },
  { title:'명중 직후의 피격 반응', type:'ogre', range:2.5, action:"damageEnemy(specimen,21,'gun');updEnemy(specimen,.035);", check:"specimen.hp<specimen.maxhp && specimen.flash>0" },
];
const sheet = createCanvas(1328, 898);
const g = sheet.getContext('2d');
g.fillStyle = '#101917';
g.fillRect(0,0,sheet.width,sheet.height);
g.font = 'bold 26px Malgun Gothic';
g.fillStyle = '#e6d7b6';
g.fillText('심연 강하  ·  전투 신호',16,42);
g.font = '14px Malgun Gothic';
g.fillStyle = '#aab8aa';
g.fillText('어두운 석조 던전에서 본 공격 준비와 피격 순간',17,69);

for (const [i, scene] of scenes.entries()) {
  game.run(`prepareSpecimen('${scene.type}',${scene.range});${scene.action}`);
  assert.ok(game.run(scene.check), 'Missing combat state: ' + scene.title);
  game.run('draw()');
  const x = 16 + (i % 2) * 656;
  const y = 88 + Math.floor(i / 2) * 401;
  g.fillStyle = '#25312d';
  g.fillRect(x,y,640,36);
  g.font = 'bold 16px Malgun Gothic';
  g.fillStyle = '#dfd1b4';
  g.fillText(scene.title,x+13,y+24);
  g.drawImage(game.element('c'),x,y+36);

  // Preserve the same attack state and compare world pixels with/without the
  // monster behind a full wall. Map blips and combat UI are outside render3D.
  game.run(`
    barrierX=Math.floor(p.x+1);
    specimen.x=barrierX+2.5;
    for(let y=17;y<=23;y++)map[y*MS+barrierX]=1;
    parts=[];fxs=[];render3D();
  `);
  const visibleBuffer = () => Buffer.from(game.run('new Uint8Array(buf.buffer).slice()'));
  const behindWall = visibleBuffer();
  game.run('enemies=[];render3D();');
  assert.ok(behindWall.equals(visibleBuffer()), 'Cue visible through wall: ' + scene.title);
  game.run('for(let y=17;y<=23;y++)map[y*MS+barrierX]=0;');
}
const out = path.join(__dirname,'..','previews','combat-cues.png');
fs.writeFileSync(out,sheet.toBuffer('image/png'));
assert.equal(game.storage.size,0);
console.log('PASS: four combat states and four occluded image comparisons; ' + out);
