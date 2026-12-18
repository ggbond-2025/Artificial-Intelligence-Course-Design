// Pair the actual page outputs against source-app cues, never used as inputs.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const [, ,root,clip,tag='run']=process.argv;
const frames=JSON.parse(fs.readFileSync(root+'/'+clip+'.json'));
const flow=JSON.parse(fs.readFileSync(root+'/'+clip+'-flow.json'));
function play(rows){
    resetHand();strokes.length=0;
    let previous=null;
    const log=rows.map(({hand,t,on,ref})=>{
        const raw=hand?[280+(0.5-hand[8].x)*560*4/3,hand[8].y*560]:null;
        trackHand(hand,640,480,t);
        const ink=strokes.at(-1)?.at(-1);
        const update=ink&&ink!==previous;
        previous=ink;
        return {t,on,ref,raw,cursor:position&&!cursor.hidden?[position.x,position.y]:null,
            down:drawing,ink,update:!!update,count:strokes.length};
    });
    return {log,strokes};
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mean=a=>a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2):null;
const q=(a,x)=>a.length?+a.slice().sort((a,b)=>a-b)[Math.floor((a.length-1)*x)].toFixed(2):null;
function score({log,strokes}){
    const still=[],fast=[],motionError=[],refErr=[],cursorLag=[],drawStill=[];
    for(let i=1;i<log.length;i++){
        const a=log[i-1],b=log[i],v=flow[i];
        if(b.cursor&&b.ref)refErr.push(distance(b.cursor,b.ref));
        if(!a.cursor||!b.cursor||!v||!a.raw||!b.raw)continue;
        const d=b.cursor.map((p,k)=>p-a.cursor[k]);
        const speed=Math.hypot(...v);
        const error=distance(d,v);
        motionError.push(error);
        if(speed<1.5){
            still.push(error);
            if(b.on)drawStill.push(error);
        }
        if(speed>7){
            fast.push(error);
            cursorLag.push(v.reduce((s,x,k)=>s+x*(b.raw[k]-b.cursor[k]),0)/speed);
        }
    }
    const on=log.filter(f=>f.on);
    const matched=log.filter(f=>f.ref&&f.update);
    const e=matched.map(f=>distance(f.ink,f.ref));
    const raw=matched.map(f=>distance(f.raw,f.ref));
    const motion=[],jitter=[],turns=[],lags=[],excess=[],steps=[];
    for(let i=1;i<matched.length;i++){
        const a=matched[i-1],b=matched[i],c=matched[i+1];
        if(b.t-a.t>155||b.count!==a.count)continue;
        const length=distance(a.ref,b.ref);
        steps.push(distance(a.ink,b.ink));
        if(length>=9){
            motion.push(distance(b.ref,b.ink));
            lags.push(((b.ref[0]-b.ink[0])*(b.ref[0]-a.ref[0])+(b.ref[1]-b.ink[1])*(b.ref[1]-a.ref[1]))/length);
        }
        if(!c||c.t-b.t>155||c.count!==b.count)continue;
        const residual=p=>p.ink.map((x,k)=>x-p.ref[k]);
        const prev=residual(a),now=residual(b),next=residual(c);
        jitter.push(Math.hypot(...now.map((x,k)=>x-(prev[k]+next[k])/2)));
        const off=(a,b,c)=>distance(a,b)+distance(b,c)-distance(a,c);
        excess.push(Math.max(0,off(a.ink,b.ink,c.ink)-off(a.ref,b.ref,c.ref)));
        if(off(a.ref,b.ref,c.ref)>5)turns.push(distance(b.ink,b.ref));
    }
    const delays=[];
    for(let i=0;i<log.length;i++){
        if(!log[i].on||log[i-1]?.on)continue;
        let j=i;
        while(log[j]?.on)j++;
        if(j-i>=4)delays.push(log.slice(i,j).find(f=>f.update)?.t-log[i].t);
    }
    return {frames:log.length,on:on.length,detected:on.filter(f=>f.raw).length,draw:on.filter(f=>f.update).length,
        falseInk:log.filter(f=>!f.on&&f.update).length,strokes:strokes.length,marks:matched.length,
        error:mean(e),raw:mean(raw),p90:q(e,.9),lag:mean(lags),moving:mean(motion),turn:mean(turns),
        jitter:mean(jitter),excess:mean(excess),step90:q(steps,.9),delays,
        stillN:still.length,still:mean(still),still90:q(still,.9),drawStill:mean(drawStill),fastN:fast.length,
        fast:mean(fast),flowError:mean(motionError),cursorLag:mean(cursorLag),refN:refErr.length,refErr:mean(refErr)};
}
async function main(){
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge'});
    try{
        const p=await browser.newPage();
        const pair=[];
        for(const file of [root+'/你画我猜.html','你画我猜.html']){
            await p.goto(pathToFileURL(file).href);
            const result=await p.evaluate(play,frames);
            pair.push({...result,stats:score(result)});
        }
        console.log(clip,pair.map(r=>r.stats));
        fs.writeFileSync(root+'/'+clip+'-'+tag+'.json',JSON.stringify(pair));
        const [a,b]=pair.map(r=>r.stats);
        assert.ok(b.draw>=a.draw&&b.falseInk<=a.falseInk,'ink agreement');
        if(clip==='air')assert.ok(b.draw>a.draw,'recover missed writing');
        assert.ok(b.still<a.still,'stable cursor near stationary image features');
        assert.ok(b.flowError<a.flowError,'match local motion');
        if(a.marks>=30) {
            assert.ok(b.lag<a.lag,'along-stroke lag');
            assert.ok(b.jitter<a.jitter,'along-stroke stability');
        }
    }finally{await browser.close()}
}
main();
