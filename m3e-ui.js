// Experimental Material 3 Expressive interface (https://github.com/matraic/m3e).
// Loaded only with ?ui=m3e. The original controls stay in the DOM, hidden, and
// remain the source of truth for app.js: M3E components forward input to them
// and mirror their state back, so no game logic is duplicated here.
import './vendor/m3e/all.min.js';

const $ = id => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const syncs = [];
const onSync = fn => { syncs.push(fn); fn(); };

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  node.append(...kids);
  return node;
}
const set = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
const prop = (node, name, value) => { if (node[name] !== value) node[name] = value; };
const isOn = node => ['on', 'active', 'selected'].some(c => node.classList.contains(c));
const hide = node => node.classList.add('m3-src');
const fire = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true }));

// Copy a control's contents (SVG, text) and keep the copy current.
function mirrorContent(source, target, extra = () => {}) {
  let last;
  onSync(() => {
    if (source.innerHTML === last) return;
    last = source.innerHTML;
    target.replaceChildren(...[...source.childNodes].map(n => n.cloneNode(true)));
    target.querySelectorAll?.('[id]').forEach(n => n.removeAttribute('id'));
    extra(target);
  });
}
function mirrorText(source, target = el('span')) {
  onSync(() => prop(target, 'textContent', source.textContent.trim()));
  return target;
}

// Forward activation to the original control without leaving keyboard focus behind,
// so Space (handbrake) and Enter never re-press the last clicked button.
function forward(proxy, source) {
  proxy.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    source.click();
    if (e.detail > 0) proxy.blur();
  });
  proxy.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
}

/* ---------------- controls ---------------- */
function iconButton(source, { size = 'small', variant = 'standard', onVariant = 'tonal', label } = {}) {
  const name = label || source.title || source.getAttribute('aria-label') || source.textContent.trim();
  // data-act keeps app.js from treating a touch on the control as a driving gesture.
  const b = el('m3e-icon-button', { size, variant, 'data-act': '', 'aria-label': name, title: source.title || name });
  mirrorContent(source, b);
  onSync(() => {
    const on = isOn(source);
    set(b, 'variant', on ? onVariant : variant);
    set(b, 'class', `m3p ${[...source.classList].filter(c => c !== 'm3-src' && c !== 'glass').join(' ')}`);
    prop(b, 'disabled', !!source.disabled);
    set(b, 'data-for', source.id || source.dataset.act || '');
    prop(b.style, 'display', source.style.display);
  });
  forward(b, source);
  source.after(b);
  hide(source);
  return b;
}

function button(source, attrs = {}) {
  const b = el('m3e-button', { variant: 'tonal', size: 'extra-small', 'data-act': '', ...attrs });
  mirrorContent(source, b);
  onSync(() => prop(b, 'disabled', !!source.disabled));
  forward(b, source);
  return b;
}

function slider(input) {
  const thumb = el('m3e-slider-thumb', { value: input.value });
  const s = el('m3e-slider', { min: input.min || '0', max: input.max || '100', step: input.step || '1', size: 'extra-small', 'data-act': '' }, thumb);
  const name = input.getAttribute('aria-label') || input.closest('div')?.querySelector('label')?.textContent
    || input.previousElementSibling?.querySelector('span')?.textContent || input.id;
  thumb.setAttribute('aria-label', name);
  let dragging = false;
  s.addEventListener('pointerdown', () => { dragging = true; });
  addEventListener('pointerup', () => { dragging = false; });
  addEventListener('pointercancel', () => { dragging = false; });
  for (const type of ['input', 'change']) s.addEventListener(type, e => {
    e.stopPropagation();
    if (thumb.value == null) return;
    input.value = thumb.value;
    fire(input, type);
  });
  onSync(() => {
    if (!dragging && Number(thumb.value) !== Number(input.value)) thumb.value = Number(input.value);
    prop(s, 'disabled', !!input.disabled || !!input.closest('.dis'));
  });
  return s;
}

