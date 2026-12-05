import { html, on } from '../lib/util.js';
import { short, age } from '../lib/format.js';
import { loadLatest, onStatus } from '../lib/data.js';
import { setSettings } from '../lib/store.js';
import { claudeBox, claudePrompt } from '../lib/claude.js';
import { img, icon, loading, pageHead, dataBadge, empty, toast } from '../lib/ui.js';
import * as I from '../lib/ideas.js';
import { weakGames, addLooks, reskinPrompt } from '../lib/weak.js';

const GROUPS = [
  ['now', "You'd still land in time", "A copy came out recently and hit 10K+ playing, and you'd come out within 2 weeks of it. Or almost nobody has copied the hit yet."],
  ['soon', 'Only if you finish fast', "You'd come out 2 to 3 weeks after the newest copy with 10K+ playing, most new copies are getting nobody, or the copies are too new to tell."],
];

const makeLink = (text) => `#/make?idea=${encodeURIComponent(text)}`;
const daysText = (d) => { const n = Math.floor(d); return n < 1 ? 'today' : n === 1 ? '1 day ago' : `${n} days ago`; };

export async function render(el) {
  let build = I.buildDays();
  let alive = true;

  el.innerHTML = html`${pageHead({
    eyebrow: 'Game Ideas',
    title: 'What to make next',
    lede: "Ideas from the hits on the charts right now. Each one is checked against the copies already out and timed from the day you'd release, so you can see if you'd land in time.",
  })}
    <div class="idea-bar card tight">
      <div><span class="label" style="margin:0">How long will it take you to make?</span><span class="hint" style="margin:2px 0 0;display:block">Timing is worked out from the day you'd release.</span></div>
      <div class="seg" id="build">${I.BUILD_TIMES.map(([d, l]) => html`<button data-build="${d}">${l}</button>`)}</div>
      <span id="badge"></span>
    </div>

    <div class="section">
      <div class="section-head"><div><h2 class="h2">Copy a hit in time</h2>
        <p>Fresh hits and the games other studios made after them. A copy only counts as blowing up at 10K+ playing, and the timing is worked out from the newest one that did.</p></div></div>
      <div class="wk-legend idea-legend"><span><i class="c"></i>Copies with 10K+ playing</span><span><i class="f"></i>Copies under 10K</span><span><b class="accent">▲</b> Hit came out</span></div>
      <div id="prog">${loading('Loading Roblox charts…')}</div>
      <div id="groups"></div>
    </div>

    <div class="section">
      <div class="section-head"><div><h2 class="h2">Big games with almost no copies</h2>
        <p>Games with 3K+ playing from studios that aren't verified, where at most 2 other studios have a game with a similar name at 1K+. Whether one is badly made can't be read from the numbers, so its screenshots are here for you to judge. If it looks rough, the same loop made properly with a new skin has a shot.</p></div></div>
      <div id="weak"></div>
    </div>

    <div class="section">
      <div class="section-head"><div><h2 class="h2">Fresh mixes</h2>
        <p>A theme from games under 2 months old with 1K+ playing, put in a game type that's still getting new hits, where nothing on the charts has both yet.</p></div></div>
      <div id="mixes"></div>
    </div>

    <div class="section">
      <div class="section-head"><div><h2 class="h2">Check any idea</h2>
        <p>Type a name, or ask Claude for original ones and paste them back. Claude only writes the ideas. The checks under each one come from Roblox data.</p></div></div>
      <div class="card tight">
        <form class="idea-ask" id="ask">
          <input class="input" name="q" placeholder="Game name, e.g. Dig For Dinos" autocomplete="off" aria-label="Game idea name">
          <button class="btn" type="submit">${icon('check')} Check it</button>
          <span class="faint idea-or">or</span>
          <button class="btn primary" type="button" id="ai-go">${icon('copy')} Ask Claude for ideas</button>
        </form>
      </div>
      <div id="ai-status"></div>
      <div id="checked" class="idea-results"></div>
    </div>`.s;

  const $ = (s) => el.querySelector(s);
  const paintBuild = () => el.querySelectorAll('#build button').forEach((b) => b.classList.toggle('on', Number(b.dataset.build) === build));
  paintBuild();

  const off = onStatus((s) => { const t = $('#prog .loading-text'); if (t && s) t.textContent = s; });
  let latest;
  try { latest = await loadLatest(); } catch (e) { off(); $('#prog').innerHTML = empty('Could not load Roblox data', e.message).s; return; }
  off();
  if (!alive) return;
  $('#badge').innerHTML = dataBadge(latest).s;

  const themes = I.hotThemes(latest);
  const formats = I.hotFormats(latest);
  const cands = I.candidates(latest);

  // ---------- name checks, run when a row scrolls into view ----------
  const watcher = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) { watcher.unobserve(e.target); runCheck(e.target); } }, { rootMargin: '200px' })
    : null;
  const watch = (root) => root.querySelectorAll('[data-check]:not([data-done])').forEach((n) => (watcher ? watcher.observe(n) : runCheck(n)));
  function runCheck(n) {
    n.dataset.done = '1';
    I.checkName(n.dataset.check, n.dataset.word || null).then((r) => {
      if (!n.isConnected) return;
      n.outerHTML = nameChip(r).s;
    }, () => { if (n.isConnected) n.outerHTML = html`<span class="pill idea-check" title="Roblox search didn't answer">Couldn't check</span>`.s; });
  }

  // ---------- section 1: timed copies ----------
  const groupsEl = $('#groups');
  const progEl = $('#prog');
  let done = 0;

  const drawGroups = () => {
    const graded = cands.filter((c) => c.grade);
    const pending = cands.length - graded.length;
    progEl.innerHTML = pending
      ? html`<div class="idea-prog"><span class="spinner"></span>Checked ${done} of ${cands.length} hits on Roblox. Better ones move to the top as they come in.</div>`.s
      : '';
    const by = (a, b) => a.grade.v.rank - b.grade.v.rank || b.hit.playing - a.hit.playing;
    // Hits with no name to swap and no copies yet are a short list, not a wall of empty cards.
    const bare = (c) => c.grade.v.key === 'first' && !c.ideas?.length;
    const parts = GROUPS.map(([key, title, sub]) => {
      const list = graded.filter((c) => c.grade.v.group === key && !bare(c)).sort(by);
      if (!list.length) return '';
      return html`<div class="idea-group"><div class="idea-group-head"><h3 class="h3">${title}</h3><span class="faint">${sub}</span></div>
        <div class="idea-list">${list.map(card)}</div></div>`;
    });
    const fresh = graded.filter(bare).sort((a, b) => b.hit.playing - a.hit.playing);
    if (fresh.length) {
      parts.splice(1, 0, html`<div class="idea-group"><div class="idea-group-head"><h3 class="h3">Nobody has copied these yet</h3><span class="faint">Big fresh games with almost no copies by name. You'd be one of the first, but there's no proof copies work yet.</span></div>
        <div class="card flush idea-fresh">${fresh.map((c) => html`<div class="idea-row">
          <a class="late-row" href="#/game/${c.hit.id}">${img(c.hit.icon)}<span class="late-name"><b>${c.hit.name}</b>
            <span class="faint">${short(c.hit.playing)} playing · out ${daysText(I.daysOld(c.hit) ?? 0)} · ${c.grade.list.length ? `${c.grade.list.length} ${c.grade.list.length === 1 ? 'copy' : 'copies'}${c.grade.big.length ? `, ${c.grade.big.length} with 10K+` : c.grade.working.length ? `, ${c.grade.working.length} with 1K+` : ''}` : 'no copies found'}</span></span></a>
          <a class="btn sm ghost" href="${makeLink(`A game like “${I.clean(c.hit.name)}” (${short(c.hit.playing)} playing, came out ${daysText(I.daysOld(c.hit) ?? 0)}), with my own twist.`)}">Plan a game like it ${icon('arrow')}</a>
        </div>`)}</div></div>`);
    }
    const late = graded.filter((c) => c.grade.v.group === 'late').sort(by);
    if (late.length) {
      parts.push(html`<details class="late-list card tight"><summary><b>Too late to copy</b> <span class="faint">${late.length} hit${late.length === 1 ? '' : 's'} you'd reach too late, or where no copy blew up</span></summary>
        ${late.map((c) => html`<a class="late-row" href="#/game/${c.hit.id}">${img(c.hit.icon)}<span class="late-name"><b>${c.hit.name}</b><span class="faint">${c.grade.why}</span></span><span class="pill down">${c.grade.v.text}</span></a>`)}</details>`);
    }
    if (!pending && !graded.length) parts.push(empty('No hits to check', 'Nothing fresh on the charts has enough players right now.'));
    const open = groupsEl.querySelector('.late-list')?.open;
    groupsEl.innerHTML = html`${parts}`.s;
    if (open) groupsEl.querySelector('.late-list')?.setAttribute('open', '');
    watch(groupsEl);
  };

  const regrade = () => { for (const c of cands) if (c.copies) c.grade = I.grade(c.hit, c.copies, build); };

  drawGroups();
  for (const c of cands) {
    I.findCopies(c, latest).then((r) => { c.copies = r.copies; c.searched = r.searched; }, () => { c.copies = c.chart; })
      .then(() => {
        if (!alive) return;
        c.grade = I.grade(c.hit, c.copies, build);
        c.ideas = I.nameIdeas(c, c.copies, themes, latest, 4);
        done++;
        drawGroups();
      });
  }

  // ---------- real demand, little competition ----------
  const weak = weakGames(latest).slice(0, 10);
  const weakEl = $('#weak');
  const weakRow = (r) => {
    const g = r.g;
    const named = r.rivals ? `${r.rivals} game${r.rivals === 1 ? '' : 's'} with a similar name at 1K+` : 'no game with a similar name at 1K+';
    const genre = r.genre ? ` · ${r.genreCount} other ${r.genre} game${r.genreCount === 1 ? '' : 's'} at 1K+` : '';
    const shots = r.shots === undefined ? html`<span class="faint weak-shots-note">Loading screenshots…</span>`
      : r.shots === null ? html`<span class="faint weak-shots-note">Couldn't load screenshots</span>`
        : !r.shots.length ? html`<span class="faint weak-shots-note">No screenshots on its page</span>`
          : r.shots.slice(0, 4).map((u) => html`<img src="${u}" alt="" loading="lazy">`);
    return html`<div class="idea-row">
        <a class="late-row" href="#/game/${g.id}">${img(g.icon)}<span class="late-name"><b>${g.name}</b>
          <span class="faint">${short(g.playing)} playing · ${age(g.created)} old · ${named}${genre}</span></span></a>
        ${r.facts.length ? html`<span class="weak-why">${r.facts.map((x) => html`<span class="pill ${x.soft ? '' : 'warn'}" title="${x.tip}">${x.text}</span>`)}</span>` : ''}
        <button class="btn sm" type="button" data-reskin="${g.id}">${icon('copy')} Reskin it with Claude</button>
      </div>
      <a class="weak-shots" href="#/game/${g.id}" title="Open the game">${shots}</a>`;
  };
  weakEl.innerHTML = weak.length
    ? html`<div class="card flush">${weak.map((r) => html`<div class="weak-item" data-weak="${r.g.id}"><div class="weak-body">${weakRow(r)}</div><div class="weak-ai" data-ai="${r.g.id}"></div></div>`)}</div>`.s
    : html`<div class="card tight muted" style="font-size:14px">Nothing right now: every game on the charts with 3K+ playing comes from a verified studio, already has 3+ copies at 1K+, or is in a game type where 8+ studios have a new game at 1K+.</div>`.s;
  addLooks(weak, (r) => {
    const body = alive && weakEl.querySelector(`[data-weak="${r.g.id}"] .weak-body`);
    if (body) body.innerHTML = weakRow(r).s;
  });

  on(el, 'click', '[data-reskin]', (e, b) => {
    const r = weak.find((x) => String(x.g.id) === b.dataset.reskin);
    const slot = weakEl.querySelector(`[data-ai="${b.dataset.reskin}"]`);
    if (!r || !slot) return;
    if (slot.innerHTML) { slot.innerHTML = ''; return; }
    const box = claudeBox(slot, {
      prompt: claudePrompt('You help a solo Roblox developer reskin games. You know what kids on Roblox click on. Plain words, no hype.', reskinPrompt(r)),
      sub: `Paste it into a new Claude chat. It has ${I.clean(r.g.name) || r.g.name}'s numbers and description in it.`,
      paste: {
        label: "Paste Claude's reskins here to check them",
        placeholder: 'Name | theme and what you do | why it beats the original',
        hint: 'Use the copy button on the code block, or on the whole reply. Each one gets checked below.',
        button: 'Check these',
        minLength: 10,
        onPaste: (text) => {
          const ideas = I.parseAiIdeas(text);
          if (!ideas.length) return 'No reskins found in that. Each one needs its own line, like: Name | theme | why.';
          for (const idea of ideas.slice().reverse()) addResult(idea, { top: true });
          box.querySelector('textarea').value = '';
          toast(`Checking ${ideas.length} reskin${ideas.length === 1 ? '' : 's'}`);
          checkedEl.firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
      },
    });
  });

  // ---------- section 2: mixes ----------
  const mixList = I.mixes(latest, themes, formats, 8);
  $('#mixes').innerHTML = mixList.length
    ? html`<div class="card flush idea-mixes">${mixList.map((m) => html`<div class="idea-row">
        <div class="idea-name"><b>${m.name}</b>
          <span class="faint">${m.theme.word}: ${quoteName(m.theme.src.name)} is ${Math.floor(m.theme.days)} days old with ${short(m.theme.src.playing)} playing · ${m.format.label}: ${m.format.young.length} game${m.format.young.length === 1 ? '' : 's'} under 2 months old with 1K+, newest ${daysText(m.format.newestDays)}</span></div>
        <span class="pill ${m.strong ? 'up' : ''}" title="${m.strong ? 'Both the theme and the game type had a new hit in the last 3 weeks' : 'One side is a few weeks old'}">${m.strong ? 'Both fresh' : 'Older trend'}</span>
        <span class="pill idea-check" data-check="${m.name}" data-word="${m.theme.word}">Checking name…</span>
        <a class="btn sm ghost" href="${makeLink(`${m.name}. A ${m.format.label} game about ${I.plural(m.theme.word).toLowerCase()}. ${m.theme.word} games like “${I.clean(m.theme.src.name)}” are getting players right now, and new ${m.format.label} games are still landing.`)}">Plan it ${icon('arrow')}</a>
      </div>`)}</div>`.s
    : html`<div class="card tight muted" style="font-size:14px">No clean mixes right now: the hot themes are already in every game type that's still getting new hits.</div>`.s;
  watch($('#mixes'));

  // ---------- section 3: check an idea / AI ideas ----------
  const checkedEl = $('#checked');
  const graded = () => cands.filter((c) => c.grade);

  function addResult(idea, { top = false } = {}) {
    const rel = I.relate(idea, { themes, formats, graded: graded() });
    const box = document.createElement('div');
    box.className = 'card tight idea-result';
    box.innerHTML = html`<div class="spread" style="align-items:flex-start;gap:10px"><b class="idea-title">${idea.name}</b><span class="pill" data-verdict>Checking…</span></div>
      ${idea.what ? html`<p class="idea-what">${idea.what}${idea.why ? html` <span class="faint">${idea.why}</span>` : ''}</p>` : ''}
      <ul class="idea-why">
        ${rel.good.map((l) => html`<li class="good">${l}</li>`)}
        ${rel.warn.map((l) => html`<li class="warn">${l}</li>`)}
        ${rel.bad.map((l) => html`<li class="bad">${l}</li>`)}
        ${!rel.good.length && !rel.warn.length && !rel.bad.length ? html`<li>It doesn't use any hot theme, game type or copycat wave tracked here. That could be a gap, or a sign nobody wants it.</li>` : ''}
      </ul>
      <div class="row idea-result-foot"><span class="pill idea-check" data-check="${idea.name}">Checking name…</span>
        <a class="btn sm ghost" href="${makeLink(idea.what ? `${idea.name}. ${idea.what}` : idea.name)}">Plan it ${icon('arrow')}</a></div>`.s;
    if (top) checkedEl.prepend(box); else checkedEl.append(box);
    const v = box.querySelector('[data-verdict]');
    I.checkName(idea.name).then((r) => {
      const taken = r.exact.find((g) => g.playing >= I.WORKING);
      const [cls, text, tip] = taken ? ['down', 'Taken', `“${taken.name}” already has ${short(taken.playing)} playing`]
        : rel.bad.length && !rel.good.length ? ['down', 'Late trend', rel.bad[0]]
          : rel.good.length && rel.bad.length ? ['warn', 'Mixed', `${rel.good[0]}. But: ${rel.bad[0]}`]
          : rel.warn.length ? ['warn', 'Be quick', rel.warn[0]]
            : rel.good.length ? ['up', 'Rides a trend', rel.good[0]]
              : ['', 'No match', "It doesn't share a hot theme, game type or copycat wave tracked here"];
      v.className = `pill ${cls}`;
      v.textContent = text;
      v.title = tip;
    }, () => { v.textContent = 'Not checked'; });
    watch(box);
  }

  on(el, 'submit', '#ask', (e, form) => {
    e.preventDefault();
    const q = form.q.value.trim();
    if (!q) return;
    addResult({ name: q }, { top: true });
    form.q.value = '';
  });

  on(el, 'click', '#ai-go', () => {
    const box = claudeBox($('#ai-status'), {
      prompt: claudePrompt(
        'You come up with Roblox game ideas for a solo developer. You know what gets clicks on Roblox: short names, one clear thing to do, a creature or object people already like. Plain words, no hype.',
        aiPrompt({ latest, themes, formats, graded: graded(), build }),
      ),
      sub: "Paste it into a new Claude chat. It has today's hits, waves and themes in it.",
      paste: {
        label: "Paste Claude's ideas here to check them",
        placeholder: 'Name | what you do | why players would click it',
        hint: 'Use the copy button on the code block, or on the whole reply. Each idea gets the same checks as the ones above.',
        button: 'Check these ideas',
        minLength: 10,
        onPaste: (text) => {
          const ideas = I.parseAiIdeas(text);
          if (!ideas.length) return 'No ideas found in that. Each one needs its own line, like: Name | what you do | why players click.';
          for (const idea of ideas.slice().reverse()) addResult(idea, { top: true });
          box.querySelector('textarea').value = '';
          toast(`Checking ${ideas.length} idea${ideas.length === 1 ? '' : 's'}`);
          checkedEl.firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
      },
    });
  });

  on(el, 'click', '#build button', (e, b) => {
    build = Number(b.dataset.build);
    setSettings({ ideaBuild: build });
    paintBuild();
    regrade();
    drawGroups();
  });

  return () => { alive = false; watcher?.disconnect(); };
}

const quoteName = (s) => `“${I.clean(s) || s}”`;

function nameChip(r) {
  const taken = r.exact[0];
  if (taken) {
    const big = taken.playing >= I.WORKING;
    return html`<a class="pill ${big ? 'down' : 'warn'} idea-check" href="#/game/${taken.id}" title="${taken.name}">${big ? 'Taken' : 'Name used'} · ${short(taken.playing)} playing</a>`;
  }
  const close = r.close[0];
  if (close) return html`<a class="pill warn idea-check" href="#/game/${close.id}" title="${close.name}">Close: ${I.clean(close.name) || close.name} · ${short(close.playing)}</a>`;
  return html`<span class="pill up idea-check" title="No game with all these words came up in the first page of Roblox search results">Looks free</span>`;
}

function card(c) {
  const g = c.grade;
  const hit = c.hit;
  const f = c.frame;
  const hitWeek = Math.floor((I.daysOld(hit) ?? 9999) / 7);
  const hitCol = hitWeek < 8 ? 7 - hitWeek : -1;
  const max = Math.max(1, ...g.weeks.map((w) => w.w + w.n));
  const third = g.newest
    ? html`<div><b>${Math.floor(g.newest.d)}d</b><span>since the newest 10K+ copy</span></div>`
    : html`<div><b>${age(hit.created)}</b><span>since the hit came out</span></div>`;
  const side = I.copySide(c.copies || []);
  const winSide = side === 'verb' ? 'the action' : side === 'subject' ? 'the ending' : '';
  const ideas = c.ideas || [];

  return html`<div class="card idea-card">
    <div class="idea-top">
      <a class="wave-hit" href="#/game/${hit.id}">${img(hit.icon)}
        <div style="min-width:0"><span class="gname">${hit.name}</span>
          <span class="gsub">${short(hit.playing)} playing · made ${hit.created ? age(hit.created) : '?'} ago${f ? ` · “${I.frameText(f, 'subject')}”` : ''}</span></div></a>
      <span class="pill ${g.v.cls}">${g.v.text}</span>
    </div>
    <div class="wave-nums">
      <div><b>${g.list.length}</b><span>copies found</span></div>
      <div><b>${g.big.length}</b><span>with 10K+ playing</span></div>
      ${third}
    </div>
    <ul class="idea-why">${g.lines.map((l) => html`<li>${l}</li>`)}</ul>
    ${g.list.length >= 3 ? html`<div>
      <div class="weeks w8">${g.weeks.map((w, i) => {
        const ago = 7 - i;
        const when = ago === 0 ? 'This week' : ago === 1 ? 'Last week' : `${ago} weeks ago`;
        return html`<div class="wk" title="${`${when}: ${w.w} copies with 10K+ playing, ${w.n} under 10K`}">
          <span class="wk-n">${w.w + w.n || ''}</span>
          ${w.n ? html`<i class="f" style="height:${(w.n / max) * 70}%"></i>` : ''}
          ${w.w ? html`<i class="c" style="height:${(w.w / max) * 70}%"></i>` : ''}
        </div>`;
      })}</div>
      ${hitCol >= 0 ? html`<div class="wk-marks w8">${g.weeks.map((_, i) => html`<span>${i === hitCol ? html`<b title="${`The hit came out ${hitWeek === 0 ? 'this week' : hitWeek === 1 ? 'last week' : `${hitWeek} weeks ago`}`}">▲</b>` : ''}</span>`)}</div>` : ''}
      <div class="wk-axis"><span>7 weeks ago</span><span>This week</span></div>
    </div>` : ''}
    ${ideas.length ? html`<div class="idea-rows">
      <div class="idea-rows-head"><span class="label" style="margin:0">Same shape, not used by the copies we found</span>${winSide ? html`<span class="faint">Copies that got players mostly change ${winSide}</span>` : ''}</div>
      ${ideas.map((x) => html`<div class="idea-row">
        <div class="idea-name"><b>${x.name}</b></div>
        <span class="pill idea-check" data-check="${x.name}" data-word="${x.word}">Checking name…</span>
        <a class="btn sm ghost" href="${makeLink(`${x.name}. Same idea as “${I.clean(hit.name)}” (${short(hit.playing)} playing right now), with ${x.axis === 'verb' ? `“${x.word}” as the thing you do` : `${I.plural(x.word).toLowerCase()} instead`}. Keep what makes the original fun.`)}">Plan it ${icon('arrow')}</a>
      </div>`)}
    </div>` : html`<div class="idea-rows"><div class="idea-row">
      <div class="idea-name"><span class="faint">${f ? 'No good swaps left in this name.' : 'This name has no word to swap, so the idea is your own spin on it.'}</span></div>
      <a class="btn sm ghost" href="${makeLink(`A game like “${I.clean(hit.name)}” (${short(hit.playing)} playing, came out ${hit.created ? age(hit.created) + ' ago' : 'recently'}), with my own twist.`)}">Plan a game like it ${icon('arrow')}</a>
    </div></div>`}
  </div>`;
}

function aiPrompt({ latest, themes, formats, graded, build }) {
  const q = (s) => `"${I.clean(s) || s}"`;
  const fresh = graded.filter((c) => c.grade.v.key === 'first').slice(0, 6);
  const paying = graded.filter((c) => c.grade.v.key === 'go' || c.grade.v.key === 'hurry').slice(0, 5);
  const over = graded.filter((c) => c.grade.v.group === 'late').slice(0, 5);
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const lines = [
    `Today is ${day}. The developer works alone and has about ${I.buildLabel(build)} to build the game.`,
    '',
    'What is happening on Roblox right now (from the charts and Roblox search):',
    fresh.length ? 'Fresh hits almost nobody has copied yet:' : '',
    ...fresh.map((c) => `- ${q(c.hit.name)}: ${short(c.hit.playing)} playing, ${Math.floor(I.daysOld(c.hit) ?? 0)} days old`),
    paying.length ? `Copycat waves the developer could still land in with a ${I.buildLabel(build)} build:` : '',
    ...paying.map((c) => `- ${q(c.hit.name)}${c.grade.newest ? `, newest copy with 10K+ playing ${q(c.grade.newest.name)} (${short(c.grade.newest.playing)} playing, ${Math.floor(c.grade.newest.d)} days old)` : ''}`),
    over.length ? 'Waves that are too late to start, avoid these:' : '',
    ...over.map((c) => `- ${q(c.hit.name)}`),
    `Themes getting players: ${themes.slice(0, 10).map((t) => t.word).join(', ')}`,
    `Game types still getting new hits: ${formats.filter((f) => !f.frame).slice(0, 6).map((f) => `${f.label} (${f.young.length} under 2 months old with 1K+ playing)`).join(', ')}`,
    `Name shapes landing lately: ${formats.filter((f) => f.frame).slice(0, 4).map((f) => `"${f.label}"`).join(', ') || 'none'}`,
    `Biggest games on the charts: ${latest.games.slice().sort((a, b) => b.playing - a.playing).slice(0, 6).map((g) => q(g.name)).join(', ')}`,
  ].filter((l) => l !== '');
  return `${lines.join('\n')}

Write 8 original Roblox game ideas this developer could build in ${I.buildLabel(build)}. Mix what is working above in a new way. Don't copy a game listed above, and don't use the waves that are over. Names should be short and clickable like the ones above (2 to 4 words).
Put all 8 in one code block, one idea per line, exactly like this:
Name | what you do, in one sentence | why players would click it, in one sentence
After the code block, add one short line on which idea you'd make first and why.`;
}
