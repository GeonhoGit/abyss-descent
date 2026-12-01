'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGame } = require('./game-harness.cjs');
const RUN = 'abyss_run_v1', META = 'abyss_save_v2';

test('a late dungeon, projectiles and preferences resume from persistent cookies alone', () => {
  const writes = [];
  const game = loadGame({ rejectCookie: entry => { writes.push(entry); return false; } });
  game.run(`startGame();floorN=15;genLevel();p.gold=341;
    for(let i=0;i<40;i++)enemyShot(boss,i*.16,17,SP.orbG,6.5);
    save.sens=1.7;save.souls=81;`);
  assert.equal(game.run('saveRun() && persist()'), true);
  const snapshot = game.storage.get(RUN);
  assert.ok(Buffer.byteLength(snapshot) > 4096);
  const chunks = [...game.cookies].filter(([key]) => key.startsWith(RUN + '_') && !key.endsWith('_head'));
  assert.ok(chunks.length > 1, 'the late dungeon is stored in individually sized cookies');
  assert.ok(writes.filter(e => !e.deletion).every(e => Buffer.byteLength(e.line) <= 4096 && /(?:max-age=\d+|expires=)/i.test(e.line)));
  assert.equal(game.legacyStorage.size, 0);
  const reopened = loadGame({ cookies: new Map(game.cookies) });
  assert.equal(reopened.run('resumeRun()'), true);
  assert.equal(reopened.run('floorN===15 && p.gold===341 && shots.length===40 && save.sens===1.7 && save.souls===81'), true);
  assert.equal(reopened.storage.get(RUN), snapshot);
});

test('a partially rejected multi-cookie write keeps the previous checkpoint resumable', () => {
  let attempts = 0, fail = false;
  const game = loadGame({ rejectCookie: ({name, deletion}) => {
    if (!fail || deletion || !name.startsWith(RUN + '_') || name.endsWith('_head')) return false;
    return ++attempts === 2;
  } });
  game.run('startGame();floorN=15;genLevel();p.gold=55;');
  assert.equal(game.run('saveRun()'), true);
  const before = game.storage.get(RUN);
  fail = true;
  game.run(`p.gold=88;for(let i=0;i<40;i++)enemyShot(boss,i*.16,17,SP.orbG,6.5)`);
  assert.equal(game.run('saveRun()'), false);
  assert.ok(attempts >= 2);
  assert.equal(game.storage.get(RUN), before);
  const reopened = loadGame({ cookies: game.cookies });
  assert.equal(reopened.run('resumeRun() && p.gold===55 && shots.length===0'), true);
});

test('same-origin legacy progress migrates once after successful cookie writes', () => {
  const oldGame = loadGame();
  oldGame.run('startGame();p.gold=98;saveRun()');
  const legacyStorage = new Map([[RUN, oldGame.storage.get(RUN)], [META, '{"souls":61,"sens":1.8}']]);
  const game = loadGame({ legacyStorage });
  assert.equal(game.run('save.souls===61 && save.sens===1.8 && resumeRun() && p.gold===98'), true);
  assert.equal(game.storage.has(RUN) && game.storage.has(META), true);
  assert.equal(legacyStorage.size, 0);
  legacyStorage.set(META, '{"souls":3}');
  assert.equal(loadGame({ cookies: game.cookies, legacyStorage }).run('save.souls'), 61);
});

test('a rejected migration retains the original records for a later retry', () => {
  const oldGame = loadGame();
  oldGame.run('startGame();p.gold=64;saveRun()');
  const legacyStorage = new Map([[RUN, oldGame.storage.get(RUN)], [META, '{"souls":19}']]);
  const previous = [...legacyStorage];
  const denied = loadGame({ legacyStorage, storageError: true });
  assert.deepEqual([...legacyStorage], previous);
  assert.equal(denied.cookies.size, 0);
  const reopened = loadGame({ legacyStorage });
  assert.equal(reopened.run('resumeRun() && p.gold===64 && save.souls===19'), true);
});

test('missing cookie data cannot silently restore half a dungeon or change permanent progress', () => {
  const game = loadGame();
  game.run('startGame();save.souls=74;persist()');
  const fragment = [...game.cookies.keys()].find(key => key.startsWith(RUN + '_') && !key.endsWith('_head'));
  assert.ok(fragment);
  game.cookies.delete(fragment);
  const reopened = loadGame({ cookies: game.cookies });
  assert.equal(reopened.run('resumeRun()'), false);
  assert.equal(reopened.run('save.souls'), 74);
});

test('the launcher moves file-origin saves to cookies once and ignores a completed expedition', () => {
  const oldGame = loadGame();
  oldGame.run('startGame();p.gold=289;saveRun()');
  const run = oldGame.storage.get(RUN), legacyId = JSON.parse(run).id;
  const legacyStorage = new Map([[META, '{"souls":77}'], [RUN, run]]);
  const file = loadGame({ url: 'file:///E:/example/index.html#abyss-cookie-launch', legacyStorage });
  const redirect = new URL(file.navigation.destination), data = new URLSearchParams(redirect.hash.slice(1));
  assert.equal(redirect.origin + redirect.pathname, 'http://127.0.0.1:49761/abyss/');
  assert.equal(redirect.search, '');
  assert.equal(data.get('progress'), legacyStorage.get(META));
  assert.equal(data.get('run'), run);
  const game = loadGame({ url: redirect.href });
  assert.equal(game.window.location.hash, '');
  assert.equal(game.run('save.souls===77 && resumeRun() && p.gold===289'), true);
  assert.equal(game.legacyStorage.size, 0);
  assert.ok(game.storage.has(META) && game.storage.has(RUN));

  game.run('toTitle()');
  assert.equal(game.run('save.lastEndedRun'), legacyId);
  const souls = game.run('save.souls');
  const again = loadGame({ cookies: game.cookies, url: redirect.href });
  assert.equal(again.window.location.hash, '');
  assert.equal(again.run('save.souls'), souls);
  assert.equal(again.run('resumeRun()'), false);
  assert.equal(again.storage.has(RUN), false);
});

test('opening the HTML directly explains temporary play and preserves old file-origin data', () => {
  const legacyStorage = new Map([[META, '{"souls":42}']]);
  const game = loadGame({ url: 'file:///E:/example/index.html', legacyStorage });
  assert.match(game.element('runSaveLine').textContent, /게임 실행\.cmd/);
  assert.match(game.element('runSaveLine').textContent, /임시 플레이/);
  game.run('startGame();save.souls=11;persist();');
  assert.equal(game.run('saveRun()'), false);
  assert.equal(game.cookies.size, 0);
  assert.deepEqual([...legacyStorage], [[META, '{"souls":42}']]);
});
