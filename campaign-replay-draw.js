// Dessin du film de campagne (10.67.0) sur un canevas : le même code sert à l'écran, à l'image et à la vidéo.
// Rien n'est lu dans la page : tailles, couleurs et polices sont données, l'export est donc identique partout.
import {formatNumber, localDate} from './utils.js';
import {geometryRings, planLayout, planTiles, toMapMm} from './farm-plan.js';
import {cropRows, dayIso, figuresAt, lastEvents, monthStarts, phaseAt, weeklyBars} from './campaign-replay.js';

export const PALETTES = Object.freeze({
  clair: {ground: '#f3efe4', page: '#faf7ef', bare: '#dccfb6', straw: '#ecdfb4', edge: '#ffffff', ink: '#1d2b22', soft: '#5b655e', rule: '#d9d3c4', mark: '#1d2b22', plate: 'rgba(255,255,255,.9)', plateInk: '#1d2b22'},
  sombre: {ground: '#18201b', page: '#101612', bare: '#4b4435', straw: '#8f8352', edge: '#0f1511', ink: '#f2f1ea', soft: '#b4bcb5', rule: '#39433c', mark: '#ffffff', plate: 'rgba(16,22,18,.86)', plateInk: '#ffffff'}
});
const FADE = 6, PULSE = 16;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
export const plural = (n, one, many) => `${formatNumber(n)} ${n > 1 ? many : one}`;
/** « 1er août 2026 » : la forme courte du système écrit « 1 août ». */
export const dateText = iso => localDate(`${iso}T12:00:00`).replace(/^1 /, '1er ');
export const hectares = v => `${formatNumber(Math.round(v * 10) / 10)} ha`;
/** « Semis blé · Grand Champ · 8 ha », ou « 3 travaux · Grand Champ, Les Noues… ». */
export function eventText(events) {
  if (!events.length) return 'Aucun travail enregistré avant cette date';
  if (events.length === 1) return `${events[0].type} · ${events[0].parcel}${events[0].area ? ` · ${hectares(events[0].area)}` : ''}`;
  const types = [...new Set(events.map(e => e.type))], names = [...new Set(events.map(e => e.parcel))];
  return `${types.length === 1 ? types[0] : plural(events.length, 'travail', 'travaux')} · ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` et ${names.length - 2} de plus` : ''}`;
}

/** Proportions largeur / hauteur de la ferme vue du ciel : la carte prend la place utile, pas plus. */
export function farmRatio(model) {
  const points = model.parcels.flatMap(p => geometryRings(p.geometry).flat(2));
  if (!points.length) return 1.5;
  const lon = points.map(p => p[0]), lat = points.map(p => p[1]), south = Math.min(...lat), north = Math.max(...lat);
  return (Math.max(...lon) - Math.min(...lon)) * Math.cos((south + north) / 2 * Math.PI / 180) / Math.max(north - south, 1e-6);
}

/** Contours projetés une fois pour toutes dans un cadre de width × height pixels. */
export function buildScene(model, {width, height, pad = .06, tileUrl = '', density = 1}) {
  const drawn = model.parcels.filter(p => geometryRings(p.geometry).length);
  const layout = planLayout(drawn, {widthMm: width, heightMm: height, pad, minMeters: 200, mmPerPixel: 1 / density, maxTiles: 48});
  const shapes = !layout ? [] : drawn.map(parcel => {
    const path = new Path2D(), xs = [], ys = [];
    for (const rings of geometryRings(parcel.geometry)) for (const ring of rings) {
      ring.forEach(([lon, lat], i) => { const [x, y] = toMapMm(layout, lon, lat); xs.push(x); ys.push(y); if (i) path.lineTo(x, y); else path.moveTo(x, y); });
      path.closePath();
    }
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    return {parcel, path, x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top};
  });
  return {width, height, shapes, tiles: layout && tileUrl ? planTiles(layout, tileUrl) : [], hatch: null};
}

function hatchOf(ctx, scene, palette) {
  if (scene.hatch?.palette === palette) return scene.hatch.fill;
  const tile = document.createElement('canvas'), c = tile.getContext('2d');
  tile.width = tile.height = 8;
  c.strokeStyle = palette.ink; c.globalAlpha = .34; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(-2, 10); c.lineTo(10, -2); c.moveTo(-2, 2); c.lineTo(2, -2); c.moveTo(6, 10); c.lineTo(10, 6); c.stroke();
  scene.hatch = {palette, fill: ctx.createPattern(tile, 'repeat')};
  return scene.hatch.fill;
}
const phaseColor = (phase, palette) => phase.state === 'bare' ? palette.bare : phase.state === 'harvested' ? mix(phase.color, palette.straw, .62) : phase.color;

