import { html, on, uid, clip } from '../lib/util.js';
import { short, pct, growth, usd, age, likeRatio } from '../lib/format.js';
import { loadLatest } from '../lib/data.js';
import { allTrends, sortTrends, findTrend, roomLabel } from '../lib/trends.js';
import { estimate } from '../lib/earnings.js';
import { chat, providerName, isFree, statusText } from '../lib/ai.js';
import { renderMarkdown } from '../lib/md.js';
import { icon, img, loading, pageHead, notice, toast } from '../lib/ui.js';
import { planView, savePlan, planTitle, getPlan } from './plan.js';

const CHOICES = {
  scope: {
    label: 'How big?',
    opts: [
      { id: 'small', label: 'Small', text: 'Playable in a weekend or two', prompt: 'a small first version a solo dev can ship in 1-2 weekends; 10-14 build steps' },
      { id: 'medium', label: 'Medium', text: 'About a month of evenings', prompt: 'a solid version a solo dev can ship in about a month of evenings; 16-22 build steps' },
      { id: 'big', label: 'Big', text: 'A few months, room to grow', prompt: 'a bigger game built over 2-3 months, launched early and updated weekly; 22-30 build steps grouped by phase' },
    ],
  },
  exp: {
    label: 'Your scripting',
    opts: [
      { id: 'new', label: 'New to Luau', text: 'Explain every script', prompt: 'is new to Luau: keep scripts short, comment almost every line, and say exactly where each script goes in Explorer' },
      { id: 'some', label: 'Some', text: 'Normal code, short notes', prompt: 'knows some Luau: normal code with short comments' },
      { id: 'pro', label: 'Comfortable', text: 'Skip the basics', prompt: 'is comfortable with Luau: use ModuleScripts and clean structure, skip basics' },
    ],
  },
  money: {
    label: 'Monetization',
    opts: [
      { id: 'fair', label: 'Fair', text: 'Cosmetics and gentle boosts', prompt: 'fair: cosmetics, convenience and small boosts, nothing that blocks free players' },
      { id: 'balanced', label: 'Balanced', text: 'What most top games do', prompt: 'balanced: the mix of game passes and developer products that top games in this genre use' },
      { id: 'max', label: 'Max earnings', text: 'Aggressive, not pay-to-win', prompt: 'aggressive: strong developer products, limited-time offers and a premium pass, but never pay-to-win against other players' },
    ],
  },
};

const SYSTEM = `You are a senior Roblox game designer and Luau scripter. You help one solo developer plan a game they can actually finish and launch.
Write plain, direct English. Short sentences. No hype, no emojis, no filler.
Reply with GitHub-flavoured Markdown only, using exactly these sections in this order:

# <Game name>
One sentence that sells the game.

## Why this can work now
3-5 bullets that use the real numbers you were given.

## Core loop
The 30-second loop as a numbered list, then what keeps players coming back tomorrow.

## What makes it different
3 bullets. Each is a concrete twist, not "better graphics".

## Progression
Bullets: what players unlock, in order, and roughly how long each takes.

## Monetization
A table with columns: Item | Type | Robux | Why players buy it. Use Game Pass or Developer Product. Realistic Robux prices (25-1500). Then one line on Premium Payouts.

## Build plan
Group steps under "### " phase headings. Every step is a checklist item written as "- [ ] " and is a concrete task doable in one sitting.

## Starter scripts
2 or 3 complete, working Luau scripts in \`\`\`lua code fences. Before each, say where it goes in Explorer (for example ServerScriptService > Leaderstats). Use modern APIs only: task.wait, task.spawn, Players.PlayerAdded, DataStoreService with pcall, RemoteEvents in ReplicatedStorage. Never use wait(), spawn() or deprecated APIs. Validate everything a client sends on the server.

## Icon and thumbnail ideas
3 icon concepts (main subject, expression, background colour) and 2 thumbnail scenes.

## Launch checklist
Checklist items written as "- [ ] ".

## Name ideas
8 short names players would actually search for.`;

