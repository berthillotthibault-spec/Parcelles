// n° 118 : exploitation de démonstration (fictive) à explorer sans risque.
// Générateur pur : mêmes données pour une même date de référence, dates des travaux relatives à cette date.
// Aucune vraie donnée : noms, contours et chiffres sont inventés (bocage de la Bresse, dans l'Ain).
import {APP_VERSION, campaignFor} from './utils.js';
import {DEMO_WORKSPACE_ID, emptyState} from './state.js';
import {PAC_SCHEDULE, itemOccurrences, monthDiff} from './treasury.js';
import {documentTotals} from './invoices-core.js';
import {normalizeTreatment} from './herd-health.js';

export {DEMO_WORKSPACE_ID};
export const DEMO_FARM_NAME = 'Ferme des Saules (exemple)';
// Réglages personnels gardés de la vraie ferme pendant la visite (affichage seulement).
export const DEMO_CARRIED_PREFERENCES = Object.freeze(['theme', 'highContrast', 'compactMode', 'userName', 'lastSeenBuild', 'seenTips', 'mapLayer', 'routeProvider']);

const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');

// Date de référence ramenée au jour (midi UTC) : indépendante de l'heure et du fuseau.
function referenceDay(ref) {
  const raw = ref instanceof Date ? ref : new Date(ref ?? Date.now());
  const date = Number.isNaN(raw.getTime()) ? new Date() : raw;
  const local = /^\d{4}-\d{2}-\d{2}$/.test(String(ref || '')) ? String(ref) : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const [y, m, d] = local.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 12);
}
const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
// Campagne d'une date ISO, lue à midi heure locale (comme l'application).
const campaignOfIso = iso => campaignFor(`${iso}T12:00:00`);
const previousCampaignId = id => { const y = Number(String(id).slice(0, 4)) - 1; return `${y}/${String(y + 1).slice(-2)}`; };

// Visite ouverte un autre jour : ses travaux du jour sont devenus des retards, app.js repart alors d'une ferme neuve.
export const isStaleVisit = (state, ref = Date.now()) => state?.metadata?.demoReferenceDate !== isoOf(referenceDay(ref));

/**
 * Prévisions d'exemple au format d'Open-Meteo, datées du jour et de saison (températures de l'Ain) : la visite montre
 * une météo sans réseau, et sans toucher à celle de la vraie ferme. Une averse au quatrième jour.
 */
export function demoWeather(ref = new Date()) {
  const base = referenceDay(ref), hour = ref.getHours();
  const yearDay = (base - Date.UTC(new Date(base).getUTCFullYear(), 0, 1)) / DAY;
  const mean = 12.5 - 9.5 * Math.cos(2 * Math.PI * (yearDay - 15) / 365), r1 = n => Math.round(n * 10) / 10;
  const daily = {time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_sum: [], precipitation_probability_max: [], wind_speed_10m_max: [], wind_gusts_10m_max: []};
  const hourly = {time: [], temperature_2m: [], relative_humidity_2m: [], precipitation_probability: [], precipitation: [], wind_speed_10m: [], wind_gusts_10m: [], wind_direction_10m: [], cloud_cover: [], dew_point_2m: [], soil_temperature_0cm: []};
  const add = (target, row) => { for (const key of Object.keys(target)) target[key].push(row[key]); };
  for (let d = 0; d < 7; d++) {
    const day = isoOf(base + d * DAY), wet = d === 3, min = r1(mean - 4.5 + d % 3), max = r1(mean + 4.5 - d % 2);
    add(daily, {time: day, weather_code: wet ? 61 : [1, 2, 3, 61, 2, 1, 0][d], temperature_2m_max: max, temperature_2m_min: min, precipitation_sum: wet ? 6.4 : 0,
      precipitation_probability_max: wet ? 75 : 5, wind_speed_10m_max: wet ? 22 : 11 + d, wind_gusts_10m_max: wet ? 38 : 20 + d});
    for (let h = 0; h < 24; h++) {
      const temperature = r1(min + (max - min) * Math.max(0, Math.sin((h - 6) / 14 * Math.PI)));
      add(hourly, {time: `${day}T${pad(h)}:00`, temperature_2m: temperature, relative_humidity_2m: wet ? 88 : h < 9 ? 78 : 62, precipitation_probability: wet ? 75 : 5,
        precipitation: wet && h > 8 && h < 17 ? 0.8 : 0, wind_speed_10m: wet ? 20 : 8 + h % 5, wind_gusts_10m: wet ? 36 : 18, wind_direction_10m: 240,
        cloud_cover: wet ? 92 : 25 + h % 4 * 5, dew_point_2m: r1(min - 2), soil_temperature_0cm: r1(mean)});
    }
  }
  const at = key => hourly[key][hour];
  return {latitude: 46.33, longitude: 5.13, timezone: 'Europe/Paris', place: 'Montrevel-en-Bresse (exemple)', loadedAt: ref.getTime(), daily, hourly,
    current: {time: at('time'), temperature_2m: at('temperature_2m'), relative_humidity_2m: at('relative_humidity_2m'), precipitation: at('precipitation'), cloud_cover: at('cloud_cover'),
      weather_code: daily.weather_code[0], wind_speed_10m: at('wind_speed_10m'), wind_direction_10m: 240, wind_gusts_10m: at('wind_gusts_10m')}};
}

