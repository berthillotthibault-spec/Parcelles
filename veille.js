// 10.44 : appli « Marchés » — actualités officielles (flux RSS), logique pure (sans DOM, testable sous Node).
// Les flux n'autorisent pas la lecture directe depuis le navigateur : ils passent par le relais « veille »
// (tools/worker-veille.example.js), qui ne connaît que la liste ci-dessous (même identifiants, mêmes adresses).

export const FEEDS = Object.freeze([
  {id: 'agri', label: 'Ministère de l’Agriculture', url: 'https://agriculture.gouv.fr/rss.xml'},
  {id: 'agri-presse', label: 'Ministère de l’Agriculture · presse', url: 'https://agriculture.gouv.fr/rss_presse.xml'},
  {id: 'agri-publications', label: 'Ministère de l’Agriculture · publications', url: 'https://agriculture.gouv.fr/rss_publications.xml'},
  {id: 'entreprendre', label: 'Service Public Entreprendre', url: 'https://www.service-public.gouv.fr/abonnements/rss/actu-actu-pro.rss'}
]);
// 10.45 : actualités centrées sur l’agriculture. Un article n’est gardé que si son titre ou son résumé parle
// d’agriculture (AGRICULTURE) et que son titre ne relève pas d’un sujet voisin sans lien avec l’exploitation
// (OFF_TOPIC : enseignement, forêt, courses hippiques, vie du ministère…). Vaut pour tous les flux, y compris le
// flux généraliste de Service Public Entreprendre (seuls ses articles qui concernent les agriculteurs restent).
// Pas de \b devant une lettre accentuée : en JavaScript, é n’est pas un caractère de mot.
export const AGRICULTURE = /agricol|agricult|agronom|exploitant|paysan|(?<![a-zà-ÿ])élev|\bPAC\b|politique agricole|récolte|moisson|semis|semence|céréal|\bblés?(?=[^a-zà-ÿ]|$)|maïs|\borges?\b|colza|tournesol|oléagin|protéagin|légumineu|betterav|pommes? de terre|fourrag|prairie|herbag|pâtur|\blait|fromag|bovin|vache|\bveaux?\b|\bporcs?\b|porcin|\bovins?\b|caprin|volaill|avicol|œufs|influenza|catarrhale|\bFCO\b|dermatose|tuberculose bovine|épizoot|vétérinaire|santé animale|bien-être animal|alimentation animale|santé des végétaux|ravageur|phyto|pesticide|herbicide|fongicide|engrais|fertilis|nitrate|irrigation|sécheresse|calamit|viticul|viticole|vigne|vendange|\bvins?\b|\bAOP\b|raisin|arboricul|fruits et légumes|maraîch|horticul|apicul|abeille|\bHVE\b|\bMSA\b|FranceAgriMer|chambres? d.agriculture/i;
export const OFF_TOPIC = /enseignement|formations?\b|diplôme|apprenant|lycée|étudiant|hippique|gaspillage|élections? professionnelle|administration centrale|salon des maires|journalisme|forêt|forestier|pêche maritime|aquacult|recrutement|concours (externe|interne)/i;
export const isAgricultural = (title, summary = '') => AGRICULTURE.test(`${title} ${summary}`) && !OFF_TOPIC.test(title);

// Thèmes affichés sur chaque article (le premier qui correspond), tous agricoles.
export const TOPICS = Object.freeze([
  {id: 'pac', label: 'PAC et aides', re: /\bPAC\b|politique agricole commune|plan stratégique national|\baides?\b|subvention|indemnis|soutien|calamit|appel à projets|\bprêts?\b|crédit d.impôt|exonér/i},
  {id: 'elevage', label: 'Élevage', re: /(?<![a-zà-ÿ])élev|bovin|vache|\bveaux?\b|\bporcs?\b|porcin|\bovins?\b|caprin|volaill|avicol|\blait|influenza|catarrhale|\bFCO\b|dermatose|tuberculose|épizoot|vétérinaire|santé animale|bien-être animal|alimentation animale|abeille|apicul|herbag|pâtur|prairie|fourrag/i},
  {id: 'cultures', label: 'Cultures', re: /phyto|pesticide|herbicide|fongicide|ravageur|santé des végétaux|semence|variét|céréal|\bblés?(?=[^a-zà-ÿ]|$)|maïs|\borges?\b|colza|tournesol|oléagin|protéagin|légumineu|betterav|pommes? de terre|récolte|moisson|vigne|viticul|viticole|\bvins?\b|vendange|raisin|fruits|légumes|maraîch|arboricul|horticul|engrais|fertilis|irrigation/i},
  {id: 'climat', label: 'Climat et environnement', re: /climat|sécheresse|grêle|inondation|\beau\b|nitrate|\bHVE\b|environnement|biodiversit|\bhaies?\b|carbone|écologique|biologique|\bbio\b/i},
  {id: 'reglementation', label: 'Réglementation', re: /réglementa|arrêté|décret|consultation publique|obligation|contrôle/i},
  {id: 'social', label: 'Fiscal et social', re: /\bMSA\b|\bTVA\b|imp[oô]t|fiscal|cotisation|\bSmic\b|salari|employeur|retraite|Urssaf|\bCFE\b/i}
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

/** Articles agricoles d'un flux RSS 2.0 : [{title, link, date (ISO ou ''), summary, topic}] dans l'ordre du flux. */
export function parseRss(xml, feed = {}) {
  const items = [];
  for (const m of String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const title = decode(tag(m[1], 'title')), link = safeLink(tag(m[1], 'link'));
    if (!title || !link) continue;
    const when = new Date(decode(tag(m[1], 'pubDate')) || decode(tag(m[1], 'dc:date')));
    const summary = decode(tag(m[1], 'description')).slice(0, 280);
    const text = `${title} ${summary}`;
    if (!isAgricultural(title, summary)) continue;
    const topic = TOPICS.find(t => t.re.test(text))?.id || '';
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