function trendBrief(t) {
  const lines = [
    `Game type: "${t.label}"${t.alias ? ` (also "${t.alias}")` : ''}. ${t.count} games on the Roblox charts from ${t.creators} studios, ${short(t.playing)} players right now.`,
    t.growth != null ? `Players changed ${growth(t.growth)} over the last ${t.growthBasis || 7} days.` : `${pct(t.newShare)} of players are in games under 4 months old.`,
    `The biggest game has ${pct(t.topShare)} of players. Room-to-join score: ${t.room}/100 (${roomLabel(t.room).text}).`,
    `Typical like ratio ${t.likes != null ? pct(t.likes) : 'unknown'}, typical server size ${t.server ?? 'unknown'}.`,
    'Top games in it right now:',
    ...t.games.slice(0, 8).map((g) => {
      const lr = likeRatio(g);
      return `- ${g.name} (by ${g.creator?.name || 'unknown'}): ${short(g.playing)} playing, ${lr != null ? pct(lr) + ' likes' : 'likes unknown'}, ${age(g.created)} old, about ${usd(estimate(g).usdMonth)}/month.${g.desc ? ' "' + clip(g.desc.replace(/\s+/g, ' '), 150) + '"' : ''}`;
    }),
  ];
  return lines.join('\n');
}

function userPrompt({ trend, idea, choices, twist }) {
  const c = Object.fromEntries(Object.entries(choices).map(([k, id]) => [k, CHOICES[k].opts.find((o) => o.id === id)]));
  return [
    trend ? `Make a game plan for a new game in this trending game type.\n\n${trendBrief(trend)}\n\nThe new game must be clearly its own thing, not a copy of the games above.` : `Make a game plan for this idea:\n\n${idea}`,
    trend && idea ? `\nThe developer's own idea for it: ${idea}` : '',
    twist ? `\nTheir twist: ${twist}` : '',
    `\nScope: ${c.scope.prompt}.`,
    `The developer ${c.exp.prompt}.`,
    `Monetization style: ${c.money.prompt}.`,
  ].filter(Boolean).join('\n');
}

