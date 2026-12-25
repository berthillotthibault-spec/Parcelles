// Ferme fictive des captures du site vitrine (site/ecrans/). Entièrement inventée : aucun nom, SIRET, téléphone ou
// e-mail réel. Part de buildDemoFarm (demo-farm.js, 15 parcelles, même bocage) et ajoute ce que les écrans montrent :
// factures (émises, payées, une en retard), clients, troupeau au Pré Bas, équipe de trois prénoms, chantier TP.
// Les travaux suivent un vrai calendrier de cultures (CALENDAR), de septembre 2026 à septembre 2027.
// Pure : aucun accès au DOM ni au stockage. Usage : buildSiteFarm('2027-01-12') -> état complet (voir Store.replaceState).
import {buildDemoFarm} from '../demo-farm.js';
import {documentTotals} from '../invoices-core.js';
import {normalizeTreatment} from '../herd-health.js';

const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
// Date de référence (AAAA-MM-JJ) : chaque élément est daté relativement à ce jour.
const refMs = ref => Date.parse(`${ref}T12:00:00Z`);
const isoAt = (ms) => new Date(ms).toISOString().slice(0, 10);

// Parcelles : [nom (celui de demo-farm.js, même rang), surface en ha, cultures 2024/25 à 2027/28, contour].
// Contours tracés à la main sur l'orthophoto publique de l'IGN : ils ne reprennent aucun parcellaire déclaré.
const FIELDS = [
  ['Les Noues', 6.8, ['Maïs grain', 'Colza', 'Blé tendre', 'Orge d’hiver'], [[5.123845, 46.325653], [5.124865, 46.32552], [5.126066, 46.325372], [5.12671, 46.325483], [5.126828, 46.324394], [5.123878, 46.322586], [5.123556, 46.322912], [5.12435, 46.32346], [5.122719, 46.324142], [5.121914, 46.324557], [5.122719, 46.325061], [5.12347, 46.325505]]],
  ['Grand Champ', 11.1, ['Blé tendre', 'Orge d’hiver', 'Maïs grain', 'Blé tendre'], [[5.122719, 46.329121], [5.123738, 46.329047], [5.123899, 46.32675], [5.123384, 46.326691], [5.12333, 46.325816], [5.122451, 46.325224], [5.121464, 46.324446], [5.118771, 46.326357], [5.119736, 46.327224], [5.121002, 46.327787], [5.121667, 46.328158]]],
  ['Le Pré Bas', 6.7, ['Prairie permanente', 'Prairie permanente', 'Prairie permanente', 'Prairie permanente'], [[5.126903, 46.324305], [5.127547, 46.324675], [5.127547, 46.321534], [5.127053, 46.321297], [5.127053, 46.320837], [5.126367, 46.320823], [5.124907, 46.321727], [5.123963, 46.322542]]],
  ['La Côte', 5.9, ['Orge d’hiver', 'Blé tendre', 'Colza', 'Blé tendre'], [[5.119983, 46.329654], [5.121378, 46.329098], [5.12038, 46.328187], [5.120101, 46.327713], [5.118771, 46.326542], [5.117333, 46.325802], [5.117075, 46.326246], [5.116968, 46.327283], [5.117837, 46.327639], [5.118341, 46.328172], [5.118535, 46.328617]]],
  ['Les Brosses', 2.9, ['Colza', 'Blé tendre', 'Orge d’hiver', 'Colza'], [[5.130057, 46.328246], [5.131302, 46.328365], [5.131516, 46.327839], [5.131109, 46.32712], [5.132418, 46.326972], [5.132418, 46.326357], [5.130229, 46.326357], [5.129757, 46.326854], [5.130079, 46.327728]]],
  ['Champ du Bief', 5.4, ['Prairie temporaire', 'Blé tendre', 'Maïs ensilage', 'Blé tendre'], [[5.127332, 46.330262], [5.129714, 46.330276], [5.129843, 46.328913], [5.130036, 46.327802], [5.129714, 46.327039], [5.12862, 46.327039], [5.128212, 46.32795], [5.127568, 46.32921]]],
  ['La Verchère', 1.6, ['Maïs ensilage', 'Prairie temporaire', 'Prairie temporaire', 'Prairie temporaire'], [[5.118728, 46.326216], [5.119178, 46.325935], [5.120208, 46.325098], [5.118792, 46.324853], [5.118256, 46.325135], [5.117483, 46.325683]]],
  ['Les Teppes', 1.9, ['Blé tendre', 'Maïs grain', 'Soja', 'Blé tendre'], [[5.121109, 46.323223], [5.12156, 46.323208], [5.123277, 46.321786], [5.122311, 46.321208], [5.121818, 46.321445], [5.12126, 46.322319], [5.121024, 46.322764]]],
  ['Sous le Bois', 1.4, ['Prairie permanente', 'Prairie permanente', 'Prairie permanente', 'Prairie permanente'], [[5.118449, 46.323549], [5.119607, 46.323727], [5.119779, 46.323283], [5.119779, 46.322794], [5.118835, 46.322512], [5.117784, 46.322912], [5.117912, 46.323283]]],
  ['Le Grand Pré', 2.2, ['Prairie permanente', 'Prairie permanente', 'Prairie permanente', 'Prairie permanente'], [[5.120273, 46.325001], [5.121496, 46.324275], [5.121002, 46.323757], [5.120144, 46.323935], [5.119221, 46.323801], [5.11847, 46.323831], [5.118299, 46.324424], [5.119221, 46.324764]]],
  ['La Fontaine', 8.4, ['Soja', 'Maïs grain', 'Blé tendre', 'Orge d’hiver'], [[5.124972, 46.331232], [5.126903, 46.33081], [5.127375, 46.329284], [5.128062, 46.327669], [5.127954, 46.327491], [5.127268, 46.327372], [5.127161, 46.326957], [5.126281, 46.326883], [5.126345, 46.328024], [5.125937, 46.329121], [5.124221, 46.329076], [5.122826, 46.329224], [5.123706, 46.330024], [5.123985, 46.330543]]],
  ['Les Charmes', 0.6, ['Maïs grain', 'Blé tendre', 'Triticale', 'Maïs grain'], [[5.123448, 46.322779], [5.124264, 46.321964], [5.12362, 46.321727], [5.122783, 46.322379]]],
  ['Le Moulin', 4.7, ['Blé tendre', 'Soja', 'Maïs grain', 'Blé tendre'], [[5.127633, 46.325535], [5.129199, 46.32595], [5.129199, 46.322986], [5.128405, 46.322171], [5.127633, 46.321638]]],
  ['Les Communaux', 2.4, ['Blé tendre', 'Prairie temporaire', 'Prairie temporaire', 'Prairie temporaire'], [[5.114801, 46.325061], [5.116174, 46.325283], [5.117183, 46.325579], [5.118191, 46.324853], [5.117891, 46.324424], [5.114779, 46.324438]]],
  ['La Croix', 1.4, ['Orge d’hiver', 'Maïs grain', 'Tournesol', 'Blé tendre'], [[5.131752, 46.326216], [5.132375, 46.326231], [5.132632, 46.325653], [5.132267, 46.324483], [5.131259, 46.324587], [5.131431, 46.325283]]]
];
const CAMPAIGNS = ['2024/25', '2025/26', '2026/27', '2027/28'];
const isGrass = culture => /Prairie/.test(culture);

