// Site vitrine (phase 10) : effets de mouvement sans bibliothèque, et contenus tirés des modules de l'appli
// (applis, guides de l'aide, infographies), pour qu'ils restent à jour d'eux-mêmes.
// Tout est coupé si l'on réduit les animations (réglage du système) : la page reste lisible et complète.
import {APPS} from '../apps.js';
import {icon} from '../ui.js';
import {GUIDES, HELP_CATEGORIES} from '../help-center.js';
import {ART} from '../help-art.js';

const doc = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
doc.classList.add('js');
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const appById = id => APPS.find(app => app.id === id);

// Écrans des bandeaux (site/media, générés par tools/make-site-media.mjs).
export const MARQUEE = [
  ['accueil', 'Accueil : la journée, la météo et ce qui demande votre attention'],
  ['carte', 'Carte des parcelles'],
  ['saisie', 'Saisie d’un travail'],
  ['troupeau-accueil', 'Accueil du troupeau'],
  ['facturation-suivi', 'Suivi des factures'],
  ['gestion-tresorerie', 'Trésorerie'],
  ['reglementaire-azote', 'Plan azote'],
  ['tp-fin-journee', 'Fin de journée d’un chantier'],
  ['aide-centre', 'Centre d’aide'],
  ['carte-point', 'Repère posé sur la carte'],
  ['fiche', 'Fiche d’une parcelle'],
  ['materiel-carburant', 'Carburant des engins'],
  ['gestion-marges', 'Marges par culture'],
  ['troupeau-pature', 'Pâturage'],
  ['reglementaire-phyto', 'Registre phytosanitaire'],
  ['facturation-accueil', 'Accueil de la facturation'],
  ['decouverte', 'Découverte de l’appli'],
  ['tp-chantiers', 'Chantiers'],
  ['troupeau-sante', 'Carnet sanitaire'],
  ['materiel-accueil', 'Accueil du matériel']
];

// Couleurs et icônes des applis (catalogue de l'appli, apps.js).
for (const el of $$('[data-app]')) el.style.setProperty('--app', appById(el.dataset.app)?.color || '#0c0c0c');
for (const el of $$('[data-app-tile]')) {
  const app = appById(el.dataset.appTile);
  if (!app) continue;
  el.style.setProperty('--tile', app.color);
  el.innerHTML = icon(app.icon, {size: 48});
  el.setAttribute('aria-hidden', 'true');
}

// Bandeaux : deux rangées, chacune répétée trois fois pour ne jamais montrer de bord.
const rows = $$('[data-marquee]');
const half = Math.ceil(MARQUEE.length / 2);
rows.forEach((row, r) => {
  const items = r === 0 ? MARQUEE.slice(0, half) : MARQUEE.slice(half);
  row.innerHTML = [0, 1, 2].map(copy => items.map(([file, alt]) =>
    `<img src="./media/${file}.jpg" alt="${copy ? '' : alt}" loading="lazy" decoding="async" width="600" height="1300"${copy ? ' aria-hidden="true"' : ''}>`).join('')).join('');
});

// Infographies de la Découverte et guides de l'aide.
const arts = document.querySelector('[data-arts]');
if (arts) {
  const picks = [['tabs', 'Se repérer'], ['saisie', 'Saisir un travail'], ['offline', 'Sans réseau'], ['sync', 'En équipe'], ['planning', 'Le Planning'], ['sauvegarde', 'Sauvegarder']];
  arts.innerHTML = picks.filter(([id]) => ART[id]).map(([id, title]) => `<figure class="art" data-fade>${ART[id]()}<figcaption>${title}</figcaption></figure>`).join('');
}
const guides = document.querySelector('[data-guides]');
if (guides) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  guides.innerHTML = HELP_CATEGORIES.map(cat => {
    const list = GUIDES.filter(g => g.cat === cat.id);
    if (!list.length) return '';
    return `<div data-fade><h3>${esc(cat.label)}</h3><ul>${list.map(g => `<li><strong>${esc(g.title)}</strong><span>${esc(g.summary)}</span></li>`).join('')}</ul></div>`;
  }).join('');
}

