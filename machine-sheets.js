// 10.62 — Fiches et consignes par engin (réglages, sécurité, entretien, protocole) : fonctions pures, sans DOM.
// Une fiche = un enregistrement farmKind « machineSheet » ; la fiche générale de l’exploitation a equipmentId ''.
// La page publique (QR sans compte) ne contient que les fiches cochées « published » : voir publicSheetDoc.

export const SHEET_KIND = 'machineSheet';
export const SHEET_PAGE_KIND = 'sheetPage';
export const SHEET_PAGE_ID = 'sheetPage_general';
export const SHEET_TOPICS = [
  {key: 'reglages', label: 'Réglages'},
  {key: 'securite', label: 'Sécurité'},
  {key: 'entretien', label: 'Entretien'},
  {key: 'protocole', label: 'Protocole'}
];
export const SHEET_LIMITS = {title: 120, body: 5000, machineName: 120, farmName: 120, sheets: 30};
const TOPIC_ORDER = new Map(SHEET_TOPICS.map((t, i) => [t.key, i]));
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const PAGE_TOKEN = /^[A-Za-z0-9]{24}$/;

export const topicLabel = key => SHEET_TOPICS.find(t => t.key === key)?.label || '';
export const validPageToken = token => PAGE_TOKEN.test(String(token ?? ''));
const clip = (value, max) => String(value ?? '').slice(0, max);

// Texte saisi : pas de caractères de contrôle ; sur une ligne, les espaces sont réduits.
export function cleanText(value, multiline = false) {
  const text = String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (multiline) return text.split('\n').map(line => line.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return text.replace(/\s+/g, ' ').trim();
}

// Fiches d’un engin (equipmentId '' = fiches générales), dans l’ordre des sujets puis des titres.
export function sheetsFor(state, equipmentId = '') {
  const wanted = String(equipmentId ?? '');
  return (state?.integrationImports || [])
    .filter(r => !r.deletedAt && r.farmKind === SHEET_KIND && String(r.equipmentId ?? '') === wanted)
    .sort((a, b) => (TOPIC_ORDER.get(a.topic) ?? 9) - (TOPIC_ORDER.get(b.topic) ?? 9) || String(a.title).localeCompare(String(b.title), 'fr'));
}

// Contrôle d’une fiche saisie : {value} prêt à enregistrer, ou {error} en français.
export function validateSheet({equipmentId = '', topic, title, body} = {}) {
  if (!TOPIC_ORDER.has(topic)) return {error: 'Choisissez le sujet de la fiche.'};
  const cleanTitle = cleanText(title);
  if (!cleanTitle) return {error: 'Donnez un titre à la fiche.'};
  if (cleanTitle.length > SHEET_LIMITS.title) return {error: `Titre trop long : ${SHEET_LIMITS.title} caractères au plus.`};
  const cleanBody = cleanText(body, true);
  if (!cleanBody) return {error: 'Écrivez au moins une consigne.'};
  if (cleanBody.length > SHEET_LIMITS.body) return {error: `Texte trop long : ${SHEET_LIMITS.body} caractères au plus.`};
  return {value: {equipmentId: String(equipmentId ?? ''), topic, title: cleanTitle, body: cleanBody, name: cleanTitle}};
}

// Version : 1 à la création, +1 à chaque changement de sujet, de titre ou de texte (la lecture de l’ancienne version compte alors « ancienne »).
export function nextSheetVersion(existing, value) {
  if (!existing) return 1;
  const previous = Number(existing.version) || 1;
  const changed = existing.topic !== value.topic || existing.title !== value.title || existing.body !== value.body;
  return previous + (changed ? 1 : 0);
}

// Texte en blocs simples : lignes commençant par « - », « • », « * » ou « 1. » = liste ; le reste = paragraphe.
export function bodyBlocks(text) {
  const bullet = /^(?:[-*•]|\d{1,2}[.)])\s+(.*)$/;
  return cleanText(text, true).split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const m = line.match(bullet);
    return m ? {type: 'li', text: m[1]} : {type: 'p', text: line};
  });
}

