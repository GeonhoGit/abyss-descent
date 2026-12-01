'use strict';

// Offline DOM checks and static snapshots of the real menus; no browser or player saves.
// node tools/render-abilities.cjs <path-to-@napi-rs/canvas>
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createCanvas}=require(process.argv[2]||'@napi-rs/canvas');
const {loadGame}=require('../tests/game-harness.cjs');
const root=path.join(__dirname,'..'),out=path.join(root,'previews');
const original=fs.readFileSync(path.join(root,'index.html'),'utf8');
const source=original.replace('const RUN_SAVE_ENABLED=true;','const RUN_SAVE_ENABLED=false;');
let seed=120;
const game=loadGame({source,createCanvas,random:()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)});
fs.mkdirSync(out,{recursive:true});
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// Read the actual game's nested element instead of maintaining a second menu layout.
function elementBounds(html,id){
  const idAt=html.indexOf(`id="${id}"`);
  assert.ok(idAt>=0,`Missing #${id}; review the preview generator`);
  const start=html.lastIndexOf('<',idAt),openEnd=html.indexOf('>',idAt)+1;
  const tag=html.slice(start).match(/^<([a-z][\w-]*)\b/i)?.[1];
  assert.ok(tag,`Cannot read #${id}`);
  const tokens=new RegExp(`<\\/?${tag}\\b[^>]*>`,'gi');tokens.lastIndex=start;
  let depth=0,token;
  while((token=tokens.exec(html))){
    depth+=token[0].startsWith('</')?-1:1;
    if(depth===0)return {start,openEnd,closeStart:token.index,end:tokens.lastIndex};
  }
  throw Error(`Unclosed #${id}`);
}
function replaceContent(html,id,value){
  const range=elementBounds(html,id);
  return html.slice(0,range.openEnd)+value+html.slice(range.closeStart);
}
function menuMarkup(id){
  const range=elementBounds(original,id);
  return original.slice(range.start,range.end).replace(/class="([^"]*)"/,(_,classes)=>`class="${classes.split(/\s+/).filter(c=>c!=='hidden').join(' ')}"`);
}
const styles=original.match(/<style>([\s\S]*?)<\/style>/)?.[1];
assert.ok(styles,'Missing actual game stylesheet');
game.window.innerWidth=1280;game.window.innerHeight=720;
game.run('startGame();resize();setRes(2);msgs=[];draw();');
const backdrop=game.element('c').toBuffer('image/png').toString('base64');

function writePreview(name,title,markup){
  const html=`<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} — 심연 강하</title><meta name="description" content="실제 게임 메뉴의 정적 개발 미리보기. 조작과 저장은 실행하지 않습니다."><style>${styles}\n#previewBackdrop{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#050c0e;image-rendering:pixelated}</style></head><body><img id="previewBackdrop" alt="정지된 던전 배경" src="data:image/png;base64,${backdrop}">${markup}</body></html>`;
  assert.ok(!html.includes('<script'),'Static preview must not execute game code or access player saves');
  fs.writeFileSync(path.join(out,name),html,'utf8');
}
function pausePreview(name,title){
  let html=menuMarkup('pause');
  html=replaceContent(html,'pauseAbilityList',game.element('pauseAbilityList').innerHTML);
  html=replaceContent(html,'pauseAbilityCount',escape(game.element('pauseAbilityCount').textContent));
  writePreview(name,title,html);
}
function buttonMarkup(button){
  const pressed=button.getAttribute?.('aria-pressed')??button.ariaPressed;
  const label=button.getAttribute?.('aria-label')??button.ariaLabel;
  return `<button type="button" class="${escape(button.className||'')}"${button.disabled?' disabled':''}${pressed==null?'':` aria-pressed="${escape(pressed)}"`}${label==null?'':` aria-label="${escape(label)}"`}>${button.innerHTML||escape(button.textContent)}</button>`;
}
function weaponPreview(name,title){
  const cards=game.element('weaponCards').children;
  const weapons=JSON.parse(game.run('JSON.stringify(WEP.map((w,i)=>({name:w.name,owned:p.has[i]})))'));
  assert.equal(cards.length,6,'Weapon menu must show six distinct weapon buttons');
  for(let i=0;i<weapons.length;i++){
    assert.equal(cards[i].tagName,'BUTTON','Each weapon must be an actual button');
    assert.equal(cards[i].disabled,!weapons[i].owned,`${weapons[i].name}: ownership must control disabled state`);
    assert.ok((cards[i].innerHTML+cards[i].textContent).includes(weapons[i].name),`${weapons[i].name}: name missing`);
  }
  writePreview(name,title,replaceContent(menuMarkup('weapons'),'weaponCards',cards.map(buttonMarkup).join('')));
}

game.dispatch('document','keydown',{code:'Escape'});
assert.equal(game.run('locked'),false,'Escape pauses the game before showing acquired abilities');
game.run('renderPauseAbilities();');
assert.equal(game.run('getOwnedUpgrades().length'),0);
assert.match(game.element('pauseAbilityList').innerHTML,/아직|없습니다|없음/,'A new run needs an empty ability state');
pausePreview('pause-abilities-empty.html','일시정지 · 획득 능력 없음');

game.run('for(const u of UPG){u.f();p.ups[u.id]=1;}p.lv=20;renderPauseAbilities();');
const owned=JSON.parse(game.run('JSON.stringify(getOwnedUpgrades())'));
assert.equal(owned.length,19);
for(const ability of owned){
  const html=game.element('pauseAbilityList').innerHTML;
  assert.ok(html.includes(escape(ability.name)),`${ability.name}: missing from paused abilities`);
  assert.ok(html.includes(escape(ability.effect)),`${ability.name}: cumulative effect missing`);
}
assert.match(game.element('pauseAbilityCount').textContent,/19/,'The pause menu must count all acquired ability types');
pausePreview('pause-abilities-all.html','일시정지 · 획득 능력 19종');

game.run('p.has=[true,true,false,false,false,true];p.w=1;p.ammo.b=64;lock();');
game.dispatch('document','keydown',{code:'Tab'});
game.dispatch('document','keyup',{code:'Tab'});
assert.equal(game.run('infoView'),'weapons','Releasing Tab must keep the weapon selector open');
assert.equal(game.run('locked'),false,'Weapon selection needs a visible mouse pointer');
weaponPreview('weapon-select-preview.html','무기 선택 · 보유 및 미획득');
game.run('p.has.fill(true);renderWeaponMenu();');
weaponPreview('weapon-select-all.html','무기 선택 · 모든 무기 보유');

game.dispatch('document','keydown',{code:'KeyM'});
game.dispatch('document','keyup',{code:'KeyM'});
assert.equal(game.run('infoView'),'map','M switches from weapons to the paused map');
game.run('draw();');
fs.writeFileSync(path.join(out,'map-key-m.png'),game.element('c').toBuffer('image/png'));
let renders=0;
for(let q=0;q<3;q++)for(const view of [null,'map']){
  game.run(`setRes(${q});infoView=${JSON.stringify(view)};draw();`);renders++;
  assert.equal(game.run('zbuf.every(v=>Number.isFinite(v)&&v>0)'),true);
}
assert.equal(game.storage.size,0,'Offline menu checks must not write saved progress');
assert.equal(fs.readFileSync(path.join(root,'index.html'),'utf8'),original,'Preview generation must not change the game');
console.log(`PASS: paused empty/19-ability DOM, owned/locked weapon buttons, 4 static HTML previews, ${renders} native HUD/map renders, no saved-progress writes. DOM layout requires separate visual review.`);