function checkRow(label) {
  const input = label.querySelector('input');
  const box = el('m3e-checkbox', { 'data-act': '' });
  const text = el('div', { class: 'm3-check-text' });
  const rich = label.querySelector('span');
  if (rich) text.append(...[...rich.childNodes].map(n => n.cloneNode(true)));
  else text.textContent = label.textContent.trim();
  box.setAttribute('aria-label', text.textContent);
  box.addEventListener('change', e => { e.stopPropagation(); input.checked = box.checked; fire(input, 'change'); });
  onSync(() => {
    prop(box, 'checked', input.checked);
    prop(box, 'disabled', !!input.disabled || !!input.closest('.dis'));
  });
  text.addEventListener('click', () => box.click());
  const row = el('div', { class: 'm3-check' }, box, text);
  if (!label.matches('.eden-toggle')) return row;
  row.setAttribute('slot', 'content');
  return el('m3e-card', { variant: 'outlined', class: 'm3-toggle-card' }, row);
}

// A set of mutually exclusive choices, laid out on the same grid as the original:
// cards when the option carries a description, buttons otherwise.
function choices(box) {
  const items = $$(':scope > button', box);
  const kind = ['gq', 'renderer-choice', 'vtypes', 'sr-setup-vehicles', 'sr-setup-power', 'sr-setup-quality', 'seg'].find(c => box.classList.contains(c));
  const grid = el('div', { class: `m3-choices m3-${kind}`, role: 'group', 'data-n': items.length });
  const described = items.some(b => b.querySelector('small'));
  for (const source of items) {
    let option;
    if (described) {
      const body = el('div', { slot: 'content', class: 'm3-card-body' });
      mirrorContent(source, body);
      option = el('m3e-card', { actionable: true, variant: 'outlined', 'data-act': '' }, body);
    } else {
      option = el('m3e-button', { size: 'extra-small', variant: 'outlined', shape: kind === 'vtypes' ? 'square' : 'rounded', 'data-act': '', title: source.title });
      mirrorContent(source, option, target => {
        target.querySelector('svg')?.setAttribute('slot', 'icon');
        if (!target.textContent.trim()) option.setAttribute('aria-label', source.getAttribute('aria-label'));
      });
    }
    onSync(() => {
      const on = isOn(source);
      if (!described) set(option, 'variant', on ? 'tonal' : 'outlined');
      option.classList.toggle('m3-selected', on);
      set(option, 'aria-pressed', String(on));
    });
    forward(option, source);
    grid.append(option);
  }
  return grid;
}

function swatches(box) {
  const row = el('div', { class: 'm3-swatches' });
  for (const source of box.children) {
    if (source.tagName === 'INPUT') { row.append(colorInput(source)); continue; }
    const b = el('m3e-icon-button', { size: 'small', variant: 'standard', 'aria-label': `Body color ${source.title}`, title: source.title, 'data-act': '' },
      el('span', { class: 'm3-dot', style: `background:${source.dataset.c}` }));
    onSync(() => set(b, 'variant', isOn(source) ? 'outlined' : 'standard'));
    forward(b, source);
    row.append(b);
  }
  return row;
}

function colorInput(source) { // M3E has no colour picker, so this stays native.
  const input = el('input', { type: 'color', class: 'm3-color', 'aria-label': source.title || 'Color', 'data-act': '' });
  input.addEventListener('input', () => { source.value = input.value; fire(source, 'input'); });
  onSync(() => prop(input, 'value', source.value));
  return input;
}

/* ---------------- panel / dialog content ---------------- */
const heading = (text, variant = 'title', size = 'small', level = '3') => el('m3e-heading', { variant, size, level }, text);

