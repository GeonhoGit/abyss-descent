'use strict';
// 넓은 빈 방에 상인과 보따리(중심 20,20)를 두고 원하는 물건 4개를 올려 둔다.
function setupRug(game,stock){
  game.run(`state='play';locked=true;infoView=null;draw=()=>{};
    map.fill(1);for(let y=5;y<35;y++)for(let x=5;x<35;x++)map[y*MS+x]=0;
    enemies=[];shots=[];pshots=[];hazards=[];boss=null;portal={x:33.5,y:33.5,cx:33,cy:33,open:false};
    items=[{type:'merchant',x:20,y:18.55,rx:20,ry:20}];
    shopStock=${JSON.stringify(stock)}.map(it=>restoreStock({...it,sold:false}));`);
}
// i번 칸 물건 0.8칸 남쪽에 서서 북쪽(물건)을 바라본다.
function aimAt(game,i){game.run(`(()=>{const [x,y]=stockPos(merchantItem(),${i});p.x=x;p.y=y+.8;p.a=-Math.PI/2;})()`);}
function interact(game,code='KeyE',extra={}){
  game.dispatch('document','keydown',{code,...extra});game.run('update(1/60)');game.dispatch('document','keyup',{code});
}
module.exports={setupRug,aimAt,interact};
