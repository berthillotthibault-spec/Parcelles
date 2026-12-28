// Bilan de campagne en une page A4 (10.67.0) : un document pour un associé, un propriétaire ou un banquier.
// Aucun montant : la marge et la trésorerie restent dans le « Dossier de campagne », envoyé à qui on choisit.
import {escapeHtml as e, formatNumber} from './utils.js';
import {dateText as day} from './campaign-replay-draw.js';
import {printCss, printStyleChamp} from './dossier.js';
import {PdfDoc, hexColor, mm, textWidth} from './pdf-lite.js';
import {geometryRings, pathData, planLayout, toMapMm} from './farm-plan.js';

const MAP = Object.freeze({width: 180, height: 84});
const SHOWN = 11;
const ha = v => `${formatNumber(Math.round(v * 10) / 10)} ha`;
const dec = v => formatNumber(Math.round(v * 10) / 10);
export const reviewTitle = r => `Bilan de campagne ${r.campaign} ${r.farm}`;
const period = r => `Du ${day(r.from)} au ${day(r.to)}${r.running ? ' (campagne en cours)' : ''}`;

/** Lignes du tableau : au-delà de la place, les plus petites cultures se regroupent. */
export function reviewRows(review) {
  if (review.crops.length <= SHOWN) return review.crops;
  const rest = review.crops.slice(SHOWN - 1), sum = key => rest.reduce((s, r) => s + r[key], 0);
  return [...review.crops.slice(0, SHOWN - 1), {label: `${rest.length} autres cultures`, color: '#a3a3a3', area: sum('area'), parcels: sum('parcels'), tons: sum('tons'), yield: null}];
}
export const reviewFigures = r => [
  [ha(r.area), r.parcels > 1 ? `${formatNumber(r.parcels)} parcelles` : 'une parcelle'],
  [formatNumber(r.figures.works), r.figures.works > 1 ? 'travaux faits' : 'travail fait'],
  [ha(r.figures.sown), 'semés'],
  [ha(r.figures.harvested), r.tons > 0 ? `récoltés · ${formatNumber(Math.round(r.tons))} t` : 'récoltés']
];
const NOTES = ['Établi avec Parcelles d’après les travaux enregistrés comme faits.', 'Surfaces déclarées. Rendements : lots de récolte pesés, sinon valeur saisie par l’exploitant.'];

function shapesOf(model) {
  const drawn = model.parcels.filter(p => geometryRings(p.geometry).length), layout = planLayout(drawn, {widthMm: MAP.width, heightMm: MAP.height, pad: .04, minMeters: 200});
  return !layout ? [] : drawn.map(p => ({color: p.color, polys: geometryRings(p.geometry).map(rings => rings.map(ring => ring.map(([lon, lat]) => toMapMm(layout, lon, lat))))}));
}

