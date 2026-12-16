#!/usr/bin/env python3
"""Build Output API v3 packaging only: no network, credentials or deployment."""
import argparse
import json
import pathlib
import re
import runpy
import shutil
import tempfile

VERIFY = runpy.run_path(str(pathlib.Path(__file__).with_name("verify-release.py")))["verify"]
LANGS = ("en", "fa", "de")

def require(ok, message):
    if not ok:
        raise ValueError(message)

def route(path):
    return "^" + re.escape(path) + "$"

def read_csp(root):
    lines = (root / "_headers").read_text().splitlines()
    values = [line.strip().split(": ", 1)[1] for line in lines
              if line.strip().startswith("Content-Security-Policy: ")]
    require(len(values) == 1, "Missing or ambiguous generated CSP")
    value = values[0]
    require(len(value) <= 2000 and not any(ord(c) < 32 or ord(c) > 126 for c in value),
            "Invalid CSP header")
    directives = {}
    for part in value.split(";"):
        words = part.strip().split()
        if words:
            require(words[0] not in directives, "Duplicate CSP directive")
            directives[words[0]] = words[1:]
    require(directives.get("default-src") == ["'none'"] and
            directives.get("frame-ancestors") == ["'self'"] and
            directives.get("script-src-attr") == ["'none'"] and
            "'self'" in directives.get("script-src", []) and
            not {"'unsafe-inline'", "'unsafe-eval'", "*"}.intersection(directives.get("script-src", [])),
            "Unsafe generated CSP")
    return value

def redirects(release):
    entries = json.loads((release / "legacy-redirects.json").read_text())
    require(isinstance(entries, list), "Invalid legacy redirects")
    result = []
    seen = set()
    for entry in entries:
        old, target = entry["old"], entry["target"]
        match = re.fullmatch(r"/articles/([a-z0-9]+(?:-[a-z0-9]+)*)/", old)
        dest = re.fullmatch(r"https://blog\.kiankhayat\.me/([A-Za-z0-9-]{1,35})/([a-z0-9-]+)/", target)
        require(match and dest and match[1] == dest[2] and old not in seen,
                "Invalid or duplicate legacy redirect")
        seen.add(old)
        for source in (old, old[:-1], old + 'index.html'):
            result.append({"src": route(source), "status": 301, "headers": {"Location": target}})
    return result

def package(release_arg, output_arg):
    release = pathlib.Path(release_arg).absolute()
    rid = VERIFY(release)
    release = release.resolve()
    out = pathlib.Path(output_arg).absolute()
    require(not out.exists() and not out.is_symlink(), "Choose a new package directory")
    require(out.parent.is_dir(), "Create the private output parent first")
    out = out.parent.resolve() / out.name
    require(out != release and release not in out.parents, "Output must be outside release")
    legacy = redirects(release)
    stage = pathlib.Path(tempfile.mkdtemp(prefix=".vercel-package-", dir=out.parent))
    try:
        for lang in LANGS:
            source = release / "sites" / lang
            output = stage / lang / ".vercel" / "output"
            static = output / "static"
            shutil.copytree(source, static)
            # Never include the private bundle, SQLite, credentials, or source checkout.
            # Preserve generated per-build CSP hashes rather than replacing them.
            headers = {
                "Content-Security-Policy": read_csp(source),
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "SAMEORIGIN",
                "Referrer-Policy": "strict-origin-when-cross-origin",
                "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
                "Cache-Control": "public, max-age=0, must-revalidate",
            }
            routes = [
                {"src": "/(.*)", "headers": headers, "continue": True},
                {"src": "/_astro/(.*)", "headers": {"Cache-Control": "public, max-age=31536000, immutable"}, "continue": True},
                {"src": "/admin(?:/.*)?", "headers": {"X-Robots-Tag": "noindex, follow"}, "continue": True},
                {"src": "/media(?:/.*)?", "headers": {"X-Robots-Tag": "noindex"}, "continue": True},
            ] + legacy
            redirected = {r['src'] for r in legacy}
            for index in sorted(static.rglob("index.html")):
                rel = index.relative_to(static).as_posix()
                canonical = "/" + rel[:-len("index.html")]
                if route(canonical) in redirected:
                    continue  # the approved permanent redirect supersedes this preserved file
                if canonical != "/":
                    routes.append({"src": route(canonical[:-1]), "status": 308, "headers": {"Location": canonical}})
                routes.append({"src": route(canonical), "dest": "/" + rel})
            routes.extend([{"handle": "filesystem"}, {"src": "/(.*)", "dest": "/404.html", "status": 404}])
            (static / "__kian_release.txt").write_text(rid + "\n")
            (output / "config.json").write_text(json.dumps({"version": 3, "routes": routes}, indent=2) + "\n")
        # No .vercel/project.json: a separately authenticated worker must verify
        # exact team and project/domain mapping before binding/deploying.
        (stage / "package.json").write_text(json.dumps({"schema": 1, "release": rid, "languages": list(LANGS),
            "status": "packaged-not-deployed"}, indent=2) + "\n")
        require(not out.exists() and not out.is_symlink(), "Package destination already exists")
        stage.rename(out)
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    return rid

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release")
    parser.add_argument("output")
    args = parser.parse_args()
    try:
        print("PACKAGED (not deployed): " + package(args.release, args.output))
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, "NO-GO: " + str(error) + "\n")
