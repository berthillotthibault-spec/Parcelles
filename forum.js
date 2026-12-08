// 10.44 : appli « Marchés » — forum entre agriculteurs qui utilisent Parcelles, logique pure (testable sous Node).
// Firestore : forum/{sujet} (+ replies/{réponse}), forumReports/{signalement}, forumModerators/{uid} (créé à la main
// dans la console par l'administrateur). Les contraintes ci-dessous sont celles de firestore.rules : la règle reste
// la vraie frontière, ce module évite seulement d'envoyer une écriture qu'elle refuserait.

export const FORUM_CATEGORIES = Object.freeze([
  {id: 'cultures', label: 'Cultures'}, {id: 'elevage', label: 'Élevage'}, {id: 'materiel', label: 'Matériel'},
  {id: 'marches', label: 'Marchés et prix'}, {id: 'reglementation', label: 'Réglementation et PAC'},
  {id: 'entraide', label: 'Entraide'}, {id: 'divers', label: 'Divers'}
]);
/** Phase 3 : rubrique « Suggestions » (onglet à part de Marchés), soutiens (+1) et statut posé par un modérateur. */
export const SUGGESTION_CATEGORY = 'suggestions';
export const SUGGESTION_STATUSES = Object.freeze([
  {id: 'etude', label: 'À l’étude'}, {id: 'prevu', label: 'Prévu'}, {id: 'fait', label: 'Disponible'}, {id: 'refuse', label: 'Pas retenu'}
]);
const isCategory = id => id === SUGGESTION_CATEGORY || FORUM_CATEGORIES.some(c => c.id === id);
export const FORUM_LIMITS = Object.freeze({name: [2, 40], title: [5, 120], body: [1, 4000], reason: [1, 500]});
export const CHARTER_VERSION = 1;
/** 10.45.3 (anti-spam) : délai minimal entre deux messages d'un même compte, imposé par firestore.rules (forumThrottle). */
export const FORUM_COOLDOWN_S = 30;
/** Secondes à attendre avant le prochain message (0 : publication possible). */
export function cooldownLeft(lastPostAtMs, nowMs = Date.now()) {
  const last = Number(lastPostAtMs) || 0;
  return last ? Math.max(0, Math.ceil((last + FORUM_COOLDOWN_S * 1000 - nowMs) / 1000)) : 0;
}
export const CHARTER = Object.freeze([
  'Respect : pas d’insulte, de propos discriminatoires ni d’attaque personnelle.',
  'Pas de données personnelles d’autrui (nom, adresse, téléphone, photo sans accord).',
  'Pas de publicité ni de démarchage ; signalez les contenus contraires à la loi.',
  'Les conseils échangés n’engagent que leurs auteurs : vérifiez auprès d’une source officielle ou d’un conseiller.',
  'Un modérateur peut masquer ou supprimer un message contraire à cette charte.'
]);

const clean = value => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
const within = (text, [min, max]) => text.length >= min && text.length <= max;
// Signale une coordonnée personnelle tapée par erreur (charte, point 2) : l'auteur peut corriger avant d'envoyer.
const PHONE = /(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}\b/;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;

/** Pseudo public : 2 à 40 caractères, sans adresse e-mail. */
export function validateName(value) {
  const name = clean(value).replace(/\s+/g, ' ');
  if (!within(name, FORUM_LIMITS.name)) return {ok: false, error: 'Choisissez un pseudo de 2 à 40 caractères.'};
  if (EMAIL.test(name)) return {ok: false, error: 'Le pseudo ne doit pas contenir d’adresse e-mail.'};
  return {ok: true, value: name};
}
/** Contrôle d'un message avant envoi ; warnings : coordonnées détectées (l'envoi reste possible après confirmation). */
export function validatePost({title, body, category} = {}, {reply = false} = {}) {
  const errors = [], warnings = [];
  const t = clean(title).replace(/\s+/g, ' '), b = clean(body);
  if (!reply && !within(t, FORUM_LIMITS.title)) errors.push('Le titre doit faire de 5 à 120 caractères.');
  if (!within(b, FORUM_LIMITS.body)) errors.push('Le message doit faire de 1 à 4 000 caractères.');
  if (!reply && !isCategory(category)) errors.push('Choisissez une rubrique.');
  if (PHONE.test(`${t} ${b}`) || EMAIL.test(`${t} ${b}`)) warnings.push('Votre message semble contenir un numéro de téléphone ou une adresse e-mail : ils seront visibles par tous.');
  return {ok: !errors.length, errors, warnings, title: t, body: b};
}

/** Document d'un nouveau sujet ; now = horodatage serveur (firebase.firestore.FieldValue.serverTimestamp()). */
export function topicDoc({title, body, category}, {uid, name, now}) {
  return {title, body, category, authorUid: uid, authorName: name, createdAt: now, lastReplyAt: now, replyCount: 0, hidden: false, charter: CHARTER_VERSION};
}
export function replyDoc({body}, {uid, name, now}) {
  return {body, authorUid: uid, authorName: name, createdAt: now, hidden: false};
}
/** Chemin signalé : sujet ou réponse, identifiants Firestore seulement. */
export function reportDoc({path, reason}, {uid, now}) {
  const p = String(path || '');
  if (!/^forum\/[A-Za-z0-9]{1,40}(\/replies\/[A-Za-z0-9]{1,40})?$/.test(p)) throw new Error('Message à signaler introuvable.');
  const r = clean(reason);
  if (!within(r, FORUM_LIMITS.reason)) throw new Error('Indiquez la raison du signalement (500 caractères au plus).');
  return {path: p, reason: r, reporterUid: uid, createdAt: now};
}
export const categoryLabel = id => id === SUGGESTION_CATEGORY ? 'Suggestions' : FORUM_CATEGORIES.find(c => c.id === id)?.label || 'Divers';
export const statusLabel = id => SUGGESTION_STATUSES.find(s => s.id === id)?.label || '';
/** Nombre de soutiens d'une suggestion (champ absent : aucun). */
export const voteCount = topic => Math.max(0, Number(topic?.votes) || 0);
/** Suggestions les plus soutenues d'abord, puis les plus récemment actives ; « Disponible » et « Pas retenu » en fin de liste. */
export function sortSuggestions(topics = []) {
  const closed = t => (t.status === 'fait' || t.status === 'refuse' ? 1 : 0);
  const time = t => t.lastReplyAt?.toMillis?.() ?? (t.lastReplyAt ? new Date(t.lastReplyAt).getTime() : 0);
  return [...topics].sort((a, b) => closed(a) - closed(b) || voteCount(b) - voteCount(a) || time(b) - time(a));
}

/** Date relative courte : « à l’instant », « il y a 5 min », « il y a 3 h », sinon la date. */
export function relativeTime(date, now = new Date()) {
  const d = date instanceof Date ? date : date?.toDate?.() || (date ? new Date(date) : null);
  if (!d || Number.isNaN(d.getTime())) return '';
  const s = Math.round((now - d) / 1000);
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return d.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric'});
}
