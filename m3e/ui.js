// Experimental Material 3 Expressive interface (https://github.com/matraic/m3e).
// The classic controls stay in the page, hidden, and remain the source of truth
// for app.js: M3E components forward input to them and mirror their state back.
import './vendor/all.min.js';
import './vendor/icons.js';

const $ = id => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const syncs = [];
const onSync = fn => { syncs.push(fn); fn(); };
function sync() { for (const fn of syncs) fn(); }

// Every interactive M3E element carries data-act: app.js treats a touch on
// anything else as the start of a joystick drag.
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  node.append(...kids);
  return node;
}
const act = (tag, attrs = {}, ...kids) => el(tag, { 'data-act': '', ...attrs }, ...kids);
const set = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
const prop = (node, name, value) => { if (node[name] !== value) node[name] = value; };
const isOn = node => ['on', 'active', 'selected'].some(c => node.classList.contains(c));
// An attribute, not a class: app.js assigns className on some of these (the toast).
const hide = node => node.setAttribute('data-m3-src', '');
const fire = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true }));
const replace = (source, proxy) => { source.after(proxy); hide(source); return proxy; };

// Copy a control's contents and keep the copy current.
function mirrorContent(source, target, extra = () => {}) {
  let last;
  onSync(() => {
    if (source.innerHTML === last) return;
    last = source.innerHTML;
    target.replaceChildren(...[...source.childNodes].map(n => n.cloneNode(true)));
    target.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    extra(target);
  });
}
function mirrorText(source, target = el('span')) {
  onSync(() => prop(target, 'textContent', source.textContent.trim()));
  return target;
}

function forward(proxy, source) {
  proxy.addEventListener('click', e => {
    e.stopPropagation();
    source.click();
    // Leave no focus behind, so Space (handbrake) never re-presses the button.
    if (e.detail > 0) proxy.blur();
    queueMicrotask(sync);
  });
  proxy.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
}

// A toggle whose selected state is only ever set from the game's state: the
// component's own flip-on-click is cancelled.
function controlled(proxy, isSelected) {
  proxy.toggle = true;
  proxy.setAttribute('toggle', '');
  proxy.addEventListener('beforeinput', e => e.preventDefault());
  onSync(() => {
    const on = !!isSelected();
    prop(proxy, 'selected', on);
    if (proxy.role === 'radio') prop(proxy, 'ariaChecked', String(on));
  });
}

function nameOf(source) {
  return source.title || source.getAttribute('aria-label') || source.textContent.trim();
}

/* ---------------- buttons ---------------- */
function iconButton(source, { size = 'extra-small', variant = 'standard', selected, label, width } = {}) {
  const name = label || nameOf(source);
  const b = act('m3e-icon-button', { size, variant, width, 'aria-label': name, title: source.title || name, 'data-for': source.id || source.dataset.act });
  mirrorContent(source, b);
  if (selected) controlled(b, selected);
  onSync(() => {
    prop(b, 'disabled', !!source.disabled || source.classList.contains('off'));
    prop(b.style, 'display', source.style.display);
  });
  forward(b, source);
  return replace(source, b);
}

function button(source, attrs = {}) {
  const b = act('m3e-button', { variant: 'tonal', size: 'extra-small', ...attrs });
  mirrorContent(source, b);
  onSync(() => {
    prop(b, 'disabled', !!source.disabled);
    prop(b.style, 'display', source.style.display);
  });
  forward(b, source);
  return b;
}

/* ---------------- connected button groups ---------------- */
const SHORT = { Motorcycle: 'Moto', Thunderstorm: 'Storm', 'Keyboard / mouse': 'Keyboard' };

