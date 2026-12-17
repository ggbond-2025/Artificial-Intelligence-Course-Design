# QuickGuess 扩类与手势绘画 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标**　保留鼠标绘画，新增电脑摄像头空中绘画，两种输入共用一个扩至 30 类的简笔画分类模型。

**架构**　Google MediaPipe Hand Landmarker 提供手部关键点。第一版用手指间距判断落笔和抬笔，将轨迹交给原画板处理。两种输入都在每笔结束后调用同一个 CNN，显示前三个猜测。

**技术栈**　Python、NumPy、PyTorch、Canvas、MediaPipe Tasks Vision Web、Playwright。

**需求依据**　本次对话及 [实验5要求](../../../../实验5要求.docx)。本计划待用户确认，30 类和捏合操作为建议值。

## 范围与限制

- 保留原有页面布局、撤销和清空按钮。仅增加摄像头开关、预览、光标和状态提示。先不增加业务后端、游戏系统或单独的 MLP 手势分类器。
- 用户主动开启摄像头后才请求视频权限，不请求麦克风。只在本机处理，不上传或保存视频。关闭时释放摄像头。
- 保留原鼠标模式直接打开 HTML 的能力。手势模式用 localhost 静态服务加载本地模型和运行库。测试通过后再替换原有生成文件，保留可回退的 10 类版本。
- 以下命令均从 QuickGuess 根目录执行。每个阶段先验证再继续，不自动提交或推送。

## 1. 扩充数据集

- [ ] 先用下列检查确认当前只有 10 类。更新 `samples.py` 后重复检查，要求有 30 个不同中文标签。

```powershell
.\.venv\Scripts\python.exe -c "from samples import classes; assert len(classes)==len(set(classes.values()))==30"
```

