"""Report same-domain URLs in a static export that have no matching file."""
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlsplit

root, domain = Path(sys.argv[1]), sys.argv[2]
IGNORE = ("/wp-admin", "/wp-json", "/wp-login.php", "/xmlrpc.php", "/feed", "/cdn-cgi/")
url_re = re.compile(rf"https?://{re.escape(domain)}(/[^\s\"'<>)\\]*)?")
attr_re = re.compile(r"""(?:href|src)=["'](/[^/"'][^"']*)["']""")

missing = Counter()
for f in root.rglob("*"):
    if f.suffix.lower() not in (".html", ".css", ".xml", ".xsl", ".txt", ".webmanifest", ".js"):
        continue
    text = f.read_text(encoding="utf-8", errors="ignore")
    paths = [m.group(1) or "/" for m in url_re.finditer(text)]
    if f.suffix == ".html":
        paths += attr_re.findall(text)
    for p in paths:
        p = unquote(urlsplit(p).path).replace("&amp;", "")
        if not p or p.startswith(IGNORE) or "$" in p or "{" in p:
            continue
        rel = p.lstrip("/")
        cands = [root / rel] if re.search(r"\.[a-z0-9]{2,5}$", rel, re.I) else \
                [root / rel / "index.html", root / (rel.rstrip("/") + "/index.html")]
        if not any(c.is_file() for c in cands):
            missing[p] += 1
for p, n in missing.most_common(40):
    print(n, p)
print("missing distinct:", len(missing))
