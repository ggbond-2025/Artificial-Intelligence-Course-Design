const {chromium} = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const url = "http://127.0.0.1:8000/你画我猜.html";
const sample = process.argv[2] && fs.readFileSync(process.argv[2]).toString("base64");

async function verifyMouse(page) {
    const box = await page.locator("canvas").boundingBox();
    await page.mouse.move(box.x+60, box.y+80);
    await page.mouse.down();
    await page.mouse.move(box.x+220, box.y+260);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => strokes.length), 1);
    assert.notEqual(await page.locator("#guess").innerText(), "来画一笔吧！");
    await page.click("#clear");
}

async function test() {
    // Chrome 只能使用虚拟设备，成功路径改用内存中的 Canvas 视频流。
    const browser = await chromium.launch({channel:"chrome", args:["--use-fake-device-for-media-stream"]});
    try {
        const page = await browser.newPage({permissions:[]});
        const errors = [], requests = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.route("**/*", route => {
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
            trackHand = function(hand, width, height) {
                framesSeen++;
                if (hand) window.pointsSeen = hand.length;
                original(hand, width, height);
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

        await page.route("**/hand_landmarker.task", route => route.abort());
        await page.click("#camera");
        await page.waitForFunction(() => !session);
        assert.match(await page.locator("#hint").innerText(), /加载失败/);
        assert.equal(await page.evaluate(() => videoTrack.readyState), "ended");
        await verifyMouse(page);
        await page.unroute("**/hand_landmarker.task");
        console.log("PASS 模型加载失败后关闭视频，鼠标可用");

        await page.click("#camera");
        await page.waitForFunction(() => framesSeen >= 3 || !session);
        assert.ok(await page.evaluate(() => session?.model != null), await page.locator("#hint").innerText());
        assert.deepEqual(await page.evaluate(() => options), {video:true, audio:false});
        if (sample) {
            await page.waitForFunction(() => window.pointsSeen === 21, null, {timeout:5000});
            console.log("PASS 公开样图检测到 21 个关键点");
        }
        for (const ext of [".mjs", ".js", ".wasm", ".task"]) {
            assert.ok(requests.some(path => path.endsWith(ext)), ext);
        }
        console.log("PASS 仅本地资源，MediaPipe VIDEO 连续推理");
        await page.evaluate(() => {
            const model = session.model;
            const close = model.close.bind(model);
            model.close = function() {
                window.didClose = true;
                close();
            };
        });
        await page.click("#camera");
        const count = await page.evaluate(() => framesSeen);
        assert.ok(await page.evaluate(() => didClose && videoTrack.readyState === "ended" &&
            !session && !video.srcObject && video.hidden && cursor.hidden));
        await verifyMouse(page);
        assert.equal(await page.evaluate(() => framesSeen), count);

        await page.click("#camera");
        await page.waitForFunction(previous => framesSeen > previous, count);
        await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
        assert.ok(await page.evaluate(() => !session && videoTrack.readyState === "ended"));
        assert.deepEqual(errors, []);
        console.log("PASS 关闭、释放模型、帧循环停止、鼠标恢复、重开和退出");
    } finally {
        await browser.close();
    }
}
test();
