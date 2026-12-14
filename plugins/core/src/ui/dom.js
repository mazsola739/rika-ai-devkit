// A tiny element builder: h('div.readout', { onclick }, child, 'text'). Text goes in as text, never as HTML.
export function h(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/** A row of buttons that act as one choice. */
export function segmented(options, current, onPick, label) {
  return h(
    'div.seg',
    { role: 'radiogroup', 'aria-label': label },
    options.map(([value, text, title]) =>
      h('button', { type: 'button', className: value === current ? 'on' : '', title, role: 'radio', 'aria-checked': String(value === current), onclick: () => onPick(value) }, text),
    ),
  );
}

export function slider(label, value, { min, max, step, format = (v) => v, onInput }) {
  const out = h('output', {}, format(value));
  const input = h('input', {
    type: 'range',
    min,
    max,
    step,
    value,
    oninput: (e) => {
      const v = Number(e.target.value);
      out.textContent = format(v);
      onInput(v);
    },
  });
  return h('label.slider', {}, h('span', {}, label), input, out);
}

export const clock = (t) => new Date(t).toLocaleTimeString([], { hour12: false });
