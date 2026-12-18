// Generate paired VIDEO landmark traces with the project's real MediaPipe worker.
const fs = require('node:fs');
const {chromium} = require('playwright-core');
const [, , root, split] = process.argv;
const inputs = JSON.parse(fs.readFileSync(root+'/photos.json'));
if (fs.existsSync(root+'/hands.png')) {
    for (const [label,x,y] of [['ok',185,494],['fist',824,102],['palm',824,494]])
        inputs.push({index:label,label,x,y,split:'dev'});
}
async function capture() {
    const browser = await chromium.launch({channel:process.env.BROWSER || 'msedge',
        args:['--use-fake-device-for-media-stream']});
    try {
        const page = await browser.newPage();
        await page.goto('http://127.0.0.1:8000/你画我猜.html');
        console.log(await page.evaluate(async () => {
            const worker = new Worker('./hand-worker.js');
            window.detect = data => new Promise((ok,fail) => {
                worker.onerror = fail;
                worker.onmessage = ({data}) => data.error ? fail(Error(data.error)) : ok(data);
                worker.postMessage(data,data.frame ? [data.frame] : []);
            });
            window.clock = 0;
            return detect({allowGPU:true,options:{baseOptions:{modelAssetPath:'./vendor/mediapipe/hand_landmarker.task'},
                runningMode:'VIDEO',numHands:1,minTrackingConfidence:0.4}});
        }));
        const results = [];
        for (const item of inputs.filter(r=>r.split===split)) {
            const data = fs.readFileSync(root+'/'+(item.x ? 'hands.png' : 'h'+item.index+'.jpg')).toString('base64');
            const traces = await page.evaluate(async ({item,data})=>{
                const canvas = document.createElement('canvas');
                canvas.width=640; canvas.height=480;
                const context=canvas.getContext('2d');
                const img=new Image();
                img.src='data:image/'+(item.x?'png':'jpeg')+';base64,'+data;
                await img.decode();
                const crop=item.x?[item.x,item.y,298,298]:[0,0,img.width,img.height];
                const variants=[['normal',item.x?240:300,1],['dim',220,.6],['large',350,1.22]];
                if (item.label==='ok') variants.push(['line',300,1],['fast',300,1],['circle',300,1],['occluded',280,1]);
                const rows=[];
                for(const [kind,size,light] of variants){
                    const frames=[];
                    const n=({line:36,fast:9,circle:30,occluded:24})[kind]||0;
                    for(let i=-1;i<=n+7;i++){
                        const t=Math.max(0,i-7)/(n||1);
                        const circle=kind==='circle'||kind==='fast';
                        const dx=circle?80*Math.cos(t*2*Math.PI):n?210*(t-.5):0;
                        const dy=circle?80*Math.sin(t*2*Math.PI):0;
                        context.fillStyle='#888';
                        context.fillRect(0,0,640,480);
                        if(i>=0){
                            context.filter='brightness('+light+')';
                            context.drawImage(img,...crop,320+dx-size/2,240+dy-size/2,size,size);
                            context.filter='none';
                            if(kind==='occluded'&&i>=16&&i<=18) context.fillRect(284,100,64,280);
                        }
                        const start=performance.now();
                        const {hand}=await detect({frame:await createImageBitmap(canvas),time:clock+=33});
                        if(i>=0) frames.push({dx,dy,ms:performance.now()-start,hand:hand?.map(({x,y,z})=>({x,y,z}))});
                    }
                    rows.push({...item,kind,frames});
                }
                return rows;
            },{item,data});
            results.push(...traces);
            console.log(item.index,item.label,traces.map(t=>t.frames.filter(f=>f.hand).length).join('/'));
        }
        fs.writeFileSync(root+'/'+split+'.json',JSON.stringify(results));
    } finally { await browser.close(); }
}
capture();
