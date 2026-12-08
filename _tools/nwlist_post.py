"""Post-process the nwlist static export: static rankings snapshot + sitemap.xml."""
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from static_export import SITES, Exporter  # noqa: E402

out = Path(sys.argv[1])
rank_html = Path(sys.argv[2]).read_text(encoding="utf-8")
ex = Exporter(SITES["nwlist"], out)

page = out / "rankings" / "index.html"
html = page.read_text(encoding="utf-8")
html, n = re.subn(
    r'(<div[^>]*data-nwl-ranking-results="1"[^>]*>)\s*<p class="ranking-empty">.*?</p>',
    lambda m: m.group(1) + ex.rewrite_text(rank_html), html, count=1, flags=re.S)
assert n == 1, "rankings container not found"
page.write_text(html, encoding="utf-8")

# /sitemap.xml must be real XML, not an HTML redirect stub.
shutil.copyfile(out / "wp-sitemap.xml", out / "sitemap.xml")
print("ok")