// Petit générateur pseudo-aléatoire déterministe (contours légèrement irréguliers).
function random(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

// Origine fictive du parcellaire, au milieu des champs (aucun contour réel).
const ORIGIN = {lon: 5.118, lat: 46.322};
const M_PER_DEG_LAT = 111200, M_PER_DEG_LON = 76900;

// [nom, surface ha, culture des campagnes n-2, n-1, n, colonne, rangée]
const PARCELS = [
  ['Les Noues', 11.3, ['Maïs grain', 'Colza', 'Blé tendre'], 0, 0],
  ['Grand Champ', 14.2, ['Blé tendre', 'Orge d’hiver', 'Maïs grain'], 1, 0],
  ['Le Pré Bas', 6.4, ['Prairie permanente', 'Prairie permanente', 'Prairie permanente'], 2, 0],
  ['La Côte', 8.1, ['Orge d’hiver', 'Blé tendre', 'Colza'], 3, 0],
  ['Les Brosses', 7.6, ['Colza', 'Blé tendre', 'Orge d’hiver'], 4, 0],
  ['Champ du Bief', 9.8, ['Prairie temporaire', 'Blé tendre', 'Maïs ensilage'], 0, 1],
  ['La Verchère', 5.2, ['Maïs ensilage', 'Prairie temporaire', 'Prairie temporaire'], 1, 1],
  ['Les Teppes', 6.9, ['Blé tendre', 'Maïs grain', 'Soja'], 2, 1],
  ['Sous le Bois', 4.3, ['Prairie permanente', 'Prairie permanente', 'Prairie permanente'], 3, 1],
  ['Le Grand Pré', 7.7, ['Prairie permanente', 'Prairie permanente', 'Prairie permanente'], 4, 1],
  ['La Fontaine', 9.4, ['Soja', 'Maïs grain', 'Blé tendre'], 0, 2],
  ['Les Charmes', 5.5, ['Maïs grain', 'Blé tendre', 'Triticale'], 1, 2],
  ['Le Moulin', 10.6, ['Blé tendre', 'Soja', 'Maïs grain'], 2, 2],
  ['Les Communaux', 4.8, ['Blé tendre', 'Prairie temporaire', 'Prairie temporaire'], 3, 2],
  ['La Croix', 3.9, ['Orge d’hiver', 'Maïs grain', 'Tournesol'], 4, 2]
];

// Rendement de référence (t/ha) et prix (€/t) par culture. L'herbe et le maïs ensilage nourrissent le troupeau : pas de
// prix de vente, mais une valeur à la tonne (FODDER_VALUE), comptée comme produit de la parcelle.
const CROPS = {
  'Blé tendre': [7.2, 210], 'Orge d’hiver': [6.6, 185], 'Triticale': [6.0, 175], 'Colza': [3.4, 460], 'Maïs grain': [10.2, 190],
  'Maïs ensilage': [15.5, null], 'Soja': [3.1, 420], 'Tournesol': [2.8, 430], 'Prairie permanente': [6.0, null], 'Prairie temporaire': [8.5, null]
};
const FODDER_VALUE = {'Maïs ensilage': 100, 'Prairie permanente': 90, 'Prairie temporaire': 100};
const isGrass = culture => /^Prairie/.test(culture);

// Parcellaire en bandes de bocage : parcelles voisines séparées d'une haie (~20 m), contours un peu irréguliers.
function layout(rnd) {
  const dims = PARCELS.map(([, surfaceHa]) => { const area = surfaceHa * 10000, ratio = 1.2 + rnd() * 0.5, w = Math.sqrt(area * ratio); return {w, h: area / w}; });
  const rows = [...new Set(PARCELS.map(row => row[4]))].sort((a, b) => a - b), cells = [];
  let y = 0;
  for (const r of rows) {
    const members = PARCELS.map((row, i) => [row, i]).filter(([row]) => row[4] === r).sort((a, b) => a[0][3] - b[0][3]);
    const height = Math.max(...members.map(([, i]) => dims[i].h));
    let x = (rnd() - 0.5) * 60;
    for (const [, i] of members) {
      const {w, h} = dims[i];
      cells[i] = {x, y: y - (height - h) * rnd(), w, h};
      x += w + 18 + rnd() * 12;
    }
    y -= height + 22 + rnd() * 10;
  }
  return cells;
}
function polygon({x, y, w, h}, rnd) {
  const jitter = () => (rnd() - 0.5) * Math.min(w, h) * 0.08;
  const corners = [[x + Math.abs(jitter()), y - h + Math.abs(jitter())], [x + w - Math.abs(jitter()), y - h + Math.abs(jitter())], [x + w - Math.abs(jitter()), y - Math.abs(jitter())], [x + Math.abs(jitter()), y - Math.abs(jitter())]];
  const ring = corners.map(([px, py]) => [Number((ORIGIN.lon + px / M_PER_DEG_LON).toFixed(6)), Number((ORIGIN.lat + py / M_PER_DEG_LAT).toFixed(6))]);
  ring.push([...ring[0]]);
  return {type: 'Polygon', coordinates: [ring]};
}

// Calendrier d'une campagne, d'août à juillet : [mois-jour, parcelle, travail, coût €, opérateur].
// Les récoltes portent le nom de celles des campagnes passées (sinon l'appli les croit oubliées). Assez serré pour qu'à toute date il y ait du travail fait, du travail le jour même et du travail à venir.
const CALENDAR = [
  ['08-02', 2, 'Désherbage des chaumes', 420, 'Paul'], ['08-04', 5, 'Déchaumage', 340, 'Julien'], ['08-09', 14, 'Fauche', 240, 'Paul'], ['08-14', 12, 'Déchaumage', 250, 'Julien'], ['08-20', 1, 'Déchaumage', 520, 'Paul'],
  ['08-29', 4, 'Semis colza', 610, 'Paul'], ['09-03', 7, 'Fauche', 260, 'Julien'], ['09-10', 6, 'Ensilage maïs', 2100, 'Julien'], ['09-16', 5, 'Labour', 690, 'Paul'],
  ['09-22', 4, 'Désherbage', 560, 'Paul'], ['09-26', 15, 'Récolte tournesol', 350, 'Julien'], ['09-30', 8, 'Récolte soja', 890, 'Julien'],
  ['10-05', 11, 'Déchaumage', 390, 'Paul'], ['10-09', 5, 'Semis orge', 720, 'Julien'], ['10-13', 1, 'Semis blé', 980, 'Paul'], ['10-16', 2, 'Récolte maïs grain', 1850, 'Julien'],
  ['10-19', 12, 'Semis triticale', 410, 'Julien'], ['10-22', 13, 'Récolte maïs grain', 1400, 'Julien'], ['10-26', 11, 'Semis blé', 840, 'Paul'], ['10-30', 2, 'Broyage des cannes', 430, 'Paul'],
  ['11-04', 10, 'Ébousage', 120, 'Paul'], ['11-09', 5, 'Désherbage', 430, 'Paul'], ['11-13', 13, 'Broyage des cannes', 320, 'Julien'], ['11-19', 2, 'Labour', 1150, 'Paul'],
  ['11-26', 13, 'Labour', 860, 'Julien'], ['12-02', 9, 'Taille des haies', 160, 'Paul'], ['12-08', 8, 'Labour', 560, 'Julien'], ['12-14', 10, 'Taille des haies', 190, 'Paul'],
  ['12-20', 14, 'Curage des fossés', 210, 'Julien'], ['12-29', 4, 'Taille des haies', 170, 'Paul'], ['01-06', 15, 'Labour', 320, 'Julien'], ['01-12', 9, 'Clôture électrique', 110, 'Paul'],
  ['01-19', 6, 'Épandage fumier', 380, 'Julien'], ['01-26', 11, 'Analyse de sol', 60, 'Paul'], ['02-02', 2, 'Épandage fumier', 560, 'Julien'], ['02-09', 1, 'Analyse de sol', 60, 'Paul'],
  ['02-17', 4, 'Fertilisation', 690, 'Paul'], ['02-22', 5, 'Fertilisation', 610, 'Paul'], ['02-26', 1, 'Fertilisation', 870, 'Paul'], ['03-03', 11, 'Fertilisation', 720, 'Julien'],
  ['03-08', 9, 'Ébousage', 90, 'Julien'], ['03-13', 12, 'Désherbage', 330, 'Paul'], ['03-18', 1, 'Désherbage', 640, 'Paul'], ['03-24', 4, 'Fertilisation', 640, 'Paul'],
  ['03-30', 2, 'Préparation du sol', 540, 'Julien'], ['04-05', 13, 'Préparation du sol', 410, 'Julien'], ['04-10', 1, 'Fertilisation', 870, 'Paul'], ['04-15', 15, 'Semis tournesol', 370, 'Julien'],
  ['04-20', 2, 'Semis maïs', 1480, 'Paul'], ['04-24', 13, 'Semis maïs', 1090, 'Paul'], ['04-29', 6, 'Semis maïs', 1010, 'Paul'], ['05-04', 8, 'Semis soja', 720, 'Julien'],
  ['05-11', 7, 'Fauche', 260, 'Julien'], ['05-14', 7, 'Pressage', 310, 'Paul'], ['05-19', 2, 'Désherbage', 820, 'Paul'], ['05-24', 13, 'Désherbage', 610, 'Paul'],
  ['05-29', 9, 'Fauche', 180, 'Julien'], ['06-01', 9, 'Pressage', 230, 'Paul'], ['06-06', 6, 'Binage', 340, 'Julien'], ['06-11', 15, 'Binage', 140, 'Julien'],
  ['06-16', 14, 'Fauche', 240, 'Julien'], ['06-19', 14, 'Pressage', 270, 'Paul'], ['06-24', 8, 'Binage', 240, 'Julien'], ['06-30', 10, 'Ébousage', 120, 'Paul'],
  ['07-04', 5, "Récolte orge d'hiver", 950, 'Julien'], ['07-08', 4, 'Récolte colza', 1010, 'Julien'], ['07-12', 12, 'Récolte triticale', 690, 'Julien'], ['07-16', 1, 'Récolte blé tendre', 1410, 'Julien'],
  ['07-19', 11, 'Récolte blé tendre', 1180, 'Julien'], ['07-23', 1, 'Pressage de la paille', 450, 'Paul'], ['07-28', 4, 'Déchaumage', 310, 'Paul']
];
const HORIZON = 28; // travaux à venir montrés, en jours
const TODAY_HOURS = ['08:30', '14:00'];

// Travaux de la campagne à la date du jour, jamais en retard : ce qui est passé est fait, les deux travaux les plus
// proches (sur deux parcelles) font la journée, la suite est à faire. [parcelle, travail, date, statut, coût, heure, opérateur]
function workDays(day0, startYear) {
  const rows = [startYear, startYear + 1].flatMap(year => CALENDAR.map(([md, n, type, cost, operator]) => ({ms: Date.parse(`${md < '08' ? year + 1 : year}-${md}T12:00:00Z`), n, type, cost, operator})))
    .filter(row => row.ms <= day0 + HORIZON * DAY);
  const near = [...rows].sort((a, b) => Math.abs(a.ms - day0) - Math.abs(b.ms - day0)), first = near[0], day = [first, near.find(row => row.n !== first.n)].sort((a, b) => a.ms - b.ms);
  return rows.map(row => {
    const slot = day.indexOf(row), ms = slot < 0 ? row.ms : day0;
    return [row.n, row.type, isoOf(ms), ms < day0 ? 'Terminé' : 'À faire', row.cost, slot < 0 ? '' : TODAY_HOURS[slot], row.operator];
  });
}

// Trésorerie d'une année : [libellé, montant €, sens, rythme, premier mois de la campagne (trimestrielles : août à octobre)].
const CASH = [
  ['Vente de blé et d’orge', 26400, '+', 'annuelle', 8], ['Vente de colza', 11900, '+', 'annuelle', 9], ['Vente de maïs', 38500, '+', 'annuelle', 11],
  ['Vente de soja et tournesol', 12600, '+', 'annuelle', 12], ['Complément de prix des céréales', 8200, '+', 'annuelle', 3], ['Vente de génisses', 9800, '+', 'annuelle', 5],
  ['Prélèvements privés', 2800, '-', 'mensuelle', 8], ['Annuités du matériel', 1450, '-', 'mensuelle', 8], ['Électricité et téléphone', 190, '-', 'mensuelle', 8],
  ['MSA', 1500, '-', 'trimestrielle', 8], ['Gasoil', 2300, '-', 'trimestrielle', 9], ['Assurances', 980, '-', 'trimestrielle', 10],
  ['Semences d’automne', 4200, '-', 'annuelle', 9], ['Taxe foncière', 2400, '-', 'annuelle', 10], ['Fermages', 2600, '-', 'annuelle', 11], ['Séchage du maïs', 4900, '-', 'annuelle', 12],
  ['Entretien du matériel', 3200, '-', 'annuelle', 1], ['Engrais', 11800, '-', 'annuelle', 2], ['Semences de printemps', 6400, '-', 'annuelle', 3], ['Protection des cultures', 6300, '-', 'annuelle', 4]
];
// Ce qui est épandu ou pulvérisé, pour le registre et le plan azote. Produits inventés : aucun numéro AMM ne commence par 999.
const SPRAYS = [[/Colza/, 'Colzanet', '9990045', 1.5, 'Graminées'], [/Maïs|Soja|Tournesol/, 'Maïsnet', '9990031', 1.2, 'Chénopodes'], [/Chaumes/, 'Désherbex', '9990023', 1.8, 'Chardons'], [/./, 'Désherbex', '9990023', 1.8, 'Vulpin']];
function inputsOf(type, culture, done) {
  if (type === 'Fertilisation') return {product: 'Ammonitrate 33,5', dose: 170, doseUnit: 'kg/ha'};
  if (type === 'Épandage fumier') return {product: 'Fumier de bovins', dose: 25, doseUnit: 't/ha'};
  if (!/^Désherbage/.test(type)) return {};
  const [, product, amm, dose, target] = SPRAYS.find(([crop]) => crop.test(type === 'Désherbage' ? culture : 'Chaumes'));
  return {product, amm, dose, doseUnit: 'L/ha', target, applicationMode: 'Pulvérisation', isPhytosanitary: true, phytoRevisions: [], ...(done ? {startTime: '07:20', endTime: '08:50'} : {})};
}
const MACHINE_FOR = [[/Récolte|Ensilage|Analyse|Clôture|Taille/, null], [/Désherbage/, 'demo_m4'], [/^Semis/, 'demo_m5']];
// Engins : [id, nom, modèle, compteur (h), entretien dû au compteur, coût horaire, largeur (m), emplacement, note]. Aucun entretien n'est dépassé.
const MACHINES = [
  ['demo_m1', 'Tracteur 150 ch', 'T150', 4820, 4865, 38, 3, 'Hangar', 'Vidange à prévoir à 4 865 h.'], ['demo_m2', 'Pelle mécanique 14 t', 'P14', 2310, 2500, 62, null, 'Cour', 'Utilisée pour les chantiers de terrassement.'],
  ['demo_m3', 'Tracteur 100 ch', 'T100', 7340, 7600, 29, null, 'Hangar', ''], ['demo_m4', 'Pulvérisateur 24 m', 'V24', 610, 700, 18, 24, 'Local phyto', ''], ['demo_m5', 'Semoir combiné 3 m', 'S300', 890, 1000, 22, 3, 'Hangar', '']
];

// Factures : [client, jours depuis l'émission, lignes [libellé, quantité, unité, prix HT, TVA], paiements [jours, part du total]].
// Échéance à 30 jours, réglées avant : rien en retard, deux restent à encaisser.
const INVOICES = [
  ['demo_c2', -96, [['Transport des balles', 2, 'forfait', 240, 10], ['Fauche et andainage', 6.4, 'ha', 58, 10]], [[-71, 1]]],
  ['demo_c1', -68, [['Curage de fossés', 11, 'h', 75, 20], ['Évacuation des terres', 36, 't', 8.5, 20]], [[-41, 1]]],
  ['demo_c3', -47, [['Entretien des chemins', 9.5, 'h', 68, 20]], [[-20, 1]]],
  ['demo_c2', -19, [['Épandage de fumier', 12.5, 'ha', 42, 20], ['Chargement', 4, 'h', 62, 20]], [[-6, 0.4]]],
  ['demo_c3', -5, [['Broyage des accotements', 4.2, 'km', 115, 20]], []]
];
// Contrats de vente de la campagne : [culture, tonnes, type, prix €/t]. Sans date : l'argent est déjà dans l'échéancier (CASH).
const CONTRACTS = [['Blé tendre', 90, 'ferme', 212], ['Maïs grain', 160, 'moyen', 188], ['Orge d’hiver', 30, 'ferme', 186], ['Colza', 20, 'ferme', 465]];
// Soins du troupeau, délais d'attente écoulés : [jours, nature, médicament, nombre, voie, attente viande (j), dose, unité, ordonnance].
const CARE = [[-46, 'treatment', 'Vermifuge', 18, 'Pour-on (cutanée)', 28, 50, 'mL', 'ORD-014'], [-88, 'treatment', 'Anti-inflammatoire', 1, 'Injectable sous-cutanée', 15, 20, 'mL', 'ORD-009'], [-150, 'prophylaxis'], [-210, 'visit']];
// Vaches et taureau, à côté des 18 génisses du lot : [nom, sexe, âge en jours, dernier vêlage, prochain vêlage attendu (jours)].
const HERD = [['Marguerite', 'F', 2130, -356, 12], ['Bella', 'F', 1980, -349, 26], ['Violette', 'F', 1790, -221, 148], ['Tulipe', 'F', 1420, -208, 163], ['Réglisse', 'F', 1385, -196, 171], ['Hercule', 'M', 1240]];
const HEIFERS = ['Prune', 'Noisette', 'Framboise', 'Rosée', 'Jonquille', 'Olive', 'Perle', 'Comète', 'Mirabelle', 'Biche', 'Myrtille', 'Étoile', 'Praline', 'Colombe', 'Cannelle', 'Iris', 'Vanille', 'Brume'];

const PAC_AIDS_HA = {decoupled: 128, ecoScheme: 62}; // €/ha
const AUGUST_BALANCE = 6200; // solde au 1er août, avant les ventes de la moisson

// Solde du mois = celui du 1er août plus tout ce qui est tombé depuis : la même année se lit quel que soit le mois de la visite.
function cashPlan(today, startYear, updatedAt) {
  const items = CASH.map(([label, amount, sign, periodicity, m], i) => ({id: `demo_ech${pad(i + 1)}`, label, amount, sign, periodicity, startMonth: `${m < 8 ? startYear + 1 : startYear}-${pad(m)}`}));
  const august = `${startYear}-08`, elapsed = monthDiff(august, today.slice(0, 7));
  const pac = (PAC_AIDS_HA.decoupled + PAC_AIDS_HA.ecoScheme) * PARCELS.reduce((sum, row) => sum + row[1], 0);
  const received = PAC_SCHEDULE.filter(([m]) => monthDiff(august, `${startYear}-${pad(m)}`) < elapsed).reduce((sum, [, share]) => sum + pac * share, 0);
  const flows = items.reduce((sum, item) => sum + (item.sign === '+' ? 1 : -1) * item.amount * itemOccurrences(item, august, elapsed).length, 0);
  return {openingBalance: Math.round(AUGUST_BALANCE + received + flows), updatedAt, items};
}

// Construit l'état complet de la démonstration. ref : date de référence (Date, ms ou AAAA-MM-JJ).
/** firstFarm : ouverte sans ferme à soi ; la sortie propose alors de la créer (bandeau, app.js). */
export function buildDemoFarm(ref = Date.now(), {preferences = {}, firstFarm = false} = {}) {
  const day0 = referenceDay(ref), today = isoOf(day0), D = n => isoOf(day0 + n * DAY), at = n => day0 + n * DAY;
  const current = campaignOfIso(today), previous = previousCampaignId(current), older = previousCampaignId(previous);
  const campaigns = [older, previous, current];
  const rnd = random(20260118), cells = layout(rnd);
  const base = emptyState();
  const meta = (id, n = -400) => ({id, createdAt: at(n), updatedAt: at(n), deletedAt: null, version: 1, source: 'demo', sourceId: null});

  const parcelles = PARCELS.map(([nom, surfaceHa, cultures], i) => {
    const id = `demo_p${pad(i + 1)}`, economicsByCampaign = {};
    cultures.forEach((culture, k) => {
      const [yieldRef, price] = CROPS[culture], factor = k === 2 ? 1 : 0.9 + ((i * 7 + k * 3) % 5) * 0.05;
      economicsByCampaign[campaigns[k]] = {yield: Number((yieldRef * factor).toFixed(1)), yieldUnit: 't/ha', ...(price ? {salePrice: price} : {productHa: Math.round(yieldRef * factor * FODDER_VALUE[culture])}), ...(k === 2 && !isGrass(culture) ? {inputCostHa: culture === 'Colza' ? 420 : 380} : {})};
    });
    return {
      ...meta(id), nom, surfaceHa, culture: cultures[2], commune: i % 4 === 3 ? 'Malafretaz' : 'Montrevel-en-Bresse', ilot: String(Math.floor(i / 3) + 1),
      ownershipType: i % 5 === 4 ? 'lease' : 'own', clientId: null, exploitant: '', bio: false, favorite: i === 0 || i === 2, archived: false, status: 'À jour',
      notes: i === 2 ? 'Pré des génisses, abreuvoir au nord.' : '', agronomic: {}, economics: economicsByCampaign[current], economicsByCampaign, fieldOverrides: {},
      geometry: polygon(cells[i], rnd)
    };
  });
  const pid = n => `demo_p${pad(n)}`, surface = n => PARCELS[n - 1][1], cultureOn = (n, campaign) => PARCELS[n - 1][2][campaigns.indexOf(campaign)] || PARCELS[n - 1][2][2];

  const rotations = parcelles.flatMap((p, i) => PARCELS[i][2].map((culture, k) => ({...meta(`demo_r${pad(i + 1)}_${k}`), parcelId: p.id, campaignId: campaigns[k], culture})));

  const materiels = MACHINES.map(([id, nom, model, currentMeter, maintenanceDue, hourlyCost, workingWidthM, location, note]) => ({
    ...meta(id), nom, brand: 'Exemple', model, registration: '', currentMeter, hourlyCost, workingWidthM, maintenanceDue, controleDate: '', insurance: '', insuranceDue: '', amortization: '', actualFuel: '', note, location
  }));

  const DONE = 'Terminé';
  const workRows = workDays(day0, Number(current.slice(0, 4)));
  // Récoltes des campagnes précédentes : rendements et coûts pour l'historique et les marges.
  const history = parcelles.flatMap((p, i) => [0, 1].flatMap(k => {
    const culture = PARCELS[i][2][k];
    if (isGrass(culture)) return [];
    const start = Number(campaigns[k].slice(0, 4)), month = /Maïs|Soja|Tournesol/.test(culture) ? 10 : 7;
    const date = `${month <= 7 ? start + 1 : start}-${pad(month)}-${pad(10 + (i % 15))}`;
    return [[i + 1, `Récolte ${culture.toLowerCase().replace('’', '\'')}`, date, DONE, Math.round(PARCELS[i][1] * 135), '', i % 2 ? 'Julien' : 'Paul']];
  }));
  const interventions = [...workRows, ...history].map(([n, type, date, status, cost, startTime, operator], i) => {
    return {
      ...meta(`demo_w${pad(i + 1)}`, -60), parcelId: pid(n), type, date, plannedDate: date, status,
      campaignId: campaignOfIso(date), operator, startTime, surfaceWorked: surface(n), cost, equipmentId: (MACHINE_FOR.find(([kind]) => kind.test(type)) || [0, 'demo_m1'])[1],
      machineCost: cost ? Math.round(cost * 0.35) : 0, inputCost: cost && /Semis|Désherbage|Fertilisation/.test(type) ? Math.round(cost * 0.5) : 0, operatorCost: 0, otherCost: 0,
      fuelCost: 0, doseUnit: '', productUnitPrice: null, note: '', ...inputsOf(type, cultureOn(n, campaignOfIso(date)), status === DONE)
    };
  });

  const tasks = [
    {...meta('demo_t1'), title: 'Réparer la clôture du Pré Bas', parcelId: pid(3), dueDate: today, status: 'À faire', note: ''},
    {...meta('demo_t2'), title: 'Commander les semences', parcelId: null, dueDate: D(2), status: 'À faire', note: ''},
    {...meta('demo_t3'), title: 'Contrôle du pulvérisateur', parcelId: null, dueDate: D(-30), status: 'Terminé', note: ''}
  ];

  const grazingSessions = [
    {...meta('demo_g1'), nom: 'Lot des génisses', parcelId: pid(3), animalType: 'Génisses', animalsCount: 18, startDate: D(-11), endDate: null, note: 'Génisses charolaises'},
    {...meta('demo_g2'), nom: 'Lot des génisses', parcelId: pid(10), animalType: 'Génisses', animalsCount: 18, startDate: D(-40), endDate: D(-11), note: ''}
  ];

  const clients = [{...meta('demo_c1'), name: 'Mairie (exemple)', contact: '', phone: '', email: '', address: 'Place du village', hourlyRate: 75, hectareRate: null, tonneRate: null, note: 'Client fictif.'},
    {...meta('demo_c2'), name: 'Gaec des Tilleuls (exemple)', contact: '', phone: '', email: '', address: 'Le Bourg (adresse fictive)', hourlyRate: 62, hectareRate: 58, tonneRate: null, note: 'Client fictif.'},
    {...meta('demo_c3'), name: 'Commune du Bief (exemple)', contact: '', phone: '', email: '', address: 'Mairie (adresse fictive)', hourlyRate: 68, hectareRate: 42, tonneRate: null, note: 'Client fictif.'}];
  // Numéros sans trou dans chaque année civile, comme l'appli les attribue.
  const issued = {}, invoices = INVOICES.map(([clientId, n, lines, paid], i) => {
    const year = D(n).slice(0, 4), id = `demo_inv${i + 1}`;
    issued[year] = (issued[year] || 0) + 1;
    const doc = {
      ...meta(id, n), farmKind: 'invoice', docType: 'facture', number: `F${year}-${String(issued[year]).padStart(4, '0')}`, status: 'emise', clientId, clientName: clients.find(c => c.id === clientId).name,
      issueDate: D(n), dueDate: D(n + 30), paymentTerms: '30 jours', vatExemption: '', discount: null, shipping: null,
      lines: lines.map(([label, quantity, unit, unitPrice, vatRate]) => ({kind: 'item', label, quantity, unit, unitPrice, vatRate, date: D(n), source: null}))
    };
    doc.totals = documentTotals(doc);
    doc.payments = paid.map(([day, share], k) => ({id: `${id}_pay${k + 1}`, date: D(day), amount: share === 1 ? doc.totals.ttc : Math.round(doc.totals.ttc * share), method: 'virement', reference: '', at: at(day)}));
    return doc;
  });
  const contracts = CONTRACTS.map(([culture, tonnes, type, price], i) => ({
    ...meta(`demo_ct${i + 1}`, -40), farmKind: 'salesContract', name: `Contrat Coopérative (exemple) · ${culture} ${current}`, culture, buyer: 'Coopérative (exemple)', campaign: current, type, tonnes, price, premium: null, deliveryDate: null, paymentDate: null, reference: '', note: ''
  }));

  // Troupeau : les 18 génisses du lot, cinq vaches et un taureau. Numéros nationaux inventés.
  const animal = (id, name, sex, age, sessionId) => ({...meta(id, -Math.min(age, 900)), nationalId: `FR01000${String(id.replace(/\D/g, '')).padStart(5, '0')}`, name, sex, breed: 'Charolaise', birthDate: D(-age), entryDate: D(-age), origin: 'birth', sessionId});
  const animals = [...HERD.map(([name, sex, age], i) => animal(`demo_a${101 + i}`, name, sex, age, '')), ...HEIFERS.map((name, i) => animal(`demo_a${201 + i}`, name, 'F', 560 + i * 7, 'demo_g1'))];
  const animalEvents = [
    ...HERD.flatMap(([, sex, , calved, due], i) => (sex === 'M' ? [] : [
      {...meta(`demo_ev${101 + i}`, calved), animalId: `demo_a${101 + i}`, kind: 'calving', date: D(calved), calfId: null, bdniDeadline: D(calved + 7), bdniTaskId: null, bdniNotifiedAt: at(calved + 2), note: 'Veau vendu au sevrage.'},
      {...meta(`demo_ev${201 + i}`, due - 283), animalId: `demo_a${101 + i}`, kind: 'mating', date: D(due - 283), sire: 'Hercule', expectedCalvingDate: D(due), note: ''}])),
    ...HEIFERS.slice(0, 6).flatMap((_, i) => [[-98, 372 + i * 6], [-8, 443 + i * 7]].map(([n, weightKg], k) => ({...meta(`demo_ev${10 + i * 2 + k}`, n), animalId: `demo_a${201 + i}`, kind: 'weighing', date: D(n), weightKg, note: ''})))
  ];
  const vetTreatments = CARE.map(([n, kind, medicine = '', animalCount = null, route = '', meat = null, dose = null, doseUnit = '', prescriptionNumber = ''], i) => ({
    ...meta(`demo_vt${i + 1}`, n),
    ...normalizeTreatment({kind, date: D(n), medicine, animalCount, route, withdrawalMeatDays: meat, dose, doseUnit, prescriptionNumber, veterinarian: 'Cabinet des Prés (exemple)', species: 'Bovins', animal: animalCount === 1 ? 'Violette' : '', lotLabel: animalCount === 1 ? '' : 'Lot des génisses'})
  }));

  const chantiers = [{
    ...meta('demo_tp1', -20), kind: 'tp', type: 'Terrassement d’une plateforme', address: 'Chemin des Saules', plannedDate: D(-4), status: 'En cours', clientId: 'demo_c1',
    equipmentId: 'demo_m2', operator: 'Julien', parcelId: null, parcelIds: [], note: 'Plateforme de stockage, 600 m² environ.',
    tpLogs: [
      {id: 'demo_tplog1', date: D(-4), equipmentId: 'demo_m2', operator: 'Julien', hours: 7.5, volumeM3: 180, tonnage: null, note: 'Décapage de la terre végétale.', createdAt: at(-4), updatedAt: at(-4), deletedAt: null},
      {id: 'demo_tplog2', date: D(-3), equipmentId: 'demo_m2', operator: 'Julien', hours: 6, volumeM3: 140, tonnage: null, note: 'Mise à niveau.', createdAt: at(-3), updatedAt: at(-3), deletedAt: null}
    ]
  }];

  const stockItems = [
    {...meta('demo_s1'), name: 'Ammonitrate 33,5', category: 'Engrais', quantity: 4200, unit: 'kg', unitPrice: 0.42, alertBelow: 1000, note: ''},
    {...meta('demo_s2'), name: 'Semences d’orge', category: 'Semences', quantity: 300, unit: 'kg', unitPrice: 0.65, alertBelow: 500, note: ''}
  ];
  const observations = [{...meta('demo_o1', -3), parcelId: pid(4), type: 'Ravageur', title: 'Limaces en bordure', note: 'Dégâts sur une dizaine de mètres côté haie.', status: 'À surveiller', date: D(-3)}];

  const farm = {...base.exploitation, id: 'farm_demo', nom: DEMO_FARM_NAME, commune: 'Montrevel-en-Bresse', latitude: 46.33, longitude: 5.13, invoicing: {vatRate: 20, siret: '00000000000000', address: 'Chemin des Saules, 01340 Montrevel-en-Bresse (adresse fictive)'}, createdAt: at(-400), updatedAt: at(-400)};
  const carried = Object.fromEntries(DEMO_CARRIED_PREFERENCES.filter(key => preferences[key] !== undefined).map(key => [key, preferences[key]]));
  return {
    ...base,
    version: APP_VERSION,
    exploitation: farm,
    parcelles, interventions, tasks, rotations, grazingSessions, materiels, clients, chantiers, stockItems, observations, animals, animalEvents, vetTreatments, integrationImports: [...invoices, ...contracts],
    preferences: {
      ...base.preferences, ...carried, workspaceId: DEMO_WORKSPACE_ID, cloudRole: null, onboardingComplete: true, activeModules: 'all',
      syncEnabled: false, autoSync: false, autoBackup: false, platformBackendEnabled: false, remoteAiEnabled: false, notificationsEnabled: false,
      pacAidsHa: {...PAC_AIDS_HA, updatedAt: at(-2)}, treasury: cashPlan(today, Number(current.slice(0, 4)), at(-2)),
      // La carte « Bien démarrer » concerne la vraie ferme : masquée pendant la visite.
      gettingStartedHidden: true, demoReturn: firstFarm ? 'create' : 'back'
    },
    metadata: {...base.metadata, createdAt: at(-400), updatedAt: day0, demo: true, demoReferenceDate: today, lastExternalBackupAt: day0},
    queue: [], journal: [], syncConflicts: []
  };
}
