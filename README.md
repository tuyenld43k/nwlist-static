# nwlist-static

Static mirror of https://nwlist.info served by GitHub Pages (branch `main`, root).

## How it was built

Exported on 2026-12-08 from the local WordPress install in `d:\Work\novel`
(Docker, http://localhost:8080) because the old Hetzner VPS (167.233.175.124)
was no longer reachable. Latest chapter in this snapshot: 2026-08-01.

- `/?story=<slug>` and `/?chapter=<slug>` are saved as `/story/<slug>/` and
  `/chapter/<slug>/`; a small script at the top of `index.html` sends old
  query-string links to the new paths.
- Server-side features are hidden with CSS (`#nwl-static-mode`): translation,
  chapter-request emails, library, comments, search, ratings, ranking filters.
- `/rankings/` is an all-time snapshot taken at export time.

## Updating the site

1. Start the local stack: `docker compose up -d` in `d:\Work\novel`.
2. Publish new stories/chapters in local WordPress.
3. Re-run the export scripts in `_tools/` into a NEW folder (the exporter wipes
   its output folder, so never point it at this repo): `static_export.py nwlist <out>` and
   `nwlist_post.py <out> <rankings.html>`), copy the output over this repo
   (keep `.git`, `_tools/` and this README), commit and push. Pages redeploys in ~1 minute.

## DNS (registrar: Cosmotown)

- `nwlist.info` A: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153
- `nwlist.info` AAAA: 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153
- `www` CNAME: tuyenld43k.github.io
- Before the switch (2026-12-08) `nwlist.info` A pointed to 144.202.3.254
  (unknown LiteSpeed host returning 404); originally 167.233.175.124 (Hetzner VPS).