// Traitements et apports : produits inventés (les numéros AMM commençant par 999 n'existent pas).
const spray = (product, amm, dose, doseUnit, target, bbch, startTime, endTime) => ({
  product, amm, dose, doseUnit, target, bbch, startTime, endTime, applicationMode: 'Pulvérisation', isPhytosanitary: true, phytoRevisions: []
});
const nitrogen = dose => ({product: 'Ammonitrate 33,5', dose, doseUnit: 'kg/ha', bearing: true});

// Calendrier des travaux de la ferme : [date, parcelle, travail, personne, heure, compléments]. Passé la date de
// référence un travail est terminé ; il est à faire le jour même et les dix jours suivants, inconnu au-delà.
const CALENDAR = [
  ['2026-08-27', 'La Côte', 'Semis colza', 'Paul', ''],
  ['2026-09-10', 'La Verchère', 'Fauche', 'Léa', ''],
  ['2026-09-24', 'Champ du Bief', 'Épandage fumier', 'Karim', '', {product: 'Fumier de bovins', dose: 25, doseUnit: 't/ha'}],
  ['2026-09-28', 'Les Noues', 'Déchaumage', 'Paul', ''],
  ['2026-10-14', 'Les Noues', 'Semis blé', 'Paul', '08:30'],
  ['2026-10-15', 'Les Brosses', 'Semis orge', 'Léa', '09:00'],
  ['2026-10-16', 'Les Charmes', 'Semis triticale', 'Karim', '09:00'],
  ['2026-10-19', 'La Fontaine', 'Semis blé', 'Paul', '08:30'],
  ['2026-10-21', 'Le Pré Bas', 'Ébousage', 'Karim', ''],
  ['2026-11-09', 'Grand Champ', 'Labour', 'Paul', ''],
  ['2026-11-12', 'Le Moulin', 'Labour', 'Léa', ''],
  ['2026-12-03', 'Le Grand Pré', 'Taille des haies', 'Karim', ''],
  ['2027-01-14', 'Champ du Bief', 'Labour', 'Paul', '08:30'],
  ['2027-01-20', 'La Croix', 'Analyse de sol', 'Léa', ''],
  ['2027-02-18', 'La Côte', 'Fertilisation', 'Paul', '', nitrogen(180)],
  ['2027-02-24', 'Les Noues', 'Fertilisation', 'Léa', '', nitrogen(150)],
  ['2027-02-25', 'La Fontaine', 'Fertilisation', 'Léa', '', nitrogen(150)],
  ['2027-02-26', 'Les Brosses', 'Fertilisation', 'Léa', '', nitrogen(140)],
  ['2027-03-11', 'La Côte', 'Pulvérisation', 'Paul', '', spray('Protecol', '9990014', 0.2, 'L/ha', 'Charançon de la tige', '32', '07:10', '08:25')],
  ['2027-03-17', 'Les Noues', 'Pulvérisation', 'Paul', '', spray('Désherbex', '9990023', 1.2, 'L/ha', 'Vulpin', '29', '07:40', '09:05')],
  ['2027-03-18', 'La Fontaine', 'Pulvérisation', 'Paul', '', spray('Désherbex', '9990023', 1.2, 'L/ha', 'Vulpin', '29', '07:15', '08:50')],
  ['2027-03-24', 'Les Brosses', 'Pulvérisation', 'Léa', '', spray('Fongix', '9990001', 0.8, 'L/ha', 'Helminthosporiose', '31', '18:20', '19:00')],
  ['2027-03-26', 'La Côte', 'Fertilisation', 'Paul', '', nitrogen(160)],
  ['2027-04-06', 'Les Noues', 'Pulvérisation', 'Léa', '', {...spray('Fongix', '', 0.8, 'L/ha', 'Septoriose', '32', '07:05', '08:20')}],
  ['2027-04-09', 'Les Charmes', 'Désherbage', 'Paul', '07:30'],
  ['2027-04-13', 'Les Noues', 'Fertilisation', 'Léa', '', nitrogen(180)],
  ['2027-04-20', 'La Croix', 'Semis tournesol', 'Karim', ''],
  ['2027-04-22', 'Grand Champ', 'Semis maïs', 'Paul', ''],
  ['2027-04-26', 'Le Moulin', 'Semis maïs', 'Paul', ''],
  ['2027-04-29', 'Champ du Bief', 'Semis maïs', 'Paul', ''],
  ['2027-05-05', 'Les Teppes', 'Semis soja', 'Karim', ''],
  ['2027-05-21', 'La Verchère', 'Fauche', 'Léa', '10:00'],
  ['2027-05-23', 'La Verchère', 'Pressage', 'Paul', '14:00'],
  ['2027-05-25', 'Grand Champ', 'Désherbage', 'Paul', ''],
  ['2027-07-02', 'Les Brosses', 'Récolte orge', 'Léa', ''],
  ['2027-07-07', 'La Côte', 'Récolte colza', 'Léa', ''],
  ['2027-07-12', 'Les Charmes', 'Récolte triticale', 'Karim', ''],
  ['2027-07-15', 'Les Noues', 'Récolte blé', 'Léa', '13:30'],
  ['2027-07-16', 'La Fontaine', 'Récolte blé', 'Léa', '11:00'],
  ['2027-07-17', 'Les Noues', 'Pressage de la paille', 'Paul', '09:00'],
  ['2027-08-05', 'Les Brosses', 'Déchaumage', 'Paul', ''],
  ['2027-08-17', 'La Fontaine', 'Déchaumage', 'Karim', ''],
  ['2027-08-24', 'Les Noues', 'Déchaumage', 'Paul', '08:00', {endTime: '11:30', done: true}],
  ['2027-08-24', 'Les Brosses', 'Semis colza', 'Léa', '09:30', {endTime: '12:00', done: true}],
  ['2027-08-24', 'Le Pré Bas', 'Clôture réparée', 'Karim', '14:00', {endTime: '16:30', done: true}],
  ['2027-08-26', 'La Verchère', 'Fauche', 'Léa', '10:00'],
  ['2027-08-28', 'La Verchère', 'Pressage', 'Paul', '14:00'],
  ['2027-09-14', 'Champ du Bief', 'Ensilage maïs', 'Léa', ''],
  ['2027-09-27', 'Les Noues', 'Labour', 'Paul', '08:00']
];
// Coût indicatif à l'hectare, par travail.
const COST_PER_HA = [[/Semis/, 95], [/Récolte/, 125], [/Ensilage/, 210], [/Labour/, 82], [/Déchaumage/, 38], [/Fertilisation|Épandage/, 64], [/Pulvérisation|Désherbage/, 58], [/Fauche/, 32], [/Pressage/, 48]];
const campaignOf = iso => { const y = Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) < 8 ? 1 : 0); return `${y}/${String(y + 1).slice(-2)}`; };