// Ce qui ne doit pas se trouver sur une page accessible sans compte (détection simple, avertissement seulement).
const PHONE = /(?:\+33|0033|\b0)[\s.-]?[1-9](?:[\s.-]?\d{2}){4}\b/;
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PLACE_WORDS = 'porte|portail|barri[èe]re|alarme|coffre|armoire|b[âa]timent|acc[èe]s|entr[ée]e|ouverture';
const CODE = [
  /\b(?:digicode|cadenas)\b/i,
  new RegExp(`\\bcode\\s+(?:d['’]\\s*|de\\s+(?:la\\s+|le\\s+|l['’]\\s*)?|du\\s+)?(?:${PLACE_WORDS})\\b`, 'i'),
  /\bcode\s*[:=]?\s*\d{3,}/i,
  /\bmot\s+de\s+passe\b/i
];
export function sensitiveHits(text) {
  const t = String(text ?? ''), hits = [];
  if (PHONE.test(t)) hits.push('un numéro de téléphone');
  if (MAIL.test(t)) hits.push('une adresse e-mail');
  if (CODE.some(rx => rx.test(t))) hits.push('un code d’accès ou un mot de passe');
  return hits;
}

const BASE62_RANDOM = () => {
  let out = '';
  while (out.length < 24) {
    const byte = globalThis.crypto.getRandomValues(new Uint8Array(1))[0];
    if (byte < 248) out += BASE62[byte % 62]; // 248 = 62 × 4 : pas de biais
  }
  return out;
};
export const newPageToken = () => BASE62_RANDOM();

// Jeton de page active d’un engin (materiels.pageLink) ou de la fiche générale (record sheetPage) ; '' sinon.
export function activePageToken(holder) {
  const link = holder?.pageLink ?? holder;
  return link && link.active === true && validPageToken(link.token) ? link.token : '';
}

// Document publicSheets/{token} : seulement les fiches publiées, texte borné (les règles ne bornent pas les textes imbriqués).
export function publicSheetDoc({workspaceId = '', equipmentId = '', machineName = '', farmName = '', sheets = []} = {}) {
  const list = (Array.isArray(sheets) ? sheets : [])
    .filter(s => s && s.published === true && !s.deletedAt && TOPIC_ORDER.has(s.topic))
    .sort((a, b) => (TOPIC_ORDER.get(a.topic) - TOPIC_ORDER.get(b.topic)) || String(a.title).localeCompare(String(b.title), 'fr'))
    .slice(0, SHEET_LIMITS.sheets)
    .map(s => ({
      id: clip(s.id, 80), topic: s.topic, title: clip(cleanText(s.title), SHEET_LIMITS.title),
      body: clip(cleanText(s.body, true), SHEET_LIMITS.body), version: Number(s.version) || 1, updatedAt: Number(s.updatedAt) || 0
    }));
  return {
    v: 1, workspaceId: clip(workspaceId, 80), equipmentId: clip(equipmentId, 80),
    machineName: clip(cleanText(machineName), SHEET_LIMITS.machineName), farmName: clip(cleanText(farmName), SHEET_LIMITS.farmName), sheets: list
  };
}

// Pages actives pour le carnet de terrain : [{token, title}] (fiche générale en premier).
export function boardSheets(state = {}) {
  const general = (state.integrationImports || []).find(r => r.id === SHEET_PAGE_ID && r.farmKind === SHEET_PAGE_KIND && !r.deletedAt);
  const rows = [];
  const generalToken = activePageToken(general);
  if (generalToken) rows.push({token: generalToken, title: 'Consignes générales'});
  for (const m of state.materiels || []) {
    const token = m.deletedAt ? '' : activePageToken(m);
    if (token) rows.push({token, title: `Fiche ${clip(cleanText(m.nom) || 'engin', 100)}`});
  }
  return rows;
}

