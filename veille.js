// 10.44 : appli « Marchés » — actualités officielles (flux RSS), logique pure (sans DOM, testable sous Node).
// Les flux n'autorisent pas la lecture directe depuis le navigateur : ils passent par le relais « veille »
// (tools/worker-veille.example.js), qui ne connaît que la liste ci-dessous (même identifiants, mêmes adresses).

export const FEEDS = Object.freeze([
  {id: 'agri', label: 'Ministère de l’Agriculture', url: 'https://agriculture.gouv.fr/rss.xml'},
  {id: 'agri-presse', label: 'Ministère de l’Agriculture · presse', url: 'https://agriculture.gouv.fr/rss_presse.xml'},
  {id: 'agri-publications', label: 'Ministère de l’Agriculture · publications', url: 'https://agriculture.gouv.fr/rss_publications.xml'},
  {id: 'entreprendre', label: 'Service Public Entreprendre', url: 'https://www.service-public.gouv.fr/abonnements/rss/actu-actu-pro.rss', filtered: true}
]);
// Thèmes affichés sur chaque article (le premier qui correspond). Le flux Service Public, généraliste, ne garde que
// les articles qui touchent l'un de ces thèmes.
export const TOPICS = Object.freeze([
  {id: 'agricole', label: 'Agricole', re: /agricol|agricult|exploitant|éleva|elevage|\bPAC\b|rural|viticul|foresti|forêt|semence|phyto|bétail|cheptel|lait|céréal/i},
  {id: 'fiscal', label: 'Fiscal', re: /\bTVA\b|imp[oô]t|fiscal|\bCFE\b|\bIFER\b|taxe|factur|déclaration de résultat|CVAE/i},
  {id: 'social', label: 'Social', re: /\bMSA\b|Urssaf|cotisation|Smic|salari|employeur|sécurité sociale|retraite/i},
  {id: 'aides', label: 'Aides', re: /\baide|subvention|prime|indemni|soutien|exonér/i},
  {id: 'energie', label: 'Énergie', re: /carburant|gazole|énergie|electricit|électricit|décarbon/i}
]);

const decode = s => String(s ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  // Entités d'abord (un résumé peut contenir du HTML encodé : &lt;p&gt;), puis retrait des balises ; l'affichage échappe.
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ').trim();
const tag = (xml, name) => new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i').exec(xml)?.[1] ?? '';

/** Lien sûr : https uniquement, sinon chaîne vide (jamais de javascript:, data:…). */
export function safeLink(value) {
  try { const url = new URL(decode(value)); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; }
}

/** Articles d'un flux RSS 2.0 : [{title, link, date (ISO ou ''), summary, topic}] dans l'ordre du flux. */
export function parseRss(xml, feed = {}) {
  const items = [];
  for (const m of String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const title = decode(tag(m[1], 'title')), link = safeLink(tag(m[1], 'link'));
    if (!title || !link) continue;
    const when = new Date(decode(tag(m[1], 'pubDate')) || decode(tag(m[1], 'dc:date')));
    const summary = decode(tag(m[1], 'description')).slice(0, 280);
    const text = `${title} ${summary}`;
    const topic = TOPICS.find(t => t.re.test(text))?.id || '';
    if (feed.filtered && !topic) continue;
    items.push({title, link, date: Number.isNaN(when.getTime()) ? '' : when.toISOString(), summary, topic, source: feed.label || '', feed: feed.id || ''});
  }
  return items;
}

/** Fusion de plusieurs flux : sans doublon (même lien), les plus récents d'abord ; les articles sans date gardent l'ordre de leur flux. */
export function mergeNews(lists, {limit = 80} = {}) {
  const seen = new Set(), out = [];
  for (const list of lists) for (const item of list || []) { if (seen.has(item.link)) continue; seen.add(item.link); out.push(item); }
  return out.map((item, index) => ({item, index}))
    .sort((a, b) => (a.item.date && b.item.date ? b.item.date.localeCompare(a.item.date) : a.item.date ? -1 : b.item.date ? 1 : a.index - b.index))
    .slice(0, limit).map(x => x.item);
}

export function relayUrl(endpoint, path, params = {}) {
  const base = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('Relais « veille » non configuré.');
  const query = new URLSearchParams(params).toString();
  return `${base}/${path}${query ? `?${query}` : ''}`;
}