// Équipe : trois prénoms à la place des opérateurs de demo-farm.js.
export const SITE_TEAM = Object.freeze(['Paul', 'Léa', 'Karim']);

// Factures : [numéro, client, jours depuis la référence de l'émission, jours d'échéance, lignes, paiements [jours, montant]]
// Lignes : [libellé, quantité, unité, prix unitaire HT, taux de TVA]. Tous les montants sont calculés par documentTotals.
const INVOICES = [
  ['F2026-038', 'demo_c1', -60, -30, [['Terrassement de la plateforme', 13.5, 'h', 75, 20], ['Fourniture de graves 0/31,5', 42, 't', 18.5, 20]], [[-22, 1000]]],
  ['F2026-044', 'demo_c2', -25, 5, [['Ensilage maïs, prestation', 18.2, 'h', 68, 10], ['Transport des balles', 2, 'forfait', 240, 10]], [[-4, 500]]],
  ['F2026-047', 'demo_c3', -50, -20, [['Épandage de fumier', 6.9, 'ha', 42, 20], ['Fauchage des bords de route', 1.4, 'km', 115, 20]], []],
  ['F2027-001', 'demo_c2', -4, 26, [['Semis de maïs, prestation', 8.2, 'ha', 58, 10]], []]
];

const CLIENTS = [
  {id: 'demo_c2', name: 'Gaec des Tilleuls (exemple)', address: 'Le Bourg (adresse fictive)', hectareRate: 58, hourlyRate: 68},
  {id: 'demo_c3', name: 'Commune du Bief (exemple)', address: 'Mairie (adresse fictive)', hourlyRate: 75, hectareRate: 42}
];

