// Accroche de la refonte, appli Gestion (passe 2). Contrat : voir app-refonte.js.
// Accueil : « Maintenant · point bas », alertes, trois outils principaux, autres outils repliés (maquette Gestion · 1).
// Données : ctx.gestion() (fourni par app.js, voir HOOKS.md). Sans ce fournisseur, rendu actuel (apps-ui.js).
import {icon} from './ui.js';
import {gestionHomeModel,treasuryHeroModel,treasuryTileModel,eurText} from './gestion-refonte-model.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const ICONS = Object.freeze({pilotage: 'chart', marges: 'plan', stocks: 'package', treasury: 'wallet', more: 'more', apps: 'layers', alert: 'alert', check: 'check'});

function alertHtml(x) {
  const tone = x.tone === 'danger' || x.level === 'danger' ? 'danger' : 'warning';
  const attrs = x.entity ? `data-action="notification-open" data-entity="${esc(x.entity)}" data-id="${esc(x.entityId || '')}"` : `data-action="${esc(x.action)}"`;
  return `<button type="button" class="gr-alert is-${tone}" ${attrs}><span class="gr-alert-mark" aria-hidden="true">${icon(tone === 'danger' ? 'alert' : 'bell', {size: 18})}</span><span class="gr-alert-text"><strong>${esc(x.title)}</strong><small>${esc(x.sub || x.message || '')}</small></span><span class="gr-chev" aria-hidden="true">›</span></button>`;
}

function toolHtml(t) {
  return `<button type="button" class="gr-tool" data-action="${esc(t.action)}"><span class="gr-tool-ico" aria-hidden="true">${icon(ICONS[t.id] || t.icon || 'more', {size: 20})}</span><span class="gr-tool-text"><strong>${esc(t.label)}</strong>${t.sub ? `<small>${esc(t.sub)}</small>` : ''}</span><span class="gr-chev" aria-hidden="true">›</span></button>`;
}

/**
 * Accueil Gestion. ctx.gestion() → {lowPoint, forecast, stockWithoutPrice, alerts:[{title,sub,level,entity,entityId}],
 * tools:[[titre, desc, action, icone]], otherAppsCount}. Renvoie null si le fournisseur est absent.
 */
export function homeHtml(ctx) {
  const g = typeof ctx?.gestion === 'function' ? ctx.gestion() : null;
  if (!g) return null;
  const tools = Array.isArray(g.tools) ? g.tools : [];
  const m = gestionHomeModel({lowPoint: g.lowPoint || null, stockWithoutPrice: g.stockWithoutPrice || 0, tools: tools.map(t => t[2]), otherAppsCount: g.otherAppsCount || 0});
  const hero = treasuryHeroModel({low: g.lowPoint || null});
  const tiles = g.forecast ? treasuryTileModel(g.forecast) : [];
  const alerts = [...m.alerts, ...(g.alerts || []).slice(0, 5)];
  const primary = m.primary.map(p => ({...p, id: p.id, icon: ICONS[p.id]}));
  const others = tools.filter(t => !m.primary.some(p => p.action === t[2]));
  const heroText = g.lowPoint
    ? `Fin ${esc(g.lowPoint.label)} : ${g.lowPoint.negative ? 'trésorerie négative' : 'trésorerie positive'}`
    : 'Prévisionnel non disponible pour l’instant';
  return `<section class="gr-home" aria-labelledby="gr-home-now">
  <div class="gr-hero${hero.negative ? ' is-negative' : ''}">
    <p class="gr-kicker" id="gr-home-now">Maintenant · ${esc(hero.kicker)}</p>
    <strong class="gr-big">${esc(eurText(hero.amount))}</strong>
    <p class="gr-sub">${heroText}</p>
    <button type="button" class="button primary gr-cta-btn" data-action="open-treasury">Voir la trésorerie</button>
  </div>
  <section class="gr-block" aria-labelledby="gr-home-alerts"><h2 id="gr-home-alerts" class="gr-h">À surveiller${alerts.length ? ` · ${alerts.length}` : ''}</h2>
    ${alerts.length ? `<div class="gr-list">${alerts.map(alertHtml).join('')}</div>` : `<p class="gr-calm">${icon('check', {size: 18})}<span>Rien à surveiller.</span></p>`}
  </section>
  <section class="gr-block" aria-labelledby="gr-home-treso"><button type="button" class="gr-section-link" data-action="open-treasury"><span id="gr-home-treso">Trésorerie · 12 mois</span><span class="gr-chev" aria-hidden="true">›</span></button>
    ${tiles.length ? `<div class="gr-tiles">${tiles.map(t => `<div class="gr-tile"><strong>${esc(eurText(t.amount))}</strong><small>${esc(t.label)}</small></div>`).join('')}</div>` : ''}
  </section>
  <section class="gr-block" aria-labelledby="gr-home-tools"><h2 id="gr-home-tools" class="gr-h">Outils</h2>
    <div class="gr-list">${primary.map(toolHtml).join('')}</div>
    ${others.length ? `<details class="gr-more"><summary><span class="gr-tool-ico" aria-hidden="true">${icon('more', {size: 20})}</span><span><strong>${others.length} autres outils</strong><small>${esc(others.map(t => t[0]).join(', '))}</small></span><span class="gr-chev" aria-hidden="true">›</span></summary><div class="gr-list">${others.map(t => toolHtml({id: t[2], action: t[2], label: t[0], sub: t[1], icon: t[3]})).join('')}</div></details>` : ''}
    <button type="button" class="gr-tool gr-other-apps" data-action="open-apps"><span class="gr-tool-ico" aria-hidden="true">${icon('layers', {size: 20})}</span><span class="gr-tool-text"><strong>Autres applis · ${m.otherApps.count}</strong><small>Troupeau, Facturation, Matériel, Réglementaire…</small></span><span class="gr-chev" aria-hidden="true">›</span></button>
  </section>
</section>`;
}

// Actions propres à Gestion : {nomAction: (el, ctx) => …}. Les ouvertures passent par les actions existantes.
export const actions = {};