/**
 * Carte à un jour donné. `moving` : les couleurs glissent et les travaux font une onde ; à l'arrêt, tout est posé et
 * seuls les travaux décrits à côté sont entourés.
 */
export function drawMap(ctx, scene, model, day, {palette, names = true, images = null, moving = false, font = 'sans-serif', size = 13, highlight = true} = {}) {
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, scene.width, scene.height); ctx.clip();
  ctx.fillStyle = palette.ground; ctx.fillRect(0, 0, scene.width, scene.height);
  const photo = images?.size ? scene.tiles.filter(t => images.has(t.url)) : [];
  for (const t of photo) ctx.drawImage(images.get(t.url), t.x, t.y, t.size + .5, t.size + .5);
  if (photo.length) { ctx.fillStyle = 'rgba(16,22,18,.28)'; ctx.fillRect(0, 0, scene.width, scene.height); }
  const solid = photo.length ? .8 : 1, edge = photo.length ? '#ffffff' : palette.edge, now = highlight && !moving ? new Set(lastEvents(model, day).map(e => e.parcelId)) : new Set();
  ctx.lineJoin = 'round';
  for (const s of scene.shapes) {
    const phase = phaseAt(s.parcel, day), index = s.parcel.phases.indexOf(phase), before = s.parcel.phases[index - 1];
    const t = moving && before ? Math.min(1, (day - phase.from) / FADE) : 1, color = phaseColor(phase, palette);
    ctx.globalAlpha = solid;
    ctx.fillStyle = t < 1 ? mix(phaseColor(before, palette), color, t) : color;
    ctx.fill(s.path, 'evenodd');
    if (phase.state === 'harvested' || phase.state === 'cover') { ctx.globalAlpha = solid * t; ctx.fillStyle = hatchOf(ctx, scene, palette); ctx.fill(s.path, 'evenodd'); }
    ctx.globalAlpha = 1; ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, size / 8); ctx.stroke(s.path);
  }
  for (const s of scene.shapes) {
    let ring = now.has(s.parcel.id) ? 1 : 0;
    if (moving) for (const w of s.parcel.works) if (w.day <= day && day - w.day < PULSE) ring = 1 - (day - w.day) / PULSE;
    if (!ring) continue;
    ctx.globalAlpha = ring; ctx.strokeStyle = photo.length ? '#ffffff' : palette.mark; ctx.lineWidth = size / 4; ctx.stroke(s.path);
    if (moving) {
      ctx.save(); ctx.clip(s.path, 'evenodd');
      ctx.globalAlpha = ring * .5; ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(s.x, s.y, (1 - ring) * Math.max(s.w, s.h) * .7, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  if (names) {
    ctx.font = `600 ${size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const s of scene.shapes) {
      const width = ctx.measureText(s.parcel.name).width;
      if (width + size > s.w || s.h < size * 1.7) continue;
      ctx.fillStyle = palette.plate; pill(ctx, s.x - width / 2 - size * .45, s.y - size * .78, width + size * .9, size * 1.56, size * .5);
      ctx.fillStyle = palette.plateInk; ctx.fillText(s.parcel.name, s.x, s.y + size * .04);
    }
  }
  ctx.restore();
}
function pill(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath(); ctx.fill();
}
function fit(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let short = text;
  while (short.length > 1 && ctx.measureText(`${short}…`).width > width) short = short.slice(0, -1);
  return `${short.trimEnd()}…`;
}

/** Cadre de la carte dans l'affiche, en 1080 × 1350 : la scène d'export est construite à cette taille. */
export const POSTER = Object.freeze({width: 1080, height: 1350, map: {x: 48, y: 236, width: 984, height: 700}});

/**
 * Affiche 4:5 : titre, carte, chiffres, cultures. `film` ajoute la date qui défile et l'échelle du temps.
 * Dessinée en 1080 × 1350 ; l'appelant met le contexte à l'échelle.
 */
export function drawPoster(ctx, {model, scene, day, palette, fonts, names, images, moving = false, film = false, credit = ''}) {
  const {width: W, height: H, map} = POSTER, left = map.x, right = W - map.x, iso = dayIso(model.campaign, day);
  ctx.fillStyle = palette.page; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink; ctx.font = `400 76px ${fonts.title}`; ctx.fillText(`Campagne ${model.campaign}`, left, 118);
  ctx.fillStyle = palette.soft; ctx.font = `500 34px ${fonts.text}`; ctx.fillText(fit(ctx, model.farm, 620), left, 176);
  ctx.textAlign = 'right';
  if (film) {
    ctx.fillStyle = palette.ink; ctx.font = `600 40px ${fonts.text}`;
    ctx.fillText(new Intl.DateTimeFormat('fr-FR', {day: 'numeric', month: 'long', timeZone: 'UTC'}).format(new Date(`${iso}T12:00:00Z`)).replace(/^1 /, '1er '), right, 176);
  } else { ctx.font = `500 28px ${fonts.text}`; ctx.fillText(`au ${dateText(iso)}`, right, 176); }
  ctx.textAlign = 'left';
  ctx.save(); ctx.translate(map.x, map.y);
  drawMap(ctx, scene, model, day, {palette, names, images, moving, font: fonts.text, size: 24, highlight: film});
  ctx.restore();
  if (credit) { ctx.font = `500 20px ${fonts.text}`; const w = ctx.measureText(credit).width; ctx.fillStyle = 'rgba(255,255,255,.86)'; ctx.fillRect(right - w - 20, map.y + map.height - 34, w + 20, 34); ctx.fillStyle = '#1d2b22'; ctx.fillText(credit, right - w - 10, map.y + map.height - 11); }
  let y = map.y + map.height + 30;
  if (film) {
    const bars = weeklyBars(model), step = map.width / bars.length, at = map.x + day / model.days * map.width;
    bars.forEach((v, i) => { const h = 6 + v * 40; ctx.fillStyle = map.x + i * step <= at ? palette.ink : palette.rule; ctx.fillRect(map.x + i * step + 2, y + 46 - h, step - 4, h); });
    ctx.fillStyle = palette.soft; ctx.font = `500 22px ${fonts.text}`;
    monthStarts(model.campaign).forEach((m, i) => { if (i % 2 === 0) ctx.fillText(m.label, map.x + m.day / model.days * map.width, y + 78); });
    ctx.fillStyle = palette.ink; ctx.font = `600 30px ${fonts.text}`; const done = lastEvents(model, day);
    ctx.fillText(fit(ctx, done.length ? eventText(done) : 'Début de la campagne', map.width), left, y + 128);
    y += 150;
  }
  const f = figuresAt(model, day), figures = [[formatNumber(f.works), f.works > 1 ? 'travaux' : 'travail'], [hectares(f.sown), 'semés'], [hectares(f.harvested), 'récoltés']];
  figures.forEach(([value, label], i) => {
    const x = left + i * (map.width / 3);
    ctx.fillStyle = palette.ink; ctx.font = `600 54px ${fonts.text}`; ctx.fillText(value, x, y + 56);
    ctx.fillStyle = palette.soft; ctx.font = `500 26px ${fonts.text}`; ctx.fillText(label, x, y + 94);
  });
  if (!film) {
    y += 126;
    const rows = cropRows(model), shown = rows.slice(0, rows.length > 8 ? 7 : 8);
    ctx.strokeStyle = palette.rule; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(left, y - 10); ctx.lineTo(right, y - 10); ctx.stroke();
    ctx.font = `500 25px ${fonts.text}`;
    const cell = (label, i, color) => {
      const x = left + (i % 2) * (map.width / 2), top = y + 12 + Math.floor(i / 2) * 40;
      if (color) { ctx.fillStyle = color; ctx.fillRect(x, top, 24, 24); }
      ctx.fillStyle = palette.ink; ctx.fillText(fit(ctx, label, map.width / 2 - (color ? 50 : 10)), x + (color ? 36 : 0), top + 21);
    };
    shown.forEach((r, i) => cell(`${r.label} · ${hectares(r.area)}`, i, r.color));
    if (rows.length > shown.length) cell(`et ${plural(rows.length - shown.length, 'autre culture', 'autres cultures')}`, shown.length, '');
  }
  ctx.fillStyle = palette.soft; ctx.font = `500 24px ${fonts.text}`;
  // La clé de lecture part avec le fichier : celui qui le reçoit n'a pas l'application sous les yeux.
  ctx.fillText('Hachures : récolté · Beige : sol nu', left, H - 46);
  ctx.textAlign = 'right'; ctx.fillText('Parcelles', right, H - 46); ctx.textAlign = 'left';
}