// Troupeau : 24 vaches au Pré Bas, 18 génisses au Grand Pré, deux vêlages prévus (Marguerite, Bella).
const ANIMALS = [
  ['a1', 'FR0100000101', 'Marguerite', 'F', 'Montbéliarde', '2021-03-02'],
  ['a2', 'FR0100000102', 'Bella', 'F', 'Montbéliarde', '2021-03-02'],
  ['a3', 'FR0100000103', 'Hercule', 'M', 'Montbéliarde', '2024-05-14']
];
// Soins : [jours depuis la référence, nature, médicament, animal, nombre, voie, attente viande, attente lait, dose].
const CARE = [
  [-3, 'treatment', 'Antibiotique intramammaire', 'Bella', 1, 'Intramammaire', 10, 5, '1 seringue'],
  [-16, 'treatment', 'Vermifuge', '', 18, 'Pour-on (cutanée)', 28, null, '50 mL'],
  [-41, 'treatment', 'Anti-inflammatoire', 'Marguerite', 1, 'Injectable sous-cutanée', 15, 4, '20 mL'],
  [-150, 'prophylaxis'], [-210, 'visit']
];
// Matériel : [id, nom, marque, compteur, entretien dû au compteur, coût horaire, largeur, emplacement].
const MACHINES = [
  ['demo_m1', 'Tracteur 150 ch', 'T150', 4820, 4850, 38, 3, 'Hangar'],
  ['demo_m3', 'Tracteur 100 ch', 'T100', 7340, 7600, 29, null, 'Hangar'],
  ['demo_m2', 'Pelle mécanique 14 t', 'P14', 2310, 2500, 62, null, 'Cour'],
  ['demo_m4', 'Pulvérisateur 24 m', 'V24', 610, 700, 18, 24, 'Local phyto'],
  ['demo_m5', 'Semoir combiné 3 m', 'S300', 890, 1000, 22, 3, 'Hangar']
];
// Trésorerie : [libellé, montant, sens, rythme, décalage en mois du premier flux].
const CASH = [
  ['Vente du lait', 7400, '+', 'mensuelle', 0], ['Aliments et vétérinaire', 1650, '-', 'mensuelle', 0], ['Annuités', 2150, '-', 'mensuelle', 0],
  ['Semences et engrais', 5200, '-', 'annuelle', 2], ['Assurances', 1900, '-', 'trimestrielle', 1], ['MSA', 2600, '-', 'trimestrielle', 2],
  ['Vente de blé et colza', 16800, '+', 'annuelle', 7], ['Aides PAC', 14200, '+', 'annuelle', 9], ['Remplacement du semoir', 18500, '-', 'annuelle', 4]
];

