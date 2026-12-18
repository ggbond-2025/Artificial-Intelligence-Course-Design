// Render the paired trajectories only. No third-party frames are embedded.
const fs=require('node:fs');
const root=process.argv[2];
const data={};
for(const name of ['white','air','pro']){
    const pair=JSON.parse(fs.readFileSync(root+'/'+name+'-vector.json'));
    data[name]=pair.map(({log,stats})=>({
        stats,frames:log.map(f=>[f.t,f.cursor?.map(Math.round),f.update?f.ink.map(Math.round):null,
            f.count,f.ref?.map(Math.round),f.on])
    }));
}
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>实拍视频 · 同帧笔迹对照</title>
<style>
*{box-sizing:border-box}body{margin:32px auto;padding:0 18px;max-width:1040px;color:#172e32;background:#f6f6f1;font:16px/1.7 'Microsoft YaHei',sans-serif}
h1{font-size:clamp(24px,4vw,34px);line-height:1.4;margin:8px 0}strong,small{color:#006354}nav{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
section,main{display:grid;gap:14px;grid-template-columns:1fr 1fr;margin:18px 0}section{grid-template-columns:repeat(3,1fr)}
article,section div{border:1px solid #dce4db;background:white;padding:14px 18px;border-radius:12px;min-width:0}
b{display:block;font-size:20px}svg{display:block;width:100%;background:#fafbf9;margin-top:8px}
select,button{font:inherit;border:1px solid #aabfb6;border-radius:8px;padding:7px 12px;background:white;color:inherit;cursor:pointer}
input{width:100%;accent-color:#016758}footer{border-top:1px solid #c3d6d0;padding-top:12px;font-size:14px;color:#50676a}
@media(max-width:600px){article,section div{padding:9px}section{grid-template-columns:1fr}b{font-size:16px}body{font-size:14px}}
</style>
<small>你画我猜　/　实拍视频回放</small>
<h1>同一段手部动作，画出了什么？</h1>
<p>两个版本逐帧处理同一批 MediaPipe 关键点。彩色线是保留的笔迹，空心圈是光标，灰色小点是从原演示读出的笔迹参考位置。</p>
<nav><select id="pick" aria-label="视频"><option value="white">白板写字和画心形 · 174 帧</option>
<option value="air">低清空中书写 · 1,012 帧</option><option value="pro">单指画圆 · 278 帧</option></select>
<button id="back">前一帧</button><button id="next">后一帧</button><span id="time"></span></nav>
<input id="seek" aria-label="回放进度" type="range" min="0" step="1">
<main></main><section></section><p id="details"></p>
<footer>单位为 560 像素画板上的像素。运动偏差按光标位移与指尖附近光流之差估算，近静止指局部光流低于 1.5 像素，快移指大于 7 像素。原视频含界面、笔迹和遮挡，参考点与光流都可能有误差。图中仅含回放结果，未嵌入第三方视频。</footer>
<script>
const data=${JSON.stringify(data)};
const select=document.querySelector('#pick'), range=document.querySelector('#seek');
const notes={
white:'原演示有写字、擦除和画心形。两版都在 85 个书写标记帧中更新 77 帧。在 73 个可配对的标记点上，沿运动方向平均滞后从 3.01 降至 1.65 像素，轨迹残差波动从 5.41 降至 4.64 像素。原光标使用两指中点，与本应用的食指尖有差异。',
air:'原摄像头区域仅约 240 × 180 像素，手部与人脸、骨架线重叠。原演示标为书写的 528 帧中，两版只更新了 40 和 54 帧。多数笔画仍然缺失，不能用这段视频证明识别已经可靠。',
pro:'原演示使用单指画圆。这里显示最近 18 帧的光标移动路径，虚线仅表示悬停轨迹。两个版本均未落笔。'};
function update(){
    const name=select.value, pair=data[name], stop=Number(range.value);
    const [t,,,,,on]=pair[0].frames[stop];
    document.querySelector('#time').textContent=(t/1000).toFixed(2)+' 秒 · 第 '+(stop+1)+' 帧'+(on===null?'':on?' · 原演示书写中':' · 原演示停笔');
    document.querySelector('main').innerHTML=pair.map((v,k)=>{
        const color=k?'#007765':'#a15226';
        const frames=v.frames.slice(0,stop+1), cursor=frames.at(-1)[1];
        const strokes=new Map();
        for(const [time,c,ink,id] of frames){
            if(!ink)continue;
            if(!strokes.has(id))strokes.set(id,[]);
            strokes.get(id).push(ink);
        }
        const dots=frames.filter(f=>f[4]).map(f=>'<circle cx="'+f[4][0]+'" cy="'+f[4][1]+'" r="2.8" fill="#aab5bd"/>').join('');
        let lines=Array.from(strokes.values(),s=>'<polyline points="'+s.join(' ')+'" />').join('');
        if(name==='pro')lines='<polyline stroke-dasharray="5 5" points="'+frames.slice(-18).map(f=>f[1]).filter(Boolean).join(' ')+'"/>';
        const marker=cursor?'<circle cx="'+cursor[0]+'" cy="'+cursor[1]+'" r="10"/>':'';
        const view=name==='white'?'0 105 450 345':'0 0 560 560';
        return '<article><strong>'+(k?'本次修正':'上个版本')+'　'+strokes.size+' 笔</strong><svg viewBox="'+view+'">'+dots+'<g fill="none" stroke="'+color+'" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">'+lines+marker+'</g></svg></article>';
    }).join('');
    document.querySelector('section').innerHTML=[['近静止位移偏差','still'],['快移位移偏差','fast'],['全部有效帧对的平均偏差','flowError']].map(([label,key])=>'<div>'+label+'<b>'+pair[0].stats[key]+' → '+pair[1].stats[key]+' px</b></div>').join('');
    document.querySelector('#details').textContent=notes[name];
}
select.onchange=()=>{
    range.max=data[select.value][0].frames.length-1;
    range.value=({white:137,air:370,pro:165})[select.value];update();
};
range.oninput=update;
document.querySelector('#next').onclick=()=>{range.stepUp();update()};
document.querySelector('#back').onclick=()=>{range.stepDown();update()};
select.onchange();
</script></html>`;
fs.writeFileSync(root+'/实拍视频笔迹对照.html',html);
