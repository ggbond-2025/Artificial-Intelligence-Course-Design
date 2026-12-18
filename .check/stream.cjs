// Real-time smoke test. Replace only the camera input and observe trackHand/ink.
const fs = require('node:fs');
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const root = process.argv[2];
const url='http://127.0.0.1:8000/你画我猜.html';
const cases=[
    [180005,'line',36,30],[180005,'circle',9,30],[180002,'circle',15,30],
    [190000,'line',36,24],[190003,'circle',30,30],[65006,'line',24,24],
    [235006,'line',24,30],[190005,'line',30,15]
];
if(fs.existsSync(root+'/hands.png')) cases.push(['ok','line',36,30],['fist','line',24,30]);

async function setup(data){
    const pictures={};
    for(const [id,src] of Object.entries(data)){
        const img=new Image();
        img.src=src;
        await img.decode();
        pictures[id]=img;
    }
    const canvas=document.createElement('canvas');
    canvas.width=640; canvas.height=480;
    const context=canvas.getContext('2d');
    navigator.mediaDevices.getUserMedia=async()=>canvas.captureStream(60);
    const original=trackHand;
    let log=null;
    trackHand=(hand,w,h,t)=>{
        original(hand,w,h,t);
        if(log) log.push({t,age:performance.now()-t,hand:!!hand,drawing,n:strokes.length});
    };
    let timer;
    window.feed=(id,x,y)=>{
        context.fillStyle='#888';context.fillRect(0,0,640,480);
        const sample=pictures[id];
        if(!sample)return;
        if(id==='ok'||id==='fist'){
            const [a,b]=id==='ok'?[185,494]:[824,102];
            context.drawImage(sample,a,b,298,298,x-120,y-120,240,240);
        }else context.drawImage(sample,x-150,y-150,300,300);
    };
    timer=setInterval(()=>feed(235000,320,240),40);
    window.playCase=async([index,kind,n,rate])=>{
        clearInterval(timer);
        document.querySelector('#clear').click();
        log=[];
        const start=performance.now(),dt=1000/rate;
        let down,up;
        for(let i=-9;i<10+n+12;i++){
            const t=Math.max(0,(i-9)/n);
            const circle=kind==='circle';
            const dx=circle?80*Math.cos(2*Math.PI*t):210*(t-.5);
            const dy=circle?80*Math.sin(2*Math.PI*t):0;
            if(i===0)down=performance.now();
            if(i===n+10)up=performance.now();
            if(i<0||i>=n+10)feed(235000,320,240);
            else feed(index,320+dx,240+dy);
            await new Promise(resolve=>setTimeout(resolve,Math.max(0,start+(i+10)*dt-performance.now())));
        }
        const all=strokes.flat();
        const span=k=>all.length?Math.round(Math.max(...all.map(p=>p[k]))-Math.min(...all.map(p=>p[k]))):0;
        const row={index,kind,n,rate,backend:fps.textContent.split(' · ').at(-1),log,down,up,
            lines:strokes.length,w:span(0),h:span(1),released:!drawing};
        log=null;
        return row;
    };
}

async function main(){
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge',
        args:['--use-fake-device-for-media-stream']});
    try{
        const images={};
        for(const id of new Set([235000,...cases.map(c=>c[0])])){
            const file=typeof id==='number'?'h'+id+'.jpg':'hands.png';
            images[id]='data:image/'+(file.endsWith('jpg')?'jpeg':'png')+';base64,'+
                fs.readFileSync(root+'/'+file).toString('base64');
        }
        // Prime browser/driver caches before timing either version. A cold GPU
        // compilation can trigger the ordinary 10-second CPU watchdog.
        const warmup=await browser.newPage({permissions:[]});
        await warmup.goto(url);
        await warmup.evaluate(setup,images);
        await warmup.click('#camera');
        await warmup.waitForFunction(()=>fps.textContent && !cursor.hidden);
        console.log('warmup',await warmup.locator('#fps').innerText());
        await warmup.close();
        const result=[];
        for(const baseline of [true,false]){
            const page=await browser.newPage({permissions:[]});
            const errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            const path=baseline?root+'/baseline-page-1218.html':'你画我猜.html';
            await page.route('**/*.html',r=>r.fulfill({path,contentType:'text/html; charset=utf-8'}));
            await page.goto(url);
            await page.evaluate(setup,images);
            await page.click('#camera');
            await page.waitForFunction(()=>fps.textContent && !cursor.hidden);
            const rows=[];
            for(const spec of cases){
                const row=await page.evaluate(spec=>playCase(spec),spec);
                rows.push(row);
                console.log(baseline?'old':'new',spec.join('/'),row.backend,row.log.length,row.lines,row.w,row.h,row.released);
            }
            await page.click('#camera');
            await page.close();
            assert.deepEqual(errors,[]);
            result.push(rows);
        }
        assert.equal(new Set(result.flat().map(r=>r.backend)).size,1,'Mixed backends, rerun for fair timing');
        fs.writeFileSync(root+'/stream.json',JSON.stringify(result));
        for(const r of result[1]){
            assert.ok(r.log.some(x=>x.hand));
            if([65006,235006,'fist'].includes(r.index))assert.equal(r.lines,0);
            if(r.index===180005&&r.kind==='line')assert.ok(r.w>190);
            assert.ok(r.released);
        }
    }finally{await browser.close();}
}
main();
