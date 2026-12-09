"use strict";
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CHAPTER_PATH_RE = /^\/chapter\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function storageGet(key) {
    try {
        return window.localStorage.getItem(key);
    }
    catch {
        return null;
    }
}
function storageSet(key, value) {
    try {
        window.localStorage.setItem(key, value);
    }
    catch { }
}
function storageRemove(key) {
    try {
        window.localStorage.removeItem(key);
    }
    catch { }
}
function jsonGet(key) {
    const raw = storageGet(key);
    if (raw === null || raw.length > 20000)
        return null;
    try {
        return JSON.parse(raw);
    }
    catch {
        return null;
    }
}
const THEMES = ['light', 'sepia', 'dark'];
const isTheme = (v) => typeof v === 'string' && THEMES.includes(v);
function currentTheme() {
    const t = document.documentElement.getAttribute('data-theme');
    return isTheme(t) ? t : 'light';
}
function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    storageSet('nwl-theme', t);
    syncSettingButtons();
}
function readLibrary() {
    const v = jsonGet('nwl-library');
    if (!Array.isArray(v))
        return [];
    const out = [];
    for (const x of v) {
        if (typeof x === 'string' && SLUG_RE.test(x) && x.length <= 120 && !out.includes(x))
            out.push(x);
        else if (typeof x === 'number' && Number.isInteger(x) && x > 0 && x < 1e9 && !out.includes(x))
            out.push(x);
        if (out.length >= 500)
            break;
    }
    return out;
}
function writeLibrary(list) {
    storageSet('nwl-library', JSON.stringify(list));
    updateLibraryCount();
}
function inLibrary(slug, legacyId) {
    const list = readLibrary();
    return list.includes(slug) || (legacyId !== null && list.includes(legacyId));
}
function updateLibraryCount() {
    const n = String(readLibrary().length);
    for (const el of $$('[data-nwl-library-count]'))
        el.textContent = n;
}
function legacyIdOf(el) {
    const v = Number(el?.getAttribute('data-legacy-id'));
    return Number.isInteger(v) && v > 0 ? v : null;
}
function updateSaveButton(btn, saved) {
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    btn.classList.toggle('is-saved', saved);
    const label = $('[data-nwl-save-label]', btn);
    if (label) {
        const short = label.hasAttribute('data-short');
        label.textContent = saved ? 'Saved' : short ? 'Save' : 'Save Story';
    }
}
function initLibraryButtons() {
    for (const btn of $$('[data-nwl-save-story]')) {
        const slug = btn.getAttribute('data-nwl-save-story') ?? '';
        if (!SLUG_RE.test(slug))
            continue;
        const legacy = legacyIdOf(btn);
        updateSaveButton(btn, inLibrary(slug, legacy));
        btn.addEventListener('click', () => {
            let list = readLibrary().filter((x) => x !== legacy);
            const had = list.includes(slug) || inLibrary(slug, legacy);
            list = list.filter((x) => x !== slug);
            if (!had)
                list.unshift(slug);
            writeLibrary(list);
            for (const other of $$(`[data-nwl-save-story="${slug}"]`))
                updateSaveButton(other, !had);
        });
    }
    updateLibraryCount();
}
function initHeader() {
    const header = $('[data-nwl-header]');
    const drawer = $('[data-nwl-mobile-drawer]');
    const drawerBtn = $('[data-nwl-mobile-menu-toggle]');
    const toolbar = $('[data-nwl-chapter-toolbar]');
    const sticky = $('[data-nwl-mobile-sticky-nav]');
    const setOpen = (btn, panel, open) => {
        if (!panel)
            return;
        panel.hidden = !open;
        btn?.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    const closeAll = (except) => {
        for (const btn of $$('[data-nwl-categories-toggle]')) {
            const menu = document.getElementById(btn.getAttribute('aria-controls') ?? '');
            if (menu && menu !== except)
                setOpen(btn, menu, false);
        }
        if (drawer && drawer !== except && !(except && drawer.contains(except)))
            setOpen(drawerBtn, drawer, false);
    };
    for (const btn of $$('[data-nwl-categories-toggle]')) {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const menu = document.getElementById(btn.getAttribute('aria-controls') ?? '');
            if (!menu)
                return;
            const open = Boolean(menu.hidden);
            closeAll(menu);
            setOpen(btn, menu, open);
            header?.classList.remove('site-header--hidden');
        });
    }
    drawerBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!drawer)
            return;
        const open = Boolean(drawer.hidden);
        closeAll(drawer);
        setOpen(drawerBtn, drawer, open);
    });
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (header && header.contains(t)) {
            const inMenu = $$('[data-nwl-categories-menu]').some((m) => m.contains(t)) || (drawer?.contains(t) ?? false);
            if (inMenu)
                return;
        }
        closeAll();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeAll();
            closePanels();
        }
    });
    for (const btn of $$('[data-nwl-theme-cycle]')) {
        btn.addEventListener('click', () => setTheme(THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length]));
    }
    const panelOpen = () => (drawer ? !drawer.hidden : false) || $$('[data-nwl-categories-menu]').some((m) => !m.hidden);
    let last = window.scrollY;
    window.addEventListener('scroll', () => {
        const y = window.scrollY;
        const hide = !panelOpen() && y > 100 && y > last;
        header?.classList.toggle('site-header--hidden', hide);
        toolbar?.classList.toggle('chapter-toolbar--hidden', hide);
        sticky?.classList.toggle('mobile-sticky-nav--hidden', hide);
        last = Math.max(0, y);
    }, { passive: true });
}
const READER = {
    font: ['serif', 'sans', 'dyslexic'],
    size: ['md', 'sm', 'lg'],
    spacing: ['md', 'tight', 'loose'],
    width: ['md', 'narrow', 'wide'],
};
function syncSettingButtons() {
    const root = document.documentElement;
    for (const b of $$('[data-nwl-theme-val]'))
        b.setAttribute('aria-pressed', String(b.getAttribute('data-nwl-theme-val') === currentTheme()));
    for (const key of Object.keys(READER)) {
        const v = root.getAttribute(`data-reader-${key}`);
        for (const b of $$(`[data-nwl-reader-${key}]`))
            b.setAttribute('aria-pressed', String(b.getAttribute(`data-nwl-reader-${key}`) === v));
    }
}
function closePanels() {
    for (const id of ['nwl-chapter-drawer', 'nwl-reader-settings']) {
        const panel = document.getElementById(id);
        if (panel && !panel.hidden) {
            panel.hidden = true;
            for (const b of $$(`[aria-controls="${id}"]`))
                b.setAttribute('aria-expanded', 'false');
        }
    }
}
function initReader() {
    const main = $('[data-nwl-chapter-content]');
    if (!main)
        return;
    const story = main.getAttribute('data-story') ?? '';
    const number = Number(main.getAttribute('data-number'));
    const title = (main.getAttribute('data-title') ?? '').slice(0, 200);
    if (SLUG_RE.test(story) && Number.isInteger(number) && CHAPTER_PATH_RE.test(location.pathname)) {
        storageSet(`nwl-progress-${story}`, JSON.stringify({ n: number, u: location.pathname, t: title }));
    }
    const togglePanel = (id) => {
        const panel = document.getElementById(id);
        if (!panel)
            return;
        const open = Boolean(panel.hidden);
        closePanels();
        panel.hidden = !open;
        for (const b of $$(`[aria-controls="${id}"]`))
            b.setAttribute('aria-expanded', String(open));
        if (open)
            panel.querySelector('button, a')?.focus();
    };
    for (const b of $$('[data-nwl-chapter-drawer-toggle]'))
        b.addEventListener('click', (e) => { e.stopPropagation(); togglePanel('nwl-chapter-drawer'); });
    for (const b of $$('[data-nwl-reader-settings-toggle]'))
        b.addEventListener('click', (e) => { e.stopPropagation(); togglePanel('nwl-reader-settings'); });
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!['nwl-chapter-drawer', 'nwl-reader-settings'].some((id) => document.getElementById(id)?.contains(t)))
            closePanels();
    });
    for (const b of $$('[data-nwl-theme-val]')) {
        b.addEventListener('click', () => { const v = b.getAttribute('data-nwl-theme-val'); if (isTheme(v))
            setTheme(v); });
    }
    for (const key of Object.keys(READER)) {
        for (const b of $$(`[data-nwl-reader-${key}]`)) {
            b.addEventListener('click', () => {
                const v = b.getAttribute(`data-nwl-reader-${key}`) ?? '';
                if (!READER[key].includes(v))
                    return;
                document.documentElement.setAttribute(`data-reader-${key}`, v);
                storageSet(`nwl-reader-${key}`, v);
                syncSettingButtons();
            });
        }
    }
    $('#nwl-reset-reader-settings')?.addEventListener('click', () => {
        for (const key of Object.keys(READER)) {
            storageRemove(`nwl-reader-${key}`);
            document.documentElement.setAttribute(`data-reader-${key}`, READER[key][0]);
        }
        syncSettingButtons();
    });
    syncSettingButtons();
}
function initContinueReading() {
    for (const card of $$('[data-nwl-continue-reading]')) {
        const slug = card.getAttribute('data-nwl-continue-reading') ?? '';
        if (!SLUG_RE.test(slug))
            continue;
        let url = null;
        let label = null;
        const p = jsonGet(`nwl-progress-${slug}`);
        if (p && typeof p.u === 'string' && CHAPTER_PATH_RE.test(p.u) && typeof p.n === 'number' && Number.isInteger(p.n)) {
            url = p.u;
            label = `Ch. ${p.n}${typeof p.t === 'string' && p.t ? ` — ${p.t.slice(0, 200)}` : ''}`;
        }
        else {
            const legacy = legacyIdOf(card);
            const old = legacy ? jsonGet(`nwl-progress-${legacy}`) : null;
            if (old && typeof old.url === 'string') {
                const m = /^\/?\?chapter=([a-z0-9-]+)$/.exec(old.url) ?? /^\/chapter\/([a-z0-9-]+)\/$/.exec(old.url);
                const n = Number(old.number);
                if (m && SLUG_RE.test(m[1]) && Number.isInteger(n) && n > 0) {
                    url = `/chapter/${m[1]}/`;
                    label = `Ch. ${n}`;
                }
            }
        }
        if (!url || !label)
            continue;
        const link = $('a.continue-reading-link', card);
        const text = $('[data-nwl-continue-label]', card);
        if (link)
            link.href = url;
        if (text)
            text.textContent = label;
    }
}
function initTabs() {
    const bar = $('[data-nwl-story-tabs]');
    if (!bar)
        return;
    const tabs = $$('[data-nwl-tab]', bar);
    const select = (tab) => {
        for (const t of tabs) {
            const active = t === tab;
            t.classList.toggle('story-tab--active', active);
            t.setAttribute('aria-selected', String(active));
            t.tabIndex = active ? 0 : -1;
            const panel = document.getElementById(t.getAttribute('aria-controls') ?? '');
            if (panel)
                panel.hidden = !active;
        }
    };
    tabs.forEach((t, i) => {
        t.addEventListener('click', () => select(t));
        t.addEventListener('keydown', (e) => {
            const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!d)
                return;
            const next = tabs[(i + d + tabs.length) % tabs.length];
            select(next);
            next.focus();
        });
    });
}
function initShare() {
    const canonical = $('link[rel="canonical"]')?.href ?? location.href.split('?')[0];
    for (const b of $$('[data-nwl-share]')) {
        b.addEventListener('click', () => {
            const type = b.getAttribute('data-nwl-share');
            if (type === 'copy-link') {
                navigator.clipboard?.writeText(canonical).then(() => {
                    b.setAttribute('aria-label', 'Link copied');
                    window.setTimeout(() => b.setAttribute('aria-label', 'Copy link'), 2000);
                }).catch(() => { });
                return;
            }
            const urls = {
                facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonical)}`,
                twitter: `https://twitter.com/intent/tweet?url=${encodeURIComponent(canonical)}`,
            };
            const target = type ? urls[type] : undefined;
            if (target)
                window.open(target, '_blank', 'noopener,noreferrer,width=600,height=500');
        });
    }
}
function initRankings() {
    const results = $('[data-nwl-ranking-results]');
    if (!results)
        return;
    const items = $$('[data-nwl-ranking-item]', results);
    const sortSel = $('[data-nwl-sort]');
    const chips = $$('[data-nwl-genre-chip]');
    const empty = $('[data-nwl-ranking-empty]');
    const toggle = $('[data-nwl-toggle-genre-filters]');
    const bar = $('[data-nwl-genre-chip-bar]');
    const apply = () => {
        const mode = sortSel?.value ?? 'trending';
        const key = (el) => mode === 'updated' ? el.getAttribute('data-updated') ?? '' : mode === 'newest' ? el.getAttribute('data-published') ?? '' : '';
        const sorted = [...items].sort((a, b) => mode === 'trending'
            ? Number(a.getAttribute('data-trending')) - Number(b.getAttribute('data-trending'))
            : key(b).localeCompare(key(a)));
        const include = chips.filter((c) => c.getAttribute('data-state') === 'include').map((c) => c.getAttribute('data-nwl-genre-chip'));
        const exclude = chips.filter((c) => c.getAttribute('data-state') === 'exclude').map((c) => c.getAttribute('data-nwl-genre-chip'));
        let rank = 0;
        for (const el of sorted) {
            const genres = (el.getAttribute('data-genres') ?? '').split(' ');
            const show = (include.length === 0 || include.some((g) => g && genres.includes(g))) && !exclude.some((g) => g && genres.includes(g));
            el.hidden = !show;
            results.appendChild(el);
            if (show) {
                rank++;
                const badge = $('.ranking-item-rank', el);
                if (badge) {
                    badge.textContent = String(rank);
                    badge.classList.toggle('ranking-item-rank--top', rank <= 3);
                }
            }
        }
        if (empty)
            empty.hidden = rank > 0;
    };
    sortSel?.addEventListener('change', apply);
    toggle?.addEventListener('click', () => {
        if (!bar)
            return;
        bar.hidden = !bar.hidden;
        toggle.setAttribute('aria-expanded', String(!bar.hidden));
    });
    const NEXT = { none: 'include', include: 'exclude', exclude: 'none' };
    const LABEL = { none: 'no filter', include: 'included', exclude: 'excluded' };
    for (const c of chips) {
        c.addEventListener('click', () => {
            const state = NEXT[c.getAttribute('data-state') ?? 'none'] ?? 'none';
            c.setAttribute('data-state', state);
            c.setAttribute('aria-label', `${c.textContent ?? ''}: ${LABEL[state]}`);
            apply();
        });
    }
    for (const b of $$('[data-nwl-synopsis-toggle]')) {
        b.addEventListener('click', () => {
            const p = document.getElementById(b.getAttribute('aria-controls') ?? '');
            if (!p)
                return;
            p.hidden = !p.hidden;
            b.setAttribute('aria-expanded', String(!p.hidden));
            b.textContent = p.hidden ? 'more' : 'less';
        });
    }
}
async function loadIndex(main) {
    const url = main.getAttribute('data-index') ?? '';
    if (!/^\/assets\/index\.[a-f0-9]{10}\.json$/.test(url))
        return [];
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok)
        return [];
    const data = (await res.json());
    if (!Array.isArray(data))
        return [];
    return data.filter((e) => !!e && typeof e === 'object' && typeof e.s === 'string' && SLUG_RE.test(e.s) &&
        typeof e.t === 'string' && typeof e.c === 'string' && /^\/covers\/[a-z0-9.-]+\.webp$/.test(e.c));
}
const STATUS = { ongoing: 'Ongoing', completed: 'Completed', hiatus: 'Hiatus' };
function storyCard(e) {
    const a = document.createElement('a');
    a.className = 'story-card';
    a.href = `/story/${e.s}/`;
    const cover = document.createElement('div');
    cover.className = 'story-card-cover';
    const img = document.createElement('img');
    img.src = e.c;
    img.width = 300;
    img.height = 450;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = `${e.t} novel cover`;
    cover.appendChild(img);
    const status = document.createElement('span');
    const st = STATUS[e.st] ? e.st : 'ongoing';
    status.className = `story-card-status status-pill status-pill--${st}`;
    status.textContent = STATUS[st];
    cover.appendChild(status);
    const title = document.createElement('div');
    title.className = 'story-card-title';
    title.textContent = e.t;
    const chips = document.createElement('div');
    chips.className = 'chip-row';
    for (const g of (Array.isArray(e.g) ? e.g : []).slice(0, 2)) {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.textContent = String(g);
        chips.appendChild(chip);
    }
    a.append(cover, title, chips);
    return a;
}
function initSearch() {
    const main = $('[data-nwl-search-page]');
    if (!main)
        return;
    const q = (new URLSearchParams(location.search).get('q') ?? '').trim().slice(0, 100);
    const input = $('#nwl-search-q');
    const status = $('[data-nwl-search-status]');
    const grid = $('[data-nwl-search-results]');
    const title = $('[data-nwl-search-title]');
    if (input)
        input.value = q;
    for (const i of $$('input[name="q"]'))
        i.value = q;
    if (!q || !grid || !status)
        return;
    if (title)
        title.textContent = `Search results for “${q}”`;
    document.title = `Search results for “${q}” – NWList Story Hub`;
    status.textContent = 'Searching…';
    loadIndex(main).then((index) => {
        const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
        const scored = index
            .map((e) => {
            const hay = [e.t, e.a, e.x, e.k].join(' ').toLowerCase();
            if (!terms.every((t) => hay.includes(t)))
                return null;
            const score = terms.reduce((n, t) => n + (e.t.toLowerCase().includes(t) ? 10 : 0) + (e.a.toLowerCase().includes(t) ? 5 : 0) + 1, 0);
            return { e, score };
        })
            .filter((x) => x !== null)
            .sort((a, b) => b.score - a.score);
        grid.replaceChildren(...scored.map((x) => storyCard(x.e)));
        status.textContent = scored.length ? `${scored.length} ${scored.length === 1 ? 'story' : 'stories'} found.` : 'No results found.';
    }).catch(() => { status.textContent = 'Search is unavailable right now.'; });
}
function initLibraryPage() {
    const main = $('[data-nwl-library-page]');
    if (!main)
        return;
    const grid = $('[data-nwl-library-grid]');
    const empty = $('[data-nwl-library-empty]');
    const list = readLibrary();
    if (!grid || list.length === 0)
        return;
    loadIndex(main).then((index) => {
        const bySlug = new Map(index.map((e) => [e.s, e]));
        const byId = new Map(index.filter((e) => typeof e.id === 'number').map((e) => [e.id, e]));
        const entries = [];
        const normalized = [];
        for (const x of list) {
            const e = typeof x === 'number' ? byId.get(x) : bySlug.get(x);
            if (e && !normalized.includes(e.s)) {
                entries.push(e);
                normalized.push(e.s);
            }
        }
        writeLibrary(normalized);
        grid.replaceChildren(...entries.map(storyCard));
        if (empty)
            empty.hidden = entries.length > 0;
    }).catch(() => { });
}
function initRelativeTimes() {
    const now = Date.now();
    for (const el of $$('time[data-nwl-relative]')) {
        const t = Date.parse(el.getAttribute('datetime') ?? '');
        if (Number.isNaN(t))
            continue;
        const mins = Math.max(0, Math.floor((now - t) / 60000));
        const text = mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.floor(mins / 60)} hr${mins < 120 ? '' : 's'} ago` : `${Math.floor(mins / 1440)} day${mins < 2880 ? '' : 's'} ago`;
        el.setAttribute('title', el.textContent ?? '');
        el.textContent = text;
    }
}
function initAds() {
    const slots = $$('ins.adsbygoogle:not([data-adsbygoogle-status])');
    if (!slots.length)
        return;
    const w = window;
    w.adsbygoogle = w.adsbygoogle || [];
    for (let i = 0; i < slots.length; i++) {
        try {
            w.adsbygoogle.push({});
        }
        catch { }
    }
}
initHeader();
initLibraryButtons();
initReader();
initContinueReading();
initTabs();
initShare();
initRankings();
initSearch();
initLibraryPage();
initRelativeTimes();
initAds();
