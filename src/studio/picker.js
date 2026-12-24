// Kompozisyon seçici: aranabilir, gruplu liste (Films / Ads / Templates / Code).
// Klavye: ↑/↓ gezinir, Enter seçer, Esc kapatır.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const GROUPS = ['Needs fixing', 'Films', 'Ads', 'Templates', 'Code'];

export function createPicker({ button, panel, onPick, onNew }) {
  let items = [], current = null, shown = [], active = 0;
  panel.innerHTML = `<input type="search" placeholder="Search compositions…" spellcheck="false" autocomplete="off" aria-label="Search compositions" /><div class="pk-list" role="listbox"></div><div class="pk-foot"><span></span>${onNew ? '<button type="button" title="Create films/<name>.json">+ New film</button>' : ''}</div>`;
  const input = panel.querySelector('input'), list = panel.querySelector('.pk-list'), foot = panel.querySelector('.pk-foot span');

  function draw() {
    const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = items.filter((it) => terms.every((t) => `${it.id} ${it.group} ${it.meta}`.toLowerCase().includes(t)));
    // Arama varken tam eşleşme, sonra adın başından eşleşenler öne gelir; grup sırası korunur.
    const needle = input.value.trim().toLowerCase(), rank = (it) => (!needle ? 0 : it.id === needle ? -2 : it.id.startsWith(needle) ? -1 : 0);
    shown.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || rank(a) - rank(b) || a.id.localeCompare(b.id));
    active = Math.max(0, Math.min(shown.length - 1, active));
    let html = '', group = null;
    shown.forEach((it, i) => {
      if (it.group !== group) { group = it.group; html += `<h4 class="${group === 'Needs fixing' ? 'bad' : ''}">${group}<span>${shown.filter((x) => x.group === group).length}</span></h4>`; }
      html += `<div class="pk-item${i === active ? ' active' : ''}${it.id === current ? ' current' : ''}${it.error ? ' bad' : ''}" role="option" data-i="${i}"><b>${esc(it.id)}</b><span>${esc(it.meta)}</span></div>`;
    });
    list.innerHTML = html || `<p class="pk-empty">Nothing matches “${esc(input.value)}”.</p>`;
    foot.textContent = `${shown.length} of ${items.length} · ↑↓ move · enter open · esc close`;
    list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }

  const isOpen = () => !panel.hidden;
  function open() {
    panel.hidden = false; button.setAttribute('aria-expanded', 'true');
    input.value = '';
    active = 0; draw();
    active = Math.max(0, shown.findIndex((it) => it.id === current)); draw();
    input.focus();
  }
  function close(refocus) {
    if (!isOpen()) return;
    panel.hidden = true; button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus(); else input.blur();
  }
  const pick = (it) => { if (!it) return; close(); onPick(it.id); };

  button.addEventListener('click', () => (isOpen() ? close() : open()));
  input.addEventListener('input', () => {
    active = 0; draw();
    const exact = shown.findIndex((it) => it.id === input.value.trim().toLowerCase());
    if (exact > 0) { active = exact; draw(); }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % Math.max(1, shown.length); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    e.stopPropagation(); // arama kutusundayken stüdyo kısayolları çalışmasın
  });
  panel.querySelector('.pk-foot button')?.addEventListener('click', () => { close(); onNew(); });
  list.addEventListener('click', (e) => pick(shown[+e.target.closest('.pk-item')?.dataset.i]));
  list.addEventListener('pointermove', (e) => {
    const i = +e.target.closest('.pk-item')?.dataset.i;
    if (Number.isInteger(i) && i !== active) { list.children[0] && list.querySelector('.active')?.classList.remove('active'); active = i; list.querySelector(`[data-i="${i}"]`)?.classList.add('active'); }
  });
  addEventListener('pointerdown', (e) => { if (isOpen() && !panel.contains(e.target) && !button.contains(e.target)) close(); });

  return {
    open, close, isOpen,
    set(next, id) { items = next; current = id; if (isOpen()) draw(); },
  };
}
