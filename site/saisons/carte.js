// Carte à toucher de la section « Démarrer » : chaque parcelle touchée prend la couleur de sa culture, à partir du doigt,
// et le relevé additionne les surfaces. Le dessin est dans la page (tools/make-parcellaire.mjs) : il se lit sans script.
const comma = n => n.toFixed(1).replace('.', ',');
/** Encre lisible sur une couleur de culture : claire sur les teintes sombres. */
const pale = color => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2); return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.2; };

export function mountMap(box, {calm}) {
  const plan = box.querySelector('.plan'), node = (tag, props) => { const el = document.createElementNS(plan.namespaceURI, tag); for (const k in props) el.setAttribute(k, props[k]); return el; };
  const group = box.querySelector('.parcelles'), bar = box.querySelector('.assolement'), many = box.querySelector('[data-parcelles]'), size = box.querySelector('[data-hectares]'), told = box.querySelector('[data-annonce]');
  const parcels = [...group.querySelectorAll('path')].map((el, i) => ({el, i, ha: Number(el.dataset.ha), crop: el.dataset.culture, at: el.dataset.au.split(' ').map(Number), color: el.style.getPropertyValue('--c').trim(), on: el.classList.contains('prise'), marks: []}));
  const strips = new Map(), names = node('g', {}); plan.append(names);
  const head = box.querySelector('.demarrer-tete'), sum = box.querySelector('.releve'), steps = box.parentElement.querySelector('.suite');
  let shown = 0, run = 0, ring = null, said = 0;

  const spot = e => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(plan.getScreenCTM().inverse()); return [p.x, p.y]; };
  function name(q) {
    q.el.setAttribute('aria-pressed', String(q.on));
    if (!q.on) { q.marks.forEach(m => m.remove()); q.marks = []; return; }
    if (q.marks.length) return;
    // Rangs dans le sens du travail, puis le nom s'il tient dans la parcelle : sinon la couleur suffit, l'intitulé reste lu.
    const {width: w, height: h} = q.el.getBBox(), id = `rangs-${q.i}`, rows = node('pattern', {id, width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${q.el.dataset.sens})`});
    rows.append(node('rect', {width: 7, height: 1.6, fill: pale(q.color) ? '#fff' : '#000', opacity: 0.13})); q.marks.push(rows, node('path', {class: 'rangs', d: q.el.getAttribute('d'), fill: `url(#${id})`}));
    q.marks.forEach(m => names.before(m));
    const word = [q.crop, q.crop.split(' ')[0]].find(t => t.length * 10.5 < w * 0.7);
    if (!word || h < 58) return;
    const [x, y] = q.at, text = node('text', {class: `etiquette${pale(q.color) ? ' claire' : ''}`, x, y: y - 3, 'aria-hidden': 'true'}), a = node('tspan', {x}), b = node('tspan', {x, dy: 23});
    a.textContent = word; b.textContent = `${comma(q.ha)} ha`; text.append(a, b); names.append(text); q.marks.push(text); q.word = text;
    place(q);
  }
  /** L'étiquette glisse dans la partie visible de sa parcelle ; coupée par le bord, le titre ou le relevé, elle s'efface. */
  function place(q) {
    const ctm = plan.getScreenCTM(); if (!q.word?.isConnected || !ctm) return;
    const seen = box.getBoundingClientRect(), scale = ctm.a, half = q.word.getBBox().width / 2 + 5, left = (seen.left + 10 - ctm.e) / scale + half, right = (seen.right - 10 - ctm.e) / scale - half, x = Math.max(left, Math.min(right, q.at[0]));
    q.word.setAttribute('x', x); for (const t of q.word.children) t.setAttribute('x', x);
    const r = q.word.getBoundingClientRect(), inside = [[x - half, -16], [x + half, -16], [x - half, 20], [x + half, 20]].every(([u, v]) => q.el.isPointInFill(new DOMPoint(u, q.at[1] + v)));
    // Sur téléphone, le relevé glisse par-dessus la carte (sticky) : il couvre les noms au passage, sans les effacer.
    const hidden = [head, steps, ...(getComputedStyle(sum).position === 'sticky' ? [] : [sum])].some(el => { const o = el.getBoundingClientRect(); return r.left < o.right + 12 && r.right > o.left - 12 && r.top < o.bottom + 12 && r.bottom > o.top - 12; });
    q.word.style.visibility = (x === q.at[0] || inside) && !hidden ? '' : 'hidden';
  }
  /** Relevé : nombre, hectares qui défilent, part de chaque culture. */
  function tell() {
    const chosen = parcels.filter(q => q.on), total = chosen.reduce((s, q) => s + q.ha, 0), sums = new Map(), from = shown, mine = ++run, t0 = performance.now();
    many.textContent = `${chosen.length} parcelle${chosen.length > 1 ? 's' : ''}`;
    for (const q of chosen) sums.set(q.color, (sums.get(q.color) || 0) + q.ha);
    for (const color of sums.keys()) if (!strips.has(color)) { const el = document.createElement('i'); el.style.setProperty('--c', color); el.style.flexGrow = 0; bar.append(el); strips.set(color, el); void el.offsetWidth; }
    for (const [color, el] of strips) el.style.flexGrow = sums.get(color) || 0;
    const roll = now => {
      if (mine !== run) return;
      const k = calm() ? 1 : Math.min(1, (now - t0) / 480);
      shown = from + (total - from) * (1 - (1 - k) ** 3);
      size.textContent = `${comma(k < 1 ? shown : total)} ha`;
      if (k < 1) requestAnimationFrame(roll);
    };
    roll(t0);
  }
  /** La couleur part du point touché et gagne la parcelle ; au clavier, elle part de son centre. */
  function toggle(q, from = q.at) {
    q.on = !q.on; ring?.remove(); ring = null; box.classList.add('touchee');
    const settle = () => q.el.classList.toggle('prise', q.on);
    q.wave?.cancel(); q.wave = null;
    if (q.on && !calm()) {
      const id = `lot-${q.i}`, clip = node('clipPath', {id}), r = q.el.getBBox(), wave = node('circle', {class: 'onde', cx: from[0], cy: from[1], r: 0, fill: q.color, 'clip-path': `url(#${id})`});
      clip.append(node('path', {d: q.el.getAttribute('d')})); group.after(clip, wave);
      q.wave = wave.animate([{r: '0px'}, {r: `${Math.hypot(r.width, r.height)}px`}], {duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards'});
      q.wave.finished.catch(() => {}).then(() => { settle(); clip.remove(); wave.remove(); });
    } else settle();
    name(q); tell();
    // Annoncé une fois, quand le relevé est arrêté : les chiffres qui défilent ne sont pas lus.
    clearTimeout(said); said = setTimeout(() => { told.textContent = `${many.textContent}, ${size.textContent}`; }, 700);
  }

  // Clavier : une seule étape de tabulation, les flèches vont à la parcelle voisine dans leur direction.
  let current = parcels.find(q => q.on) || parcels[0];
  const take = q => { current.el.tabIndex = -1; current = q; q.el.tabIndex = 0; };
  function beside(q, [x, y]) {
    let best = null, least = Infinity;
    for (const o of parcels) { const dx = o.at[0] - q.at[0], dy = o.at[1] - q.at[1], along = dx * x + dy * y, cost = along + 2 * (Math.abs(dx * y) + Math.abs(dy * x)); if (along > 8 && cost < least) { best = o; least = cost; } }
    return best;
  }
  for (const q of parcels) {
    q.el.setAttribute('role', 'button'); q.el.setAttribute('aria-label', `${q.crop}, ${comma(q.ha)} hectares`); q.el.tabIndex = q === current ? 0 : -1; name(q);
    q.el.addEventListener('click', e => { take(q); toggle(q, e.detail ? spot(e) : q.at); });
    q.el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(q); return; }
      const way = {ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1]}[e.key], next = way && beside(q, way);
      if (way) e.preventDefault();
      if (next) { take(next); next.el.focus({preventScroll: true}); }
    });
  }
  shown = parcels.reduce((s, q) => s + (q.on ? q.ha : 0), 0); tell();
  new ResizeObserver(() => parcels.forEach(place)).observe(box);

  // Une parcelle encore libre, bien visible, bat doucement à l'arrivée : c'est là qu'on touche.
  const eye = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    eye.disconnect();
    if (calm() || box.classList.contains('touchee')) return;
    const view = box.getBoundingClientRect(), low = box.querySelector('.releve').getBoundingClientRect().top - 40, high = box.querySelector('.demarrer-tete').getBoundingClientRect().bottom + 40, mid = view.left + view.width / 2;
    const seen = parcels.filter(q => !q.on && q.ha > 3).map(q => { const r = q.el.getBoundingClientRect(); return {q, x: r.left + r.width / 2, y: r.top + r.height / 2}; }).filter(({x, y}) => x > view.left + 60 && x < view.right - 60 && y > high && y < low).sort((a, b) => Math.abs(a.x - mid) - Math.abs(b.x - mid))[0];
    if (!seen) return;
    ring = node('circle', {class: 'appel', cx: seen.q.at[0], cy: seen.q.at[1], r: 10}); plan.append(ring);
    ring.animate([{r: '6px', opacity: 0}, {r: '14px', opacity: 1, offset: 0.25}, {r: '54px', opacity: 0}], {duration: 1900, iterations: 6, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'both'});
  }, {threshold: 0.55});
  eye.observe(box);
}
