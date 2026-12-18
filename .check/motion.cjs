// Synthetic trajectories have exact ground truth. No camera or image files required.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

function motion(){
    function run(samples, rate=30) {
        document.querySelector('#clear').click();
        let time=0;
        const path=[];
        for(const [x,y,ratio=.2,dt=1000/rate] of samples){
            time+=dt;
            let hand;
            if(x!=null){
                hand=[];
                hand[5]={x:.5,y:.5};
                hand[17]={x:.625,y:.5};
                hand[8]={x:.5+(280-x)*.75/560,y:y/560};
                hand[4]={x:hand[8].x,y:hand[8].y+ratio/6};
            }
            trackHand(hand,640,480,time);
            path.push(strokes.at(-1)?.at(-1));
        }
        return {path,strokes:structuredClone(strokes)};
    }
    const start=[[100,200],[100,200],[105,200]];
    const samples={
        open:[...start,[110,200,1.2],[140,200],[150,200]],
        lost:[...start,[],[190,200],[195,200]],
        near:[...start,[],[116,200],[121,200]],
        fast:[...start,[145,200],[185,200],[],[270,200],[310,200]],
        spike:[...start,[115,200],[157,265],[135,200],[145,200]],
        restart:[[70,150,.9],[98,150],[108,150],[118,150]],
        partial:[...start,[115,200,.62],[125,200,.4]],
        long:[...start,[],[105,200,.2,200],[110,200]]
    };
    const cases=Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,run(v).strokes]));
    const metrics={};
    const rms=values=>Math.sqrt(values.reduce((s,x)=>s+x*x,0)/values.length);
    for(const rate of [15,24,30,60]){
        const errors={still:[],across:[],along:[],turn:[],end:[],roughness:[]};
        const count=rate*2;
        for(let seed=1;seed<=20;seed++){
            let state=seed*13441;
            function noise(){
                state=(Math.imul(1664525,state)+1013904223)>>>0;
                return (state/4294967296-.5)*6;
            }
            const points=[],truth=[];
            for(let i=0;i<=count*2;i++){
                const x=85+Math.min(count,Math.max(0,i-count))*360/count;
                truth.push(x);
                points.push([x+noise(),220+noise(),.24,1000/rate*(1+.05*noise())]);
            }
            const {path}=run(points,rate);
            for(let i=8;i<path.length;i++){
                if(i<count)errors.still.push(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
                if(i>count+3){
                    errors.across.push(path[i][1]-220);
                    errors.along.push(path[i][0]-truth[i]);
                    errors.roughness.push(path[i][1]-2*path[i-1][1]+path[i-2][1]);
                }
            }
            errors.end.push(path.at(-1)[0]-445);
            const steps=Math.round(rate*.4);
            const angle=Array.from({length:steps*2+1},(_,i)=>[
                80+200*Math.min(i/steps,1)+noise(),120+200*Math.max(0,i/steps-1)+noise()]);
            const corner=run(angle,rate).path[steps];
            errors.turn.push(Math.hypot(corner[0]-280,corner[1]-120));
        }
        metrics[rate]=Object.fromEntries(Object.entries(errors).map(([k,v])=>[k,+rms(v).toFixed(3)]));
    }
    return {cases,metrics};
}

async function main(){
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge'});
    try{
        const page=await browser.newPage();
        await page.goto(pathToFileURL(process.argv[2]||'你画我猜.html').href);
        const {metrics,cases}=await page.evaluate(motion);
        console.table(metrics);
        console.log(JSON.stringify(cases,(k,v)=>typeof v==='number'?+v.toFixed(1):v));
        const tests={
            '明确张开一帧后不能连笔':cases.open.length===2,
            '慢速丢手后换位置不能连笔':cases.lost.length===2,
            '短暂漏检后沿原方向续笔':cases.fast.length===1 && cases.near.length===1,
            '拒绝单帧横向跳点':cases.spike.flat().every(([,y])=>Math.abs(y-200)<20),
            '悬停不能拖动新笔起点':cases.restart[0][1][0]>103,
            '弱松开容错':cases.partial.length===1,
            '超时断笔':cases.long.length===2,
            '静止笔迹减抖':metrics[30].still<.55,
            '直线平稳':metrics[30].roughness<1.2,
            '直线跟手':metrics[30].along<5,
            '快速转角':metrics[30].turn<6
        };
        console.log(tests);
        assert.deepEqual(Object.keys(tests).filter(k=>!tests[k]),[]);
    } finally { await browser.close(); }
}
main();
