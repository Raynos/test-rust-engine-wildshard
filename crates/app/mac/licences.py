#!/usr/bin/env python3
"""licences.py CRATE: the licences of everything that the app is made of, as text.

A text that several parts share word for word comes once, with all their names over it.
"""

import json
import pathlib
import subprocess
import sys

ask = ["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", "aarch64-apple-darwin"]
got = json.loads(subprocess.run(ask, cwd=sys.argv[1], check=True, capture_output=True).stdout)
packages = {p["id"]: p for p in got["packages"]}
nodes = {n["id"]: n for n in got["resolve"]["nodes"]}

# What only builds or tests it isn't in it.
inside, todo = set(), [got["resolve"]["root"]]
while todo:
    it = todo.pop()
    if it in inside:
        continue
    inside.add(it)
    for d in nodes[it]["deps"]:
        if any(k["kind"] is None for k in d["dep_kinds"]):
            todo.append(d["pkg"])

texts, bare = {}, []
for p in sorted((packages[i] for i in inside), key=lambda p: p["name"]):
    if p["source"] is None:
        continue  # our own
    name = f"{p['name']} {p['version']} ({p['license'] or 'see its text'})"
    folder = pathlib.Path(p["manifest_path"]).parent
    files = [f for f in sorted(folder.iterdir()) if f.is_file() and f.name.upper().startswith(("LICEN", "COPYING", "NOTICE", "UNLICENSE"))]
    if not files:
        bare.append(name)
    for f in files:
        texts.setdefault(f.read_text(errors="replace").strip(), []).append(name)

print("Wildshard for the Mac is made of these parts, each under its own licence.\n")
for text, names in texts.items():
    print("=" * 80)
    print("\n".join(names) + "\n\n" + text + "\n")
if bare:
    print("=" * 80)
    print("These come without a text of their own, under the licence that each names:\n" + "\n".join(bare))
