import { html, on } from '../lib/util.js';
import { ago } from '../lib/format.js';
import { getList } from '../lib/store.js';
import { icon, pageHead, empty, toast, confirmBox } from '../lib/ui.js';
import { planProgress, deletePlan } from './plan.js';

export async function render(el) {
  const draw = () => {
    const plans = getList('plans').sort((a, b) => (b.updated || b.created) - (a.updated || a.created));
    el.innerHTML = html`${pageHead({
      eyebrow: 'My plans', title: 'Game plans',
      lede: 'Plans you make are saved in this browser. Tick off build steps as you go.',
      right: html`<a class="btn primary" href="#/make">${icon('plus')} New plan</a>`,
    })}
    ${plans.length ? html`<div class="grid g3 plans-grid">${plans.map((p) => {
      const pr = planProgress(p);
      return html`<div class="card plan-tile">
        <div class="spread" style="align-items:flex-start;gap:10px">
          <span class="pill ${p.source === 'doctor' ? 'warn' : 'accent'}">${p.source === 'doctor' ? 'Fix plan' : p.trendLabel || 'Own idea'}</span>
          <button class="btn sm ghost danger icon-only" data-del="${p.id}" title="Delete plan" aria-label="Delete plan">${icon('trash')}</button>
        </div>
        <h3 class="h3" style="margin:12px 0 4px"><a class="plan-link" href="#/plan/${p.id}">${p.title}</a></h3>
        <div class="faint" style="font-size:13px">${ago(p.updated || p.created)}</div>
        ${pr.total ? html`<div class="spread" style="margin-top:16px;font-size:12.5px"><span class="muted">${pr.done}/${pr.total} steps</span><span class="muted">${Math.round(pr.pct * 100)}%</span></div>
          <div class="meter up" style="margin-top:6px"><i style="width:${Math.max(2, Math.round(pr.pct * 100))}%"></i></div>` : ''}
      </div>`;
    })}</div>`
    : empty('No plans yet', 'Pick a game type in Game Builder, paste the prompt into Claude, and paste the plan back here to tick it off.', html`<a class="btn primary" href="#/make">${icon('build')} Open Game Builder</a>`)}`.s;
  };
  draw();
  on(el, 'click', '[data-del]', async (e, b) => {
    e.preventDefault();
    e.stopPropagation();
    const p = getList('plans').find((x) => x.id === b.dataset.del);
    if (p && await confirmBox(`Delete “${p.title}”? This can't be undone.`)) { deletePlan(p.id); toast('Plan deleted'); draw(); }
  });
}
