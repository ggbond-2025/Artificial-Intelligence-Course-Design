const assert = require("node:assert/strict");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright-core");

async function evaluateModel() {
    const python = process.env.PYTHON || ".venv/Scripts/python.exe";
    const classes = JSON.parse(execFileSync(python, ["-c",
        "import json; from samples import classes; print(json.dumps(classes))"]));
    const log = fs.readFileSync("train.log", "utf8");
    const model = JSON.parse(fs.readFileSync("model.json", "utf8"));
    assert.deepEqual(model.map(layer => layer.length), [72,8,1152,16,784*30,30]);
    const browser = await chromium.launch({channel:process.env.BROWSER || "chrome", chromiumSandbox:true});
    try {
        const page = await browser.newPage();
        await page.goto(pathToFileURL("你画我猜.html").href);
        assert.deepEqual(await page.evaluate(() => names), Object.values(classes));
        assert.deepEqual(await page.evaluate(() => weights), model);
        assert.equal(await page.locator(".tag").count(), 30);
        let total = 0, total3 = 0;
        for (const [name, label] of Object.entries(classes)) {
            const file = fs.readFileSync("data/" + name + ".bin");
            assert.equal(file.length, 4000 * 784);
            const data = file.subarray(3500 * 784).toString("base64");
            const [first, three] = await page.evaluate(({data, label}) => {
                const bytes = atob(data);
                let first = 0, three = 0;
                for (let n = 0; n < 500; n++) {
                    const pixels = new Float32Array(784);
                    for (let i = 0; i < pixels.length; i++) {
                        pixels[i] = bytes.charCodeAt(n * 784 + i) / 255;
                    }
                    const result = predict(pixels);
                    if (result.length !== 3 || !result.every(item => Number.isFinite(item.value))) {
                        throw new Error("预测输出异常 " + label + n);
                    }
                    if (result[0].name === label) first++;
                    if (result.some(item => item.name === label)) three++;
                }
                return [first, three];
            }, {data, label});
            console.log(name, first, three);
            assert.ok(log.split(/\r?\n/).includes([name, first, three, "/ 500"].join(" ")), name);
            total += first;
            total3 += three;
        }
        console.log("Top1", total, "Top3", total3, "/ 15000");
        assert.ok(log.includes("Top1 " + total + " Top3 " + total3 + " / 15000"));
    } finally {
        await browser.close();
    }
}
evaluateModel();
