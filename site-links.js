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

// Lit ?ouvrir= : renvoie la cible connue (ou null) et l'adresse nettoyée (autres paramètres et ancre gardés).
export function readLink(href) {
  const url = new URL(href);
  const what = url.searchParams.get('ouvrir');
  if (what === null) return null;
  url.searchParams.delete('ouvrir');
  return {what, target: Object.hasOwn(LINK_TARGETS, what) ? LINK_TARGETS[what] : null, clean: `${url.pathname}${url.search}${url.hash}`};
}

export function openFromLink({openHelp, openDiscovery, doc = document, win = window, delay = 600}) {
  const link = readLink(win.location.href);
  if (!link) return null;
  win.history.replaceState(win.history.state, '', link.clean);
  const [kind, value] = link.target || [];
  if (!kind) return link;
  win.setTimeout(() => {
    if (kind === 'help') openHelp(value);
    else if (kind === 'discovery') openDiscovery();
    else {
      // Même chemin qu'un vrai toucher : bouton temporaire traité par le délégué de clics de l'appli.
      const button = Object.assign(doc.createElement('button'), {type: 'button', hidden: true});
      button.dataset.action = value;
      doc.body.append(button);
      button.click();
      button.remove();
    }
  }, delay);
  return link;
}
