import { html, raw, on } from '../lib/util.js';
import { short, pct, likeRatio } from '../lib/format.js';
import { loadLatest, sortGames } from '../lib/data.js';
import { allTrends } from '../lib/trends.js';
import { resolveGame, liveGame, getThumbs, getIcons } from '../lib/roblox.js';
import { icons as gallery } from '../lib/store.js';
import { myGames } from '../lib/mine.js';
import { loadImage, labGrid, rankRow, MEASURES, ordinal, tipsFor } from '../lib/analyze.js';
import { icon, pageHead, loading, notice, toast, modal, PLACEHOLDER } from '../lib/ui.js';

export async function render(el, parts, query) {
  const S = {
    mine: null,      // { url, name, wide, meta? }
    row: query.get('row') || '',
    pos: 2,
    wide: false,
    theme: 'dark',
    phone: false,
    squint: false,
    gray: false,
    reveal: true,
  };
  const urls = new Set();
  let token = 0;

  el.innerHTML = html`${pageHead({ eyebrow: 'Front Page Test', title: 'Would you click it?', lede: 'Drop your icon into a real row from the Roblox front page and see how it holds up next to the games people are already playing.' })}
    <div class="fpt-layout">
      <div class="stack">
        <div class="card tight">
          <div class="label">Your icon</div>
          <label class="drop" id="drop">
            <input type="file" accept="image/*" id="file" hidden>
            <div id="mine-preview" class="mine-preview"></div>
            <div><b>Drop an image here</b><div class="faint" style="font-size:12.5px">or click to pick one</div></div>
          </label>
          <div class="row wrap-ok" style="flex-wrap:wrap;margin-top:10px">
            <button class="btn sm" id="pick-mine">${icon('image')} My icons</button>
            <button class="btn sm" id="pick-game">${icon('game')} From a game</button>
            ${myGames().slice(0, 3).map((g) => html`<button class="btn sm" data-mygame="${g.id}" title="${g.name}">${icon('star')} ${g.name.length > 18 ? g.name.slice(0, 17) + '…' : g.name}</button>`)}
          </div>
          <form id="game-form" class="hide" style="margin-top:10px"><div class="row"><input class="input" name="q" placeholder="Game link, ID or name" autocomplete="off" style="height:36px"><button class="btn sm primary">Use</button></div><div id="game-results"></div></form>
          <label class="label" for="tname" style="margin-top:14px">Name on the tile</label>
          <input class="input" id="tname" placeholder="Your game name" maxlength="60">
        </div>

        <div class="card tight">
          <label class="label" for="row">Which row?</label>
          <select class="select" id="row"><option>Loading rows…</option></select>
          <label class="label" style="margin-top:12px">Spot in the row</label>
          <div class="seg seg-full" id="pos">${[1, 2, 3, 4, 5, 6].map((n) => html`<button data-pos="${n - 1}">${n}</button>`)}</div>
          <label class="label" style="margin-top:12px">Format</label>
          <div class="seg seg-full" id="fmt"><button data-wide="0">Icons</button><button data-wide="1">Thumbnails</button></div>
        </div>

        <div class="card tight">
          <div class="label">View</div>
          <div class="seg seg-full" id="theme"><button data-theme="dark">${icon('moon')} Dark</button><button data-theme="light">${icon('sun')} Light</button></div>
          <div class="seg seg-full" id="device" style="margin-top:8px"><button data-phone="0">${icon('monitor')} Computer</button><button data-phone="1">${icon('phone')} Phone</button></div>
          <div class="stack" style="gap:10px;margin-top:14px">
            <label class="check"><input type="checkbox" data-t="squint"> Squint test <span class="faint" style="font-size:12.5px">(blur, like a quick scroll)</span></label>
            <label class="check"><input type="checkbox" data-t="gray"> No colour <span class="faint" style="font-size:12.5px">(checks shape and contrast)</span></label>
            <label class="check"><input type="checkbox" data-t="reveal" checked> Outline mine</label>
          </div>
        </div>
      </div>

      <div class="stack" style="min-width:0">
        <div id="stage"></div>
        <div id="score"></div>
      </div>
    </div>`.s;

  const $ = (s) => el.querySelector(s);
  const track = (u) => { urls.add(u); return u; };

  // ---------- rows ----------
  let latest = null, trends = null;
  try {
    latest = await loadLatest();
    trends = allTrends(latest);
  } catch (e) {
    $('#stage').innerHTML = notice(`Could not load the front page rows: ${e.message}`, { kind: 'warn', ic: 'alert' }).s;
  }
  if (latest) {
    const topTrends = [...trends.keywords].sort((a, b) => b.playing - a.playing).slice(0, 14);
    const topGenres = trends.genres.slice(0, 10);
    if (!S.row) S.row = latest.sortById.has('top-trending') ? 's:top-trending' : `s:${latest.sorts[0]?.id}`;
    $('#row').innerHTML = html`<optgroup label="Front page rows">${latest.sorts.map((s) => html`<option value="s:${s.id}">${s.name}</option>`)}</optgroup>
      <optgroup label="Game types">${topTrends.map((t) => html`<option value="t:${t.key}">${t.label} games</option>`)}</optgroup>
      <optgroup label="Genres">${topGenres.map((t) => html`<option value="t:${t.key}">${t.label}</option>`)}</optgroup>`.s;
    $('#row').value = S.row;
    if ($('#row').value !== S.row) { S.row = $('#row').value; }
  }

  const rowInfo = () => {
    if (!latest) return { title: 'Front page', games: [] };
    if (S.row.startsWith('s:')) {
      const s = latest.sortById.get(S.row.slice(2));
      return { title: s?.name || 'Front page', games: sortGames(latest, S.row.slice(2)) };
    }
    const key = S.row.slice(2);
    const t = trends.keywords.find((x) => x.key === key) || trends.genres.find((x) => x.key === key);
    return { title: t ? (t.kind === 'genre' ? t.label : `${t.label} games`) : 'Games', games: t ? t.games : [] };
  };

  // ---------- your icon ----------
  async function setMine(m) {
    S.mine = m;
    if (m.wide != null && m.wide !== S.wide) S.wide = m.wide;
    if (m.name && !$('#tname').value) $('#tname').value = m.name;
    $('#mine-preview').innerHTML = html`<img src="${m.url}" alt="">`.s;
    $('#drop').classList.add('has');
    drawControls();
    draw();
  }

  async function fromBlob(blob, name = '', wide = null) {
    const url = track(URL.createObjectURL(blob));
    let w = wide;
    if (w == null) { try { const im = await loadImage(url); w = im.naturalWidth / im.naturalHeight > 1.3; } catch { w = false; } }
    setMine({ url, name, wide: w });
  }

  async function fromGame(id) {
    try {
      const g = await liveGame(id);
      let url = g.icon, wide = false;
      if (S.wide) { const th = await getThumbs(id).catch(() => []); if (th[0]) { url = th[0]; wide = true; } }
      if (!url) throw new Error('That game has no icon yet.');
      setMine({ url, name: g.name, wide, game: g });
    } catch (e) { toast(e.message, { error: true }); }
  }

  const fileIn = $('#file');
  fileIn.addEventListener('change', () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) fromBlob(f, f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40)); });
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault(); drop.classList.remove('over');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) fromBlob(f, f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40)); else toast('Drop an image file.', { error: true });
  });
  const onPaste = (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); fromBlob(f, ''); }
  };
  document.addEventListener('paste', onPaste);

  $('#pick-mine').addEventListener('click', async () => {
    let list = [];
    try { list = await gallery.all(); } catch { /* private mode */ }
    if (!list.length) { toast('No saved icons yet. Make one in the Icon Maker.'); return; }
    const local = list.map((it) => ({ it, url: track(URL.createObjectURL(it.blob)) }));
    const m = modal(html`<h3 class="h3" style="margin-bottom:12px">Pick one of your icons</h3>
      <div class="gallery">${local.map(({ it, url }) => html`<div class="gi ${it.wide ? 'wide' : ''}" data-pick="${it.id}" title="${it.name || ''}"><img src="${url}" alt=""></div>`)}</div>`.s);
    m.el.addEventListener('click', (e) => {
      const d = e.target.closest('[data-pick]');
      if (!d) return;
      const { it, url } = local.find((x) => x.it.id === d.dataset.pick);
      m.close();
      setMine({ url, name: '', wide: !!it.wide });
    });
  });

  const gameForm = $('#game-form');
  $('#pick-game').addEventListener('click', () => { gameForm.classList.toggle('hide'); if (!gameForm.classList.contains('hide')) gameForm.q.focus(); });
  gameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = gameForm.q.value.trim();
    if (!q) return;
    const out = $('#game-results');
    out.innerHTML = loading('Looking it up…').s;
    try {
      const r = await resolveGame(q);
      if (r.id) { out.innerHTML = ''; gameForm.classList.add('hide'); await fromGame(r.id); return; }
      out.innerHTML = r.results.length ? html`<div style="margin-top:8px">${r.results.slice(0, 6).map((g) => html`<div class="result" data-gid="${g.id}"><div class="grow"><b>${g.name}</b><div class="faint" style="font-size:12px">${short(g.playing)} playing</div></div></div>`)}</div>`.s
        : '<p class="faint" style="font-size:13px">No games found.</p>';
    } catch (err) { out.innerHTML = html`<p class="down" style="font-size:13px">${err.message}</p>`.s; }
  });
  on(gameForm, 'click', '[data-gid]', (e, d) => { $('#game-results').innerHTML = ''; gameForm.classList.add('hide'); fromGame(Number(d.dataset.gid)); });
  el.querySelectorAll('[data-mygame]').forEach((b) => b.addEventListener('click', () => fromGame(Number(b.dataset.mygame))));

  // ---------- controls ----------
  function drawControls() {
    el.querySelectorAll('#pos button').forEach((b) => b.classList.toggle('on', Number(b.dataset.pos) === S.pos));
    el.querySelectorAll('#fmt button').forEach((b) => b.classList.toggle('on', (b.dataset.wide === '1') === S.wide));
    el.querySelectorAll('#theme button').forEach((b) => b.classList.toggle('on', b.dataset.theme === S.theme));
    el.querySelectorAll('#device button').forEach((b) => b.classList.toggle('on', (b.dataset.phone === '1') === S.phone));
  }
  on(el, 'click', '#pos button', (e, b) => { S.pos = Number(b.dataset.pos); drawControls(); draw(); });
  on(el, 'click', '#fmt button', (e, b) => {
    S.wide = b.dataset.wide === '1';
    drawControls();
    if (S.mine?.game) fromGame(S.mine.game.id); else draw();
  });
  // The page colour changes what stands out, so the theme re-ranks too.
  on(el, 'click', '#theme button', (e, b) => { S.theme = b.dataset.theme; drawControls(); draw(); });
  on(el, 'click', '#device button', (e, b) => { S.phone = b.dataset.phone === '1'; drawControls(); draw(); });
  on(el, 'change', '[data-t]', (e, c) => { S[c.dataset.t] = c.checked; stageClass(); });
  $('#row').addEventListener('change', (e) => { S.row = e.target.value; draw(); });
  $('#tname').addEventListener('input', () => { const n = el.querySelector('.fpt-tile.mine .n'); if (n) n.textContent = $('#tname').value || 'Your game'; });

  function stageClass() {
    const st = el.querySelector('.fpt-stage');
    if (!st) return;
    st.className = ['fpt-stage', S.theme, S.phone && 'phone', S.squint && 'squint', S.gray && 'gray', S.reveal && 'reveal'].filter(Boolean).join(' ');
  }

  // ---------- stage ----------
  const thumbCache = new Map();
  async function thumbsFor(games) {
    const need = games.filter((g) => !thumbCache.has(g.id));
    await Promise.all(need.map(async (g) => { thumbCache.set(g.id, (await getThumbs(g.id).catch(() => []))[0] || null); }));
    return games.map((g) => thumbCache.get(g.id) || g.icon);
  }

  async function draw() {
    const my = ++token;
    const info = rowInfo();
    const count = 6;
    const others = info.games.filter((g) => g.id !== S.mine?.game?.id).slice(0, count - (S.mine ? 1 : 0));
    let imgs = others.map((g) => g.icon);
    const missing = others.filter((g) => !g.icon).map((g) => g.id);
    if (missing.length) {
      const m = await getIcons(missing).catch(() => new Map());
      imgs = others.map((g) => g.icon || m.get(g.id) || null);
    }
    if (S.wide) imgs = await thumbsFor(others);
    if (my !== token) return;

    const tiles = others.map((g, i) => ({ g, url: imgs[i] }));
    if (S.mine) tiles.splice(Math.min(S.pos, tiles.length), 0, { mine: true, url: S.mine.url, g: S.mine.game });

    $('#stage').innerHTML = html`<div class="fpt-stage">
      <div class="fpt-head"><span class="fpt-logo">◆</span><span>Home</span><span style="opacity:.6">Charts</span><span style="opacity:.6">Marketplace</span><span class="fake-search"></span></div>
      <h3 class="fpt-title">${info.title} ›</h3>
      <div class="fpt-row ${S.wide ? 'wide-row' : ''}">${tiles.map((t) => {
        const lr = t.g ? likeRatio(t.g) : null;
        return html`<div class="fpt-tile ${S.wide ? 'wide' : ''} ${t.mine ? 'mine' : ''}">
          <div class="fpt-img"><img src="${t.url || PLACEHOLDER}" alt="" onerror="this.onerror=null;this.src='${raw(PLACEHOLDER)}'"></div>
          <div class="n">${t.mine ? ($('#tname').value || 'Your game') : t.g.name}</div>
          <div class="m"><span>👍 ${lr == null ? (t.mine ? '92%' : '—') : pct(lr)}</span><span>👤 ${t.g ? short(t.g.playing) : '1.2K'}</span></div>
        </div>`;
      })}</div>
    </div>`.s;
    stageClass();
    if (!S.mine) {
      $('#score').innerHTML = html`<div class="card cta-card" style="text-align:center">${icon('image', 'width="28" height="28" class="faint"')}
        <h3 class="h3" style="margin:10px 0 6px">Add your icon to see how it scores</h3>
        <p class="muted" style="margin:0 0 14px">Drop an image on the left, pick one from My icons, or make a new one.</p>
        <a class="btn primary" href="#/icons">${icon('wand')} Open the Icon Maker</a></div>`.s;
      return;
    }
    score(tiles, my);
  }

  // ---------- scoring ----------
  const gridCache = new Map();
  async function grid(url) {
    if (!url) return null;
    if (gridCache.has(url)) return gridCache.get(url);
    const p = loadImage(url).then((im) => labGrid(im)).catch(() => null);
    gridCache.set(url, p);
    return p;
  }

  async function score(tiles, my) {
    $('#score').innerHTML = html`<div class="card">${loading('Comparing your icon with the row…')}</div>`.s;
    const grids = await Promise.all(tiles.map((t) => grid(t.url)));
    if (my !== token) return;
    const mi = tiles.findIndex((t) => t.mine);
    if (!grids[mi]) { $('#score').innerHTML = notice('Could not read the pixels of your image. Try uploading it as a file.', { kind: 'warn', ic: 'alert' }).s; return; }
    const ranks = rankRow(grids, S.theme);
    const nameOf = (i) => (tiles[i].mine ? 'Yours' : tiles[i].g?.name || 'Another game');
    const rows = tiles.map((t, i) => ({ i, t, r: ranks[i] })).filter((x) => x.r).sort((a, b) => a.r.rank.pull - b.r.rank.pull);
    const n = rows.length;
    const me = ranks[mi];
    if (n < 2) { $('#score').innerHTML = notice('There are no other icons in this row to compare with. Pick another row.', { kind: 'warn', ic: 'alert' }).s; return; }
    const first = rows[0], second = rows[1];
    const r = me.rank.pull;
    const verdict = r === 1
      ? (me.pull >= second.r.pull * 1.12 ? 'It draws the eye first in this row.' : `It's about level with ${nameOf(second.i)} for the most eye-catching here.`)
      : r <= Math.ceil(n / 2) ? `${nameOf(first.i)} draws the eye more.` : `It gets lost in this row. ${nameOf(first.i)} draws the eye most.`;
    const bestName = {};
    for (const k of Object.keys(MEASURES)) {
      const b = rows.find((x) => x.r.rank[k] === 1);
      if (b && b.i !== mi) bestName[k] = nameOf(b.i);
    }
    const tips = tipsFor(me, n, bestName);
    const tone = (rank) => (rank <= Math.ceil(n / 3) ? 'up' : rank <= Math.ceil(n / 2) ? 'warn' : 'down');
    $('#score').innerHTML = html`<div class="card">
      <div class="row" style="gap:20px;align-items:center;flex-wrap:wrap">
        <div class="rank-big ${tone(r)}"><b>${ordinal(r)}</b><span>of ${n}</span></div>
        <div style="flex:1;min-width:220px">
          <div class="eyebrow" style="margin-bottom:4px">Catches the eye</div>
          <h3 class="h3" style="font-size:21px">${verdict}</h3>
          <p class="muted" style="margin:6px 0 0">Ranked against the other icons in this row on the ${S.theme} page.</p>
        </div>
      </div>
      <div class="pull-list">${rows.map((x) => html`<div class="pull-row ${x.i === mi ? 'mine' : ''}">
        <span class="rank">${x.r.rank.pull}</span>
        <img src="${x.t.url || PLACEHOLDER}" alt="">
        <span class="pull-name">${nameOf(x.i)}</span>
        <span class="meter ${x.i === mi ? '' : 'dim'}"><i style="width:${Math.max(4, Math.round(x.r.share.pull * 100))}%"></i></span>
      </div>`)}</div>
      <div class="score-parts">${Object.entries(MEASURES).map(([k, m]) => html`<div class="score-part">
        <div class="spread" style="font-size:13px"><span>${m.name}</span><span class="num muted">${ordinal(me.rank[k])} of ${n}</span></div>
        <div class="meter ${tone(me.rank[k])}"><i style="width:${Math.max(4, Math.round(me.share[k] * 100))}%"></i></div></div>`)}</div>
      ${tips.length ? html`<div class="divider"></div><div class="stack" style="gap:12px">${tips.map((t) => html`<div class="tip"><b>${t.title}.</b> <span class="muted">${t.text}</span></div>`)}</div>` : ''}
      <div class="row wrap-ok" style="margin-top:18px;flex-wrap:wrap">
        <a class="btn" href="#/icons">${icon('wand')} Make a better one</a>
        <span class="hint" style="margin:0">Bars show how close each icon gets to the best one in the row. It ranks by how far each icon's colours sit from the rest of the row, which is roughly what makes eyes jump to it. It can't tell if the picture is fun or makes sense.</span>
      </div>
    </div>`.s;
  }

  // ---------- start ----------
  drawControls();
  const iconId = query.get('icon');
  const gid = Number(query.get('id')) || null;
  if (iconId) {
    const it = await gallery.get(iconId).catch(() => null);
    if (it) await fromBlob(it.blob, '', !!it.wide); else draw();
  } else if (gid) {
    await fromGame(gid);
  } else draw();

  return () => {
    token++;
    document.removeEventListener('paste', onPaste);
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 1000);
  };
}
