from pathlib import Path
import subprocess


classes = {"apple":"苹果","bicycle":"自行车","cat":"猫","fish":"鱼","house":"房子","star":"星星","umbrella":"雨伞","airplane":"飞机","car":"汽车","flower":"花朵"}

classes.update({
    "banana":"香蕉", "grapes":"葡萄", "strawberry":"草莓", "carrot":"胡萝卜",
    "rabbit":"兔子", "butterfly":"蝴蝶", "bird":"鸟", "snail":"蜗牛",
    "sun":"太阳", "moon":"月亮", "cloud":"云朵", "tree":"树",
    "cup":"杯子", "scissors":"剪刀", "eyeglasses":"眼镜", "clock":"时钟",
    "sailboat":"帆船", "key":"钥匙", "crown":"皇冠", "snowman":"雪人"
})

def download(name):
    path = Path("data") / (name + ".bin")
    if path.exists():
        return
    url = "https://storage.googleapis.com/quickdraw_dataset/full/numpy_bitmap/" + name + ".npy"
    # 仅读取文件头和前 4000 张位图
    raw = subprocess.check_output(["curl.exe","-fsSL","--retry","3","--max-time","60","-r","0-3136127",url])
    assert raw.startswith(b"\x93NUMPY\x01\x00") and b"|u1" in raw[:80]
    start = 10 + int.from_bytes(raw[8:10], "little")
    images = raw[start:start+4000*784]
    assert len(images) == 4000*784
    path.write_bytes(images)
    print(name, flush=True)

if __name__ == "__main__":
    from concurrent.futures import ThreadPoolExecutor
    Path("data").mkdir(exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(download, classes))

