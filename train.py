import json
from pathlib import Path
import numpy as np
import torch
from torch import nn
from samples import classes

torch.manual_seed(42)
torch.set_num_threads(5)
images = []
for name in classes:
    pixels = np.fromfile("data/" + name + ".bin", dtype=np.uint8)
    images.append(pixels.reshape(4000, 28, 28))
x = torch.tensor(np.stack(images)).float() / 255
train = x[:, :3500].reshape(-1, 1, 28, 28)
test = x[:, 3500:].reshape(-1, 1, 28, 28)
labels = torch.arange(10).repeat_interleave(3500)
model = nn.Sequential(
    nn.Conv2d(1, 8, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
    nn.Conv2d(8, 16, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
    nn.Flatten(), nn.Dropout(0.2), nn.Linear(784, 10))
optimizer = torch.optim.Adam(model.parameters(), lr=0.003)
loss_fn = nn.CrossEntropyLoss()
for epoch in range(7):
    model.train()
    for batch in torch.randperm(len(train)).split(128):
        loss = loss_fn(model(train[batch]), labels[batch])
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    print(epoch+1, loss.item(), flush=True)

model.eval()
with torch.no_grad():
    scores = model(test)
    actual = torch.arange(10).repeat_interleave(500)
    top = scores.topk(3).indices
    correct = top[:,0] == actual
    print("Top1", correct.sum().item(), "Top3", (top == actual[:,None]).sum().item(), "/ 5000")
    for name, count in zip(classes, correct.reshape(10,500).sum(1)):
        print(name, count.item(), "/ 500")
    weights = []
    for parameter in model.parameters():
        weights.append(parameter.flatten().tolist())
    Path("model.json").write_text(json.dumps(weights))
    template = Path("template.html")
    if template.exists():
        page = template.read_text(encoding="utf8").replace("WEIGHTS_HERE",json.dumps(weights))
        Path("你画我猜.html").write_text(page, encoding="utf8")
