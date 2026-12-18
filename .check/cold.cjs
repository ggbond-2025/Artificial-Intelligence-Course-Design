// Measure a fresh browser, without prewarming the worker.
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge',
        args:['--use-fake-device-for-media-stream']});
    try{
        const page=await browser.newPage({permissions:[]});
        if(process.argv[3])await page.route('**/*.html',r=>r.fulfill({path:process.argv[3],contentType:'text/html; charset=utf-8'}));
        await page.goto('http://127.0.0.1:8000/你画我猜.html');
        await page.evaluate(async src=>{
            const image=new Image();
            image.src='data:image/jpeg;base64,'+src;
            await image.decode();
            const canvas=document.createElement('canvas');
            canvas.width=640;canvas.height=480;
            const c=canvas.getContext('2d');
            c.fillStyle='#888';
            let i=0;
            setInterval(()=>{
                c.fillRect(0,0,640,480);
                c.drawImage(image,170+60*Math.sin(i++/16),90,300,300);
            },33);
            navigator.mediaDevices.getUserMedia=async()=>canvas.captureStream(30);
            const epoch=performance.now();
            const elapsed=()=>Math.round(performance.now()-epoch);
            window.stats={events:[],times:[],ages:[]};
            window.Worker=class extends Worker{
                constructor(...args){
                    super(...args);
                    stats.events.push(['start',elapsed()]);
                    this.addEventListener('message',({data})=>{
                        if(data.ready||data.error)stats.events.push([data.ready||data.error,elapsed()]);
                        if(data.time&&!this.first){
                            this.first=true;
                            stats.events.push(['first result',elapsed(),elapsed()-Math.round(data.time-epoch)]);
                        }
                    });
                }
                terminate(){stats.events.push(['stop',elapsed()]);super.terminate()}
            };
            const original=trackHand;
            trackHand=(h,w,l,t)=>{
                original(h,w,l,t);
                if(h){stats.times.push(elapsed());stats.ages.push(Math.round(performance.now()-t));}
            };
        },fs.readFileSync(process.argv[2]).toString('base64'));
        await page.click('#camera');
        await page.waitForFunction(()=>stats.times.length>=40,null,{timeout:60000});
        const {events,times,ages}=await page.evaluate(()=>stats);
        const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
        console.log(events,'first',times[0],'median age',median(ages),'rate',39000/(times[39]-times[0]));
        assert.ok(await page.evaluate(()=>!!strokes.length));
        if(events.some(([name])=>name==='GPU') && process.env.EXPECT_GPU){
            assert.ok(!events.some(([name])=>name==='CPU'),'GPU abandoned before the first cold result');
        }
        await page.click('#camera');
    }finally{await browser.close()}
})();