export function buildSiteFarm(ref = '2027-01-12', {preferences = {}} = {}) {
  const base = refMs(ref), at = n => base + n * DAY, iso = n => isoAt(at(n));
  const state = buildDemoFarm(ref, {preferences});
  const meta = (id, n = -60) => ({id, createdAt: at(n), updatedAt: at(n), deletedAt: null, version: 1, source: 'local', sourceId: null});

  // Démonstration sans espace « démonstration » : la ferme est une exploitation locale ordinaire.
  state.preferences.workspaceId = '';
  state.metadata.demo = false;
  state.exploitation = {...state.exploitation, nom: 'Ferme des Saules', commune: 'Montrevel-en-Bresse', invoicing: {vatRate: 20, siret: '00000000000000'}};


  // Parcelles : contours, surfaces et cultures de la campagne en cours ; assolement des deux précédentes.
  const now = CAMPAIGNS.indexOf(campaignOf(ref));
  state.parcelles = state.parcelles.map((parcel, i) => {
    const [nom, surfaceHa, cultures, ring] = FIELDS[i];
    if (nom !== parcel.nom) throw new Error(`rang inattendu : ${nom}`);
    return {...parcel, surfaceHa, culture: cultures[now], bio: false, notes: '', geometry: {type: 'Polygon', coordinates: [[...ring, ring[0]]]}};
  });
  const parcelOf = Object.fromEntries(state.parcelles.map(parcel => [parcel.nom, parcel]));
  state.rotations = state.rotations.map(r => {
    const field = FIELDS[Number(r.parcelId.slice(-2)) - 1];
    return {...r, culture: field[2][CAMPAIGNS.indexOf(r.campaignId)] || r.culture};
  });

  // Travaux : récoltes des campagnes passées, puis le calendrier jusqu'à dix jours après la référence.
  const past = FIELDS.flatMap(([name, , cultures], i) => cultures.slice(0, now).flatMap((culture, k) => {
    if (isGrass(culture) || CAMPAIGNS[k] === '2026/27') return [];
    const late = /Maïs|Soja|Tournesol/.test(culture), year = 2025 + k;
    return [[`${year}-${late ? '10' : '07'}-${pad(5 + i)}`, name, `Récolte ${culture.toLowerCase()}`, SITE_TEAM[i % 3], '']];
  }));
  state.interventions = [...past, ...CALENDAR].filter(([date]) => date <= iso(10)).map(([date, name, type, operator, startTime, extra = {}], i) => {
    const {done, bearing, ...fields} = extra, parcel = parcelOf[name], finished = date < ref || Boolean(done);
    const cost = Math.round((COST_PER_HA.find(([re]) => re.test(type))?.[1] || 20) * parcel.surfaceHa);
    return {
      ...meta(`demo_w${pad(i + 1)}`, -60), parcelId: parcel.id, type, date, plannedDate: date, status: finished ? 'Terminé' : 'À faire', campaignId: campaignOf(date),
      operator, assigneeName: done ? operator : '', startTime, surfaceWorked: parcel.surfaceHa, cost, machineCost: Math.round(cost * 0.4), inputCost: 0, operatorCost: 0, otherCost: 0, fuelCost: 0,
      equipmentId: /Récolte|Ensilage|Clôture|Analyse|Taille/.test(type) ? null : 'demo_m1', culture: parcel.culture, doseUnit: '', productUnitPrice: null, note: '', ...fields
    };
  });
  state.tasks = [];
  state.observations = [];
  state.preferences.teamPeople = [...SITE_TEAM];

  // Clients.
  state.clients = [...state.clients, ...CLIENTS.map(c => ({...meta(c.id, -300), contact: '', phone: '', email: '', note: 'Client fictif.', tonneRate: null, ...c, name: c.name}))];

  // Factures : une seule collection (integrationImports, farmKind « invoice »), totaux calculés par le moteur.
  const invoices = INVOICES.map(([number, clientId, issue, due, lines, payments], i) => {
    const client = state.clients.find(c => c.id === clientId);
    const doc = {
      id: `demo_inv${i + 1}`, farmKind: 'invoice', docType: 'facture', number, status: 'emise', clientId, clientName: client.name,
      issueDate: iso(issue), dueDate: iso(due), paymentTerms: '30 jours', vatExemption: '', discount: null, shipping: null,
      lines: lines.map(([label, quantity, unit, unitPrice, vatRate]) => ({kind: 'item', label, quantity, unit, unitPrice, vatRate, date: iso(issue), source: null})),
      payments: payments.map(([n, amount], k) => ({id: `demo_pay${i + 1}_${k}`, date: iso(n), amount, method: 'virement', reference: '', at: at(n)})),
      ...meta(`demo_inv${i + 1}`, issue)
    };
    doc.totals = documentTotals(doc);
    return doc;
  });
  state.integrationImports = [...(state.integrationImports || []), ...invoices];

  // Troupeau : deux lots au pré, trois animaux suivis, deux vêlages à venir (gestation de 283 jours, comme herd.js).
  const lot = (id, name, field, type, count, from, to = null) => ({...meta(id, from), nom: name, parcelId: parcelOf[field].id, animalType: type, animalsCount: count, startDate: iso(from), endDate: to === null ? null : iso(to), note: name});
  state.grazingSessions = [
    lot('demo_gv1', 'Vaches laitières', 'Le Pré Bas', 'Vaches', 24, -12), lot('demo_g1', 'Génisses', 'Le Grand Pré', 'Génisses', 18, -5),
    lot('demo_g2', 'Génisses', 'Sous le Bois', 'Génisses', 18, -19, -5)
  ];
  state.animals = ANIMALS.map(([id, nationalId, name, sex, breed, birth]) => ({...meta(id, -900), nationalId, name, sex, breed, birthDate: birth, entryDate: birth, origin: 'birth', sessionId: sex === 'F' ? 'demo_gv1' : ''}));
  state.animalEvents = [
    {...meta('demo_ev1', -300), animalId: 'a1', kind: 'insemination', date: iso(5 - 283)},
    {...meta('demo_ev2', -300), animalId: 'a2', kind: 'insemination', date: iso(9 - 283)}
  ];
  // Aucun soin en cours avant le printemps 2027 : l'accueil d'octobre s'ouvre sans alerte.
  state.vetTreatments = CARE.filter(([, kind]) => kind !== 'treatment' || ref >= '2027-05-01').map(([n, kind, medicine, animal, count, route, meat, milk, dose], i) => ({
    ...meta(`demo_vt${i + 1}`, n), date: iso(n), veterinarian: 'Cabinet des Prés (exemple)', note: '', cost: null,
    ...normalizeTreatment({kind, date: iso(n), medicine, animal, animalCount: count, route, withdrawalMeatDays: meat, withdrawalMilkDays: milk, species: 'Bovins',
      veterinarian: 'Cabinet des Prés (exemple)', lotLabel: animal ? '' : 'Génisses', dose: dose ? Number.parseFloat(dose) : null, doseUnit: dose ? dose.replace(/^[\d.]+ /, '') : '', prescriptionNumber: medicine ? `ORD-${pad(i + 11)}` : ''})
  }));

  // Matériel : compteurs et prochain entretien.
  state.materiels = MACHINES.map(([id, nom, model, currentMeter, maintenanceDue, hourlyCost, workingWidthM, location]) => ({
    ...state.materiels[0], ...meta(id, -300), nom, brand: 'Exemple', model, currentMeter, maintenanceDue, hourlyCost, workingWidthM, location, note: ''
  }));

  // Trésorerie : solde de départ et échéancier (les aides PAC y sont déjà : celles de la démonstration sont retirées).
  delete state.preferences.pacAidsHa;
  const month = n => { const t = Number(ref.slice(0, 4)) * 12 + Number(ref.slice(5, 7)) - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
  state.preferences.treasury = {openingBalance: 14600, updatedAt: at(-2), items: CASH.map(([label, amount, sign, periodicity, n], i) => ({id: `ech${i + 1}`, label, amount, sign, periodicity, startMonth: month(n)}))};

  // Travaux publics : une plateforme en cours, un chemin à venir.
  const log = (n, hours, volumeM3, tonnage, note) => ({id: `demo_tplog${-n}`, date: iso(n), equipmentId: 'demo_m2', operator: 'Karim', hours, volumeM3, tonnage, note, createdAt: at(n), updatedAt: at(n), deletedAt: null});
  state.chantiers = [
    {...state.chantiers[0], status: 'En cours', operator: 'Karim', plannedDate: iso(-6), note: 'Plateforme de stockage, 600 m² environ.', tpLogs: [
      log(-6, 7.5, 180, null, 'Décapage de la terre végétale.'), log(-5, 8, 210, null, 'Terrassement en déblai.'), log(-2, 6.5, null, 42, 'Mise en place des graves.'), log(-1, 7, null, 38, 'Compactage et réglage.')]},
    {...state.chantiers[0], ...meta('demo_tp2', -8), type: 'Reprofilage d’un chemin', address: 'Chemin du Bief', status: 'Planifié', clientId: 'demo_c3', operator: 'Karim', plannedDate: iso(6), note: '', tpLogs: []}
  ];

  // Aucune astuce, aucune nouveauté, aucune notification.
  state.preferences = {...state.preferences, onboardingComplete: true, gettingStartedHidden: true, notificationsEnabled: false};
  return state;
}

// Données des cours (Marchés) : séries de la Commission fictives mais plausibles, sur sept ans, jusqu'à la référence.
// Le générateur est déterministe : même date, mêmes courbes.
export function marketSeries(ref = '2026-12-18') {
  const WEEKS = 364, end = refMs(ref);
  const rnd = (() => { let x = 20261218; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; })();
  // Cours hebdomadaires : tendance, saison et bruit, arrondis à l'euro.
  const weekly = (start, step, season = 0) => {
    const out = [];
    for (let w = 0; w < WEEKS; w++) {
      const date = isoAt(end - (WEEKS - 1 - w) * 7 * DAY);
      // Saison calée sur l'année (creux à la moisson), lente ondulation des marchés, bruit de la semaine.
      const t = (Date.parse(date) - Date.UTC(2020, 6, 15)) / (365.25 * DAY);
      const value = start + step * (w - WEEKS + 104) - season * Math.cos(t * 2 * Math.PI) + 14 * Math.sin(t * 1.35 + start) + (rnd() - 0.5) * 5;
      out.push({date, value: Math.round(value * 100) / 100});
    }
    return out;
  };
  return {
    weekly,
    // Commission européenne : rows au format de l'API (prix en « €214,50 », dates JJ/MM/AAAA).
    cerealRows: () => [
      ['Milling wheat', 'Rouen', 214, 8], ['Milling wheat', 'La Pallice', 219, 6], ['Feed barley', 'Rouen', 196, 7], ['Feed maize', 'Bordeaux', 206, 5], ['Feed maize', 'Rhin', 201, 5], ['Durum wheat', 'La Pallice', 262, 4]
    ].flatMap(([productName, marketName, base, step]) => weekly(base, step / 52, 9).map(p => {
      const [y, m, d] = p.date.split('-');
      return {memberStateCode: 'FR', productName, marketName, beginDate: `${d}/${m}/${y}`, price: `€${p.value.toFixed(2).replace('.', ',')}`};
    })),
    fertiliserRows: () => [['N (Nitrogen)', 'Nitrogen'], ['P (Phosphorus)', 'Phosphate'], ['K (Potash)', 'Potash']].flatMap(([product], k) => Array.from({length: 84}, (_, m) => {
      const d = new Date(Date.UTC(Number(ref.slice(0, 4)), Number(ref.slice(5, 7)) - 84 + m, 1));
      return {product, year: d.getUTCFullYear(), month: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()], price: String(Math.round((560 - k * 110 + 60 * Math.sin(m / 9 + k) + (rnd() - 0.5) * 20) * 100) / 100)};
    }))
  };
}

