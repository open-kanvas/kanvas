#!/usr/bin/env python3
from pathlib import Path
import hashlib,json,subprocess
root=Path(__file__).resolve().parents[1]
def git(*args): return subprocess.check_output(["git","-C",str(root),*args]).decode().strip()
p=json.loads((root/"package.json").read_text());lock=json.loads((root/"package-lock.json").read_text());inventory=json.loads((root/"docs/licenses/npm-inventory.json").read_text())
assert p["version"]==lock["version"]==lock["packages"][""]["version"]==inventory["packageVersion"]=="0.44.0"
assert inventory["lockfileSha256"]==hashlib.sha256((root/"package-lock.json").read_bytes()).hexdigest()
assert "'0.44.0'" in (root/"src/shared/version.ts").read_text()
assert 'name="kanvas-version" content="0.44.0"' in (root/"index.html").read_text()
baseline="1c7a73e32271a3f02d9bdd92fc48177e6227bb3c"
assert subprocess.check_output(["git","-C",str(root),"show",baseline+":src/shared/philosophy.ts"])==(root/"src/shared/philosophy.ts").read_bytes()
print(json.dumps({"version":p["version"],"head":git("rev-parse","HEAD"),"tree":git("rev-parse","HEAD^{tree}"),"lockSha256":inventory["lockfileSha256"],"philosophyPreserved":True},indent=2))
