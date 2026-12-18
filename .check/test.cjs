const {chromium} = require("playwright-core");
const {pathToFileURL} = require("node:url");
const assert = require("node:assert/strict");

const pictures = {
    房子: [[[15,45],[50,12],[85,45],[15,45],[15,85],[85,85],[85,45]],[[43,85],[43,60],[57,60],[57,85]]],
    星星: [[[50,10],[61,38],[92,38],[68,57],[77,88],[50,70],[23,88],[32,57],[8,38],[39,38],[50,10]]],
    雨伞: [[[10,50],[15,34],[30,20],[50,15],[70,20],[85,34],[90,50],[10,50]],[[50,50],[50,84],[45,90],[38,89],[35,83]]],
    鱼: [[[12,50],[24,34],[40,29],[57,32],[75,50],[91,32],[91,68],[75,50],[58,67],[39,72],[23,64],[12,50]],[[28,46],[31,46]]],
    皇冠: [[[15,76],[8,24],[32,48],[50,10],[68,48],[92,24],[85,76],[15,76]]],
    帆船: [[[8,65],[92,65],[77,85],[24,85],[8,65]],[[50,65],[50,10],[86,57],[50,57]]],
    杯子: [[[15,18],[72,18],[69,76],[59,85],[28,85],[18,76],[15,18]],[[72,29],[87,30],[93,45],[89,59],[70,64]]]
};

async function drawMouse(page, lines) {
    const box = await page.locator("canvas").boundingBox();
    for (const line of lines) {
        for (let i = 0; i < line.length; i++) {
            const [x,y] = line[i];
            await page.mouse.move(box.x+x*box.width/100, box.y+y*box.height/100);
            if (i === 0) await page.mouse.down();
        }
        await page.mouse.up();
    }
}

// 在 640×480 视频中生成掌宽 80 像素的模拟关键点，调用网页实际的轨迹处理函数。
function installReplay() {
    window.frame = function(x, y, ratio, palm = 80, time) {
        const hand = [];
        hand[5] = {x:0.5, y:0.5};
        hand[17] = {x:0.5+palm/640, y:0.5};
        hand[8] = {x:(560-x*4.8)/640, y:y/100};
        hand[4] = {x:hand[8].x, y:hand[8].y+ratio*palm/480};
        trackHand(hand, 640, 480, time);
    };
    window.replay = function(lines) {
        for (const line of lines) {
            const start = line[0];
            for (let i = 0; i < 8; i++) frame(...start, 0.7);
            frame(...start, 0.2);
            frame(...start, 0.2);
            for (let i = 1; i < line.length; i++) {
                const [x,y] = line[i-1];
                const [a,b] = line[i];
                for (let step = 1; step <= 8; step++) {
                    frame(x+(a-x)*step/8, y+(b-y)*step/8, 0.2);
                }
            }
            frame(...line.at(-1), 0.7);
            frame(...line.at(-1), 0.7);
        }
    };
}

async function checkContinuity(page) {
    const results = await page.evaluate(() => {
        function run(sequence) {
            document.querySelector("#clear").click();
            for (const [time,x,ratio=0.2] of sequence) {
                if (x == null) trackHand(null,640,480,time);
                else frame(x,50,ratio,80,time);
            }
            return strokes.map(s => s.map(([x]) => Math.round(x)));
        }
        const start = [[0,20],[33,20],[66,25]];
        return {
            close:run([[0,20,.35],[33,20,.34]]).length,
            jitter:run([[0,20,.4],[33,20,.32],[66,20,.41]]).length,
            missing:run([...start,[99],[132],[165,35,.43],[198,40,.35]]).map(s=>s.length),
            briefOpen:run([...start,[99,28,.61],[132,32,.42]]).map(s=>s.length),
            stalled:run([...start,[400,28],[433,28]]).length,
            far:run([...start,[99],[132,80],[165,80]]).length,
            timeout:run([...start,[99],[320,30],[353,30]]).length,
            released:run([...start,[99],[132,30,.7],[165,32,.7],[198,35],[231,35]]).length,
            edge:run([[0,95],[33,95],[66,101],[99,96],[132,94]]).length,
            fast:run([[0,20],[33,40],[66,70]])[0],
            shake:run([[0,20],[33,20],[66,20.5]])[0].at(-1)
        };
    });
    console.log("连续性回放", results);
    assert.equal(results.close,1);
    assert.equal(results.jitter,0);
    assert.deepEqual(results.missing,[4]);
    assert.deepEqual(results.briefOpen,[3]);
    assert.equal(results.stalled,2);
    assert.equal(results.far,2);
    assert.equal(results.timeout,2);
    assert.equal(results.released,2);
    assert.equal(results.edge,1);
    assert.equal(results.fast[0],112);
    assert.ok(results.fast.at(-1)>370);
    assert.ok(results.shake<114);
    await page.click("#clear");
    await page.evaluate(() => {
        frame(20,40,.2);
        frame(20,40,.2);
        trackHand(null,640,480);
    });
    assert.ok(await page.evaluate(() => drawing));
    await page.waitForFunction(() => !drawing && cursor.hidden, null, {timeout:1500});
    await page.click("#clear");
}

