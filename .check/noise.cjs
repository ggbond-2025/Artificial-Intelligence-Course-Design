const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
function stress(){
    // Stationary hand, variable sensor error, motion, sudden stop, slow drag, turn.
    // Optional neighboring landmarks share the true movement, with independent errors.
    const results=[];
    for(const rate of [12,20,30,50]){
        for(const noise of [3,9,14]){
            let seed=1163;
            const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5)*2;
            const still=[],tracking=[],lateral=[],stop=[];
            for(let i=0;i<12;i++){
                resetHand();strokes.length=0;
                let time=0,last;
                for(let n=0;n<rate*3;n++){
                    const t=n/rate;
                    const goal=110+Math.max(0,Math.min(1,t-1))*300;
                    const x=goal+rand()*noise, y=240+rand()*noise;
                    time+=1000/rate*(1+.24*rand());
                    const h=[];
                    const point=(a,b)=>({x:.5+(280-a)*.75/560,y:b/560});
                    h[8]=point(x,y);
                    h[4]=point(x+9,y+8);
                    h[7]=point(goal+rand()*noise*.4,265+rand()*noise*.4);
                    h[6]=point(goal+rand()*noise*.3,290+rand()*noise*.3);
                    h[5]=point(goal+rand()*noise*.2,320+rand()*noise*.2);
                    h[17]=point(goal-90,320);
                    trackHand(h,640,480,time);
                    if(t>.4&&t<1)still.push(position.x-last.x,position.y-last.y);
                    if(t>1&&t<2){
                        tracking.push(goal-position.x);
                        lateral.push(position.y-240);
                    }
                    if(t>2.25)stop.push(position.x-last.x,position.y-last.y);
                    last={...position};
                }
            }
            const rms=a=>+Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length).toFixed(2);
            results.push({rate,noise,still:rms(still),tracking:rms(tracking),lateral:rms(lateral),stop:rms(stop)});
        }
    }
    function sequence(points,flex=false){
        resetHand();strokes.length=0;
        return points.map(([x,y,ratio=.2],i)=>{
            const h=[];
            h[5]={x:.5,y:.6};h[17]={x:.625,y:.6};
            h[8]={x:.5+(280-x)*.75/560,y:y/560};
            h[4]={x:h[8].x,y:h[8].y+ratio/6};
            if(flex){
                const baseX=100+(flex==='pivot'?Math.sin(i*.5)*27:0);
                h[5]={x:.5+(280-baseX)*.75/560,y:.6};
                h[17]={x:h[5].x+.125,y:.6};
                h[6]={x:h[5].x,y:.5};
                h[7]={x:(h[5].x+h[8].x)*.5,y:.45};
            }
            trackHand(h,640,480,i*33);
            return Math.round(position.x);
        });
    }
    const rest=Array.from({length:12},()=>[100,200]);
    const flex=sequence([...rest,...Array.from({length:9},(_,i)=>[100+5*(i+1),200])],true);
    const pivot=sequence(rest,'pivot');
    const tremor=sequence([...rest,...Array.from({length:16},(_,i)=>[100+(i%2?9:-9),200])]).slice(-12);
    const diagonal=sequence([...rest,...Array.from({length:16},(_,i)=>[100+4*(i+1),200+4*(i+1)])]);
    const slow=sequence([...rest,...Array.from({length:24},(_,i)=>[100+2*(i+1),200])]);
    const spike=sequence([...rest,[180,200],[100,200]]);
    const burst=sequence([...rest,[118,200],[136,200],[154,200],[172,200]]);
    const hover=rest.map(([x,y])=>[x,y,1]);
    const flutter=sequence([...hover,...Array.from({length:20},(_,i)=>[100+[8,-8,-8,8][i%4],200,i%2?.41:.35])]);
    return {results,tremor,pivot,flex:flex.at(-1),diagonal:diagonal.at(-1),slow:slow.at(-1),spike:spike.at(-2),burst:burst.slice(-4),flutter:flutter.slice(-6)};
}
(async()=>{
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge'});
    try{
        const p=await browser.newPage();
        await p.goto(pathToFileURL(process.argv[2]||'你画我猜.html').href);
        const {results,...other}=await p.evaluate(stress);
        console.table(results);console.log(other);
        assert.ok(other.pivot.every(x=>Math.abs(x-100)<3),'finger stays put when wrist turns');
        assert.ok(other.flex>=139,'finger moves independently of the knuckle');
        assert.ok(results.every(r=>r.still<r.noise*.32&&r.stop<r.noise*.35),'noise while still or after stopping');
        assert.ok(results.every(r=>r.tracking<r.noise+5),'moving lag');
        assert.ok(Math.max(...other.tremor)-Math.min(...other.tremor)<=5,'oscillating tip');
        assert.ok(other.slow>=145,'slow drag');
        assert.ok(other.diagonal>=161,'diagonal drag');
        assert.ok(other.spike<=120,'visible isolated spike');
        assert.ok(other.burst.at(-1)>=168,'fast drag');
        assert.ok(Math.max(...other.flutter)-Math.min(...other.flutter)<8,'unconfirmed pinch must not reset hover smoothing');
    }finally{await browser.close()}
})();