- [ ] 保留原 10 类及顺序，从 [Quick, Draw! 官方清单](https://github.com/googlecreativelab/quickdraw-dataset/blob/master/categories.txt) 追加以下 20 类。以 `samples.py` 的 `classes` 作为训练与网页共用的类别表。

```python
classes.update({
    "banana":"香蕉", "grapes":"葡萄", "strawberry":"草莓", "carrot":"胡萝卜",
    "rabbit":"兔子", "butterfly":"蝴蝶", "bird":"鸟", "snail":"蜗牛",
    "sun":"太阳", "moon":"月亮", "cloud":"云朵", "tree":"树",
    "cup":"杯子", "scissors":"剪刀", "eyeglasses":"眼镜", "clock":"时钟",
    "sailboat":"帆船", "key":"钥匙", "crown":"皇冠", "snowman":"雪人"
})
```

- [ ] 运行下载脚本，复用已有数据。核对 30 个文件各含 4,000 张 28×28 灰度图，共 12 万张。

```powershell
.\.venv\Scripts\python.exe samples.py
.\.venv\Scripts\python.exe -c "from pathlib import Path; from samples import classes; assert all((Path('data')/(n+'.bin')).stat().st_size==4000*784 for n in classes)"
```

## 2. 重新训练 CNN，核对浏览器推理

- [ ] 先检查旧权重的输出维度，预期旧模型无法通过 30 类检查。修改 `train.py` 第 17–48 行的训练和测试标签、最后一层、统计维度与网页导出。保持原划分，每类前 3,500 张训练，后 500 张测试，原有 10 类继续使用相同测试样本。

```powershell
.\.venv\Scripts\python.exe -c "import json; from samples import classes; w=json.load(open('model.json')); assert len(w[5])==len(classes) and len(w[4])==784*len(classes)"
```

- [ ] 维持原有两层 CNN 和 7 轮训练，替换写死的类别数量。由同一类别表生成网页标签和输出顺序。

```python
count = len(classes)
labels = torch.arange(count).repeat_interleave(3500)
actual = torch.arange(count).repeat_interleave(500)
# 最后一个全连接层使用 nn.Linear(784, count)
# 每类统计使用 correct.reshape(count, 500)，总数取 len(test)
page = page.replace("NAMES_HERE", json.dumps(list(classes.values()), ensure_ascii=False))
```

- [ ] 修改 `template.html` 的 `names` 和 `predict(pixels)`，改用 `const names = NAMES_HERE;` 和 `i < names.length`，页面类别数随标签同步。保留 `WEIGHTS_HERE` 权重注入。
- [ ] 在隔离的临时副本中运行 `.\.venv\Scripts\python.exe train.py`（解释器用原目录绝对路径），重新检查权重。记录 15,000 张测试图的 Top-1、Top-3 和每类命中数，另列原 10 类结果。旧模型的 91.56% 仅作参考。
- [ ] 新增 `.check/eval.cjs`，按训练顺序把每类末 500 张图交给网页 `predict`，逐类对比训练日志。验证后更新 `model.json`、`train.log` 和 `你画我猜.html`。检查示例为单张输入与 Top-3 输出。

```js
const pixels = Float32Array.from(data.subarray(n * 784, (n + 1) * 784), x => x / 255);
const result = await page.evaluate(p => predict(p), Array.from(pixels));
assert.equal(result.length, 3);
assert.ok(result.every(item => Number.isFinite(item.value)));
```

## 3. 摄像头与笔画

- [ ] 扩展 `.check/test.cjs`。先验证旧页面缺少手势开关。新增 `#camera`，主动点击才加载本地 `vendor/mediapipe/` 下同版本 JS、WASM 和 `hand_landmarker.task`。按 [Google 官方接口](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) 使用 VIDEO 模式、单手检测。仅处理新视频帧。
- [ ] 在 `template.html` 中让鼠标和手势共用 `beginStroke(x,y)`、`appendPoint(x,y)`、`endStroke()`。分别负责创建笔画、追加并绘制坐标、调用 `refresh()`。一种输入绘画时另一种不插入坐标。切换模式时结束当前笔画。
- [ ] 先在 `.check/test.cjs` 加入捏合状态测试，再实现 `isDrawing(ratio, wasDrawing)`。比值为拇指与食指指尖距离除以掌宽，按原始视频像素计算。起始参数供真机调整。

```js
assert.equal(await page.evaluate(() => isDrawing(0.2, false)), true);
assert.equal(await page.evaluate(() => isDrawing(0.4, true)), true);
assert.equal(await page.evaluate(() => isDrawing(0.4, false)), false);
assert.equal(await page.evaluate(() => isDrawing(0.6, true)), false);

function isDrawing(ratio, wasDrawing) {
    if (wasDrawing) return ratio < 0.5;
    return ratio < 0.3;
}
```

- [ ] 提取食指尖 8 号点，在居中正方形区域做镜像映射、等比缩放和指数平滑。连续两帧确认捏合或松开。手丢失、掌宽无效、移出区域、关闭摄像头时结束笔画并重置平滑状态，重新定位时不跨空连线。
- [ ] 拒绝权限、无摄像头或模型加载失败时保持鼠标功能可用。关闭或退出页面时停止视频轨道与帧循环，释放模型。

## 4. 联合验收

- [ ] 运行 `node .check/test.cjs`，保留房子、星星、雨伞、鱼的鼠标回归，检查撤销、清空和模式切换。使用模拟关键点重放同一轨迹，验证抬笔触发预测、悬停无墨迹、丢手后无误连。单独记录分类错误与操作错误。
- [ ] 运行 `.\.venv\Scripts\python.exe -m http.server 8000 --bind 127.0.0.1`，在本机 Chrome 打开网页，断开外部网络后确认模型可加载。测试拒绝授权与关闭后回到鼠标绘画。
- [ ] 经用户主动授权，用真实摄像头对原类别和新增类别各选 3 种图形，分别用鼠标和手势各画一次，记录两种方式的 Top-1、Top-3 命中数及误触情况。若缺少真人操作条件，明确标注真机未验收。数据集、模拟轨迹、真人绘画分开汇报。