// items: [{ source, text, icon, label, selected }]
function group(items, label) {
  const g = act('m3e-button-group', { variant: 'connected', size: 'extra-small', 'aria-label': label });
  for (const { source, text, icon, label: name, selected } of items) {
    const b = act('m3e-button', { variant: 'filled', size: 'extra-small', title: source.title || name, 'aria-label': text ? null : name, 'data-for': source.id || null });
    if (icon) { const i = icon.cloneNode(true); i.setAttribute('slot', 'icon'); b.append(i); }
    if (text) b.append(SHORT[text] || text);
    else if (icon) { b.firstElementChild.removeAttribute('slot'); }
    controlled(b, selected || (() => isOn(source)));
    forward(b, source);
    g.append(b);
  }
  return g;
}

// Day / Sunset / Night are shortcuts for the time slider; show the one that is current.
const TIMES = { tDay: 11.5, tSun: 17.7, tNight: 23.5 };

function choices(box) {
  const sources = $$(':scope > button', box);
  const items = sources.map(source => {
    const strong = source.querySelector('b');
    const emoji = source.querySelector('.sr-setup-vehicle-icon');
    const described = source.querySelector('small');
    const text = strong?.textContent ?? (described ? source.firstChild.textContent : source.textContent);
    return {
      source,
      text: box.classList.contains('vtypes') ? source.getAttribute('aria-label') : text.trim(),
      icon: emoji || source.querySelector('svg, m3e-icon'),
      label: source.getAttribute('aria-label') || text.trim(),
      selected: source.id in TIMES ? () => Math.abs($('tod').value - TIMES[source.id]) < 0.03 : null
    };
  });
  const out = el('div', { class: 'm3-choice' });
  // Six biomes do not fit one row: two connected rows that act as one choice.
  const perRow = items.length > 4 ? 3 : items.length;
  for (let i = 0; i < items.length; i += perRow) out.append(group(items.slice(i, i + perRow)));
  if (sources.some(b => b.querySelector('small'))) {
    const help = el('div', { class: 'm3-text' });
    onSync(() => prop(help, 'textContent', sources.find(isOn)?.querySelector('small').textContent || ''));
    out.append(help);
  }
  return out;
}

/* ---------------- other inputs ---------------- */
function slider(input) {
  const thumb = el('m3e-slider-thumb', { value: input.value });
  const s = act('m3e-slider', { min: input.min || '0', max: input.max || '100', step: input.step || '1', size: 'extra-small' }, thumb);
  thumb.setAttribute('aria-label', input.getAttribute('aria-label') || input.closest('div')?.querySelector('label')?.textContent
    || input.previousElementSibling?.querySelector('span')?.textContent || 'Volume');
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
  const box = act('m3e-checkbox');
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
  return el('div', { class: 'm3-check', 'data-act': '' }, box, text);
}

function colorInput(source) { // M3E has no colour picker, so this stays native.
  const input = act('input', { type: 'color', class: 'm3-color', 'aria-label': source.title || 'Color' });
  input.addEventListener('input', () => { source.value = input.value; fire(source, 'input'); });
  onSync(() => prop(input, 'value', source.value));
  return input;
}

function swatches(box) {
  const row = el('div', { class: 'm3-swatches' });
  for (const source of box.children) {
    if (source.tagName === 'INPUT') { row.append(colorInput(source)); continue; }
    const b = act('m3e-icon-button', { size: 'extra-small', variant: 'outlined', 'aria-label': `Body color ${source.title}`, title: source.title },
      el('span', { class: 'm3-dot', style: `background:${source.dataset.c}` }));
    controlled(b, () => isOn(source));
    forward(b, source);
    row.append(b);
  }
  return row;
}

/* ---------------- panel and dialog content ---------------- */
const heading = (text, variant = 'title', size = 'small', level = '3') => el('m3e-heading', { variant, size, level }, text);

