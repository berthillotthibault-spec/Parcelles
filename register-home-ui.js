// Accueil : carte « Registre 2027 », seulement quand il reste quelque chose à faire (règles dans register-gaps.js).
// Chargée au repos, pour une ferme qui a noté des traitements.
import {registerHome} from './register-gaps.js';
import {renderHomeNotice} from './home-notice.js';

export function renderRegisterHome(state, {today, allowed = true}) {
  const card = allowed ? registerHome(state, {today}) : null;
  renderHomeNotice({boxId: 'home-register', key: 'parcelles:registre-plus-tard', label: 'Registre phytosanitaire', action: 'open-legal-register',
    card: card && {...card, id: `${card.kind}-${card.year}`}, data: {year: card?.year ?? ''}});
}