function build(source, out) {
  for (const node of source.children) {
    if (node.matches('.sr-setup-color')) {
      out.append(el('div', { class: 'm3-row m3-color-row' }, mirrorText(node.querySelector('label')), colorInput(node.querySelector('input'))));
      continue;
    }
    if (node.matches('.pClose, .kbTitle, .m3-shell, svg')) continue;
    if (node.matches('.seg, .gq, .renderer-choice, .vtypes, .sr-setup-options')) out.append(choices(node));
    else if (node.matches('.sw')) out.append(swatches(node));
    else if (node.matches('label.chk, label.eden-toggle')) out.append(checkRow(node));
    else if (node.matches('input[type=range]')) out.append(slider(node));
    else if (node.matches('input[type=color]')) out.append(colorInput(node));
    else if (node.matches('button')) out.append(button(node));
    else if (node.matches('a')) out.append(el('m3e-button', { variant: 'text', size: 'extra-small', class: 'm3-link', href: node.getAttribute('href'), target: node.target || '_blank', rel: 'noopener' }, node.textContent.trim()));
    else if (node.matches('h2')) out.append(heading(node.textContent, 'headline', 'small', '2'));
    else if (node.matches('h3, h4')) out.append(heading(node.textContent, 'label', 'small'));
    else if (node.matches('.kbRow') && node.querySelector('.keys')) {
      let list = out.lastElementChild;
      if (list?.tagName !== 'M3E-LIST') out.append(list = el('m3e-list'));
      const keys = node.querySelector('.keys').cloneNode(true);
      keys.setAttribute('slot', 'trailing');
      list.append(el('m3e-list-item', {}, node.querySelector('span').textContent, keys));
    } else if (node.matches('.kbRow')) {
      const row = el('div', { class: 'm3-row' });
      build(node, row);
      out.append(row);
    } else if (node.matches('.lbl, .sr-setup-range > div')) {
      out.append(el('div', { class: 'm3-row m3-label' }, ...[...node.children].map(c => mirrorText(c))));
    } else if (node.matches('label, span, b, small, p, [role=status], #tuneNote, #gbufferStatus, #edenLiveStatus')) {
      out.append(mirrorText(node, el('div', { class: node.matches('b') ? 'm3-value' : 'm3-text' })));
    } else {
      const wrap = el('div', { class: node.matches('.sr-setup-tuning > div') ? 'm3-field' : 'm3-group' });
      build(node, wrap);
      out.append(wrap);
    }
  }
}

// The side panels keep their own element, so position, size, scrolling and the
// open / close behaviour still come from style.css. Only their contents change.
function panel(id) {
  const shell = $(id);
  const originals = [...shell.children];
  const body = el('div', { slot: 'content', class: 'm3-body' });
  const title = shell.querySelector(':scope > .kbTitle');
  if (title) body.append(el('div', { class: 'm3-title' }, ...[...title.children].map(c => mirrorText(c, el(c.tagName.toLowerCase())))));
  build(shell, body);
  const close = shell.querySelector(':scope > .pClose');
  const x = el('m3e-icon-button', { class: 'm3-close', size: 'extra-small', variant: 'tonal', 'aria-label': 'Close', title: 'Close', 'data-act': '' });
  x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  forward(x, close);
  const card = el('m3e-card', { class: 'm3-shell', variant: 'filled' }, body);
  // Like the originals, a focused control keeps its keys away from the driving shortcuts.
  card.addEventListener('keydown', e => e.stopPropagation());
  originals.forEach(hide);
  shell.append(x, card);
}

