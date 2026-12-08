// Phase 3 : infographies de l'aide et de la Découverte (SVG en ligne, sans fichier ni réseau).
// Couleurs par jetons (tokens.css) : elles suivent les thèmes clair, sombre et Cabine de nuit. Chaque dessin porte
// role="img" et un texte de remplacement ; les libellés restent du vrai texte (lisible, traduisible, net à tout zoom).
// La couleur d'appli (--accent) sert aux éléments actifs, comme dans l'interface (couleur d'appli = boutons).

const A = 'var(--accent,var(--brand))';
const INK = 'var(--text-primary)';
const SUB = 'var(--text-secondary)';
const CARD = 'var(--surface)';
const LINE = 'var(--border-strong,var(--border-subtle))';
const SOFT = 'var(--brand-soft)';

const svg = (label, body, viewBox = '0 0 320 180') =>
  `<svg class="hc-art" viewBox="${viewBox}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg" font-family="inherit">${body}</svg>`;
const text = (x, y, value, {size = 11, weight = 600, fill = INK, anchor = 'middle'} = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${value}</text>`;
const phone = (x, y, w = 92, h = 164) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${CARD}" stroke="${LINE}" stroke-width="2"/><rect x="${x + w / 2 - 14}" y="${y + 6}" width="28" height="5" rx="2.5" fill="${LINE}"/>`;
// Flèche en pointillés terminée par une pointe dessinée (pas de <marker> : un id répété par dessin serait en double
// quand plusieurs infographies sont dans la page, comme les six écrans de la Découverte).
const arrow = (x1, y1, x2, y2) => {
  const a = Math.atan2(y2 - y1, x2 - x1), l = 7, w = 0.5;
  const p = (ang) => `${(x2 - l * Math.cos(ang)).toFixed(1)} ${(y2 - l * Math.sin(ang)).toFixed(1)}`;
  return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${SUB}" stroke-width="2" stroke-dasharray="4 4" fill="none"/><path d="M${x2} ${y2} L${p(a - w)} L${p(a + w)} z" fill="${SUB}"/>`;
};

export const ART = Object.freeze({
  // La barre du bas : quatre onglets et le bouton « Ajouter » au centre.
  tabs: () => svg('La barre du bas : Accueil, Carte, Ajouter, Parcelles et Planning',
    `${phone(114, 8)}
    <rect x="124" y="26" width="72" height="10" rx="5" fill="${SOFT}"/><rect x="124" y="42" width="52" height="8" rx="4" fill="${SOFT}"/>
    <rect x="124" y="60" width="72" height="34" rx="8" fill="${SOFT}"/><rect x="124" y="100" width="72" height="34" rx="8" fill="${SOFT}"/>
    <line x1="114" y1="146" x2="206" y2="146" stroke="${LINE}"/>
    ${[132, 146, 174, 188].map(cx => `<circle cx="${cx}" cy="157" r="4" fill="${SUB}"/>`).join('')}
    <circle cx="160" cy="157" r="9" fill="${A}"/><path d="M160 152v10M155 157h10" stroke="var(--on-accent,#fff)" stroke-width="2.2" stroke-linecap="round"/>
    ${text(104, 40, 'Accueil', {anchor: 'end'})}${text(104, 54, 'la journée, la météo', {size: 9.5, weight: 500, fill: SUB, anchor: 'end'})}
    ${text(104, 92, 'Carte', {anchor: 'end'})}${text(104, 106, 'parcelles et repères', {size: 9.5, weight: 500, fill: SUB, anchor: 'end'})}
    ${text(232, 40, 'Ajouter', {anchor: 'start'})}${text(232, 54, 'un travail, un point', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}
    ${text(232, 92, 'Parcelles', {anchor: 'start'})}${text(232, 106, 'fiches et historique', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}
    ${text(232, 144, 'Planning', {anchor: 'start'})}${text(232, 158, 'à faire et faits', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}`),

  // Saisir un travail : trois gestes.
  saisie: () => svg('Saisir un travail en trois gestes : le type, la parcelle, enregistrer',
    `${[['1', 'Type', 'semis, traitement…'], ['2', 'Parcelle', 'proposée seule'], ['3', 'Enregistrer', 'date du jour']].map(([n, title, sub], i) => {
      const x = 18 + i * 102;
      return `<rect x="${x}" y="34" width="86" height="96" rx="14" fill="${CARD}" stroke="${i === 2 ? A : LINE}" stroke-width="2"/>
        <circle cx="${x + 43}" cy="62" r="15" fill="${i === 2 ? A : SOFT}"/>${text(x + 43, 67, n, {size: 14, weight: 700, fill: i === 2 ? 'var(--on-accent,#fff)' : INK})}
        ${text(x + 43, 98, title, {size: 11.5})}${text(x + 43, 114, sub, {size: 9, weight: 500, fill: SUB})}`;
    }).join('')}${arrow(106, 82, 118, 82)}${arrow(208, 82, 220, 82)}
    ${text(160, 160, 'Un oubli ? « Annuler » dans le message du bas.', {size: 10, weight: 500, fill: SUB})}`),

  // Hors connexion : le téléphone garde tout, l'envoi part au retour du réseau.
  offline: () => svg('Sans réseau, tout est gardé dans le téléphone puis envoyé au retour du réseau',
    `${phone(28, 8)}
    <rect x="40" y="40" width="68" height="12" rx="6" fill="${SOFT}"/><rect x="40" y="58" width="68" height="12" rx="6" fill="${SOFT}"/><rect x="40" y="76" width="50" height="12" rx="6" fill="${SOFT}"/>
    <path d="M58 120h32v22H58z" fill="${A}" opacity=".9"/><path d="M64 120v-6a10 10 0 0 1 20 0v6" stroke="${A}" stroke-width="3" fill="none"/>
    <g transform="translate(150 40)"><path d="M0 22a34 34 0 0 1 48 0M8 31a22 22 0 0 1 32 0M16 40a10 10 0 0 1 16 0" stroke="${SUB}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M-4 0 52 52" stroke="var(--danger)" stroke-width="3" stroke-linecap="round"/></g>
    ${text(174, 112, 'Pas de réseau', {size: 11})}${text(174, 126, 'vous saisissez quand même', {size: 9.5, weight: 500, fill: SUB})}
    ${arrow(214, 70, 240, 70)}
    <path d="M252 84a20 20 0 0 1 4-39 26 26 0 0 1 50 6 16 16 0 0 1-2 33z" fill="${SOFT}" stroke="${A}" stroke-width="2"/>
    ${text(278, 112, 'Réseau revenu', {size: 11})}${text(278, 126, 'tout part seul', {size: 9.5, weight: 500, fill: SUB})}`),

  // Synchronisation en équipe : un compte, plusieurs appareils.
  sync: () => svg('Avec un compte, toute l’équipe voit la même exploitation sur chaque appareil',
    `<path d="M136 74a22 22 0 0 1 5-43 30 30 0 0 1 56 7 18 18 0 0 1-3 36z" fill="${SOFT}" stroke="${A}" stroke-width="2"/>
    ${text(166, 60, 'Compte', {size: 11})}
    ${[[40, 'Vous'], [160, 'Associé'], [280, 'Salarié']].map(([cx, who]) => `<rect x="${cx - 22}" y="112" width="44" height="52" rx="9" fill="${CARD}" stroke="${LINE}" stroke-width="2"/><rect x="${cx - 14}" y="122" width="28" height="6" rx="3" fill="${SOFT}"/><rect x="${cx - 14}" y="132" width="20" height="6" rx="3" fill="${SOFT}"/>${text(cx, 176, who, {size: 10, weight: 500, fill: SUB})}`).join('')}
    ${arrow(64, 110, 136, 76)}${arrow(160, 108, 162, 82)}${arrow(256, 110, 190, 78)}
    ${text(40, 24, 'Rôles :', {size: 10, anchor: 'start', fill: SUB})}${text(40, 38, 'propriétaire, éditeur, lecteur', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}`),

  // Planning : en retard, aujourd'hui, fait.
  planning: () => svg('Le Planning : travaux en retard, du jour et faits ; glisser pour terminer ou reporter',
    `${[['Retard', 'Désherbage · La Côte', 'var(--danger)', false], ['Aujourd’hui', 'Semis blé · Les Noues', A, false], ['Fait', 'Fauche · Grand Pré', 'var(--success)', true]].map(([when, what, color, done], i) => {
      const y = 20 + i * 48;
      return `<rect x="24" y="${y}" width="200" height="38" rx="10" fill="${CARD}" stroke="${LINE}" stroke-width="1.6"/><circle cx="44" cy="${y + 19}" r="8" fill="${done ? color : 'none'}" stroke="${color}" stroke-width="2.2"/>${done ? `<path d="M40 ${y + 19}l3 3 5-6" stroke="var(--surface)" stroke-width="2" fill="none" stroke-linecap="round"/>` : ''}${text(62, y + 16, when, {size: 9.5, fill: color, anchor: 'start'})}${text(62, y + 30, what, {size: 10.5, weight: 500, anchor: 'start'})}`;
    }).join('')}
    ${arrow(236, 87, 262, 87)}
    ${text(272, 70, 'Glisser', {size: 11, anchor: 'start'})}${text(272, 84, 'pour terminer', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}${text(272, 97, 'ou reporter', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}`),

  // Sélection par appui long puis partage.
  partage: () => svg('Appui long pour sélectionner plusieurs lignes, puis partager ou agir sur toutes',
    `${phone(24, 8)}
    ${[30, 58, 86, 114].map((y, i) => `<rect x="34" y="${y}" width="72" height="22" rx="7" fill="${i === 1 || i === 2 ? SOFT : CARD}" stroke="${i === 1 || i === 2 ? A : LINE}" stroke-width="1.6"/>${i === 1 || i === 2 ? `<circle cx="46" cy="${y + 11}" r="5" fill="${A}"/>` : `<circle cx="46" cy="${y + 11}" r="5" fill="none" stroke="${LINE}" stroke-width="1.6"/>`}`).join('')}
    <circle cx="92" cy="69" r="13" fill="${A}" opacity=".25"/><circle cx="92" cy="69" r="6" fill="${A}"/>
    ${text(170, 52, 'Appui long', {size: 12, anchor: 'start'})}${text(170, 67, 'sur une ligne : la sélection', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}${text(170, 80, 'commence', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}
    ${arrow(124, 70, 160, 60)}
    <rect x="170" y="104" width="128" height="34" rx="17" fill="${A}"/>${text(234, 125, 'Partager · Supprimer…', {size: 10.5, fill: 'var(--on-accent,#fff)'})}
    ${text(170, 160, 'Un message ou une page web', {size: 9.5, weight: 500, fill: SUB, anchor: 'start'})}`),

  // Les applis selon le métier.
  apps: () => svg('Des applis selon votre métier : Champs, Troupeau, Facturation, Matériel, Gestion, Réglementaire, Marchés, Travaux publics',
    `${[['Champs', '#34c759'], ['Troupeau', '#ff9f0a'], ['Facturation', '#4aa3ff'], ['Matériel', '#ff5a4f'], ['Gestion', '#b98cff'], ['Réglementaire', '#ff6fb1'], ['Marchés', '#2fd0c2'], ['Travaux publics', '#ffcc00']].map(([name, color], i) => {
      const x = 22 + (i % 4) * 74, y = 18 + Math.floor(i / 4) * 78;
      return `<rect x="${x + 14}" y="${y}" width="46" height="46" rx="12" fill="${color}"/><rect x="${x + 27}" y="${y + 13}" width="20" height="20" rx="5" fill="#fff" opacity=".85"/>${text(x + 37, y + 62, name, {size: 9.5})}`;
    }).join('')}`),

  // Sauvegarde : une copie hors du téléphone.
  sauvegarde: () => svg('Une sauvegarde complète met une copie de vos données hors du téléphone',
    `${phone(36, 8)}
    <path d="M70 60h24l8 8v34H70z" fill="${SOFT}" stroke="${A}" stroke-width="2"/>${text(86, 124, 'Parcelles', {size: 9.5, weight: 500, fill: SUB})}
    ${arrow(140, 86, 186, 86)}
    ${[[206, 40, 'Messagerie'], [206, 78, 'Disque, clé USB'], [206, 116, 'Coffre en ligne']].map(([x, y, label]) => `<rect x="${x}" y="${y}" width="96" height="28" rx="9" fill="${CARD}" stroke="${LINE}" stroke-width="1.6"/>${text(x + 48, y + 18, label, {size: 10})}`).join('')}
    ${text(160, 170, 'Une fois par mois, ou avant de changer de téléphone.', {size: 9.5, weight: 500, fill: SUB})}`),

  // Aide : forum et support.
  entraide: () => svg('Une question : cherchez dans l’aide, demandez à la communauté ou écrivez au support',
    `${[['1', 'Aide', 'guides et réponses'], ['2', 'Communauté', 'le forum'], ['3', 'Support', 'un message à l’équipe']].map(([n, title, sub], i) => {
      const cx = 56 + i * 104;
      return `<circle cx="${cx}" cy="70" r="30" fill="${i === 0 ? A : SOFT}" stroke="${i === 0 ? 'none' : LINE}"/>${text(cx, 76, n, {size: 18, weight: 700, fill: i === 0 ? 'var(--on-accent,#fff)' : INK})}${text(cx, 124, title, {size: 11.5})}${text(cx, 140, sub, {size: 9.5, weight: 500, fill: SUB})}`;
    }).join('')}${arrow(90, 70, 124, 70)}${arrow(194, 70, 228, 70)}`, '0 30 320 122')
});

/** SVG d'une infographie (chaîne vide si inconnue). */
export function art(id) {
  return Object.hasOwn(ART, id) ? ART[id]() : '';
}
