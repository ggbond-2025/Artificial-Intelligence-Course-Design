"""Optional public HaGRID replay inputs. Store images outside the project."""
import concurrent.futures
import json
import subprocess
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
if Path.cwd() in root.parents or Path.cwd() == root:
    raise ValueError("Use an external replay directory")
root.mkdir(exist_ok=True, parents=True)
url = ("https://datasets-server.huggingface.co/rows?dataset=Jayabalambika%2F"
       "hagrid-classification-512p-dataset&config=default&split=train")
groups = [(180000,6),(181000,12),(190000,18),(65000,18),(120000,12),
          (200000,12),(235000,12),(260000,12),(15000,12),(320000,12)]

def fetch(url):
    return subprocess.check_output(["curl.exe","-fsSL","--retry-all-errors","--retry","4","--max-time","45",url])

def metadata(group):
    offset, length = group
    data = json.loads(fetch(f"{url}&offset={offset}&length={length}"))
    names = data["features"][1]["type"]["names"]
    print(offset, names[data["rows"][0]["row"]["label"]], flush=True)
    return [(r["row_idx"], names[r["row"]["label"]], r["row"]["image"]["src"]) for r in data["rows"]]

def download(entry):
    index, label, src = entry
    target = root / f"h{index}.jpg"
    if not target.exists():
        target.write_bytes(fetch(src))
    return dict(index=index, label=label, split="validation" if
                (index >= 190000 if label=="ok" else index%1000>=6) else "dev")

with concurrent.futures.ThreadPoolExecutor(6) as pool:
    rows = [row for group in pool.map(metadata, groups) for row in group]
    (root/"photos.json").write_text(json.dumps(list(pool.map(download,rows))))
