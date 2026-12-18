const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const url = "http://127.0.0.1:" + (process.env.TEST_PORT || 8000) + "/你画我猜.html";
const sample = process.argv[2] && fs.readFileSync(process.argv[2]).toString("base64");

async function verifyMouse(page) {
    // 捏合样图可能已经画过，关闭摄像头后应保留这些笔画。
    const previous = await page.evaluate(() => strokes);
    const box = await page.locator("canvas").boundingBox();
    await page.mouse.move(box.x+60, box.y+80);
    await page.mouse.down();
    await page.mouse.move(box.x+220, box.y+260);
    await page.mouse.up();
    const after = await page.evaluate(() => strokes);
    assert.deepEqual(after.slice(0,-1), previous);
    assert.equal(after.length, previous.length+1);
    assert.ok(after.at(-1).length >= 2);
    assert.notEqual(await page.locator("#guess").innerText(), "来画一笔吧！");
    await page.click("#clear");
}

async function test() {
    // Chrome 只能使用虚拟设备，成功路径改用内存中的 Canvas 视频流。
    const browser = await chromium.launch({channel:process.env.BROWSER || "chrome", chromiumSandbox:true,
        args:["--use-fake-device-for-media-stream"]});
    try {
        const page = await browser.newPage({permissions:[]});
        const errors = [], requests = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.context().route("**/*", route => {
            const request = route.request();
            if (new URL(request.url()).origin !== new URL(url).origin || request.method() !== "GET") {
                errors.push(request.url());
                return route.abort();
            }
            requests.push(request.url());
            return route.continue();
        });
        await page.goto(url);
        assert.equal(requests.some(path => path.includes("vendor")), false);
        await page.click("#camera");
        await page.waitForFunction(() => !session);
        assert.match(await page.locator("#hint").innerText(), /未获摄像头授权/);
        await verifyMouse(page);
        await page.evaluate(() => {
            navigator.mediaDevices.getUserMedia = async function() {
                throw new DOMException("missing", "NotFoundError");
            };
        });
        await page.click("#camera");
        await page.waitForFunction(() => !session);
        assert.match(await page.locator("#hint").innerText(), /摄像头不可用/);
        await verifyMouse(page);
        console.log("PASS 拒绝授权、无设备、鼠标回退");

        await page.evaluate(async sample => {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            canvas.width = 640;
            canvas.height = 480;
            if (sample) {
                const image = new Image();
                image.src = "data:image/jpeg;base64," + sample;
                await image.decode();
                canvas.width = image.width;
                canvas.height = image.height;
                ctx.drawImage(image, 0, 0);
            }
            setInterval(() => ctx.fillRect(0,0,1,1), 80);
            navigator.mediaDevices.getUserMedia = async function(options) {
                window.options = options;
                const stream = canvas.captureStream(12);
                window.videoTrack = stream.getVideoTracks()[0];
                return stream;
            };
            const original = trackHand;
            window.framesSeen = 0;
            window.ages = [];
            trackHand = function(hand, width, height, time) {
                framesSeen++;
                ages.push(performance.now()-time);
                if (hand) window.pointsSeen = hand.length;
                original(hand, width, height, time);
            };
        }, sample);
        // 关闭时授权仍未返回，迟到的视频流也必须停掉。
        await page.evaluate(() => {
            const open = navigator.mediaDevices.getUserMedia;
            navigator.mediaDevices.getUserMedia = function(options) {
                navigator.mediaDevices.getUserMedia = open;
                return new Promise(resolve => {
                    window.authorize = () => resolve(open(options));
                });
            };
        });
        await page.click("#camera");
        await page.click("#camera");
        await page.evaluate(() => authorize());
        await page.waitForFunction(() => videoTrack.readyState === "ended");
        assert.ok(await page.evaluate(() => !session && !video.srcObject));
        console.log("PASS 授权过程中取消");

        await page.context().route("**/hand_landmarker.task", route => route.abort());
        await page.click("#camera");
        await page.waitForFunction(() => !session);
        assert.match(await page.locator("#hint").innerText(), /加载失败/);
        assert.equal(await page.evaluate(() => videoTrack.readyState), "ended");
        await verifyMouse(page);
        await page.context().unroute("**/hand_landmarker.task");
        console.log("PASS 模型加载失败后关闭视频，鼠标可用");

        await page.click("#camera");
        await page.waitForFunction(() => framesSeen >= 3 || !session);
        assert.ok(page.workers().length === 1, "手部推理应独立于主线程运行");
        assert.equal(await page.evaluate(() => options.audio),false);
        assert.ok(await page.evaluate(() => options.video.frameRate.ideal >= 30));
        await page.waitForFunction(() => /预览.*识别/.test(document.querySelector("#fps")?.textContent));
        if (sample) {
            await page.waitForFunction(() => window.pointsSeen === 21, null, {timeout:5000});
            console.log("PASS 公开样图检测到 21 个关键点");
        }
        for (const ext of [".mjs", ".js", ".wasm", ".task"]) {
            assert.ok(requests.some(path => path.endsWith(ext)), ext);
        }
        console.log("PASS 仅本地资源，MediaPipe VIDEO 连续推理");
        // 让一帧真实推理结果迟到，检查它是否仍然进入画笔处理流程。
        await page.evaluate(() => {
            const worker = session.worker;
            const receive = worker.onmessage;
            worker.onmessage = event => {
                worker.onmessage = receive;
                ages.length = 0;
                setTimeout(() => {
                    window.delayed = true;
                    receive(event);
                },350);
            };
        });
        await page.waitForFunction(() => window.delayed && ages.length >= 2);
        assert.ok(await page.evaluate(() => Math.max(...ages) < 300), "过期帧不应影响当前画笔");
        console.log("PASS 跳过迟到的帧，恢复实时推理");
        const closed = page.workers()[0].waitForEvent("close");
        await page.click("#camera");
        await closed;
        const count = await page.evaluate(() => framesSeen);
        assert.ok(await page.evaluate(() => videoTrack.readyState === "ended" &&
            !session && !video.srcObject && video.hidden && cursor.hidden));
        await verifyMouse(page);
        assert.equal(await page.evaluate(() => framesSeen), count);

        await page.evaluate(() => {window.Worker = undefined});
        await page.click("#camera");
        await page.waitForFunction(previous => framesSeen > previous, count);
        assert.ok(await page.evaluate(() => !!session?.model),"不支持 Worker 时仍能使用摄像头");
        await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
        assert.ok(await page.evaluate(() => !session && videoTrack.readyState === "ended"));
        assert.deepEqual(errors, []);
        console.log("PASS 关闭、释放模型、帧循环停止、鼠标恢复、重开和退出");
    } finally {
        await browser.close();
    }
}
test();
