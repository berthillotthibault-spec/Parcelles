// 10.59 : liens du site vitrine (site/) vers l'appli : ?ouvrir=<écran> ouvre l'écran voulu au lancement, puis le
// paramètre est retiré de l'adresse. Chargé à la demande par app.js, seulement si l'adresse le contient.
// Valeur : 'help' (centre d'aide, guide facultatif), 'discovery' (Découverte), sinon une action du délégué de clics (data-action).
// 'exemple' (10.62.7) ouvre la ferme d'exemple, dans son espace à part : les données réelles ne sont ni lues ni écrites.
export const LINK_TARGETS = Object.freeze({
  aide: ['help', ''],
  support: ['help', 'support'],
  decouverte: ['discovery'],
  exemple: ['action', 'open-demo'],
  suggestions: ['action', 'open-suggestions'],
  forfaits: ['action', 'open-pricing']
});

// 10.62.10 : ?ouvrir=exemple&ecran=<nom> ouvre un écran précis de la ferme d'exemple. Valeur : attributs data-* du bouton
// qui l'ouvre dans l'appli, ou `hash`, son adresse. Liste fermée : un écran inconnu laisse simplement sur l'accueil de la ferme d'exemple.
export const DEMO_SCREENS = Object.freeze({
  saisie: {action: 'new-work'},
  travaux: {view: 'work'},
  carte: {view: 'map'},
  parcelles: {view: 'parcels'},
  parcelle: {hash: '#parcel/demo_p01/activity'},
  facturation: {action: 'open-invoices', tab: 'suivi'},
  registre: {action: 'open-phyto-register'},
  azote: {action: 'open-nitrogen'},
  troupeau: {action: 'open-herd-view'},
  sante: {action: 'open-herd-health'},
  materiel: {action: 'materiel-engins'},
  tresorerie: {action: 'open-treasury'},
  marches: {action: 'open-markets'},
  chantiers: {action: 'open-public-works'}
});

// Lit ?ouvrir= : renvoie la cible connue (ou null) et l'adresse nettoyée (autres paramètres et ancre gardés).
export function readLink(href) {
  const url = new URL(href);
  const what = url.searchParams.get('ouvrir'), wanted = url.searchParams.get('ecran');
  if (what === null) return null;
  url.searchParams.delete('ouvrir');
  const screen = what === 'exemple' && Object.hasOwn(DEMO_SCREENS, wanted || '') ? DEMO_SCREENS[wanted] : null;
  if (what === 'exemple') url.searchParams.delete('ecran');
  return {what, target: Object.hasOwn(LINK_TARGETS, what) ? LINK_TARGETS[what] : null, ...(screen ? {screen} : {}), clean: `${url.pathname}${url.search}${url.hash}`};
}

// Même chemin qu'un vrai toucher : bouton temporaire traité par le délégué de clics de l'appli.
function press(doc, data) {
  const button = Object.assign(doc.createElement('button'), {type: 'button', hidden: true});
  Object.assign(button.dataset, data);
  doc.body.append(button);
  button.click();
  button.remove();
}

// 10.62.11 : ce que l'appli ouvre d'elle-même en arrivant ne compte pas comme une étape : « précédent » ramène au site en un
// appui. L'arrivée prend fin au premier vrai geste qui suit l'ouverture (jamais au clic simulé de `press`).
const GESTURES = ['pointerdown', 'keydown', 'click'];
function endAtFirstGesture(win, arrival) {
  const end = event => {
    if (!event.isTrusted) return;
    arrival(false);
    for (const type of GESTURES) win.removeEventListener(type, end, true);
  };
  for (const type of GESTURES) win.addEventListener(type, end, true);
}

/**
 * `enterDemo()` : entre dans la ferme d'exemple ; vrai si l'on y est déjà, sinon la page se recharge et l'on repasse ici.
 * `arrival(actif)` : tant que c'est vrai, l'appli remplace l'entrée d'historique au lieu d'en ajouter une.
 */
export function openFromLink({openHelp, openDiscovery, enterDemo, arrival = () => {}, doc = document, win = window, delay = 600}) {
  const link = readLink(win.location.href);
  if (!link) return null;
  // L'ancre est celle du moment : l'appli a pu passer sur son accueil depuis la lecture du lien.
  const clean = () => win.history.replaceState(win.history.state, '', `${link.clean.split('#')[0]}${win.location.hash}`);
  arrival(true);
  // Écran de la ferme d'exemple : l'adresse garde le lien jusqu'à ce que l'on soit dans la ferme, puis l'écran s'ouvre.
  if (link.screen) {
    win.setTimeout(async () => {
      try {
        if (await enterDemo()) { clean(); if (link.screen.hash) win.location.replace(link.screen.hash); else press(doc, link.screen); }
      } finally { endAtFirstGesture(win, arrival); }
    }, delay);
    return link;
  }
  clean();
  const [kind, value] = link.target || [];
  if (!kind) { arrival(false); return link; }
  win.setTimeout(() => {
    if (kind === 'help') openHelp(value);
    else if (kind === 'discovery') openDiscovery();
    else press(doc, {action: value});
    endAtFirstGesture(win, arrival);
  }, delay);
  return link;
}
