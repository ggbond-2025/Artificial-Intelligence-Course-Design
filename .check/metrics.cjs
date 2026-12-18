// Summarize only matched traces for position errors. Use separate coverage counts.
const fs=require('node:fs');
const root=process.argv[2];
const read=name=>JSON.parse(fs.readFileSync(root+'/'+name+'.json'));
const mean=a=>+(a.reduce((s,x)=>s+x,0)/a.length).toFixed(2);
const quantile=(a,q)=>a.length?+a.slice().sort((a,b)=>a-b)[Math.ceil(q*a.length)-1].toFixed(2):null;
for(const split of ['dev','validation']){
    const traces=read(split);
    const pair=read(split+'-final');
    console.log(split,traces.length,'frames',traces.flatMap(r=>r.frames).length);
    for(const kind of ['line','circle','fast','occluded']){
        const indices=pair[0].map((r,i)=>i).filter(i=>pair.every(rows=>rows[i].kind===kind&&rows[i].errors.length));
        console.log(kind,indices.length,pair.map(rows=>{
            const errors=indices.flatMap(i=>rows[i].errors);
            return {mean:mean(errors),p95:quantile(errors,.95),end:mean(indices.map(i=>rows[i].errors.at(-1)))};
        }));
    }
    for(const [version,rows] of pair.entries()){
        const stable=rows.filter(r=>r.total===8 && r.label==='ok' && r.lines);
        console.log(version,'start (frame index)',mean(stable.map(r=>r.first)),'static misses',
            rows.filter(r=>r.total===8&&r.label==='ok'&&!r.lines).map(r=>r.index+':'+r.kind));
    }
}
for(const [version,rows] of read('stream').entries()){
    console.log('stream',version);
    const logs=rows.flatMap(r=>r.log);
    const dt=rows.flatMap(r=>r.log.slice(1).map((p,i)=>p.t-r.log[i].t));
    const delay=logs.map(p=>p.age);
    const onset=rows.filter(r=>!['fist',65006,235006].includes(r.index)).map(r=>{
        const p=r.log.find(p=>p.drawing && p.t>=r.down && p.t<r.up);
        return p?Math.round(p.t+p.age-r.down):null;
    });
    console.log('frames',logs.length,'interval median/p95',quantile(dt,.5),quantile(dt,.95),
        'age median/p95',quantile(delay,.5),quantile(delay,.95),'first ink ms',onset);
}
