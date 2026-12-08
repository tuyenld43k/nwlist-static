"""Crawl a WordPress site and write a static mirror for GitHub Pages.

Usage: py -3.13 static_export.py <site> <out_dir>
Sites are configured in SITES below.
"""
import json
import re
import shutil
import sys
import time
from collections import deque
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs, unquote

import requests
from bs4 import BeautifulSoup

NWLIST_STATIC_CSS = """
<style id="nwl-static-mode">
/* Static mirror: server-side features (email requests, library, rankings filters,
   translation, search, comments, ratings) are unavailable, so hide their UI. */
.lang-select-wrap, .mobile-lang-menu, .mobile-lang-toggle, .mobile-lang-panel,
.content-lang-notice, .library-btn, .mobile-drawer-library,
.site-search-form, .mobile-drawer-search,
.request-chapter-widget, [data-nwl-request-chapter-form],
[data-nwl-save-story], .ranking-filter-bar, .genre-filter-toggle,
[data-nwl-genre-chip-bar], [data-nwl-library-grid],
.single-story-rating-row, [class*="nwl-gc"] { display: none !important; }
</style>
"""

NWLIST_LEGACY_REDIRECT = """<script>
(function(){var q=new URLSearchParams(location.search);var m=null;
['story','chapter'].forEach(function(k){var v=q.get(k);if(!m&&v&&/^[a-z0-9-]+$/.test(v)){m='/'+k+'/'+v+'/';}});
if(m){location.replace(m+location.hash);}})();
</script>
"""

SITES = {
    "nwlist": {
        "src": "http://localhost:8080",
        "public": "https://nwlist.info",
        "seeds": ["/", "/robots.txt", "/ads.txt", "/wp-sitemap.xml",
                  "/wp-content/themes/nwlist-story/assets/favicon/site.webmanifest",
                  "/wp-content/themes/nwlist-story/assets/favicon/favicon.ico"],
        "query_routes": ["story", "chapter"],
        "skip_prefixes": ["/wp-admin", "/wp-json", "/wp-login.php", "/xmlrpc.php",
                          "/feed", "/comments/feed", "/wp-cron.php", "/my-library"],
        "skip_patterns": [r"/feed/?$", r"/embed/?$"],
        "drop_scripts": ["frontend-translator", "language-switcher", "request-chapter",
                         "library", "ranking-filters"],
        "inject_head": NWLIST_STATIC_CSS,
        "inject_home_top": NWLIST_LEGACY_REDIRECT,
        "redirects": {"/sitemap.xml": "/wp-sitemap.xml", "/my-library/": "/"},
        "delay": 0.0,
    },
}

ASSET_EXT = re.compile(r"\.(css|js|mjs|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|"
                       r"mp4|webm|mp3|pdf|json|webmanifest|xml|xsl|txt|map)$", re.I)


