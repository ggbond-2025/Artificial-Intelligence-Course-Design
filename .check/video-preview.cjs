const {chromium}=require("playwright-core");
const fs=require("node:fs");
const file=process.argv[2];
(async()=>{
 const b=await chromium.launch({channel:"msedge"});
 try{
 const p=await b.newPage();
 await p.goto('http://127.0.0.1:8000/你画我猜.html');
 await p.route('**/clip',r=>r.fulfill({path:file}));
 const result=await p.evaluate(async gif=>{
    const blob=await (await fetch('/clip')).blob();
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    let n,w,h,read,duration;
    if(gif){
        const bytes=await blob.arrayBuffer();
        const decoder=new ImageDecoder({data:bytes,type:'image/gif'});
        await decoder.tracks.ready;
        n=decoder.tracks.selectedTrack.frameCount;
        const {image}=await decoder.decode({frameIndex:0});
        w=image.displayWidth;h=image.displayHeight;
        read=async i=>(await decoder.decode({frameIndex:Math.floor(n*i/16)})).image;
    }else{
        const v=document.createElement('video');
        v.src=URL.createObjectURL(blob);
        v.pause();
        if(!v.readyState)await new Promise(r=>v.onloadedmetadata=r);
        duration=v.duration;
        w=v.videoWidth;h=v.videoHeight;
        read=async i=>{v.currentTime=duration*(i+.4)/16;await new Promise(r=>v.onseeked=r);return v};
    }
    c.width=1280;c.height=4*Math.round(h/w*320);
    for(let i=0;i<16;i++)ctx.drawImage(await read(i),i%4*320,Math.floor(i/4)*c.height/4,320,c.height/4);
    return {n,w,h,duration,url:c.toDataURL('image/jpeg',.9)};
 },file.endsWith('.gif'));
 const {url,...stats}=result;
 console.log(stats);
 fs.writeFileSync(file+'.jpg',Buffer.from(url.split(',')[1],'base64'));
 }finally{await b.close()}
})();