export function campaignReviewHtml(model, review, {assetBase = ''} = {}) {
  const shapes = shapesOf(model), max = Math.max(...review.months.map(m => m.works), 1);
  const map = shapes.length ? `<svg class="cr-map" viewBox="0 0 ${MAP.width} ${MAP.height}" role="img" aria-label="Plan des parcelles, à la couleur de leur culture">`
    + `${shapes.map(s => `<path d="${pathData(s.polys)}" fill="${e(s.color)}" fill-rule="evenodd" stroke="#fff" stroke-width=".4"/>`).join('')}</svg>` : '';
  const rows = reviewRows(review).map(r => `<tr><td><i style="background:${e(r.color)}"></i>${e(r.label)}</td><td class="n">${ha(r.area)}</td><td class="n">${r.yield ? `${dec(r.yield)} t/ha` : '—'}</td></tr>`).join('');
  const months = review.months.map(m => `<li${m.future ? ' class="is-future"' : ''}><b>${m.works || ''}</b><i style="height:${(m.works / max * 22).toFixed(1)}mm"></i><span>${e(m.label)}</span></li>`).join('');
  const marks = review.marks.map(m => `<dt>${e(m.label)}</dt><dd>${m.span.from === m.span.to ? `le ${day(m.span.from)}` : `du ${day(m.span.from)} au ${day(m.span.to)}`}<small> · ${m.span.parcels} parcelle${m.span.parcels > 1 ? 's' : ''}</small></dd>`).join('');
  const css = `${printCss({assetBase, footer: '', cover: false, champ: printStyleChamp()})}
@page{size:A4 portrait;margin:0;@bottom-left{content:none}@bottom-right{content:none}}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.page.cr-page{padding:13mm 15mm 10mm;gap:6mm}
.cr-page h1{margin:1mm 0;font-size:28pt}.cr-page h2{margin:0 0 2mm;padding:0 0 1.5mm;font-size:14pt}.cr-page p{margin:0}
.cr-figures{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm;margin:0;padding:0;list-style:none}.cr-figures b{display:block;font:400 21pt/1.1 var(--print-kpi)}
.cr-map{display:block;width:100%;border-radius:2mm;background:#f3efe4}.cr-cols{display:grid;grid-template-columns:1.15fr 1fr;gap:9mm}
.cr-page table{margin:0}.cr-page td{padding:1.3mm 0}.cr-page td i{display:inline-block;width:3.2mm;height:3.2mm;margin-right:2mm;border-radius:.7mm;vertical-align:-.4mm}
.cr-months{display:grid;grid-template-columns:repeat(12,1fr);gap:1mm;align-items:end;height:33mm;margin:0 0 5mm;padding:0;list-style:none;text-align:center;font-size:7pt}
.cr-months li{display:grid;justify-items:center;gap:.6mm}.cr-months i{width:4mm;background:var(--brand);border-radius:.6mm .6mm 0 0}.cr-months b{font-weight:600}.cr-months .is-future{opacity:.45}
.cr-marks{display:grid;grid-template-columns:auto 1fr;gap:1.2mm 4mm;margin:0}.cr-marks dt{color:var(--muted)}.cr-marks dd{margin:0}
.cr-foot{margin-top:auto;padding-top:3mm;border-top:1px solid var(--rule);color:var(--muted);font-size:8.5pt}
@media print{.page.cr-page{width:210mm;min-height:296mm;max-width:none;margin:0;box-shadow:none;border-radius:0}}
@media screen and (max-width:820px){.page.cr-page{min-height:0;padding:20px 16px}.cr-cols{grid-template-columns:1fr}.cr-figures{grid-template-columns:1fr 1fr}}`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(reviewTitle(review))}</title><style>${css}</style></head><body>`
    + `<div class="dz-toolbar"><button id="print" type="button">Imprimer / PDF</button></div><main class="page cr-page"><header><h1>${e(review.farm)}</h1><p>Bilan de la campagne ${e(review.campaign)}</p><p class="muted">${period(review)}</p></header>`
    + `<ul class="cr-figures">${reviewFigures(review).map(([v, l]) => `<li><b>${e(v)}</b>${e(l)}</li>`).join('')}</ul>${map}`
    + `<div class="cr-cols"><section><h2>Cultures</h2><table><thead><tr><th>Culture</th><th class="n">Surface</th><th class="n">Rendement</th></tr></thead><tbody>${rows}</tbody></table></section>`
    + `<section><h2>Travaux par mois</h2><ul class="cr-months">${months}</ul>${marks ? `<h2>Dates repères</h2><dl class="cr-marks">${marks}</dl>` : ''}</section></div>`
    + `<p class="cr-foot">${NOTES.map(e).join(' ')}</p></main><script>document.getElementById('print').onclick=()=>print();</script></body></html>`;
}

/** Le même bilan en vrai fichier PDF, pour l'envoyer depuis un téléphone. */
export function campaignReviewPdf(model, review) {
  const doc = new PdfDoc({title: reviewTitle(review), subject: 'Bilan de campagne'}), page = doc.addPage(), H = doc.height, L = mm(15), W = mm(MAP.width), R = L + W;
  const f = v => String(Math.round(v * 100) / 100), cut = (text, font, size, max) => { let t = String(text); while (t.length > 1 && textWidth(t, font, size) > max) t = `${t.slice(0, -2)}…`; return t; };
  const muted = '#59625b', rule = '#d9d4c7';
  page.text(cut(review.farm, 'times', 28, W), L, mm(24), {font: 'times', size: 28});
  page.text(`Bilan de la campagne ${review.campaign}`, L, mm(31), {size: 11});
  page.text(period(review), L, mm(36.5), {size: 10, color: muted});
  reviewFigures(review).forEach(([value, label], i) => {
    const x = L + i * W / 4;
    page.text(value, x, mm(49), {font: 'times', size: 21});
    page.text(label, x, mm(54), {size: 9.5, color: muted});
  });
  const top = mm(60);
  page.rect(L, top, W, mm(MAP.height), {fill: '#f3efe4', radius: 5});
  for (const s of shapesOf(model)) {
    const path = s.polys.flat().map(ring => `${ring.map(([x, y], i) => `${f(L + mm(x))} ${f(H - top - mm(y))} ${i ? 'l' : 'm'}`).join(' ')} h`).join(' ');
    page.ops.push(`q ${hexColor(s.color).map(f).join(' ')} rg 1 1 1 RG ${f(mm(.4))} w ${path} B* Q`);
  }
  let y = mm(156);
  const mid = L + mm(94), leftEnd = mid - mm(9);
  const heading = (text, x, end, at) => { page.text(text, x, at, {font: 'times', size: 14}); page.line(x, at + 5, end, at + 5, {color: rule}); };
  heading('Cultures', L, leftEnd, y);
  y += mm(6.5);
  for (const r of reviewRows(review)) {
    page.rect(L, y - 8, 9, 9, {fill: r.color, radius: 2});
    page.text(cut(r.label, 'helv', 9.5, mm(42)), L + 15, y, {size: 9.5});
    page.text(ha(r.area), L + mm(62), y, {size: 9.5, align: 'right'});
    page.text(r.yield ? `${dec(r.yield)} t/ha` : '-', leftEnd, y, {size: 9.5, align: 'right'});
    page.line(L, y + 4.5, leftEnd, y + 4.5, {color: rule, width: .4});
    y += mm(6.3);
  }
  heading('Travaux par mois', mid, R, mm(156));
  const base = mm(190), step = (R - mid) / 12, max = Math.max(...review.months.map(m => m.works), 1);
  review.months.forEach((m, i) => {
    const x = mid + (i + .5) * step, h = m.works / max * mm(22);
    if (m.works) { page.rect(x - mm(2), base - h, mm(4), h, {fill: '#2f6b4a'}); page.text(String(m.works), x, base - h - 3, {font: 'helvB', size: 7, align: 'center'}); }
    page.text(m.label, x, base + 9, {size: 6.5, color: muted, align: 'center'});
  });
  if (review.marks.length) {
    heading('Dates repères', mid, R, mm(204));
    review.marks.forEach((m, i) => {
      const at = mm(211) + i * mm(6);
      page.text(m.label, mid, at, {size: 9.5, color: muted});
      page.text(m.span.from === m.span.to ? `le ${day(m.span.from)}` : `du ${day(m.span.from)} au ${day(m.span.to)}`, R, at, {size: 9.5, align: 'right'});
    });
  }
  page.line(L, mm(278), R, mm(278), {color: rule});
  NOTES.forEach((note, i) => page.text(note, L, mm(283) + i * 11, {size: 8, color: muted}));
  return doc.output();
}