class Exporter:
    def __init__(self, cfg, out):
        self.cfg = cfg
        self.out = Path(out)
        self.src = cfg["src"].rstrip("/")
        self.pub = cfg["public"].rstrip("/")
        self.src_host = urlsplit(self.src).netloc
        self.session = requests.Session()
        self.session.headers["User-Agent"] = "nwlist-static-export/1.0"
        self.seen = set()
        self.queue = deque()
        self.saved = {}       # url key -> file path
        self.redirects = {}   # old path -> new url
        self.errors = []

    # ---- URL helpers -------------------------------------------------
    def key(self, url):
        """Normalise a same-site URL into a crawl key, or None to ignore it."""
        url = url.strip()
        if not url or url.startswith(("data:", "mailto:", "tel:", "javascript:", "#")):
            return None
        url = url.replace(self.pub, self.src)
        abs_url = urljoin(self.src + "/", url)
        parts = urlsplit(abs_url)
        if parts.netloc != self.src_host:
            return None
        path = unquote(parts.path) or "/"
        if any(path.startswith(p) for p in self.cfg["skip_prefixes"]):
            return None
        if any(re.search(p, path) for p in self.cfg["skip_patterns"]):
            return None
        query = parse_qs(parts.query)
        for route in self.cfg.get("query_routes", []):
            if path == "/" and route in query:
                return f"/?{route}={query[route][0]}"
        if ASSET_EXT.search(path):
            return path  # asset: ignore cache-busting query
        if parts.query:
            return None  # other query-string pages (search, replytocom...) can't be static
        return path

    def out_path(self, key, content_type=""):
        m = re.match(r"^/\?([a-z]+)=([a-z0-9-]+)$", key)
        if m:
            return f"{m.group(1)}/{m.group(2)}/index.html"
        path = key.lstrip("/")
        if not path or path.endswith("/"):
            return path + "index.html"
        if ASSET_EXT.search(path):
            return path
        return path + "/index.html"

    def enqueue(self, url):
        k = self.key(url)
        if k and k not in self.seen:
            self.seen.add(k)
            self.queue.append(k)

    # ---- Rewriting ---------------------------------------------------
    def rewrite_text(self, text):
        esc_src = self.src.replace("/", "\\/")
        esc_pub = self.pub.replace("/", "\\/")
        text = text.replace(self.src, self.pub).replace(esc_src, esc_pub)
        text = text.replace(self.src_host, urlsplit(self.pub).netloc)
        for route in self.cfg.get("query_routes", []):
            text = re.sub(
                rf"(?:{re.escape(self.pub)})?/\?{route}=([a-z0-9-]+)(?![a-z0-9-])",
                lambda m, r=route: f"{self.pub}/{r}/{m.group(1)}/", text)
            text = re.sub(
                rf"{re.escape(esc_pub)}\\/\?{route}=([a-z0-9-]+)(?![a-z0-9-])",
                lambda m, r=route: f"{esc_pub}\\/{r}\\/{m.group(1)}\\/", text)
        return text

    def process_html(self, key, html):
        soup = BeautifulSoup(html, "html.parser")
        base = self.src + ("/" if key.startswith("/?") else key)
        for tag in soup.find_all(True):
            for attr in ("href", "src", "data-src", "poster", "action"):
                if tag.has_attr(attr) and isinstance(tag[attr], str):
                    if tag.name == "link" and "alternate" in (tag.get("rel") or []) \
                            and "json" in (tag.get("type") or ""):
                        continue
                    self.enqueue(urljoin(base, tag[attr]))
            for attr in ("srcset", "data-srcset"):
                if tag.has_attr(attr):
                    for part in tag[attr].split(","):
                        bits = part.strip().split()
                        if bits:
                            self.enqueue(urljoin(base, bits[0]))
            if tag.name == "meta" and tag.get("property", "").startswith("og:image"):
                self.enqueue(tag.get("content", ""))
            if tag.has_attr("style"):
                for u in re.findall(r"url\(['\"]?([^'\")]+)", tag["style"]):
                    self.enqueue(urljoin(base, u))
        for st in soup.find_all("style"):
            for u in re.findall(r"url\(['\"]?([^'\")]+)", st.get_text()):
                self.enqueue(urljoin(base, u))

        # Strip WordPress API discovery links and scripts that need the server.
        for link in soup.find_all("link"):
            rel = " ".join(link.get("rel") or [])
            href = link.get("href", "")
            if "api.w.org" in rel or "EditURI" in rel or "pingback" in rel \
                    or "/wp-json/" in href or "xmlrpc" in href or "/feed" in href:
                link.decompose()
        for name in self.cfg.get("drop_scripts", []):
            for s in soup.find_all("script", src=re.compile(rf"/{re.escape(name)}(\.min)?\.js")):
                s.decompose()
        html = str(soup)
        if self.cfg.get("inject_head"):
            html = html.replace("</head>", self.cfg["inject_head"] + "</head>", 1)
        if key == "/" and self.cfg.get("inject_home_top"):
            html = re.sub(r"(<head[^>]*>)", lambda m: m.group(1) + self.cfg["inject_home_top"],
                          html, count=1)
        return self.rewrite_text(html)

    def process_css(self, key, css):
        base = self.src + key
        for u in re.findall(r"url\(\s*['\"]?([^'\")]+)", css):
            self.enqueue(urljoin(base, u.strip()))
        for u in re.findall(r"@import\s+['\"]([^'\"]+)", css):
            self.enqueue(urljoin(base, u))
        return self.rewrite_text(css)

    def process_xml(self, key, xml):
        for u in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml):
            self.enqueue(u)
        for u in re.findall(r"<\?xml-stylesheet[^>]*href=['\"]([^'\"]+)", xml):
            self.enqueue(urljoin(self.src + key, u))
        return self.rewrite_text(xml)

    # ---- Main loop ---------------------------------------------------
    def fetch(self, key):
        url = self.src + key
        r = self.session.get(url, timeout=60, allow_redirects=False)
        if r.status_code in (301, 302, 307, 308):
            target = urljoin(url, r.headers.get("Location", ""))
            self.redirects[key] = target
            self.enqueue(target)
            return
        if r.status_code != 200:
            self.errors.append((key, r.status_code))
            return
        ctype = r.headers.get("Content-Type", "")
        rel = self.out_path(key, ctype)
        dest = self.out / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        if "text/html" in ctype:
            dest.write_text(self.process_html(key, r.text), encoding="utf-8")
        elif "css" in ctype or key.endswith(".css"):
            dest.write_text(self.process_css(key, r.text), encoding="utf-8")
        elif "xml" in ctype or "xsl" in ctype or key.endswith((".xml", ".xsl")):
            dest.write_text(self.process_xml(key, r.text), encoding="utf-8")
        elif "manifest" in key or key.endswith(".json"):
            for u in re.findall(r'"src"\s*:\s*"([^"]+)"', r.text):
                self.enqueue(urljoin(url, u))
            dest.write_text(self.rewrite_text(r.text), encoding="utf-8")
        elif ctype.startswith(("text/", "application/javascript", "application/x-javascript")):
            dest.write_text(self.rewrite_text(r.text), encoding="utf-8")
        else:
            dest.write_bytes(r.content)
        self.saved[key] = rel

    def run(self):
        if self.out.exists():
            shutil.rmtree(self.out)
        self.out.mkdir(parents=True)
        for s in self.cfg["seeds"]:
            self.enqueue(s)
        while self.queue:
            k = self.queue.popleft()
            try:
                self.fetch(k)
            except Exception as e:  # keep crawling; report at the end
                self.errors.append((k, repr(e)))
            if self.cfg["delay"]:
                time.sleep(self.cfg["delay"])
        self.write_extras()
        report = {"pages": len(self.saved), "redirects": self.redirects,
                  "errors": self.errors}
        print(json.dumps(report, indent=1)[:4000])

    def write_extras(self):
        # 404 page
        r = self.session.get(self.src + "/static-export-404-probe/", timeout=60)
        if "text/html" in r.headers.get("Content-Type", ""):
            (self.out / "404.html").write_text(self.process_html("/404/", r.text), encoding="utf-8")
        # Redirect stubs (GitHub Pages has no server-side 301)
        redirects = dict(self.cfg.get("redirects", {}))
        for old, new in self.redirects.items():
            if not old.startswith("/?"):
                redirects.setdefault(old, new)
        for old, new in redirects.items():
            target = self.rewrite_text(new if new.startswith("http") else self.src + new)
            rel = self.out_path(old)
            dest = self.out / rel
            if dest.exists():
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(
                f'<!doctype html><meta charset="utf-8"><title>Redirecting…</title>'
                f'<link rel="canonical" href="{target}"><meta name="robots" content="noindex">'
                f'<meta http-equiv="refresh" content="0; url={target}">'
                f'<a href="{target}">{target}</a>', encoding="utf-8")
        host = urlsplit(self.pub).netloc
        (self.out / "CNAME").write_text(host + "\n", encoding="utf-8")
        (self.out / ".nojekyll").write_text("", encoding="utf-8")


if __name__ == "__main__":
    Exporter(SITES[sys.argv[1]], sys.argv[2]).run()
