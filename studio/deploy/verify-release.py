#!/usr/bin/env python3
"""Verify every transferred file before staging/switch. Integrity, not a signature."""
import hashlib
import json
import pathlib
import re
import sys

def require(condition, message):
    if not condition:
        raise ValueError(message)

def verify(root, staged=False):
    p = pathlib.Path(root).absolute()
    require(p.is_dir() and not p.is_symlink(), "Invalid release directory")
    for f in p.rglob("*"):
        require(not f.is_symlink() and (f.is_file() or f.is_dir()), "Unsafe file: " + str(f))
    m = json.loads((p / "release.json").read_text())
    require(m["status"] == "built-not-deployed" and type(m["id"]) is int and m["id"] > 0, "Invalid release metadata")
    require(re.fullmatch(r"[a-f0-9]{64}", m["digest"]) and re.fullmatch(r"[a-f0-9]{40}", m["commit"]), "Invalid release identifiers")
    rid = str(m["id"]) + "-" + m["digest"][:12] + "-" + m["commit"][:12]
    checksum = json.loads((p / "checksums.json").read_text())
    require(checksum["schema"] == 1 and isinstance(checksum["files"], dict), "Invalid checksum manifest")
    files = checksum["files"]
    roots = {"release.json", "legacy-redirects.json", "legacy-redirects.conf", "checksums.json", "sites"}
    require({f.name for f in p.iterdir()} == roots, "Unexpected release root entries")
    require({f.name for f in (p / "sites").iterdir()} == {"en", "de", "fa"}, "Unexpected locale directory")
    markers = {f"sites/{lang}/__kian_release.txt" for lang in ("en", "de", "fa")}
    actual = {f.relative_to(p).as_posix() for f in p.rglob("*") if f.is_file()}
    expected = set(files) | {"checksums.json"}
    require(not markers.intersection(expected), "Reserved release marker in build")
    if staged:
        expected |= markers
        for marker in markers:
            require((p / marker).read_text().strip() == rid, "Release marker mismatch")
    require(actual == expected, "Missing or unexpected release files")
    for key, info in files.items():
        path = pathlib.PurePosixPath(key)
        require(not path.is_absolute() and ".." not in path.parts and path.as_posix() == key, "Unsafe checksum path")
        f = p / key
        require(f.stat().st_size == info["bytes"], "Size mismatch: " + key)
        h = hashlib.sha256()
        with f.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                h.update(chunk)
        require(h.hexdigest() == info["sha256"], "Checksum mismatch: " + key)
    for lang in ("en", "de", "fa"):
        root = p / "sites" / lang
        for file in ("index.html", "work/index.html", "certificates/index.html", "articles/index.html", "admin/index.html", "404.html", "robots.txt", "sitemap.xml", "rss.xml"):
            require((root / file).is_file(), "Missing " + lang + "/" + file)
        for f in root.rglob("*"):
            require(not any(part.startswith(".") for part in f.relative_to(root).parts), "Hidden public file")
            require(f.suffix.lower() not in (".sqlite", ".db", ".pem", ".key", ".map", ".env", ".wal", ".shm"), "Private file in public root")
    return rid

if __name__ == "__main__":
    try:
        if len(sys.argv) not in (2, 3) or (len(sys.argv) == 3 and sys.argv[2] != "--staged"):
            raise ValueError("Usage: verify-release.py RELEASE_DIR [--staged]")
        print(verify(sys.argv[1], len(sys.argv) == 3))
    except (OSError, ValueError, KeyError, TypeError) as e:
        print("NO-GO: " + str(e), file=sys.stderr)
        sys.exit(1)