// First-time setup is the one true modal, so it is a real M3E dialog.
function setupDialog() {
  const root = $('firstRunSetup');
  const header = el('div', { slot: 'header', class: 'm3-setup-top' });
  mirrorContent(root.querySelector('.sr-setup-top'), header);
  const body = el('div', { class: 'm3-body m3-setup' });
  const d = el('m3e-dialog', { class: 'm3-dialog', 'disable-close': true, 'aria-label': 'First-time setup', 'data-act': '' }, header, body);
  d.addEventListener('keydown', e => e.stopPropagation());
  const progress = el('m3e-linear-progress-indicator', { max: '3', 'aria-label': 'Setup progress' });
  body.append(progress);
  const steps = $$('section[data-setup-step]', root).map(section => {
    const page = el('div', { class: 'm3-group' });
    build(section, page);
    body.append(page);
    return { section, page };
  });
  d.append(el('div', { slot: 'actions', class: 'm3-actions m3-setup-actions' },
    button($('setupBack'), { variant: 'outlined', size: 'small', shape: 'rounded' }),
    el('span', {}, root.querySelector('.sr-setup-footer span').textContent),
    button($('setupNext'), { variant: 'filled', size: 'small', shape: 'rounded' })));
  document.body.append(d);
  hide(root);
  const update = () => {
    steps.forEach(({ section, page }, i) => {
      prop(page, 'hidden', section.hidden);
      if (!section.hidden) prop(progress, 'value', i + 1);
    });
    prop(d, 'open', !root.hidden);
    sync();
  };
  new MutationObserver(update).observe(root, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
  update();
}

/* ---------------- warnings and messages ---------------- */
// Cards, not modal dialogs: the driver has to keep steering while they are up.
function warningCard(source, title, text, actions) {
  const card = el('m3e-card', { class: 'm3-warning', variant: 'elevated', role: 'alertdialog', 'aria-live': 'assertive', 'data-act': '' });
  const content = el('div', { slot: 'content', class: 'm3-group' }, mirrorText(title, el('m3e-heading', { variant: 'title', size: 'medium' })));
  if (text) content.append(mirrorText(text, el('div', { class: 'm3-text' })));
  content.append(el('div', { class: 'm3-actions' }, ...actions));
  card.append(content);
  $('popStack').append(card);
  hide(source);
  const update = () => prop(card, 'hidden', !source.classList.contains('show'));
  new MutationObserver(update).observe(source, { attributes: true, attributeFilter: ['class'] });
  update();
}

// A card in the original pill's spot. (M3E's snackbar is built for one-off
// messages and piles up hidden elements when app.js changes them rapidly.)
function messagePill() {
  const toast = $('toast'), text = $('toastTxt');
  const body = el('div', { slot: 'content', class: 'm3-toast-text' });
  const card = el('m3e-card', { class: 'm3-toast', variant: 'filled', role: 'status' }, body);
  toast.before(card);
  hide(toast);
  const update = () => {
    prop(card, 'hidden', !toast.classList.contains('show'));
    prop(body, 'textContent', text.textContent);
  };
  new MutationObserver(update).observe(toast, { attributes: true, childList: true, subtree: true, characterData: true });
  update();
}

/* ---------------- HUD and start screen ---------------- */
// Put an M3E card behind a widget; its layout and contents stay as they are.
function surface(node) {
  if (getComputedStyle(node).position === 'static') {
    // A static box ignores left / top; keep it that way once it is positioned.
    node.style.position = 'relative';
    for (const side of ['top', 'right', 'bottom', 'left']) node.style.setProperty(side, 'auto', 'important');
  }
  node.classList.add('m3-host');
  node.append(el('m3e-card', { class: 'm3-surface', variant: 'filled', 'aria-hidden': 'true' }));
}

function replace(source, proxy) {
  source.after(proxy);
  hide(source);
  return proxy;
}

function startScreen() {
  replace($('goDrive'), button($('goDrive'), { variant: 'filled', size: 'small', class: 'm3-go' }));
  replace($('goRelax'), button($('goRelax'), { variant: 'tonal', size: 'small', shape: 'rounded', class: 'm3-relax' }));
  const link = $('ghLink');
  replace(link, el('m3e-icon-button', { id: 'm3Gh', variant: 'outlined', size: 'small', href: link.href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'SlowRoads on GitHub' },
    link.querySelector('svg').cloneNode(true)));
  $('start').append(el('a', { class: 'm3-exit', href: location.pathname }, 'Back to the classic interface'));
}

// Small HUD text controls: gear letters, status chips, frunk / trunk labels.
function textButton(source, attrs = {}) {
  const b = button(source, { variant: 'text', ...attrs, title: source.title });
  onSync(() => {
    b.classList.toggle('m3-selected', isOn(source));
    set(b, 'data-for', source.id || source.dataset.act);
    prop(b.style, 'display', source.style.display);
  });
  return replace(source, b);
}

function hud() {
  $$('#lightStack button, #sigBar button, .mCtl button, .mCtl2 button').forEach(b =>
    iconButton(b, { size: 'extra-small', ...(b.classList.contains('mPlay') && { variant: 'standard', onVariant: 'standard' }) }));
  $$('#tsTask .tb').forEach(b => iconButton(b, { size: 'extra-small', onVariant: 'standard' }));
  $$('.clim i').forEach(i => iconButton(i, { size: 'extra-small', label: `${i.dataset.d > 0 ? 'Raise' : 'Lower'} ${i.dataset.s === 'l' ? 'left' : 'right'} temperature` }));
  iconButton($('menuBtn'), { size: 'extra-small', variant: 'tonal' });
  iconButton($('zOut'), { size: 'extra-small', label: 'Zoom out' });
  iconButton($('zIn'), { size: 'extra-small', label: 'Zoom in' });

  textButton($('fpsCtl'), { variant: 'tonal', shape: 'rounded', id: 'm3Fps' }).title = 'Graphics settings';
  $$('.prnd b').forEach(b => textButton(b, { class: 'm3-gear' }));
  ['chipAuto', 'chipBoost', 'chipCam', 'chipPwr'].forEach(id => textButton($(id), { variant: 'tonal', class: 'm3-chip' }));
  $$('.plbl .lt').forEach(b => textButton(b, { variant: 'tonal', class: 'm3-lid' }));
  const more = $('srShowMore');
  // app.js rewrites this button's label by id, so the replacement takes over the id.
  more.replaceWith(button(more, { variant: 'tonal', id: more.id, class: more.className }));

  const volume = slider($('volRange'));
  volume.querySelector('m3e-slider-thumb').setAttribute('aria-label', 'Volume');
  replace($('volRange'), volume);
  $('volPop').addEventListener('click', e => e.stopPropagation());

  for (const bar of $$('.mBar')) {
    const fill = bar.querySelector('.mProg');
    const line = el('m3e-linear-progress-indicator', { max: '100', 'aria-label': 'Trip progress' });
    onSync(() => prop(line, 'value', parseFloat(fill.style.width) || 0));
    bar.replaceChildren(line);
    line.before(fill);
    hide(fill);
  }

  $$('#brand, #zoomCtl, #musicCard, #cardMedia, #sigBar, #infoPill, #tsTask, #volPop').forEach(n => {
    if (!n.classList.contains('m3-host')) surface(n);
  });
}

/* ---------------- boot ---------------- */
function sync() { for (const fn of syncs) fn(); }

// app.js is imported by renderer-bootstrap.js after the renderer is ready, and
// fills #bodySw while it runs. Wait for that so every listener is in place.
const appReady = () => new Promise(resolve => {
  const check = () => $('bodySw').children.length ? setTimeout(resolve) : setTimeout(check, 50);
  check();
});

async function boot() {
  await appReady();
  // The game's HUD and panels are dark in every game theme, so the M3E scheme is too.
  const theme = el('m3e-theme', { color: '#3e6ae1', variant: 'content', motion: 'expressive', scheme: 'dark', density: '0' });
  document.body.prepend(theme);
  document.body.classList.add('m3e');
  startScreen();
  hud();
  ['panel', 'carPanel', 'tunePanel', 'gfxPanel', 'kbPanel'].forEach(panel);
  setupDialog();
  warningCard($('stuckWarn'), $('stuckWarn').querySelector('b'), $('swTxt'),
    [button($('swOff'), { variant: 'text' }), button($('swGo'), { variant: 'filled' })]);
  warningCard($('roadWarn'), $('rwTxt'), null, [button($('rwKey'), { variant: 'filled', title: 'Reset car to road (R)' })]);
  messagePill();
  setInterval(sync, 120);
}

boot().catch(error => console.error('[SlowRoads M3E interface]', error));
