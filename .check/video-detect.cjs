// Run every decoded frame through the local VIDEO worker, retaining source time.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const root=process.argv[2];
(async()=>{
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge',args:['--use-fake-device-for-media-stream']});
    try{
        const p=await browser.newPage();
        await p.goto('http://127.0.0.1:8000/你画我猜.html');
        for(const name of process.argv.slice(3)){
            const folder=root+'/'+name;
            const rows=JSON.parse(fs.readFileSync(folder+'/frames.json'));
            console.log(name,await p.evaluate(async ()=>{
                window.worker=new Worker('./hand-worker.js');
                window.detect=data=>new Promise((resolve,reject)=>{
                    worker.onerror=reject;
                    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
                    worker.postMessage(data,data.frame?[data.frame]:[]);
                });
                return detect({allowGPU:true,options:{baseOptions:{modelAssetPath:'./vendor/mediapipe/hand_landmarker.task'},
                    runningMode:'VIDEO',numHands:1,minTrackingConfidence:.4}});
            }));
            for(let i=0;i<rows.length;i+=32){
                const batch=rows.slice(i,i+32).map(({t},k)=>({t,src:fs.readFileSync(folder+'/'+(i+k)+'.png').toString('base64')}));
                const results=await p.evaluate(async batch=>{
                    const c=document.createElement('canvas');
                    c.width=640;c.height=480;
                    const ctx=c.getContext('2d');
                    const out=[];
                    for(const {t,src} of batch){
                        const img=new Image();
                        img.src='data:image/png;base64,'+src;
                        await img.decode();
                        ctx.drawImage(img,0,0,640,480);
                        const {hand}=await detect({frame:await createImageBitmap(c),time:1+t});
                        out.push(hand?.map(({x,y,z})=>({x,y,z}))||null);
                    }
                    return out;
                },batch);
                results.forEach((hand,k)=>rows[i+k].hand=hand);
                if(i%128===0)console.log(name,i,results.filter(Boolean).length);
            }
            await p.evaluate(()=>worker.terminate());
            console.log(name,rows.filter(r=>r.hand).length,'/',rows.length);
            fs.writeFileSync(root+'/'+name+'.json',JSON.stringify(rows));
        }
    }finally{await browser.close()}
})();