// Prévisions météo fictives au format Open-Meteo (hourly, daily, current) pour la date de référence. Temps sec et
// doux en octobre, ensoleillé en juillet ; une fenêtre favorable aux traitements le lendemain (vent faible, sans pluie).
export function weatherJson(ref = '2026-10-14', {temp = 15, rainDay = -1} = {}) {
  const base = refMs(ref), daily ={time: [], temperature_2m_min: [], temperature_2m_max: [], precipitation_sum: [], precipitation_probability_max: [], wind_speed_10m_max: [], wind_gusts_10m_max: [], weather_code: []};
  const hourly = {time: [], temperature_2m: [], relative_humidity_2m: [], precipitation_probability: [], precipitation: [], wind_speed_10m: [], wind_gusts_10m: [], wind_direction_10m: [], cloud_cover: [], dew_point_2m: [], soil_temperature_0cm: []};
  for (let d = 0; d < 7; d++) {
    const rain = d === rainDay;
    const min = temp - 5 + (d % 3), max = temp + 4 - (d % 2);
    daily.time.push(isoAt(base + d * DAY)); daily.temperature_2m_min.push(min); daily.temperature_2m_max.push(max);
    daily.precipitation_sum.push(rain ? 6.4 : 0); daily.precipitation_probability_max.push(rain ? 70 : 5);
    daily.wind_speed_10m_max.push(rain ? 22 : 11 + d); daily.wind_gusts_10m_max.push(rain ? 38 : 20 + d); daily.weather_code.push(rain ? 61 : [1, 0, 2, 3, 1, 0, 2][d]);
    for (let h = 0; h < 24; h++) {
      const day = isoAt(base + d * DAY), t = min + (max - min) * Math.max(0, Math.sin(((h - 6) / 12) * Math.PI));
      hourly.time.push(`${day}T${pad(h)}:00`); hourly.temperature_2m.push(Math.round(t * 10) / 10);
      hourly.relative_humidity_2m.push(rain ? 88 : 62 + (h < 8 ? 12 : 0)); hourly.precipitation_probability.push(rain ? 70 : 5);
      hourly.precipitation.push(rain && h > 8 && h < 16 ? 0.8 : 0); hourly.wind_speed_10m.push(rain ? 20 : 9 + (h % 5));
      hourly.wind_gusts_10m.push(rain ? 36 : 18); hourly.wind_direction_10m.push(240); hourly.cloud_cover.push(rain ? 90 : 25 + (h % 4) * 5);
      hourly.dew_point_2m.push(Math.round((min - 3) * 10) / 10); hourly.soil_temperature_0cm.push(Math.round((temp - 2) * 10) / 10);
    }
  }
  const current = {time: `${isoAt(base)}T08:00`, temperature_2m: hourly.temperature_2m[8], relative_humidity_2m: 66, wind_speed_10m: 10, precipitation: 0, cloud_cover: 25, weather_code: 1};
  return {latitude: 46.33, longitude: 5.13, timezone: 'Europe/Paris', place: 'Montrevel-en-Bresse', current, hourly, daily};
}

