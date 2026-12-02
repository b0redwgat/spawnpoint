import { html, on, download, repoInfo } from '../lib/util.js';
import { dateTime, int } from '../lib/format.js';
import { getSettings, setSettings, defaults, getObj, setObj, exportAll, importAll, clearAll, icons as gallery } from '../lib/store.js';
import { loadLatest } from '../lib/data.js';
import { chat, statusText } from '../lib/ai.js';
import { icon, pageHead, toast, confirmBox, notice, img } from '../lib/ui.js';

export async function render(el) {
  const s = getSettings();
  const repo = repoInfo();
  const mine = getObj('mygame', null);

  el.innerHTML = html`${pageHead({ eyebrow: 'Settings', title: 'Settings', lede: 'Everything here is saved in this browser only. Nothing is sent anywhere except the AI service you choose.' })}
    <div class="settings">
      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">Look</h2></div>
        <div class="set-row"><div><b>Theme</b><div class="hint">Dark or light.</div></div>
          <div class="seg" id="theme"><button data-v="dark">${icon('moon')} Dark</button><button data-v="light">${icon('sun')} Light</button><button data-v="">Auto</button></div></div>
      </section>

      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">AI for writing</h2><p class="muted">Used by Game Builder and Game Doctor plans.</p></div>
        <div class="seg seg-full" id="tp"><button data-v="horde">AI Horde (free)</button><button data-v="pollinations">Pollinations</button><button data-v="custom">My own API</button></div>
        <div id="tp-horde" class="hint">Free with no sign-up. It runs on volunteer computers, so a plan takes about 20 to 90 seconds. It uses the same optional Horde key as pictures below.</div>
        <div id="tp-pollinations" class="stack" style="gap:10px;margin-top:14px">
          <p class="muted" style="margin:0;font-size:14px">Faster and it types as it goes. It needs a free key from <a href="https://enter.pollinations.ai" target="_blank" rel="noopener">enter.pollinations.ai</a>. The same key works for pictures. Without a key, AI Horde is used.</p>
          <div class="field"><label class="label" for="pollinationsKeyText">Pollinations key</label><input class="input" id="pollinationsKeyText" data-s="pollinationsKey" type="password" autocomplete="off" value="${s.pollinationsKey}"></div>
        </div>
        <div id="tp-custom" class="stack" style="gap:12px;margin-top:14px">
          <div class="field"><label class="label" for="customBase">API base URL</label><input class="input" id="customBase" data-s="customBase" placeholder="https://api.openai.com/v1" value="${s.customBase}"><div class="hint">Any OpenAI-compatible API: OpenAI, OpenRouter, Groq, a local LM Studio or Ollama server…</div></div>
          <div class="grid g2" style="gap:12px">
            <div class="field"><label class="label" for="customKey">API key</label><input class="input" id="customKey" data-s="customKey" type="password" autocomplete="off" placeholder="sk-…" value="${s.customKey}"></div>
            <div class="field"><label class="label" for="customModel">Model</label><input class="input" id="customModel" data-s="customModel" placeholder="gpt-4o-mini" value="${s.customModel}"></div>
          </div>
        </div>
        <div class="row" style="margin-top:14px"><button class="btn sm" id="test-ai">${icon('spark')} Test it</button><span class="hint" id="test-out" style="margin:0"></span></div>
      </section>

      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">AI for pictures</h2><p class="muted">Used by the Icon Maker.</p></div>
        <div class="seg seg-full" id="ip"><button data-v="horde">AI Horde (free)</button><button data-v="pollinations">Pollinations</button><button data-v="custom">My own API</button></div>
        <div id="ip-horde" class="stack" style="gap:10px;margin-top:14px">
          <p class="muted" style="margin:0;font-size:14px">A free network of volunteer computers. Without a key you wait in line, usually 1 to 5 minutes. A free key moves you up the line.</p>
          <div class="field"><label class="label" for="hordeKey">Horde key (optional)</label><input class="input" id="hordeKey" data-s="hordeKey" type="password" autocomplete="off" placeholder="Leave empty to stay anonymous" value="${s.hordeKey}">
            <div class="hint">Get one free at <a href="https://aihorde.net/register" target="_blank" rel="noopener">aihorde.net/register</a>.</div></div>
        </div>
        <div id="ip-pollinations" class="stack" style="gap:12px;margin-top:14px">
          <p class="muted" style="margin:0;font-size:14px">Fast, but it needs a free key from <a href="https://enter.pollinations.ai" target="_blank" rel="noopener">enter.pollinations.ai</a>.</p>
          <div class="grid g2" style="gap:12px">
            <div class="field"><label class="label" for="pollinationsKey">Key</label><input class="input" id="pollinationsKey" data-s="pollinationsKey" type="password" autocomplete="off" value="${s.pollinationsKey}"></div>
            <div class="field"><label class="label" for="pollinationsModel">Model</label><input class="input" id="pollinationsModel" data-s="pollinationsModel" placeholder="flux" value="${s.pollinationsModel}"></div>
          </div>
        </div>
        <div id="ip-custom" class="stack" style="gap:12px;margin-top:14px">
          <div class="field"><label class="label" for="customImageBase">API base URL</label><input class="input" id="customImageBase" data-s="customImageBase" placeholder="https://api.openai.com/v1" value="${s.customImageBase}"><div class="hint">Must support /images/generations.</div></div>
          <div class="grid g2" style="gap:12px">
            <div class="field"><label class="label" for="customImageKey">API key</label><input class="input" id="customImageKey" data-s="customImageKey" type="password" autocomplete="off" value="${s.customImageKey}"></div>
            <div class="field"><label class="label" for="customImageModel">Model</label><input class="input" id="customImageModel" data-s="customImageModel" placeholder="gpt-image-1" value="${s.customImageModel}"></div>
          </div>
        </div>
      </section>

      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">Earnings estimate</h2><p class="muted">Roblox does not share what games earn, so earnings are a guess: average players × hours × Robux per player-hour.</p></div>
        <div class="grid g2" style="gap:12px">
          <div class="field"><label class="label" for="rate">Robux per player-hour</label><input class="input" id="rate" data-s="robuxPerPlayerHour" type="number" min="0.1" step="0.1" value="${s.robuxPerPlayerHour}"><div class="hint">Default ${defaults.robuxPerPlayerHour}. Games with strong monetization can be 2 to 3 times that.</div></div>
          <div class="field"><label class="label" for="devex">DevEx rate (USD per Robux)</label><input class="input" id="devex" data-s="devexRate" type="number" min="0.001" step="0.0001" value="${s.devexRate}"><div class="hint">Default ${defaults.devexRate}.</div></div>
        </div>
      </section>

      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">You</h2></div>
        <div class="field"><label class="label" for="robloxUser">Roblox username</label><input class="input" id="robloxUser" data-s="robloxUser" placeholder="Used to add your avatar to icons" value="${s.robloxUser}" autocomplete="off"></div>
        <div class="set-row" style="margin-top:16px"><div class="row" style="min-width:0">${mine ? html`${img(mine.icon)}<div style="min-width:0"><b>My game</b><div class="hint" style="margin:0">${mine.name}</div></div>` : html`<div><b>My game</b><div class="hint" style="margin:0">Not set</div></div>`}</div>
          ${mine ? html`<button class="btn sm ghost" id="forget-game">Forget it</button>` : html`<a class="btn sm" href="#/mygame">Set it</a>`}</div>
      </section>

      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">Chart data</h2><p class="muted">GitHub Actions saves the Roblox charts every hour into this site, which is how history and growth work.</p></div>
        <div id="data-status"><div class="skel" style="height:80px"></div></div>
      </section>

      <section class="card set-sec">
        <div class="set-head"><h2 class="h3">Your stuff</h2><p class="muted">Plans, icons and settings live in this browser. Back them up to move them to another computer.</p></div>
        <div id="counts" class="hint" style="margin:0 0 12px"></div>
        <div class="row wrap-ok" style="flex-wrap:wrap">
          <button class="btn" id="export">${icon('download')} Back up</button>
          <label class="btn">${icon('upload')} Restore<input type="file" id="import" accept="application/json,.json" hidden></label>
          <button class="btn ghost danger" id="clear">${icon('trash')} Delete everything</button>
        </div>
      </section>

      ${repo ? html`<p class="hint" style="text-align:center">Found a bug? <a href="${repo.url}/issues/new" target="_blank" rel="noopener">Write it down on GitHub</a>.</p>` : ''}
    </div>`.s;

  const $ = (q) => el.querySelector(q);

  // ---- segmented choices ----
  const drawSeg = () => {
    const st = getSettings();
    el.querySelectorAll('#theme button').forEach((b) => b.classList.toggle('on', b.dataset.v === (st.theme || '')));
    el.querySelectorAll('#tp button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.textProvider));
    el.querySelectorAll('#ip button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.imageProvider));
    for (const k of ['horde', 'pollinations', 'custom']) $(`#tp-${k}`).classList.toggle('hide', st.textProvider !== k);
    for (const k of ['horde', 'pollinations', 'custom']) $(`#ip-${k}`).classList.toggle('hide', st.imageProvider !== k);
  };
  drawSeg();
  on(el, 'click', '#theme button', (e, b) => {
    const theme = b.dataset.v || null;
    setSettings({ theme });
    const t = theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.dataset.theme = t;
    const tb = document.getElementById('theme-btn');
    if (tb) tb.innerHTML = icon(t === 'dark' ? 'sun' : 'moon').s;
    drawSeg();
  });
  on(el, 'click', '#tp button', (e, b) => { setSettings({ textProvider: b.dataset.v }); drawSeg(); });
  on(el, 'click', '#ip button', (e, b) => { setSettings({ imageProvider: b.dataset.v }); drawSeg(); });

  // ---- text fields save as you type ----
  let saveT = 0;
  on(el, 'input', '[data-s]', (e, inp) => {
    const k = inp.dataset.s;
    let v = inp.value.trim();
    if (inp.type === 'number') { v = Number(v); if (!(v > 0)) return; }
    setSettings({ [k]: v });
    el.querySelectorAll(`[data-s="${k}"]`).forEach((o) => { if (o !== inp) o.value = inp.value; });
    clearTimeout(saveT);
    saveT = setTimeout(() => toast('Saved', { ms: 1200 }), 600);
  });

  $('#test-ai').addEventListener('click', async () => {
    const out = $('#test-out');
    out.className = 'hint'; out.textContent = 'Asking…';
    try {
      const t = await chat([{ role: 'user', content: 'Reply with only the words: it works' }], {
        signal: AbortSignal.timeout(180000),
        onStatus: (st) => { out.textContent = `Asking… ${statusText(st)}`; },
      });
      out.className = 'hint up'; out.textContent = `Working. It said: “${t.trim().slice(0, 60)}”`;
    } catch (e) { out.className = 'hint down'; out.textContent = e.message.slice(0, 160); }
  });

  $('#forget-game')?.addEventListener('click', () => { setObj('mygame', null); setSettings({ myGame: null }); toast('Forgotten'); location.reload(); });

  // ---- data status ----
  (async () => {
    const box = $('#data-status');
    try {
      const L = await loadLatest();
      if (L.source === 'github') {
        box.innerHTML = html`<div class="kv"><span>Last update</span><b>${dateTime(L.updatedAt)}</b></div>
          <div class="kv"><span>Tracking since</span><b>${L.trackingSince ? dateTime(L.trackingSince) : '—'}</b></div>
          <div class="kv"><span>Hours of history</span><b>${int(L.hoursTracked)}</b></div>
          <div class="kv"><span>Games in the charts</span><b>${int(L.games.length)}</b></div>
          <p class="hint">Want hourly history for a game that is not on the charts, like your own? Add its ID to <code>config/tracked.json</code> in the repo.</p>
          ${repo ? html`<div class="row wrap-ok" style="flex-wrap:wrap;margin-top:10px"><a class="btn sm" href="${repo.url}/edit/main/config/tracked.json" target="_blank" rel="noopener">${icon('plus')} Track a game</a><a class="btn sm ghost" href="${repo.url}/actions" target="_blank" rel="noopener">${icon('github')} See the hourly runs</a></div>` : ''}`.s;
      } else {
        box.innerHTML = notice(repo ? html`The hourly data is not there yet, so charts are loaded live in your browser. Check that the workflow is running in <a href="${repo.url}/actions" target="_blank" rel="noopener">GitHub Actions</a>.` : 'You are running the site locally, so charts are loaded live from Roblox. On GitHub Pages, the hourly data takes over.', { kind: 'warn', ic: 'info' }).s;
      }
    } catch (e) { box.innerHTML = notice(`Could not load chart data: ${e.message}`, { kind: 'warn', ic: 'alert' }).s; }
  })();

  // ---- backup ----
  const drawCounts = async () => {
    let n = 0; try { n = (await gallery.all()).length; } catch { /* none */ }
    const plans = (JSON.parse(localStorage.getItem('sp:plans') || '[]')).length;
    $('#counts').textContent = `${plans} plan${plans === 1 ? '' : 's'} and ${n} saved picture${n === 1 ? '' : 's'} in this browser.`;
  };
  drawCounts();
  $('#export').addEventListener('click', async () => {
    try {
      const data = await exportAll();
      download(`spawnpoint-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
    } catch (e) { toast(e.message, { error: true }); }
  });
  $('#import').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      await importAll(JSON.parse(await f.text()));
      toast('Backup restored');
      setTimeout(() => location.reload(), 600);
    } catch (err) { toast(err.message.includes('JSON') ? 'That file is not a backup.' : err.message, { error: true }); }
  });
  $('#clear').addEventListener('click', async () => {
    if (!(await confirmBox('This deletes all your plans, saved icons, keys and settings in this browser. Back up first if you want to keep them.', { yes: 'Delete everything' }))) return;
    await clearAll();
    toast('Everything deleted');
    location.hash = '#/';
    location.reload();
  });
}
