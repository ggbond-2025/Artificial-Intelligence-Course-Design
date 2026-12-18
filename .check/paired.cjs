// Replay identical detections, including missing frames, through each page.
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const [, ,root,split,tag='final']=process.argv;

function replay(rows){
    return rows.map(({index,kind,label,frames})=>{
        resetHand();
        strokes.length=0;
        const points=[];
        let first=-1;
        for(const [i,{hand}] of frames.entries()){
            trackHand(hand,640,480,i*1000/30);
            if(first<0 && drawing) first=i;
            points.push(strokes.at(-1)?.at(-1));
        }
        const all=strokes.flat();
        const range=k=>all.length?Math.max(...all.map(p=>p[k]))-Math.min(...all.map(p=>p[k])):0;
        const w=range(0),h=range(1);
        const circle=kind==='fast'||kind==='circle';
        const covered=circle?w>140&&h>140:w>196;
        const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
        const closed=!circle || (all.length>0 && distance(all[0],all.at(-1))<50);
        const errors=[];
        const origin=points[7];
        if(origin) for(let i=8;i<frames.length;i++){
            const {dx,dy}=frames[i];
            const goal=[origin[0]-(dx-frames[7].dx)*560/480,origin[1]+(dy-frames[7].dy)*560/480];
            errors.push(distance(points[i],goal));
        }
        return {index,kind,label,detected:frames.filter(f=>f.hand).length,total:frames.length,
            first,lines:strokes.length,w,h,covered,closed,errors,paths:structuredClone(strokes),
            complete:covered&&closed&&strokes.length===1};
    });
}

const sum=a=>a.reduce((x,y)=>x+y,0);
const count=(a,test)=>a.filter(test).length;
function summary(rows){
    const groups={};
    for(const r of rows) (groups[r.total===8?(r.label==='ok'?'positive':'negative'):r.kind]??=[]).push(r);
    return Object.fromEntries(Object.entries(groups).map(([name,a])=>{
        const errors=a.flatMap(x=>x.errors);
        return [name,{n:a.length,detected:count(a,r=>r.detected>0),ink:count(a,r=>r.lines),
            multiple:count(a,r=>r.lines>1),full:count(a,r=>r.complete),
            avgError:errors.length?+(sum(errors)/errors.length).toFixed(2):null}];
    }));
}
async function main(){
    const traces=JSON.parse(fs.readFileSync(root+'/'+split+'.json'));
    const browser=await chromium.launch({channel:process.env.BROWSER||'msedge'});
    try{
        const page=await browser.newPage();
        const reports=[];
        for(const file of [root+'/baseline-page-1218.html','你画我猜.html']){
            await page.goto(pathToFileURL(file).href);
            const rows=[];
            for(let i=0;i<traces.length;i+=30) rows.push(...await page.evaluate(replay,traces.slice(i,i+30)));
            reports.push(rows);
            console.table(summary(rows));
            console.log('false ink',rows.filter(x=>x.label!=='ok'&&x.lines).map(x=>[x.index,x.label,x.kind]));
            console.log('fast',rows.filter(x=>x.kind==='fast').map(x=>x.index+'='+[x.w,x.h,x.lines].map(Math.round).join('/')).join(' '));
        }
        fs.writeFileSync(root+'/'+split+'-'+tag+'.json',JSON.stringify(reports));
        const [before,after]=reports.map(summary);
        assert.ok(after.positive.ink>before.positive.ink,'more OK detections');
        assert.ok(after.negative.ink<=before.negative.ink,'no more false strokes');
        assert.ok(after.fast.full>=before.fast.full,'fast circles');
        if(split==='dev' && traces.some(x=>x.index==='ok')){
            assert.equal(reports[1].find(x=>x.index==='ok'&&x.kind==='normal').lines,1);
            assert.equal(reports[1].find(x=>x.index==='fist'&&x.kind==='normal').lines,0);
        }
    }finally{await browser.close();}
}
main();
