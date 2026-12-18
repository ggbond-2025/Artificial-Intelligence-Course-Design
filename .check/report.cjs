// Self-contained visual comparison. No external assets or camera permissions.
const fs=require('node:fs');
const root=process.argv[2];
const rows=[];
for(const group of ['validation','dev']){
    const [old,now]=JSON.parse(fs.readFileSync(root+'/'+group+'-final.json'));
    old.forEach(({index,kind,label,detected,total},i)=>{
        if(total===8)return;
        rows.push({group,index,kind,detected,total,pair:[old[i],now[i]].map(r=>({
            pass:r.complete,w:Math.round(r.w),h:Math.round(r.h),
            paths:r.paths.map(s=>s.map(p=>p.map(Math.round)))
        }))});
    });
}
const page=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>手势绘画 · 回放对照</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:32px 16px;max-width:990px;background:#f5f5ef;color:#192e30;font:16px/1.65 "Microsoft YaHei",sans-serif}
header{color:#006c5e;font-weight:bold;letter-spacing:.06em}h1{margin:10px 0 12px;font-size:clamp(24px,4vw,34px)}p{margin:8px 0 20px}
main,.stats{display:grid;grid-template-columns:1fr 1fr;gap:12px}.stats{grid-template-columns:repeat(auto-fit,minmax(154px,1fr));margin:18px 0 26px}
article,.stats div{min-width:0;padding:14px 18px;border-radius:12px;background:white;border:1px solid #dae2dc}
.stats b{display:block;font-size:24px}button,select{padding:9px 12px;font:inherit;border-radius:8px;border:1px solid #b6c7bc;background:white;color:inherit}
button{cursor:pointer}button:hover{background:#d3ebe3}nav{display:flex;flex-wrap:wrap;gap:8px}
svg{display:block;background:#fafbf8;margin:10px 0;width:100%;border-radius:6px}
small,#note{color:#476460}h2{font-size:19px;margin:24px 0 6px}footer{font-size:14px;border-top:1px solid #ccd9d1;padding-top:16px;margin-top:20px}
@media(max-width:560px){article{padding:10px}body{font-size:14px}.stats b{font-size:20px}}
</style>
<header>你画我猜　/　手势回放对照</header>
<h1>直线和转弯更跟手，遮挡时仍会断笔</h1>
<p>下列数字来自 66 张留出照片。每项从左到右为原版和优化版。两版共用每一帧的手部关键点。</p>
<section class="stats"><div>静态 OK 落笔<b>41 → 43 / 54</b></div><div>负样本误触<b>8 → 0 / 144</b></div><div>直线平均误差<b>5.98 → 2.63 px</b></div><div>遮挡直线完成<b>12 → 11 / 18</b></div></section>
<nav><select id="kind" aria-label="轨迹"><option value="fast">极速圆 · 9 步</option><option value="circle">常速圆 · 30 步</option><option value="line">直线 · 36 步</option><option value="occluded">遮挡直线 · 24 步</option></select>
<select id="item" aria-label="原图"></select><button id="prev">上一张</button><button id="next">下一张</button></nav>
<p id="note"></p><main></main>
<h2>读图方法</h2>
每个圆点是实际保留的落墨点，细线连接同一笔内的点。两图采用同一画板坐标并同步放大。空白表示未落墨。完成要求只有一笔，直线水平跨度超过 196 像素，圆的宽高均超过 140 像素且首尾相距小于 50 像素。达标的圆也可能缺少局部细节。
<footer>共 37 个 OK 样本，148 组运动轨迹。照片来自 HaGRID，运动由程序合成。默认显示上一轮出现问题的调试样本 180005。直线误差取两版起动前都已落笔的 15 个留出样本。此页离线展示记录，不调用摄像头。</footer>
<script>
const data=${JSON.stringify(rows)};
const kind=document.querySelector('#kind'),item=document.querySelector('#item');
for(const r of data.filter(r=>r.kind==='line'))item.add(new Option((r.group==='dev'?'调试组':'留出组')+' · '+r.index,r.index));
item.value='180005';
function render(){
    const row=data.find(r=>r.kind===kind.value&&String(r.index)===item.value);
    const set=data.filter(r=>r.kind===kind.value&&r.group===row.group);
    const count=i=>set.filter(r=>r.pair[i].pass).length;
    document.querySelector('#note').textContent='本样本检出手部 '+row.detected+' / '+row.total+' 帧　·　该组完成数 '+count(0)+' → '+count(1)+' / '+set.length;
    const all=row.pair.flatMap(r=>r.paths.flat());
    const center=k=>all.length?(Math.min(...all.map(p=>p[k]))+Math.max(...all.map(p=>p[k])))/2:280;
    const side=Math.max(300,...all.map(p=>2*Math.max(Math.abs(p[0]-center(0)),Math.abs(p[1]-center(1)))+32));
    const view=[center(0)-side/2,center(1)-side/2,side,side].join(' ');
    document.querySelector('main').innerHTML=row.pair.map((r,i)=>{
        const ink=i?'#007765':'#915029';
        const svg=r.paths.map(s=>'<polyline points="'+s.join(' ')+'" stroke="'+ink+'" stroke-width="2.4" fill="none"/>'+s.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="2.2" fill="'+ink+'"/>').join('')).join('');
        return '<article><b>'+(i?'优化版':'原版')+' · '+(r.pass?'完成':'未完成')+'</b><svg viewBox="'+view+'">'+svg+'</svg><small>'+r.paths.length+' 笔　'+r.w+' × '+r.h+' px</small></article>';
    }).join('');
}
item.onchange=kind.onchange=render;
for(const [id,d] of [['prev',-1],['next',1]])document.querySelector('#'+id).onclick=()=>{item.selectedIndex=(item.selectedIndex+d+item.length)%item.length;render()};
render();
</script></html>`;
fs.writeFileSync(root+'/手势绘画回放对照.html',page);
