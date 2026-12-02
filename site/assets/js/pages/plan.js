import { html, raw, on, copyText, download, slug } from '../lib/util.js';
import { dateShort } from '../lib/format.js';
import { renderMarkdown, countTasks } from '../lib/md.js';
import { getList, setList } from '../lib/store.js';
import { icon, empty, toast, confirmBox } from '../lib/ui.js';

// ---- saved plans (localStorage list "plans") ----

export const getPlan = (id) => getList('plans').find((p) => p.id === id) || null;

export function savePlan(plan) {
  const list = getList('plans');
  const i = list.findIndex((p) => p.id === plan.id);
  if (i >= 0) list[i] = plan; else list.unshift(plan);
  setList('plans', list);
}

export function deletePlan(id) {
  setList('plans', getList('plans').filter((p) => p.id !== id));
}

export function planTitle(md, fallback = 'Untitled plan') {
  const m = String(md || '').match(/^#\s+(.+)$/m);
  return (m ? m[1] : fallback).replace(/[*_`#]/g, '').trim().slice(0, 90) || fallback;
}

export function planProgress(plan) {
  const total = countTasks(plan.md);
  const done = Math.min(total, (plan.checked || []).length);
  return { total, done, pct: total ? done / total : 0 };
}

// ---- page ----

export async function render(el, parts) {
  const plan = getPlan(parts[0]);
  if (!plan) { el.innerHTML = empty('Plan not found', 'It may have been deleted.', html`<a class="btn" href="#/plans">My plans</a>`).s; return; }
  planView(el, plan);
}

export function planView(el, plan) {
  const iconIdea = plan.iconIdea || plan.title;
  el.innerHTML = html`
    <a class="btn ghost sm" href="#/plans" style="margin:-8px 0 14px -10px">${icon('back')} My plans</a>
    <div class="spread wrap-ok" style="flex-wrap:wrap;align-items:flex-end;margin-bottom:20px">
      <div style="min-width:0">
        <div class="eyebrow">${plan.source === 'doctor' ? 'Fix plan' : 'Game plan'} · ${dateShort(plan.created)}${plan.trendLabel ? ` · ${plan.trendLabel}` : ''}</div>
        <h1 class="h1" style="font-size:clamp(28px,4vw,42px)">${plan.title}</h1>
      </div>
      <div class="row wrap-ok" style="flex-wrap:wrap">
        ${plan.source === 'doctor' && plan.gameId
          ? html`<a class="btn" href="#/doctor?id=${plan.gameId}">${icon('doctor')} Re-check game</a>`
          : html`<a class="btn" href="#/icons?idea=${encodeURIComponent(iconIdea)}">${icon('image')} Make its icon</a>`}
        <button class="btn ghost" data-act="copy">${icon('copy')} Copy</button>
        <button class="btn ghost" data-act="md">${icon('download')} .md</button>
        ${plan.source !== 'doctor' ? html`<a class="btn ghost" href="#/make?again=${plan.id}">${icon('refresh')} Redo</a>` : ''}
        <button class="btn ghost danger" data-act="del">${icon('trash')}</button>
      </div>
    </div>
    <div id="progress"></div>
    <div class="card plan-card"><div class="md" id="md">${raw(renderMarkdown(plan.md, { checked: plan.checked || [] }))}</div></div>`.s;

  const drawProgress = () => {
    const p = planProgress(plan);
    el.querySelector('#progress').innerHTML = p.total ? html`<div class="card tight plan-progress">
      <div class="spread"><b>${p.done === p.total ? 'All steps done. Ship it!' : 'Build progress'}</b><span class="muted num">${p.done} of ${p.total} steps</span></div>
      <div class="meter up" style="margin-top:9px"><i style="width:${Math.round(p.pct * 100)}%"></i></div></div>`.s : '';
  };
  drawProgress();

  on(el, 'change', 'input[data-i]', (e, box) => {
    box.closest('li')?.classList.toggle('done', box.checked);
    plan.checked = [...el.querySelectorAll('input[data-i]:checked')].map((x) => Number(x.dataset.i));
    plan.updated = Date.now();
    savePlan(plan);
    drawProgress();
  });

  on(el, 'click', '[data-copy-code]', async (e, b) => {
    await copyText(b.nextElementSibling?.textContent || '');
    b.textContent = 'Copied';
    setTimeout(() => { b.textContent = 'Copy'; }, 1400);
  });

  on(el, 'click', '[data-act]', async (e, b) => {
    const act = b.dataset.act;
    if (act === 'copy') { await copyText(plan.md); toast('Plan copied'); }
    if (act === 'md') download(`${slug(plan.title)}.md`, plan.md, 'text/markdown');
    if (act === 'del' && await confirmBox(`Delete “${plan.title}”? This can't be undone.`)) {
      deletePlan(plan.id);
      toast('Plan deleted');
      location.hash = '#/plans';
    }
  });
}
