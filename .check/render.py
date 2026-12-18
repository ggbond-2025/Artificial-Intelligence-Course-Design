"""Refresh only the offline page. No training or parameter writes."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from samples import classes

page = Path("template.html").read_text(encoding="utf8")
page = page.replace("WEIGHTS_HERE", Path("model.json").read_text(encoding="utf8"))
page = page.replace("NAMES_HERE", json.dumps(list(classes.values()), ensure_ascii=False))
Path("你画我猜.html").write_text(page, encoding="utf8")