export async function render(el, parts, query) {
  const again = query.get('again') ? getPlan(query.get('again')) : null;
  const state = {
    trendKey: query.get('trend') || again?.trendKey || null,
    own: !!again?.idea && !again?.trendKey,
    idea: again?.idea || query.get('idea') || '',
    twist: again?.twist || '',
    sort: 'fastest',
    choices: { scope: 'medium', exp: 'some', money: 'balanced', ...(again?.choices || {}) },
  };
  if (state.idea && !state.trendKey) state.own = true;
  let latest = null;
  let ctrl = null;

  el.innerHTML = html`${pageHead({ eyebrow: 'Game Builder', title: 'What game do you want to make?', lede: 'Pick a game type that is blowing up, or bring your own idea. You get a full plan: core loop, monetization, build steps and starter scripts.' })}
    <div id="builder">
      <div class="card">
        <div class="spread wrap-ok" style="margin-bottom:14px;flex-wrap:wrap">
          <div class="step-label"><span class="mono accent">01</span> Pick a game type</div>
          <div class="seg" id="tsort"><button data-s="fastest">Fastest</button><button data-s="open">Most room</button><button data-s="biggest">Biggest</button></div>
        </div>
        <div class="option-grid" id="types">${loading('Loading trends…')}</div>
        <div class="option-grid" style="margin-top:10px">
          <button class="option own-opt" data-own="1"><span class="opt-ic">${icon('wand')}</span><span><b>My own idea</b><span>Describe it and get a plan for it</span></span></button>
          <a class="option" href="#/ideas"><span class="opt-ic">${icon('spark')}</span><span><b>Need an idea?</b><span>Ideas from what's blowing up, timed so you're not late</span></span></a>
        </div>
        <div id="idea-box" class="field" style="margin-top:14px">
          <label class="label" for="idea" id="idea-label">Your idea</label>
          <textarea class="textarea" id="idea" placeholder="e.g. A co-op game where you run a haunted hotel and the guests are ghosts who want different things">${state.idea}</textarea>
        </div>
      </div>

      <div class="card" style="margin-top:16px">
        <div class="step-label" style="margin-bottom:14px"><span class="mono accent">02</span> A few choices</div>
        <div class="grid g3">${Object.entries(CHOICES).map(([k, c]) => html`<div>
          <div class="label">${c.label}</div>
          <div class="seg seg-full" data-choice="${k}">${c.opts.map((o) => html`<button data-v="${o.id}">${o.label}</button>`)}</div>
          <div class="hint" data-hint="${k}"></div></div>`)}</div>
        <div class="field" style="margin-top:18px">
          <label class="label" for="twist">Your twist <span class="faint" style="font-weight:500">(optional)</span></label>
          <input class="input" id="twist" placeholder="e.g. it's underwater, co-op only, everything is a cat" value="${state.twist}">
        </div>
      </div>

      <div class="spread wrap-ok" style="margin-top:18px;flex-wrap:wrap">
        <span class="hint" style="margin:0">${icon('spark', 'width="13" height="13" style="vertical-align:-2px"')} Written by ${providerName()}.${isFree() ? ' Free, no account. Takes about a minute.' : ''} Change it in <a class="accent" href="#/settings">Settings</a>.</span>
        <button class="btn primary lg" id="go">Make my plan ${icon('arrow')}</button>
      </div>
    </div>
    <div id="result"></div>`.s;

  const typesEl = el.querySelector('#types');
  const ideaBox = el.querySelector('#idea-box');

  const drawChoices = () => {
    for (const [k, c] of Object.entries(CHOICES)) {
      el.querySelectorAll(`[data-choice="${k}"] button`).forEach((b) => b.classList.toggle('on', b.dataset.v === state.choices[k]));
      el.querySelector(`[data-hint="${k}"]`).textContent = c.opts.find((o) => o.id === state.choices[k])?.text || '';
    }
  };

  const drawTypes = () => {
    el.querySelectorAll('#tsort button').forEach((b) => b.classList.toggle('on', b.dataset.s === state.sort));
    el.querySelector('.own-opt').classList.toggle('on', state.own);
    ideaBox.classList.toggle('hide', !state.own && !state.trendKey);
    el.querySelector('#idea-label').innerHTML = state.own ? 'Your idea' : 'Anything you already have in mind? <span class="faint" style="font-weight:500">(optional)</span>';
    if (!latest) return;
    const trends = allTrends(latest).keywords;
    let list = sortTrends(trends, state.sort).slice(0, 11);
    const picked = state.trendKey && findTrend(latest, state.trendKey);
    if (picked && !list.includes(picked)) list = [picked, ...list.slice(0, 10)];
    typesEl.innerHTML = html`${list.map((t) => {
      const rl = roomLabel(t.room);
      return html`<button class="option ${t.key === state.trendKey && !state.own ? 'on' : ''}" data-key="${t.key}">
        <span class="trend-icons">${t.games.slice(0, 3).map((g) => img(g.icon))}</span>
        <span style="min-width:0"><b>${t.label}</b><span>${short(t.playing)} playing · ${t.growth != null ? html`<span class="${t.growth >= 0 ? 'up' : 'down'}">${growth(t.growth)}</span>` : html`<span class="${rl.cls}">${rl.text}</span>`}</span></span>
      </button>`;
    })}`.s;
  };

  drawChoices();
  drawTypes();
  loadLatest().then((l) => { latest = l; drawTypes(); }).catch((e) => {
    typesEl.innerHTML = notice(`Could not load trends (${e.message}). You can still use your own idea.`, { kind: 'warn', ic: 'alert' }).s;
    state.own = true; drawTypes();
  });

  on(el, 'click', '#tsort button', (e, b) => { state.sort = b.dataset.s; drawTypes(); });
  on(el, 'click', '.option[data-key]', (e, b) => { state.trendKey = b.dataset.key; state.own = false; drawTypes(); });
  on(el, 'click', '.own-opt', () => { state.own = true; state.trendKey = null; drawTypes(); el.querySelector('#idea').focus(); });
  on(el, 'click', '[data-choice] button', (e, b) => { state.choices[b.closest('[data-choice]').dataset.choice] = b.dataset.v; drawChoices(); });

  el.querySelector('#go').addEventListener('click', () => {
    state.idea = el.querySelector('#idea').value.trim();
    state.twist = el.querySelector('#twist').value.trim();
    const trend = !state.own && state.trendKey && latest ? findTrend(latest, state.trendKey) : null;
    if (!trend && !state.idea) {
      toast(state.own ? 'Describe your idea first.' : 'Pick a game type or write your own idea.', { error: true });
      return;
    }
    generate(trend);
  });

  async function generate(trend) {
    const builder = el.querySelector('#builder');
    const result = el.querySelector('#result');
    const label = trend ? trend.label : 'Own idea';
    builder.classList.add('hide');
    result.innerHTML = html`<div class="card tight gen-bar">
        <div class="row" style="min-width:0"><div class="spinner" style="width:18px;height:18px;border-width:2px;margin:0"></div>
          <span style="min-width:0"><b>Writing your plan</b> <span class="muted">· ${label} · ${state.choices.scope}</span><span class="faint" id="gen-count" style="margin-left:8px;font-size:13px"></span></span></div>
        <button class="btn sm" id="stop">${icon('stop')} Stop</button>
      </div>
      <div class="card plan-card" style="margin-top:14px"><div class="md typing" id="stream"><p class="muted">Thinking about ${trend ? `what is working in ${trend.label} games` : 'your idea'}…</p></div></div>`.s;
    const streamEl = result.querySelector('#stream');
    const countEl = result.querySelector('#gen-count');
    ctrl = new AbortController();
    result.querySelector('#stop').addEventListener('click', () => ctrl.abort());

    let text = '', queued = false;
    const words = () => (text.trim() ? text.trim().split(/\s+/).length : 0);
    const paint = () => { queued = false; streamEl.innerHTML = renderMarkdown(text); countEl.textContent = `${words()} words`; };
    try {
      text = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: userPrompt({ trend, idea: state.idea, choices: state.choices, twist: state.twist }) }], {
        signal: ctrl.signal,
        onToken: (d, full) => { text = full; if (!queued) { queued = true; requestAnimationFrame(paint); } },
        onStatus: (st) => { countEl.textContent = words() ? `${words()} words · ${statusText(st)}` : statusText(st); },
      });
      if (text.trim().length < 80) throw new Error('The AI sent back an empty answer. Try again.');
      finish(trend, text);
    } catch (e) {
      if (ctrl.signal.aborted && text.trim().length > 200) {
        streamEl.classList.remove('typing');
        result.querySelector('.gen-bar').innerHTML = html`<span><b>Stopped.</b> <span class="muted">Keep what it wrote so far?</span></span>
          <div class="row"><button class="btn sm primary" id="keep">${icon('save')} Save it</button><button class="btn sm ghost" id="back">Start over</button></div>`.s;
        result.querySelector('#keep').addEventListener('click', () => finish(trend, text));
        result.querySelector('#back').addEventListener('click', () => { result.innerHTML = ''; builder.classList.remove('hide'); });
        return;
      }
      result.innerHTML = html`${notice(ctrl.signal.aborted ? 'Stopped.' : html`<b>That didn't work.</b> ${e.message}`, { kind: ctrl.signal.aborted ? '' : 'warn', ic: ctrl.signal.aborted ? 'info' : 'alert' })}`.s;
      builder.classList.remove('hide');
    } finally {
      ctrl = null;
    }
  }

  function finish(trend, text) {
    const md = text.replace(/^(\s*([-*+]|\d+[.)])\s+)\[[xX]\]/gm, '$1[ ]').trim();
    const plan = {
      id: uid(), created: Date.now(), updated: Date.now(), source: trend ? 'trend' : 'idea',
      trendKey: trend?.key || null, trendLabel: trend?.label || null,
      idea: state.idea, twist: state.twist, choices: { ...state.choices },
      title: planTitle(md, trend ? `${trend.label} game` : 'My game'), md, checked: [],
    };
    plan.iconIdea = `${plan.title}, ${trend ? trend.label + ' game' : clip(state.idea, 120)}`;
    savePlan(plan);
    toast('Saved to My plans');
    el.innerHTML = '';
    const box = document.createElement('div');
    el.appendChild(box);
    planView(box, plan);
    history.replaceState(null, '', `#/plan/${plan.id}`);
  }

  return () => ctrl?.abort();
}
