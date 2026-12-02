import { html, raw, on, median, uid } from '../lib/util.js';
import { short, int, pct, ago, daysSince, likeRatio, growth } from '../lib/format.js';
import { loadLatest } from '../lib/data.js';
import { allTrends } from '../lib/trends.js';
import { liveGame, getThumbs, getPasses, getBadgeCount, gameUrl } from '../lib/roblox.js';
import { loadImage, features, standOut } from '../lib/analyze.js';
import { scoreRing } from '../lib/charts.js';
import { chat, providerName, statusText } from '../lib/ai.js';
import { renderMarkdown } from '../lib/md.js';
import { getObj } from '../lib/store.js';
import { icon, img, pageHead, finder, loading, notice, toast } from '../lib/ui.js';
import { savePlan, planTitle } from './plan.js';

const SCORE = { pass: 1, warn: 0.5, fail: 0 };
const BAD = { pass: 0, warn: 0.45, fail: 1 };
const MARK = { pass: '✓', warn: '!', fail: '✕' };

export async function render(el, parts, query) {
  let ctrl = null;
  const fresh = () => { ctrl?.abort(); ctrl = null; el.innerHTML = ''; const d = document.createElement('div'); el.appendChild(d); return d; };

  function start() {
    const box = fresh();
    const mine = getObj('mygame', null);
    box.innerHTML = html`${pageHead({ eyebrow: 'Game Doctor', title: 'Why doesn’t my game have players?', lede: 'Paste your game. It gets checked against the games beating it in its genre, and you get the one fix that matters most.', center: true })}
      <div class="doctor-find"><div id="finder"></div>
        ${mine ? html`<div style="text-align:center;margin-top:14px"><button class="btn ghost" id="mine">${img(mine.icon, 'gicon', '')} Check ${mine.name}</button></div>` : ''}
      </div>
      <div class="grid g3 section">${[
        ['target', 'One fix, not fifty', 'Every check is weighed by how much it costs you players. The biggest one goes on top.'],
        ['users', 'Against real rivals', 'Your game is compared with the games just above it in the same genre, not with Adopt Me.'],
        ['list', 'A plan you can tick off', 'Turn the results into a step-by-step fix plan, saved with your other plans.'],
      ].map(([ic, t, d]) => html`<div class="card"><div class="opt-ic">${icon(ic)}</div><h3 class="h3" style="margin:12px 0 6px">${t}</h3><p class="muted" style="margin:0">${d}</p></div>`)}</div>`.s;
    finder(box.querySelector('#finder'), { button: 'Check it', onPick: (id) => check(id) });
    box.querySelector('#mine')?.addEventListener('click', () => check(mine.id));
  }

  async function check(id) {
    history.replaceState(null, '', `#/doctor?id=${id}`);
    const box = fresh();
    const my = ctrl = new AbortController();
    box.innerHTML = html`<div class="card" style="max-width:560px;margin:40px auto">${loading('Loading your game…')}</div>`.s;
    const step = (t) => { const s = box.querySelector('.loading-text'); if (s) s.textContent = t; };
    let g;
    try { g = await liveGame(id); } catch (e) {
      box.innerHTML = html`<div style="max-width:620px;margin:40px auto">${notice(e.message, { kind: 'warn', ic: 'alert' })}<div style="text-align:center;margin-top:16px"><button class="btn" id="again">${icon('back')} Try another game</button></div></div>`.s;
      box.querySelector('#again').addEventListener('click', () => { history.replaceState(null, '', '#/doctor'); start(); });
      return;
    }
    step('Finding the games you are up against…');
    let latest = null;
    try { latest = await loadLatest(); } catch { /* compare with fixed numbers only */ }
    if (my.signal.aborted) return;
    const tracked = latest?.byId.get(id);
    if (tracked) Object.assign(g, { g24: tracked.g24, g7: tracked.g7, g7d: tracked.g7d, spark: tracked.spark, ranks: tracked.ranks });
    const rivals = pickRivals(g, latest);

    step('Looking at icons, thumbnails, passes and badges…');
    const extra = async (gg) => {
      const [thumbs, passes, badges] = await Promise.all([
        getThumbs(gg.id).catch(() => null), getPasses(gg.id).catch(() => null), getBadgeCount(gg.id).catch(() => null),
      ]);
      return { thumbs, passes, badges };
    };
    const [mineX, ...rivalX] = await Promise.all([extra(g), ...rivals.map(extra)]);
    const [mineF, ...rivalF] = await Promise.all([g, ...rivals].map((x) => (x.icon ? loadImage(x.icon).then(features).catch(() => null) : null)));
    if (my.signal.aborted) return;

    const keywords = latest ? allTrends(latest).keywords.slice(0, 40) : [];
    const checks = runChecks(g, mineX, mineF, rivals, rivalX, rivalF, keywords);
    showResults(box, g, rivals, checks, mineX);
  }

  // ---------- rivals ----------
  function pickRivals(g, latest) {
    if (!latest) return [];
    const genre = g.g2 || g.g1;
    const pool = latest.games.filter((x) => x.id !== g.id && x.playing > 0 && x.name);
    const same = pool.filter((x) => genre && (x.g2 === genre || x.g1 === genre));
    let out = same.filter((x) => x.playing > Math.max(g.playing * 1.5, 50)).sort((a, b) => a.playing - b.playing).slice(0, 4);
    if (out.length < 4) {
      const ids = new Set(out.map((x) => x.id));
      out.push(...same.filter((x) => !ids.has(x.id)).sort((a, b) => b.playing - a.playing).slice(0, 4 - out.length));
    }
    if (out.length < 4) {
      const ids = new Set(out.map((x) => x.id));
      out.push(...pool.filter((x) => !ids.has(x.id) && x.playing > g.playing).sort((a, b) => a.playing - b.playing).slice(0, 4 - out.length));
    }
    return out.sort((a, b) => b.playing - a.playing);
  }

  // ---------- checks ----------
  function runChecks(g, mx, mf, rivals, rx, rf, keywords) {
    const med = (arr) => { const v = arr.filter((x) => x != null && !Number.isNaN(x)); return v.length ? median(v) : null; };
    const checks = [];
    const add = (c) => checks.push(c);
    const name = g.name;

    // 1. Icon
    const rfs = rf.filter(Boolean);
    if (mf) {
      const me = standOut(mf, rfs);
      const them = rf.map((f, i) => (f ? standOut(f, [mf, ...rf.filter((x, j) => x && j !== i)]).score : null));
      const tm = med(them);
      const st = me.score >= 65 && (tm == null || me.score >= tm - 8) ? 'pass' : me.score >= 45 ? 'warn' : 'fail';
      add({ key: 'icon', weight: 10, status: st, title: 'Icon stands out',
        text: st === 'pass' ? 'Your icon holds its own next to your rivals.' : 'Your icon is the first thing anyone sees. Right now it blends in next to the games beating you.',
        mine: `${me.score}/100`, them: tm == null ? '' : `rivals ${Math.round(tm)}`,
        fix: { title: 'Remake your icon so it pops', text: 'An icon that does not get clicked means Roblox stops showing your game. One big character or object, two strong colours, no tiny details. Test it in a real row before you upload.', steps: ['Make 2 or 3 new icon ideas in the Icon Maker.', 'Run each through the Front Page Test in your genre row.', 'Upload the winner, then watch your visits for a week.'], actions: [['#/icons?idea=' + encodeURIComponent(name), 'wand', 'Make a new icon'], [`#/fpt?id=${g.id}`, 'eye', 'Test my current one']] } });
    } else {
      add({ key: 'icon', weight: 10, status: 'warn', title: 'Icon stands out', text: 'Could not read your icon to score it.', mine: '—', them: '',
        fix: { title: 'Check your icon by eye', text: 'Put it next to your rivals and squint.', steps: [], actions: [[`#/fpt?id=${g.id}`, 'eye', 'Front Page Test']] } });
    }

    // 2. Likes
    const lr = likeRatio(g);
    const votes = g.up + g.down;
    const rlr = med(rivals.map(likeRatio));
    {
      let st = 'pass', text = 'Players who try it like it.';
      if (votes < 30) { st = 'warn'; text = `Only ${votes} votes so far, too few to tell. Ask players to vote with a friendly reminder after their first win.`; }
      else if (lr < 0.75) { st = 'fail'; text = 'A lot of players dislike it. Roblox shows liked games more, so this holds everything else back.'; }
      else if (lr < 0.85 || (rlr != null && lr < rlr - 0.05)) { st = 'warn'; text = 'Likes are below what your rivals get. Something in the first few minutes annoys people.'; }
      add({ key: 'likes', weight: 9, status: st, title: 'Players like it', text, mine: lr == null ? '—' : pct(lr), them: rlr == null ? '' : `rivals ${pct(rlr)}`,
        fix: { title: votes < 30 ? 'Get more votes in' : 'Fix what players hate in the first 2 minutes', text: votes < 30 ? 'With almost no votes, Roblox cannot tell if people like it. A small prompt after a win gets votes without being annoying.' : 'Dislikes usually come from the first couple of minutes: it is unclear what to do, it is too slow to get a reward, or it feels pay-to-win.', steps: votes < 30 ? ['Add a small "Enjoying it? Leave a like!" note after the first win or level.', 'Invite friends to play and vote honestly.', 'Check again when you pass 100 votes.'] : ['Play your first 2 minutes as a brand new player. Write down every moment you are confused or bored.', 'Give a reward in the first 30 seconds.', 'Remove or soften anything that feels like a paywall early on.', 'Ship it and watch the like ratio for a week.'], actions: [] } });
    }

    // 3. Updated
    const du = daysSince(g.updated);
    const rdu = med(rivals.map((r) => daysSince(r.updated)));
    {
      const st = du <= 14 ? 'pass' : du <= 45 ? 'warn' : 'fail';
      add({ key: 'updated', weight: 8, status: st, title: 'Updated recently', text: st === 'pass' ? 'You are updating often. Keep it up.' : `Last update was ${ago(g.updated)}. Games on the charts update every week or two, and players come back for new stuff.`,
        mine: ago(g.updated), them: rdu == null ? '' : `rivals ${Math.round(rdu)}d ago`,
        fix: { title: 'Ship an update this week', text: 'Updates bring old players back and tell Roblox the game is alive. It does not need to be big.', steps: ['Pick one small thing: a new item, area, pet or game mode.', 'Ship it, then say what changed at the top of the description.', 'Put [UPDATE] at the start of the name for a few days.', 'Plan the next one for 1 to 2 weeks later.'], actions: [] } });
    }

    // 4. Thumbnails
    const tc = mx.thumbs?.length;
    const rtc = med(rx.map((x) => x.thumbs?.length));
    if (tc != null) {
      const st = tc >= 3 ? 'pass' : tc >= 1 ? 'warn' : 'fail';
      add({ key: 'thumbs', weight: 6, status: st, title: 'Enough thumbnails', text: st === 'pass' ? 'Good number of thumbnails.' : 'Thumbnails are what people see on the game page and in the wide rows. More good ones means more clicks on Play.',
        mine: String(tc), them: rtc == null ? '' : `rivals ${Math.round(rtc)}`,
        fix: { title: 'Add at least 3 good thumbnails', text: 'Show the most exciting moment of the game, with your avatar or a character in front and one short line of text.', steps: ['Take screenshots of the best moments in your game.', 'Make 3 thumbnails at 16:9 in the Icon Maker.', 'Upload them and put the strongest one first.'], actions: [['#/icons?format=thumb&idea=' + encodeURIComponent(name), 'image', 'Make a thumbnail']] } });
    }

    // 5. Name
    {
      const len = name.length;
      const hasTrend = keywords.find((k) => new RegExp(`\\b${k.label}`, 'i').test(name));
      const rlen = med(rivals.map((r) => r.name.length));
      const st = len <= 32 ? 'pass' : len <= 50 ? 'warn' : 'fail';
      add({ key: 'name', weight: 6, status: st === 'pass' && !hasTrend && len < 6 ? 'warn' : st, title: 'Name is short and clear',
        text: st === 'pass' ? `Short enough to read on a phone.${hasTrend ? ` It also uses “${hasTrend.label}”, a word players search for right now.` : ''}` : 'Long names get cut off on phones, where most players are. People should know what the game is from the name alone.',
        mine: `${len} letters`, them: rlen == null ? '' : `rivals ${Math.round(rlen)}`,
        fix: { title: 'Make the name shorter and clearer', text: 'Players decide in a second. A name like “Grow a Garden” says exactly what you do.', steps: ['Cut the name to under 30 letters.', 'Keep the words that say what you do in the game.', 'Move emojis and tags like [UPDATE] to the end.'], actions: [] } });
    }

    // 6. Passes
    if (mx.passes) {
      const n = mx.passes.filter((p) => p.forSale).length;
      const rn = med(rx.map((x) => x.passes && x.passes.filter((p) => p.forSale).length));
      const st = n >= 3 ? 'pass' : n >= 1 ? 'warn' : 'fail';
      add({ key: 'passes', weight: 5, status: st, title: 'Game passes for sale', text: st === 'pass' ? 'You have passes for players who want to support you.' : 'Passes pay for ads and updates. Without them, growing gets much harder.',
        mine: String(n), them: rn == null ? '' : `rivals ${Math.round(rn)}`,
        fix: { title: 'Add a few fair game passes', text: 'Fans want to spend if the passes feel fair: things that save time or look cool, not things that win the game.', steps: ['Add a cheap pass (25 to 99 Robux) like 2x speed or a VIP tag.', 'Add a mid pass (150 to 400 Robux) that saves time.', 'Add one big pass for super fans.'], actions: [] } });
    }

    // 7. Description
    {
      const dl = (g.desc || '').trim().length;
      const st = dl >= 200 ? 'pass' : dl >= 60 ? 'warn' : 'fail';
      add({ key: 'desc', weight: 4, status: st, title: 'Description sells it', text: st === 'pass' ? 'Your description has enough to go on.' : 'The description is where players check what the game is before pressing Play. It also helps search.',
        mine: `${dl} letters`, them: '',
        fix: { title: 'Write a better description', text: 'Short and scannable: what you do, why it is fun, what is new.', steps: ['First line: what you do in the game, in one sentence.', 'Then 3 to 5 bullet points of the best features.', 'Add the latest update at the top.', 'Use the words players would search for.'], actions: [] } });
    }

    // 8. Server size
    {
      const mp = g.maxPlayers;
      const rmp = med(rivals.map((r) => r.maxPlayers));
      let st = 'pass', text = 'Your server size fits the genre.';
      if (rmp && mp < rmp * 0.5) { st = 'warn'; text = `Your servers hold ${mp}, rivals hold about ${Math.round(rmp)}. Small servers can feel empty and stop friends from joining.`; }
      if (rmp && mp > rmp * 2 && g.playing < mp * 3) { st = 'warn'; text = `Your servers hold ${mp} but you have ${int(g.playing)} playing, so servers feel empty. Rivals use about ${Math.round(rmp)}.`; }
      add({ key: 'server', weight: 4, status: st, title: 'Server size fits', text, mine: String(mp ?? '—'), them: rmp ? `rivals ${Math.round(rmp)}` : '',
        fix: { title: 'Match your server size to the genre', text: 'Busy servers feel alive. Pick a size close to what the games above you use.', steps: [`Change the max players to around ${rmp ? Math.round(rmp) : 12} in Game Settings, Places.`, 'Watch if people stay longer over the next week.'], actions: [] } });
    }

    // 9. Badges
    if (mx.badges != null) {
      const n = mx.badges;
      const rn = med(rx.map((x) => x.badges));
      const st = n >= 5 ? 'pass' : n >= 1 ? 'warn' : 'fail';
      add({ key: 'badges', weight: 3, status: st, title: 'Badges to chase', text: st === 'pass' ? 'Plenty of badges to collect.' : 'Badges give players goals and show up on their profiles, which their friends see.',
        mine: n >= 300 ? '300+' : String(n), them: rn == null ? '' : `rivals ${Math.round(rn)}`,
        fix: { title: 'Add badges for goals', text: 'Badges are cheap to make and keep people playing a bit longer.', steps: ['Add a "Welcome" badge for joining.', 'Add badges for the first win, 1 hour played and a hard goal.', 'Show a popup when someone earns one.'], actions: [] } });
    }

    // 10. Favourites
    if (g.visits >= 2000) {
      const fr = g.favs / g.visits;
      const rfr = med(rivals.filter((r) => r.visits > 0).map((r) => r.favs / r.visits));
      const st = rfr == null ? (fr >= 0.004 ? 'pass' : 'warn') : fr >= rfr * 0.7 ? 'pass' : fr >= rfr * 0.4 ? 'warn' : 'fail';
      add({ key: 'favs', weight: 3, status: st, title: 'Players favourite it', text: st === 'pass' ? 'A healthy share of visitors favourite it.' : 'Few visitors favourite the game, so they do not come back. Give them a reason to return tomorrow.',
        mine: pct(fr, 2), them: rfr == null ? '' : `rivals ${pct(rfr, 2)}`,
        fix: { title: 'Give players a reason to come back', text: 'Daily rewards, timed events and progress that saves all make people favourite and return.', steps: ['Add a daily reward that grows each day in a row.', 'Ask players to favourite to get notified of updates.', 'Run a weekend event with a limited item.'], actions: [] } });
    }

    // 11. Momentum
    if (g.g7 != null) {
      const st = g.g7 >= 0.05 ? 'pass' : g.g7 >= -0.15 ? 'warn' : 'fail';
      add({ key: 'momentum', weight: 5, status: st, title: 'Players growing', text: st === 'pass' ? 'More people are playing than last week.' : st === 'warn' ? 'Player numbers are flat this week.' : 'Players are dropping off week over week.',
        mine: growth(g.g7), them: 'this week',
        fix: { title: 'Win back players with an event', text: 'A short event with a reason to log in this week is the fastest way to turn a drop around.', steps: ['Announce a weekend event with a limited reward.', 'Ship one new thing to go with it.', 'Tell players in the name and description.'], actions: [] } });
    } else {
      const age = daysSince(g.created);
      if (age != null && age < 45) add({ key: 'momentum', weight: 2, status: 'pass', title: 'New game', text: `It is only ${Math.round(age)} days old. Early weeks are about testing the icon and the first minutes.`, mine: `${Math.round(age)}d old`, them: '', fix: null });
    }
    return checks;
  }

  // ---------- results ----------
  function showResults(box, g, rivals, checks, mx) {
    const total = checks.reduce((a, c) => a + c.weight, 0);
    const health = Math.round((100 * checks.reduce((a, c) => a + c.weight * SCORE[c.status], 0)) / (total || 1));
    const ranked = [...checks].filter((c) => c.fix).sort((a, b) => b.weight * BAD[b.status] - a.weight * BAD[a.status] || b.weight - a.weight);
    const top = ranked[0] && BAD[ranked[0].status] > 0 ? ranked[0] : null;
    const counts = { pass: 0, warn: 0, fail: 0 };
    checks.forEach((c) => counts[c.status]++);
    const fix = top?.fix || {
      title: 'Get more people through the door',
      text: 'Your basics look solid. Now the game needs more people to see it.',
      steps: ['Run a small Roblox ad or sponsored spot for a weekend.', 'Post short gameplay clips on TikTok and YouTube Shorts.', 'Ship an update and keep the icon fresh.'],
      actions: [],
    };

    box.innerHTML = html`
      <div class="spread wrap-ok" style="flex-wrap:wrap;margin-bottom:18px">
        <button class="btn ghost sm" id="again" style="margin-left:-10px">${icon('back')} Check another game</button>
        <span class="faint" style="font-size:13px">Checked just now · compared with ${rivals.length} rival${rivals.length === 1 ? '' : 's'}</span>
      </div>
      <div class="game-head doctor-head">
        ${img(g.icon, 'gicon xl', g.name)}
        <div style="min-width:0;flex:1">
          <div class="eyebrow">Game Doctor</div>
          <h1 class="h1" style="font-size:clamp(26px,3.6vw,38px)">${g.name}</h1>
          <div class="muted" style="margin-top:6px">by ${g.creator?.name || 'unknown'} · <b>${short(g.playing)}</b> playing · ${short(g.visits)} visits · ${g.g2 || g.g1 || 'No genre'}</div>
          <div class="row wrap-ok" style="margin-top:12px;flex-wrap:wrap;gap:8px">
            <span class="pill up">${counts.pass} fine</span><span class="pill warn">${counts.warn} could be better</span><span class="pill down">${counts.fail} hurting you</span>
          </div>
        </div>
        <div class="health">${raw(scoreRing(health, 104))}<div class="faint" style="font-size:12px;text-align:center;margin-top:4px">Health</div></div>
      </div>

      <div class="fix-card section" style="margin-top:22px">
        <div class="fix-top">
          <div class="mono">${top ? 'The one fix' : 'Next step'}</div>
          <h2>${fix.title}</h2>
          <p>${fix.text}</p>
        </div>
        <div class="fix-body">
          ${fix.steps.length ? html`<ol class="fix-steps">${fix.steps.map((s) => html`<li>${s}</li>`)}</ol>` : ''}
          <div class="row wrap-ok" style="flex-wrap:wrap;margin-top:${fix.steps.length ? 16 : 0}px">
            ${fix.actions.map(([href, ic, label], i) => html`<a class="btn ${i ? '' : 'primary'}" href="${href}">${icon(ic)} ${label}</a>`)}
            <button class="btn ${fix.actions.length ? 'ghost' : 'primary'}" id="ai-plan">${icon('spark')} Make a full fix plan</button>
          </div>
        </div>
      </div>

      <div class="game-grid section">
        <div class="card">
          <div class="card-title">Everything that was checked</div>
          ${[...checks].sort((a, b) => BAD[b.status] * b.weight - BAD[a.status] * a.weight).map((c) => html`<div class="check-row">
            <div class="check-ico ${c.status}">${MARK[c.status]}</div>
            <div><h4>${c.title}</h4><p>${c.text}</p></div>
            <div class="vals"><b>${c.mine}</b>${c.them}</div>
          </div>`)}
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-title">You vs the games above you</div>
            ${rivals.length ? html`<div class="rivals doctor-rivals">
              <a class="rival me" href="#/game/${g.id}">${img(g.icon, '', g.name)}<b>You</b><span>${short(g.playing)}</span></a>
              ${rivals.map((r) => html`<a class="rival" href="#/game/${r.id}" title="${r.name}">${img(r.icon, '', r.name)}<b>${r.name}</b><span>${short(r.playing)}</span></a>`)}
            </div>
            <p class="hint">Picked from ${g.g2 || g.g1 || 'similar'} games with more players than you.</p>` : html`<p class="muted" style="margin:0">Rival data is not available yet, so fixed targets were used.</p>`}
          </div>
          <div class="card">
            <div class="card-title">Quick facts</div>
            <div class="kv"><span>Likes</span><b>${likeRatio(g) == null ? '—' : pct(likeRatio(g))} <span class="faint">(${short(g.up + g.down)} votes)</span></b></div>
            <div class="kv"><span>Last update</span><b>${ago(g.updated)}</b></div>
            <div class="kv"><span>Made</span><b>${ago(g.created)}</b></div>
            <div class="kv"><span>Server size</span><b>${g.maxPlayers ?? '—'}</b></div>
            <div class="kv"><span>Thumbnails</span><b>${mx.thumbs?.length ?? '—'}</b></div>
            <div class="kv"><span>Passes</span><b>${mx.passes ? mx.passes.filter((p) => p.forSale).length : '—'}</b></div>
            <div class="row wrap-ok" style="margin-top:14px;flex-wrap:wrap">
              <a class="btn sm" href="#/game/${g.id}">${icon('chart')} Game stats</a>
              <a class="btn sm ghost" href="${gameUrl(g)}" target="_blank" rel="noopener">${icon('ext')} Roblox</a>
            </div>
          </div>
        </div>
      </div>
      <div id="plan-out"></div>`.s;

    box.querySelector('#again').addEventListener('click', () => { history.replaceState(null, '', '#/doctor'); start(); });
    box.querySelector('#ai-plan').addEventListener('click', (e) => makePlan(box, g, rivals, checks, e.currentTarget));
  }

  // ---------- AI fix plan ----------
  async function makePlan(box, g, rivals, checks, btn) {
    btn.disabled = true;
    const out = box.querySelector('#plan-out');
    out.innerHTML = html`<div class="card section plan-card"><div class="spread gen-bar"><span class="row"><span class="spinner" style="width:18px;height:18px;margin:0"></span> <span id="pstatus">Writing your fix plan with ${providerName()}…</span></span><button class="btn sm ghost" id="pstop">${icon('stop')} Stop</button></div><div class="md typing" id="pmd"></div></div>`.s;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const ac = ctrl = new AbortController();
    out.querySelector('#pstop').addEventListener('click', () => ac.abort());
    const mdBox = out.querySelector('#pmd');
    let raf = 0, text = '';
    const paint = () => { raf = 0; mdBox.innerHTML = renderMarkdown(text); };
    const facts = [
      `Game: ${g.name} (genre: ${g.g2 || g.g1 || 'unknown'})`,
      `Playing now: ${g.playing}, visits: ${g.visits}, likes: ${likeRatio(g) == null ? 'n/a' : pct(likeRatio(g))} from ${g.up + g.down} votes`,
      `Last updated: ${ago(g.updated)}, created: ${ago(g.created)}, max players: ${g.maxPlayers}`,
      `Description: ${(g.desc || '').slice(0, 600) || '(empty)'}`,
      '',
      'Checks (status, what we saw):',
      ...checks.map((c) => `- ${c.title}: ${c.status.toUpperCase()} (${c.mine}${c.them ? ', ' + c.them : ''}). ${c.text}`),
      '',
      'Rival games doing better in the same genre:',
      ...rivals.map((r) => `- ${r.name}: ${r.playing} playing, likes ${likeRatio(r) == null ? 'n/a' : pct(likeRatio(r))}, updated ${ago(r.updated)}, made ${ago(r.created)}. ${String(r.desc || '').replace(/\s+/g, ' ').slice(0, 160)}`),
    ].join('\n');
    try {
      text = await chat([
        { role: 'system', content: 'You are a Roblox growth expert who helps small developers get players. Write in plain, friendly English with short sentences. No hype, no filler. Be specific to this game and genre. Use Markdown.' },
        { role: 'user', content: `${facts}\n\nWrite a fix plan for this game. Use exactly these sections:\n# Fix plan: ${g.name}\nOne sentence on the main reason it is not getting players.\n## The biggest problem\n## Fix this week\n(5 to 8 "- [ ] " steps, most important first)\n## Next 30 days\n(4 to 6 "- [ ] " steps)\n## Icon and thumbnail ideas\n(3 concrete ideas that would stand out next to the rivals)\n## Update ideas\n(3 updates that fit the genre and bring players back)\n## What to watch\n(the numbers to check each week and what good looks like)` },
      ], {
        signal: ac.signal,
        onToken: (d, full) => { text = full; if (!raf) raf = requestAnimationFrame(paint); },
        onStatus: (st) => { const p = out.querySelector('#pstatus'); if (p) p.textContent = `Writing your fix plan with ${providerName()} · ${statusText(st)}`; },
      });
    } catch (e) {
      if (e.name === 'AbortError' && text.length > 200) { /* keep what was written */ }
      else {
        out.innerHTML = notice(e.name === 'AbortError' ? 'Stopped.' : e.message, { kind: 'warn', ic: 'alert' }).s;
        btn.disabled = false;
        return;
      }
    }
    cancelAnimationFrame(raf);
    text = text.replace(/\[x\]/gi, '[ ]');
    const plan = { id: uid(), created: Date.now(), updated: Date.now(), source: 'doctor', gameId: g.id, trendLabel: g.name, title: planTitle(text, `Fix plan: ${g.name}`), md: text, checked: [], iconIdea: g.name };
    savePlan(plan);
    out.querySelector('.gen-bar').innerHTML = html`<span class="row up">${icon('check')} Saved to My plans</span><a class="btn sm primary" href="#/plan/${plan.id}">Open plan ${icon('arrow')}</a>`.s;
    mdBox.classList.remove('typing');
    mdBox.innerHTML = renderMarkdown(text);
    toast('Fix plan saved');
    btn.disabled = false;
  }

  const id = Number(query.get('id'));
  if (id) check(id); else start();
  return () => ctrl?.abort();
}