async function checkGestures(page) {
    assert.equal(await page.locator("#camera").count(), 1);
    assert.equal(await page.evaluate(() => isDrawing(0.2, false)), true);
    assert.equal(await page.evaluate(() => isDrawing(0.4, true)), true);
    assert.equal(await page.evaluate(() => isDrawing(0.4, false)), false);
    assert.equal(await page.evaluate(() => isDrawing(0.6, true)), false);
    await page.evaluate(installReplay);
    await checkContinuity(page);
    await page.evaluate(() => {
        session = {};
        frame(15,40,0.7);
        frame(15,40,0.2);
        frame(15,40,0.4);
    });
    assert.equal(await page.evaluate(() => strokes.length), 0);
    await page.evaluate(() => {
        frame(15,40,0.2);
        frame(15,40,0.2);
        frame(75,40,0.4);
        frame(75,40,0.7);
    });
    assert.equal(await page.evaluate(() => drawing), true);
    assert.equal(await page.locator("#guess").innerText(), "来画一笔吧！");
    await drawMouse(page, pictures.星星);
    assert.deepEqual(await page.evaluate(() => strokes.map(s => s.length)), [2]);
    await page.evaluate(() => frame(75,40,0.7));
    assert.equal(await page.evaluate(() => drawing), false);
    assert.notEqual(await page.locator("#guess").innerText(), "来画一笔吧！");
    await page.click("#clear");
    await page.evaluate(() => {
        frame(20,30,0.2);
        frame(20,30,0.2);
        trackHand(null,640,480);
        frame(80,70,0.2);
        frame(80,70,0.2);
        frame(110,70,0.2);
        frame(50,50,0.2);
        frame(50,50,0.2);
        frame(50,50,0.2,0);
    });
    assert.deepEqual(await page.evaluate(() => strokes.map(s => s.map(p => p.map(Math.round)))),
        [[[112,168]],[[448,392]],[[280,280]]]);
    assert.equal(await page.evaluate(() => !drawing && cursor.hidden && !position), true);
    await page.click("#clear");
    await page.evaluate(() => stopCamera());
    console.log("PASS 防抖、悬停、松开识别、输入互斥、丢手、越界和掌宽无效");
}

async function checkPictures(page, mode) {
    let first = 0, three = 0;
    for (const [label, lines] of Object.entries(pictures)) {
        if (mode === "鼠标") await drawMouse(page, lines);
        else await page.evaluate(lines => replay(lines), lines);
        assert.equal(await page.evaluate(() => strokes.length), lines.length);
        assert.equal(await page.evaluate(() => drawing), false);
        const results = await page.locator("#results b").allTextContents();
        assert.equal(results.length, 3);
        assert.ok(!results.includes("—"));
        console.log(mode, label, results.join(" "));
        if (label === results[0]) first++;
        if (results.includes(label)) three++;
        await page.click("#undo");
        assert.equal(await page.evaluate(() => strokes.length), lines.length - 1);
        await page.click("#clear");
        assert.equal(await page.locator("#guess").innerText(), "来画一笔吧！");
    }
    console.log(mode, "Top1", first, "Top3", three, "/", Object.keys(pictures).length);
    assert.equal(first, Object.keys(pictures).length, mode + "分类回归");
}

async function test() {
    const browser = await chromium.launch({channel:process.env.BROWSER || "chrome", chromiumSandbox:true});
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.goto(pathToFileURL("你画我猜.html").href);
        await checkGestures(page);
        await page.click("#camera");
        assert.match(await page.locator("#hint").innerText(), /localhost/);
        await checkPictures(page, "鼠标");
        await page.evaluate(() => { session = {}; });
        await checkPictures(page, "模拟关键点");
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
}
test();
