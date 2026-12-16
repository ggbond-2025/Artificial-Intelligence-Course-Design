const {chromium}=require("playwright-core");
const {pathToFileURL}=require("url");
(async function(){
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
const page=await browser.newPage();
page.on("pageerror",console.error);
await page.goto(pathToFileURL("你画我猜.html").href);
const box=await page.locator("canvas").boundingBox();
for(const strokes of [
[[[15,45],[50,12],[85,45],[15,45],[15,85],[85,85],[85,45]],[[43,85],[43,60],[57,60],[57,85]]],
[[[50,10],[61,38],[92,38],[68,57],[77,88],[50,70],[23,88],[32,57],[8,38],[39,38],[50,10]]],
[[[10,50],[15,34],[30,20],[50,15],[70,20],[85,34],[90,50],[10,50]],[[50,50],[50,84],[45,90],[38,89],[35,83]]],
[[[12,50],[24,34],[40,29],[57,32],[75,50],[91,32],[91,68],[75,50],[58,67],[39,72],[23,64],[12,50]],[[28,46],[31,46]]]
]){
for(const line of strokes){
for(let i=0;i<line.length;i++){
const [x,y]=line[i];await page.mouse.move(box.x+x*box.width/100,box.y+y*box.height/100);
if(!i)await page.mouse.down();
}
await page.mouse.up();
}
await page.waitForTimeout(100);
console.log(await page.locator("#guess").innerText(),await page.locator("#results").textContent());
await page.click("#undo");console.log("undo",await page.evaluate("strokes.length"));
await page.click("#clear");console.log("clear",await page.locator("#guess").innerText());
}
}finally{await browser.close()}
})();