// Modèles « à adapter » : aucune valeur technique (pression, couple, intervalle) n’est inventée.
const ADAPT = 'À adapter : ce modèle reste générique. Remplacez-le par les consignes du constructeur et de votre exploitation.';
export const SHEET_TEMPLATES = [
  {id: 'tonne-lisier', topic: 'securite', title: 'Tonne à lisier', body: [
    'Lire le manuel du constructeur avant la première utilisation.',
    'Contrôler avant chaque départ : attelage, freins, éclairage, état des flexibles et des raccords.',
    'Ne jamais rester entre le tracteur et la tonne pendant l’attelage ou la manœuvre.',
    'Ne pas s’approcher de la fosse pendant le remplissage ou le brassage : le lisier dégage des gaz dangereux.',
    'Ne pas laisser utiliser la machine par une personne non formée.']},
  {id: 'presse', topic: 'securite', title: 'Presse à balles', body: [
    'Lire le manuel du constructeur avant la première utilisation.',
    'Ne jamais intervenir sur une presse en marche : couper le moteur et retirer la clé avant de dégager un bourrage ou de graisser.',
    'Garder les protections en place ; personne dans la zone de ramassage pendant le travail.',
    'Contrôler les filets ou la ficelle avant la campagne.',
    'Ne pas monter sur la machine pendant son fonctionnement.']},
  {id: 'tracteur', topic: 'entretien', title: 'Tracteur', body: [
    'Vérifier chaque jour : niveau d’huile moteur, liquide de refroidissement, pneus, éclairage.',
    'Suivre les intervalles d’entretien du carnet du constructeur (vidange, filtres).',
    'Noter chaque intervention dans l’historique de la machine.',
    'Signaler tout voyant allumé ou bruit anormal avant de repartir.']},
  {id: 'robot-traite', topic: 'reglages', title: 'Robot de traite', body: [
    'Ne pas modifier les réglages du robot sans l’accord du responsable.',
    'Nettoyer chaque jour les éléments prévus par le manuel : capteurs, gobelets, filtres.',
    'Garder le robot et ses abords dégagés pour les vaches.',
    'En cas d’alarme ou de panne, prévenir le responsable et noter l’heure dans l’historique.']},
  {id: 'pulverisateur', topic: 'securite', title: 'Pulvérisateur', body: [
    'Lire l’étiquette et la fiche de données de sécurité du produit avant tout mélange.',
    'Porter les équipements de protection prescrits par l’étiquette du produit.',
    'Ne jamais remplir ni rincer près d’un point d’eau ; respecter les zones de non-traitement.',
    'Rincer la cuve et le matériel après usage, sur l’aire prévue à cet effet.',
    'Stocker les produits à l’abri, dans leur emballage d’origine.']},
  {id: 'protocole-traite', topic: 'protocole', title: 'Protocole de traite', body: [
    'Suivre le protocole validé avec votre vétérinaire ou votre conseiller.',
    'Préparer le matériel et vérifier son bon fonctionnement avant la traite.',
    'Respecter l’ordre de traite prévu ; isoler les vaches à part si le protocole le demande.',
    'Noter dans le cahier de traite toute anomalie du lait ou toute vache à surveiller.',
    'Nettoyer et désinfecter le matériel selon la procédure en vigueur.']},
  {id: 'depart-feu', topic: 'securite', title: 'Départ de feu', body: [
    'Couper le moteur et l’alimentation de la machine si c’est possible sans risque.',
    'Ne pas s’exposer : si le feu grossit, quitter la zone et appeler les secours (18 ou 112).',
    'Utiliser l’extincteur seulement si la personne est formée et si la sortie reste libre.',
    'Prévenir le responsable de l’exploitation et noter la date et les circonstances.',
    'Faire vérifier la machine avant toute reprise du travail.']}
].map(t => ({...t, body: [ADAPT, ...t.body.map(line => `- ${line}`)].join('\n')}));

export const templateById = id => SHEET_TEMPLATES.find(t => t.id === id) || null;
export const isTemplateBody = body => String(body ?? '').startsWith('À adapter');