// Fil d'actualités fictif (RSS 2.0) : titres inventés, sans lien réel. Le relais n'est qu'une adresse interceptée.
export function newsFeedXml(ref = '2026-12-18') {
  const items = [
    ['Campagne 2027 : calendrier des aides couplées publié', 'Les dates de dépôt de la déclaration de surfaces pour les aides couplées sont fixées par arrêté.', 0],
    ['Engrais : les prix restent élevés en fin d’année', 'Les cotations des engrais azotés se stabilisent au-dessus de leur moyenne décennale.', 1],
    ['Sécheresse : bilan hydrique des sols de Bresse', 'Les réserves utiles du printemps sont revenues à un niveau proche de la normale.', 2],
    ['Haies et bocage : appel à projets pour la plantation', 'Les exploitations peuvent candidater pour la plantation et l’entretien de haies.', 3],
    ['Colza : semis d’automne en avance dans l’Ain', 'Les conditions du mois de septembre ont permis des levées régulières.', 4]
  ];
  const base = refMs(ref);
  const rows = items.map(([title, summary, n]) => `<item><title>${title}</title><link>https://exemple.invalid/actus/${n + 1}</link><pubDate>${new Date(base - n * DAY).toUTCString()}</pubDate><description>${summary}</description></item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Actualités fictives</title>${rows}</channel></rss>`;
}
