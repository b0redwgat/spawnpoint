// Writing is done by your own Claude: pages build a prompt with the live
// Roblox numbers in it, copy it, and you paste it into claude.ai. If you like
// the answer, paste it back and the page saves or checks it.

import { html, copyText, uid } from './util.js';
import { icon, toast } from './ui.js';

export const CLAUDE_URL = 'https://claude.ai/new';

const RULES = [
  "Don't ask me anything first. If something is unclear, pick the sensible option and keep going.",
  'Write the whole answer here in the chat as Markdown, not in a file, artifact or canvas, so I can copy it back in one go.',
];

/** Joins prompt parts and adds the reply rules. */
export const claudePrompt = (...parts) => [...parts.filter(Boolean), RULES.join('\n')].join('\n\n');

const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Text copied by selecting it on the page loses its Markdown (# and - [ ]). */
export const hasMarkdown = (s) => /^\s*#{1,3}\s+\S/m.test(s) || /^\s*[-*+]\s+\[[ xX]\]/m.test(s);
export const LOST_FORMAT = "That lost its headings and checkboxes. Copy it again with the copy button under Claude's reply.";

/**
 * Copies the prompt and shows what to do with it. Call it straight from a click
 * handler (not after an await), or the browser may refuse the copy.
 * paste: { label, placeholder, hint, button, minLength, onPaste(text) } adds a box
 * for Claude's answer. onPaste returns an error message, or nothing when it worked.
 */
export function claudeBox(el, { prompt, sub, paste } = {}) {
  const id = 'cb-' + uid();
  el.innerHTML = html`<div class="card claude-box">
    <div class="claude-top">
      <span class="claude-ic" data-cb-ic>${icon('check')}</span>
      <div class="claude-msg"><b data-cb-title>Prompt copied</b><span>${sub || 'Paste it into a new Claude chat with Ctrl+V.'}</span></div>
      <div class="claude-acts">
        <a class="btn primary" href="${CLAUDE_URL}" target="_blank" rel="noopener">Open Claude ${icon('ext')}</a>
        <button class="btn" type="button" data-cb="copy">${icon('copy')} Copy again</button>
      </div>
    </div>
    <details class="claude-prompt"><summary>See the prompt <span class="faint">· ${words(prompt).toLocaleString()} words</span></summary><pre>${prompt}</pre></details>
    ${paste ? html`<div class="claude-paste">
      <label class="label" for="${id}">${paste.label}</label>
      <textarea class="textarea" id="${id}" placeholder="${paste.placeholder || ''}" spellcheck="false"></textarea>
      <div class="claude-foot"><span class="hint">${paste.hint || "Use the copy button under Claude's reply, so headings and checklists come through."}</span>
        <button class="btn primary" type="button" data-cb="save">${icon('save')} ${paste.button || 'Save'}</button></div>
    </div>` : ''}
  </div>`.s;

  const box = el.querySelector('.claude-box');
  const pre = box.querySelector('pre');
  const failed = () => {
    box.querySelector('[data-cb-title]').textContent = 'Copy the prompt below';
    box.querySelector('[data-cb-ic]').innerHTML = icon('copy').s;
    box.querySelector('[data-cb="copy"]').lastChild.textContent = ' Copy';
    box.querySelector('.claude-prompt').open = true;
    getSelection().selectAllChildren(pre);
  };
  copyText(prompt).then((ok) => { if (!ok) failed(); }, failed);

  box.querySelector('[data-cb="copy"]').addEventListener('click', () => {
    copyText(prompt).then((ok) => (ok ? toast('Copied') : failed()), failed);
  });

  if (paste) {
    const ta = box.querySelector('textarea');
    box.querySelector('[data-cb="save"]').addEventListener('click', () => {
      const text = ta.value.trim();
      if (text.length < (paste.minLength ?? 40)) {
        toast(text ? "That's too short to be Claude's answer." : "Paste Claude's answer first.", { error: true });
        ta.focus();
        return;
      }
      const err = paste.onPaste(text);
      if (err) toast(err, { error: true, ms: 5000 });
    });
  }
  return box;
}