function build(source, out) {
  for (const node of source.children) {
    if (node.matches('.pClose, .kbTitle, svg')) continue;
    if (node.matches('.seg, .gq, .renderer-choice, .vtypes, .sr-setup-options')) out.append(choices(node));
    else if (node.matches('.sw')) out.append(swatches(node));
    else if (node.matches('label.chk, label.eden-toggle')) out.append(checkRow(node));
    else if (node.matches('input[type=range]')) out.append(slider(node));
    else if (node.matches('input[type=color]')) out.append(colorInput(node));
    else if (node.matches('button')) out.append(button(node));
    else if (node.matches('a')) out.append(act('m3e-button', { variant: 'text', size: 'extra-small', class: 'm3-link', href: node.getAttribute('href'), target: '_blank', rel: 'noopener' }, node.textContent.trim().replace(/^Open experimental /, '')));
    else if (node.matches('h2')) out.append(heading(node.textContent, 'headline', 'small', '2'));
    else if (node.matches('h3, h4')) out.append(heading(node.textContent));
    else if (node.matches('.sr-setup-color')) {
      out.append(el('div', { class: 'm3-row' }, mirrorText(node.querySelector('label')), colorInput(node.querySelector('input'))));
    } else if (node.matches('.kbRow') && node.querySelector('.keys')) {
      let list = out.lastElementChild;
      if (list?.tagName !== 'M3E-LIST') out.append(list = el('m3e-list', { variant: 'segmented' }));
      const keys = node.querySelector('.keys').cloneNode(true);
      keys.setAttribute('slot', 'trailing');
      list.append(el('m3e-list-item', {}, node.querySelector('span').textContent, keys));
    } else if (node.matches('.kbRow')) {
      const row = el('div', { class: 'm3-row' });
      build(node, row);
      out.append(row);
    } else if (node.matches('.lbl, .sr-setup-range > div')) {
      out.append(el('div', { class: 'm3-row' }, ...[...node.children].map(c => mirrorText(c))));
    } else if (node.matches('label, span, b, small, p, [role=status], #tuneNote, #gbufferStatus, #edenLiveStatus')) {
      out.append(mirrorText(node, el('div', { class: node.matches('b') ? 'm3-value' : 'm3-text' })));
    } else {
      const wrap = el('div', { class: node.matches('.settings-section') ? 'm3-section' : node.matches('.sr-setup-tuning > div') ? 'm3-field' : 'm3-group' });
      build(node, wrap);
      out.append(wrap);
    }
  }
}

// The side panels keep their own element, so position, size, scrolling, the
// phone / tablet layouts and open / close behaviour still come from style.css.
function panel(id) {
  const shell = $(id);
  const originals = [...shell.children];
  const body = el('div', { class: 'm3-body', 'data-act': '' });
  const title = shell.querySelector(':scope > .kbTitle');
  if (title) body.append(el('div', { class: 'm3-title' }, ...[...title.children].map(c => mirrorText(c, c.tagName === 'SPAN' ? heading('', 'title', 'medium') : el('kbd')))));
  build(shell, body);
  const close = shell.querySelector(':scope > .pClose');
  const x = act('m3e-icon-button', { class: 'm3-close', size: 'small', variant: 'tonal', 'aria-label': 'Close', title: 'Close' });
  x.append(el('m3e-icon', { name: 'close', variant: 'rounded' }));
  forward(x, close);
  // A focused control keeps its keys away from the driving shortcuts.
  body.addEventListener('keydown', e => e.stopPropagation());
  originals.forEach(hide);
  shell.append(x, body);
}

