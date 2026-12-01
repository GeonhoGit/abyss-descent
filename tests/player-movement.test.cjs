'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {loadGame} = require('./game-harness.cjs');

function arena() {
  const game = loadGame({runSaveEnabled: false});
  game.run(`
    draw=()=>{};
    var heardSteps=0;
    sfx=(name)=>{if(name==='step')heardSteps++;};
    function resetArena(){
      clearInput();p=newPlayer();state='play';panel=null;lock();
      p.x=20.5;p.y=20.5;p.a=0;last=1000;
      enemies=[];items=[];shots=[];pshots=[];boss=null;heardSteps=0;
      map.fill(1);
      for(let y=8;y<39;y++)for(let x=8;x<39;x++)map[y*MS+x]=0;
    }
    resetArena();
  `);
  return game;
}

// Drive the actual input listener and animation clock; audio and drawing are isolated by the harness.
function press(game, code) { game.dispatch('document', 'keydown', {code}); }
function release(game, code) { game.dispatch('document', 'keyup', {code}); }
function advance(game, fps, frames) {
  game.run(`for(let i=0;i<${frames};i++)frame(last+1000/${fps});`);
}
function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual}, expected ${expected} ± ${tolerance}`);
}

test('walking eases into full speed, turns without snapping, and stops within a short stride', () => {
  const game = arena();
  press(game, 'KeyW');
  advance(game, 60, 1);
  const first = game.run('p.x-20.5');
  assert.ok(first > 0 && first < 3.7 / 60 * .9, 'the first simulation step accelerates from rest');
  advance(game, 60, 50);
  const cruise = game.run('p.x');
  advance(game, 60, 6);
  near(game.run('p.x') - cruise, .37, .012, 'walking speed in cells per tenth of a second');
  release(game, 'KeyW');
  press(game, 'KeyD');
  const turnX = game.run('p.x'), turnY = game.run('p.y');
  advance(game, 60, 1);
  assert.ok(game.run('p.x') > turnX && game.run('p.y') > turnY, 'a 90° turn blends forward and sideways travel');
  advance(game, 60, 45);
  release(game, 'KeyD');
  const stopY = game.run('p.y');
  advance(game, 60, 60);
  const drift = game.run('p.y') - stopY;
  assert.ok(drift > 0 && drift < .45, 'braking is visible but never slides half a cell');
  const settled = game.run('p.y');
  advance(game, 60, 12);
  near(game.run('p.y'), settled, .001, 'settled position');
});

test('straight and diagonal walking produce the same distance at 30, 60 and 144 Hz', () => {
  const game = arena();
  const distances = [];
  for (const fps of [30, 60, 144]) {
    for (const diagonal of [false, true]) {
      game.run('resetArena()');
      press(game, 'KeyW');
      if (diagonal) press(game, 'KeyD');
      advance(game, fps, fps);
      const dx = game.run('p.x-20.5'), dy = game.run('p.y-20.5');
      if (diagonal) near(dx, dy, .00001, '45° direction');
      distances.push(Math.hypot(dx, dy));
    }
  }
  for (const distance of distances) near(distance, distances[0], .05, 'distance after one second');
});

test('contact with a wall silences footfalls and allows sliding along the wall', () => {
  const game = arena();
  game.run('for(let y=8;y<39;y++)map[y*MS+22]=1;');
  press(game, 'KeyW');
  advance(game, 60, 90);
  const wallX = game.run('p.x'), phase = game.run('p.bob'), steps = game.run('heardSteps');
  assert.ok(wallX > 21.35 && wallX < 22, 'player reached the wall');
  advance(game, 60, 90);
  near(game.run('p.x'), wallX, .001, 'position pressing into wall');
  near(game.run('p.bob'), phase, .001, 'gait phase pressing into wall');
  assert.equal(game.run('heardSteps'), steps, 'no footsteps while stationary');
  press(game, 'KeyD');
  advance(game, 60, 60);
  assert.ok(game.run('p.y') > 21.8, 'tangential movement remains possible');
  assert.ok(game.run('p.x+p.r') <= 22, 'the collision circle stays outside solid stone');
  assert.ok(game.run('heardSteps') > steps, 'footsteps resume when the player travels along the wall');
});

test('dashing from rest covers its designed distance at all supported frame rates and stops at walls', () => {
  const game = arena();
  for (const fps of [30, 60, 144]) {
    game.run('resetArena()');
    press(game, 'Space');
    advance(game, fps, Math.ceil(.18 * fps));
    near(game.run('p.x-20.5'), .18 * 13, .015, 'unobstructed dash distance');
    assert.ok(game.run('p.dashT') <= 1e-9, 'dash ends on the frame containing the .18 second boundary');
  }
  game.run('resetArena();for(let y=8;y<39;y++)map[y*MS+22]=1;');
  press(game, 'Space');
  advance(game, 30, 10);
  assert.ok(game.run('p.x+p.r') <= 22 && game.run('p.x') > 21, 'dash cannot cross a one-cell wall');
});

test('pausing in motion consumes pending movement and does not drift on resume', () => {
  const game = arena();
  press(game, 'KeyW');
  advance(game, 60, 30);
  press(game, 'KeyM');
  const x = game.run('p.x');
  advance(game, 30, 30);
  assert.equal(game.run('p.x'), x);
  press(game, 'KeyM');
  advance(game, 60, 30);
  near(game.run('p.x'), x, .00001, 'resuming without a fresh movement key');
  press(game, 'KeyW');
  advance(game, 60, 6);
  assert.ok(game.run('p.x') > x, 'fresh input moves immediately');
});

test('old checkpoints restore, partial movement data is rejected, and loading cancels held movement', () => {
  const slot = 'abyss_run_v1';
  const source = loadGame();
  source.element('startBtn').click();
  source.run('draw=()=>{};last=1000;');
  press(source, 'KeyW');
  advance(source, 60, 5);
  assert.equal(source.run('saveRun()'), true);
  const travelling = JSON.parse(source.storage.get(slot));
  assert.ok(Math.hypot(travelling.player.moveVX, travelling.player.moveVY) > 0);

  const resumed = loadGame({savedRun: travelling});
  resumed.element('continueBtn').click();
  assert.equal(resumed.run('state'), 'play');
  resumed.run('draw=()=>{};last=1000;');
  advance(resumed, 60, 10);
  near(resumed.run('p.x'), travelling.player.x, .00001, 'fresh session does not inherit forward input');
  near(resumed.run('p.y'), travelling.player.y, .00001, 'fresh session does not inherit sideways input');

  const old = structuredClone(travelling);
  for (const field of ['moveVX', 'moveVY', 'gait', 'strafe']) delete old.player[field];
  resumed.storage.set(slot, JSON.stringify(old));
  assert.equal(resumed.run('resumeRun()'), true, 'a v1 run from before movement smoothing is supported');
  for (const field of ['moveVX', 'moveVY', 'gait', 'strafe']) assert.equal(resumed.run('p.'+field), 0);

  delete travelling.player.gait;
  resumed.storage.set(slot, JSON.stringify(travelling));
  assert.equal(resumed.run('resumeRun()'), false, 'a partially missing group is a damaged new checkpoint');
  assert.equal(resumed.run('p.x'), old.player.x, 'a failed load leaves the previous position intact');
});