// Apparitions au défilement (équivalent de FadeIn) : décalage x/y, délai et durée lus sur l'élément.
const fadeIn = el => {
  el.classList.add('in');
  if (reduced) return;
  const {x = 0, y = 30, delay = 0, duration = 0.7} = Object.fromEntries(Object.entries(el.dataset).map(([k, v]) => [k, Number(v)]));
  el.animate([{opacity: 0, transform: `translate(${x}px, ${y}px)`}, {opacity: 1, transform: 'none'}],
    {duration: duration * 1000, delay: delay * 1000, easing: 'cubic-bezier(.25,.1,.25,1)', fill: 'backwards'});
};
const fadeObserver = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) { fadeObserver.unobserve(entry.target); fadeIn(entry.target); }
}, {rootMargin: '50px'});
for (const el of $$('[data-fade]')) {
  const {x, y, delay, duration} = el.dataset;
  // Valeurs par défaut du modèle : y 30, durée 0,7 s ; data-y="0" garde un glissement purement horizontal.
  if (y === undefined) el.dataset.y = '30';
  Object.assign(el.dataset, {x: x ?? '0', delay: delay ?? '0', duration: duration ?? '0.7'});
  fadeObserver.observe(el);
}

// Vidéos : lues seulement quand elles sont visibles (et jamais si l'on réduit les animations).
const videoObserver = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (isIntersecting && !reduced) target.play().catch(() => {});
    else target.pause();
  }
}, {threshold: 0.25});
for (const video of $$('video[data-autoplay]')) {
  videoObserver.observe(video);
  // Toucher la vidéo la met en pause ou la relance (critère WCAG 2.2.2).
  video.addEventListener('click', () => (video.paused ? video.play().catch(() => {}) : video.pause()));
}

// Texte révélé lettre par lettre au défilement (équivalent d'AnimatedText, décalage « start 0.8 » à « end 0.2 »).
const reveals = $$('[data-reveal]').map(p => {
  const text = p.textContent.trim();
  p.setAttribute('aria-label', text);
  p.innerHTML = text.split(/(\s+)/).map(word => /^\s+$/.test(word) ? word
    : `<span class="word" aria-hidden="true" style="white-space:nowrap">${[...word].map(c => `<span class="ch">${c}</span>`).join('')}</span>`).join('');
  return {p, chars: $$('.ch', p)};
});

// Aimant (Magnet) : l'élément suit la souris quand elle passe à moins de `padding` px de son bord.
for (const el of $$('[data-magnet]')) {
  if (reduced || !matchMedia('(pointer: fine)').matches) break;
  const padding = Number(el.dataset.padding) || 150, strength = Number(el.dataset.strength) || 3;
  addEventListener('mousemove', e => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const near = Math.abs(cx - e.clientX) < r.width / 2 + padding && Math.abs(cy - e.clientY) < r.height / 2 + padding;
    el.style.transition = near ? 'transform 0.3s ease-out' : 'transform 0.6s ease-in-out';
    el.style.transform = near ? `translate3d(${(e.clientX - cx) / strength}px, ${(e.clientY - cy) / strength}px, 0)` : 'translate3d(0,0,0)';
  }, {passive: true});
}

// Défilement : bandeaux, texte révélé et cartes empilées, recalculés une fois par image.
const marquee = document.querySelector('.marquee');
const stack = document.querySelector('[data-stack]');
const cards = stack ? $$('.card', stack) : [];
const clamp01 = v => Math.min(1, Math.max(0, v));
function frame() {
  const vh = innerHeight;
  if (marquee) {
    const top = marquee.getBoundingClientRect().top + scrollY;
    const offset = (scrollY - top + vh) * 0.3;
    rows[0] && (rows[0].style.transform = `translateX(${offset - 200 - rows[0].scrollWidth / 3}px)`);
    rows[1] && (rows[1].style.transform = `translateX(${-(offset - 200) - rows[1].scrollWidth / 3}px)`);
  }
  for (const {p, chars} of reveals) {
    const r = p.getBoundingClientRect();
    // 0 quand le haut du paragraphe atteint 80 % de l'écran, 1 quand son bas atteint 20 %.
    const progress = clamp01((vh * 0.8 - r.top) / (vh * 0.8 - vh * 0.2 + r.height));
    const n = chars.length;
    chars.forEach((ch, i) => { ch.style.opacity = String(0.2 + 0.8 * clamp01((progress - i / n) * n / 8)); });
  }
  if (stack && cards.length) {
    const r = stack.getBoundingClientRect();
    const progress = clamp01(-r.top / Math.max(1, r.height - vh));
    cards.forEach((card, i) => {
      const target = 1 - (cards.length - 1 - i) * 0.03;
      const start = i / cards.length;
      const t = clamp01((progress - start) / (1 - start));
      card.style.transform = `scale(${1 - (1 - target) * t})`;
    });
  }
}
if (!reduced) {
  let queued = false;
  const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; frame(); }); } };
  addEventListener('scroll', onScroll, {passive: true});
  addEventListener('resize', onScroll, {passive: true});
  frame();
}