function setupDialog() {
  const root = $('firstRunSetup');
  const body = el('div', { class: 'm3-body m3-setup' });
  const d = act('m3e-dialog', { 'disable-close': true }, el('span', { slot: 'header' }, 'First-time setup'), body);
  d.addEventListener('keydown', e => e.stopPropagation());
  const progress = el('m3e-linear-progress-indicator', { max: '3', 'aria-label': 'Setup progress' });
  body.append(progress);
  const steps = $$('section[data-setup-step]', root).map(section => {
    const page = el('div', { class: 'm3-group' });
    build(section, page);
    body.append(page);
    return { section, page };
  });
  d.append(el('div', { slot: 'actions', class: 'm3-actions' },
    button($('setupBack'), { variant: 'text', size: 'small' }),
    button($('setupNext'), { variant: 'filled', size: 'small' })));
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
function warningCard(source, title, text, actions, extra = '') {
  const content = el('div', { slot: 'content', class: 'm3-group' }, mirrorText(title, heading('')));
  if (text) content.append(mirrorText(text, el('div', { class: 'm3-text' })));
  content.append(el('div', { class: 'm3-actions' }, ...actions));
  const card = act('m3e-card', { class: `m3-warning ${extra}`.trim(), variant: 'elevated', role: 'alertdialog', 'aria-live': 'assertive' }, content);
  $('popStack').append(card);
  hide(source);
  const update = () => prop(card, 'hidden', !source.classList.contains('show'));
  new MutationObserver(update).observe(source, { attributes: true, attributeFilter: ['class'] });
  update();
}

// A card where the classic pill sits. (M3E's snackbar is built for one-off
// messages and piles up hidden elements when app.js changes them rapidly.)
function messagePill() {
  const toast = $('toast'), text = $('toastTxt');
  const body = el('div', { slot: 'content' });
  const card = el('m3e-card', { class: 'm3-toast', variant: 'elevated', role: 'status' }, body);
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
// An M3E card behind a widget; its layout and contents stay as they are.
function surface(node) {
  if (getComputedStyle(node).position === 'static') {
    // A static box ignores left / top; keep it that way once it is positioned.
    node.style.position = 'relative';
    for (const side of ['top', 'right', 'bottom', 'left']) node.style.setProperty(side, 'auto', 'important');
  }
  node.classList.add('m3-host');
  node.append(el('m3e-card', { class: 'm3-surface', variant: 'filled', 'aria-hidden': 'true' }));
}

function startScreen() {
  replace($('goDrive'), button($('goDrive'), { variant: 'filled', size: 'medium' }));
  replace($('goRelax'), button($('goRelax'), { variant: 'tonal', size: 'medium' }));
  const link = $('ghLink');
  replace(link, act('m3e-icon-button', { id: 'm3Gh', variant: 'outlined', size: 'small', href: link.href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'SlowRoads on GitHub' },
    link.querySelector('svg').cloneNode(true)));
  $('start').append(act('m3e-button', { class: 'm3-exit', variant: 'text', size: 'extra-small', href: 'classic.html' }, 'Classic interface'));
}

function gearSelector() {
  const source = document.querySelector('#tsGear .prnd');
  const g = group([...source.children].map(b => ({ source: b, text: b.textContent, label: b.textContent })), 'Gear');
  g.classList.add('m3-gear');
  // The classic letters act through #tesla's click handler, which b.click() reaches.
  replace(source, g);
}

function chips() {
  for (const id of ['chipAuto', 'chipBoost']) {
    const source = $(id);
    const chip = act('m3e-filter-chip', { variant: 'elevated', title: source.title, 'data-for': id });
    mirrorContent(source, chip);
    chip.addEventListener('beforeinput', e => e.preventDefault());
    onSync(() => prop(chip, 'selected', isOn(source)));
    forward(chip, source);
    replace(source, chip);
  }
  for (const id of ['chipCam', 'chipPwr']) {
    const source = $(id);
    const chip = act('m3e-assist-chip', { variant: 'elevated', title: source.title, 'data-for': id });
    mirrorContent(source, chip);
    onSync(() => prop(chip.style, 'display', source.style.display));
    forward(chip, source);
    replace(source, chip);
  }
}

function hud() {
  const on = id => () => isOn($(id));
  const shown = id => () => !$(id).classList.contains('hidden');

  $$('#lightStack button, #sigBar button').forEach(b => iconButton(b, { selected: () => isOn(b) && b.id !== 'beltDr' }));
  $$('.mCtl button, .mCtl2 button').forEach(b => iconButton(b));
  const panelFor = { carBtn: 'carPanel', engBtn: 'tunePanel', kbBtn: 'kbPanel', tbGfx: 'gfxPanel', tbMenu: 'panel' };
  $$('#tsTask .tb').forEach(b => iconButton(b, {
    size: 'small',
    selected: panelFor[b.id] ? shown(panelFor[b.id]) : b.id === 'cruiseBtn' ? on('cruiseBtn') : b.id === 'tbVol' ? () => $('volPop').classList.contains('show') : null
  }));
  $$('.clim i').forEach(i => iconButton(i, { width: 'narrow', label: `${i.dataset.d > 0 ? 'Raise' : 'Lower'} ${i.dataset.s === 'l' ? 'left' : 'right'} temperature` }));
  iconButton($('menuBtn'), { size: 'small', variant: 'tonal', selected: shown('panel') });
  iconButton($('tsApI'), { variant: 'standard', selected: () => $('tsApI').classList.contains('on') });
  iconButton($('zOut'), { label: 'Zoom out' });
  iconButton($('zIn'), { label: 'Zoom in' });

  replace($('fpsCtl'), button($('fpsCtl'), { size: 'small', id: 'm3Fps', title: 'Graphics settings' }));
  replace($('brand'), button($('brand'), { size: 'small', id: 'm3Brand', title: $('brand').title }));
  $('m3Brand').querySelector('.bMark').setAttribute('slot', 'icon');
  replace($('unit'), button($('unit'), { id: 'm3Unit', title: $('unit').title }));
  $$('.plbl .lt').forEach(source => {
    const b = act('m3e-button', { variant: 'tonal', size: 'extra-small', title: source.title, 'data-for': source.dataset.act });
    mirrorText({ get textContent() { return [...source.children].map(c => c.textContent).join(' '); } }, b);
    forward(b, source);
    replace(source, b);
  });
  // app.js rewrites this button's label by id, so the replacement takes over the id.
  const more = $('srShowMore');
  more.replaceWith(button(more, { id: more.id, class: more.className }));

  const volume = slider($('volRange'));
  replace($('volRange'), volume);
  $('volPop').addEventListener('click', e => e.stopPropagation());

  for (const bar of $$('.mBar')) {
    const fill = bar.querySelector('.mProg');
    const line = el('m3e-linear-progress-indicator', { max: '100', 'aria-label': 'Trip progress' });
    onSync(() => prop(line, 'value', parseFloat(fill.style.width) || 0));
    bar.append(line);
    hide(fill);
  }

  gearSelector();
  chips();
  powerRing();
  $$('#zoomCtl, #musicCard, #cardMedia, #sigBar, #infoPill, #tsTask, #volPop, #chipCruise, #chipMax').forEach(surface);
}

// The RPM / power ring. app.js keeps drawing the classic SVG dial (it stays the
// source of truth, hidden); the value, label and gear are mirrored from it.
function powerRing() {
  const svg = $('gTach');
  const ring = el('m3e-circular-progress-indicator', { variant: 'wavy', max: '100', 'aria-label': 'Engine' });
  const value = el('b'), label = el('small'), gear = el('span', { class: 'm3-tach-gear' });
  const box = el('div', { id: 'm3Tach', class: 'dr' }, ring, el('div', { class: 'm3-tach-text' }, value, label, gear));
  svg.after(box);
  hide(svg);
  const update = () => {
    const arc = svg.querySelector('.gProg');
    if (!arc) return;
    const percent = parseFloat(arc.getAttribute('stroke-dasharray')) || 0;
    prop(ring, 'value', Math.round(percent * 2) / 2);
    box.classList.toggle('redline', arc.classList.contains('redline'));
    prop(value, 'textContent', svg.querySelector('.gBig')?.textContent || '0');
    prop(label, 'textContent', svg.querySelector('.gLbl')?.textContent || '');
    const g = svg.querySelector('.gGear');
    prop(gear, 'hidden', !g);
    if (g) prop(gear, 'textContent', g.textContent);
    set(ring, 'aria-label', `${label.textContent}: ${value.textContent}`);
  };
  new MutationObserver(update).observe(svg, { subtree: true, childList: true, characterData: true, attributes: true });
  update();
}

/* ---------------- touch controls ---------------- */
// Joystick: app.js shows #srTouchPad where a finger lands and moves #srTouchKnob.
// Tilt: two analogue pedals; the press height inside each sets the pressure.
// Both keep their original elements and input code; only the looks are M3E.
function touchControls() {
  const pads = () => {
    const pad = $('srTouchPad');
    if (!pad || pad.querySelector('m3e-shape')) return;
    pad.prepend(el('m3e-shape', { class: 'm3-stick-base', name: 'circle', 'aria-hidden': 'true' }));
    $('srTouchKnob').append(el('m3e-shape', { class: 'm3-stick-knob', name: '12-sided-cookie', 'aria-hidden': 'true' }));
  };
  const loading = () => {
    const overlay = $('roadGenerating');
    if (!overlay || overlay.querySelector('m3e-loading-indicator')) return;
    overlay.querySelector('.roadGenerating-spinner').replaceWith(el('m3e-loading-indicator', { variant: 'contained', 'aria-label': 'Loading' }));
    const copy = overlay.querySelector('.road-debug button');
    replace(copy, button(copy));
  };
  new MutationObserver(() => { pads(); loading(); }).observe(document.body, { childList: true });
  pads();
  loading();
  for (const pedal of $$('#srTiltPedals .srPedal')) {
    pedal.prepend(el('m3e-card', { class: 'm3-pedal', variant: 'filled', 'aria-hidden': 'true' }), el('i', { class: 'm3-pedal-fill', 'aria-hidden': 'true' }));
  }
}

/* ---------------- boot ---------------- */
// app.js is imported by renderer-bootstrap.js once the renderer is ready and
// fills #bodySw while it runs. Wait for that so every listener is in place.
const appReady = () => new Promise(resolve => {
  const check = () => $('bodySw').children.length ? setTimeout(resolve) : setTimeout(check, 50);
  check();
});

// The theme and start screen go up before the game loads, so the loading screen
// has the M3E interface behind it rather than the classic one.
// Default M3 tonal-spot scheme from the game's accent; light or dark follows
// the game's own Interface theme setting (Dark / Auto / Light).
function early() {
  let saved;
  try { saved = localStorage.getItem('slowroads.theme'); } catch (_) {}
  const dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = el('m3e-theme', { color: '#3e6ae1', motion: 'expressive', scheme: dark ? 'dark' : 'light' });
  document.body.prepend(theme);
  document.body.classList.add('m3e');
  startScreen();
  $('loading')?.querySelector('.roadGenerating-spinner')?.replaceWith(el('m3e-loading-indicator', { variant: 'contained', 'aria-label': 'Loading' }));
  return theme;
}

async function boot() {
  const theme = early();
  await appReady();
  const applyScheme = () => set(theme, 'scheme', $('tesla').classList.contains('dark') ? 'dark' : 'light');
  applyScheme();
  new MutationObserver(applyScheme).observe($('tesla'), { attributes: true, attributeFilter: ['class'] });
  hud();
  ['panel', 'carPanel', 'tunePanel', 'gfxPanel', 'kbPanel'].forEach(panel);
  setupDialog();
  warningCard($('stuckWarn'), $('stuckWarn').querySelector('b'), $('swTxt'),
    [button($('swOff'), { variant: 'text', size: 'small' }), button($('swGo'), { variant: 'filled', size: 'small' })]);
  warningCard($('roadWarn'), $('rwTxt'), null, [button($('rwKey'), { variant: 'filled', size: 'small', title: 'Reset car to road (R)' })], 'm3-danger');
  messagePill();
  touchControls();
  setInterval(sync, 120);
  dispatchEvent(new Event('resize'));   // the game measured the HUD before these controls existed
}

boot().catch(error => console.error('[SlowRoads M3E interface]', error));
