#!/usr/bin/env python3
"""Pre-commit credential scan: block obvious secrets from entering git."""
import re
import subprocess
import sys

PATTERNS = [
    re.compile(r"(?i)(password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*['\"][^'\"]{6,}['\"]"),
    re.compile(r"-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"\bghp_[A-Za-z0-9]{30,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
]
SKIP = ("package-lock.json", "bench/results.json")


def main() -> int:
    files = subprocess.run(
        ["git", "diff", "--cached", "--name-only"],
        capture_output=True, text=True,
    ).stdout.split()
    bad = []
    for path in files:
        if path in SKIP or path.startswith("dist/") or path.startswith("node_modules/"):
            continue
        try:
            text = open(path, encoding="utf-8", errors="ignore").read()
        except OSError:
            continue
        for pattern in PATTERNS:
            if pattern.search(text):
                bad.append(path)
                break
    if bad:
        print("credential scan blocked commit, suspicious content in:", *bad, sep="\n  ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
