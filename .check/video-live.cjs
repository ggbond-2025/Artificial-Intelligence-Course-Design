// Drive the actual page at the recording's original frame times.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const root=process.argv[2];
const url='http://127.0.0.1:8000/你画我猜.html';
const assert=require('node:assert/strict');
async function replay(){
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge',
        args:['--use-fake-device-for-media-stream']});
    try{
        const out=[];
        for(const old of (process.env.CURRENT_ONLY ? [false] : [true,false])){
            const page=await browser.newPage({permissions:[]});
            const path=old?root+'/你画我猜.html':'你画我猜.html';
            const body=fs.readFileSync(path);
            await page.route('**/*.html',r=>r.fulfill({body,contentType:'text/html; charset=utf-8'}));
            await page.goto(url);
            const errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            await page.evaluate(async src=>{
                const c=document.createElement('canvas');
                c.width=640;c.height=480;
                const ctx=c.getContext('2d');
                navigator.mediaDevices.getUserMedia=async()=>c.captureStream(60);
                window.draw=img=>ctx.drawImage(img,0,0,640,480);
                const img=new Image();
                img.src='data:image/png;base64,'+src;
                await img.decode();
                window.warm=setInterval(()=>draw(img),33);
                const original=trackHand;
                window.seen=0;
                trackHand=(h,w,l,t)=>{
                    original(h,w,l,t);seen++;
                    if(window.videoLog){
                        const now=performance.now();
                        videoLog.push({t:t-startedAt,age:now-t,hand:!!h,n:strokes.length,
                            count:strokes.at(-1)?.length,down:drawing});
                    }
                };
            },fs.readFileSync(root+'/white/0.png').toString('base64'));
            await page.click('#camera');
            await page.waitForFunction(()=>!session||seen>8&&fps.textContent,null,{timeout:45000});
            assert.ok(await page.evaluate(()=>!!session),await page.locator('#hint').innerText());
            console.log(old?'previous':'current',await page.locator('#fps').textContent());
            for(const name of process.argv.slice(3)){
                const folder=root+'/'+name;
                const frames=JSON.parse(fs.readFileSync(folder+'/frames.json'));
                await page.evaluate(()=>window.images=[]);
                for(let i=0;i<frames.length;i+=32){
                    const batch=frames.slice(i,i+32).map((f,k)=>fs.readFileSync(folder+'/'+(i+k)+'.png').toString('base64'));
                    await page.evaluate(async src=>{
                        const batch=await Promise.all(src.map(async s=>{
                            const img=new Image();img.src='data:image/png;base64,'+s;
                            await img.decode();return createImageBitmap(img);
                        }));
                        images.push(...batch);
                    },batch);
                }
                const data=await page.evaluate(async times=>{
                    clearInterval(warm);
                    document.querySelector('#clear').click();
                    window.videoLog=[];
                    window.startedAt=performance.now();
                    const sent=[];
                    for(let i=0;i<times.length;i++){
                        const wait=times[i]-(performance.now()-startedAt);
                        if(wait>0)await new Promise(r=>setTimeout(r,wait));
                        draw(images[i]);sent.push(performance.now()-startedAt);
                    }
                    await new Promise(r=>setTimeout(r,300));
                    const log=videoLog;
                    window.videoLog=null;
                    images.forEach(i=>i.close());
                    return {log,sent,lines:strokes,backend:fps.textContent.split(' · ').at(-1)};
                },frames.map(r=>r.t));
                const q=(a,k)=>Math.round(a.sort((x,y)=>x-y)[Math.floor(k*a.length)]*10)/10;
                const age=data.log.map(x=>x.age);
                const intervals=data.log.slice(1).map((p,i)=>p.t-data.log[i].t);
                console.log(name,data.backend,'frames',age.length,'age',q(age,.5),q(age,.95),'interval',
                    q(intervals,.5),q(intervals,.95),'strokes',data.lines.map(s=>s.length));
                assert.ok(data.log.some(f=>f.hand));
                assert.deepEqual(errors,[]);
                out.push({old,name,bytes:body.length,...data});
            }
            await page.click('#camera');
            await page.close();
        }
        fs.writeFileSync(root+(process.env.CURRENT_ONLY?'/live-current.json':'/live.json'),JSON.stringify(out));
        assert.equal(new Set(out.map(x=>x.backend)).size,1,'inconsistent backends');
    }finally{await browser.close()}
}
replay();
