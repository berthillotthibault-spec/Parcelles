// @ts-check
// Le brief du matin à écouter (10.68) : ce qu'on dirait dans la cour. La météo, trois travaux au plus, un créneau de
// traitement. Phrases écrites pour l'oreille : ni unité abrégée, ni guillemet. Logique pure ; bouton dans morning-listen-ui.js.
import {agendaDate, dailySituation, isPending, localDay} from './home-priorities.js';
import {frenchClock, todayWindow, weatherAge, weatherFacts, weatherRuleFor} from './home-story.js';

const SHOWN = 3, FROM = 5, TO = 11, WORDS_PER_SECOND = 2.6;
const NUMBERS = ['Aucun', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix'];
const count = n => NUMBERS[n] || String(n);
const clean = value => String(value ?? '').trim();
const lower = text => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1);

/** @param {Date | number} now */
export const isMorning = now => { const h = new Date(now).getHours(); return h >= FROM && h < TO; };

function weatherWords(weather, now) {
  const {state} = weatherAge(weather, now);
  if (state === 'missing') return 'Météo pas encore chargée.';
  if (state !== 'fresh') return 'Météo pas à jour.';
  const facts = weatherFacts(weather, now), parts = [];
  if (facts.hours) parts.push(facts.rainAt === null ? 'Pas de pluie prévue d’ici ce soir' : facts.rainingNow ? 'Il pleut' : `Sec jusqu’à ${frenchClock(facts.rainAt)}`);
  if (facts.wind !== null) parts.push(`vent ${Math.round(facts.wind)} kilomètres à l’heure`);
  if (facts.temperature !== null) parts.push(`${Math.round(facts.temperature)} degrés`);
  return parts.length ? `${parts.join(', ')}.` : 'Météo pas encore chargée.';
}

function entryWords(entry, parcels) {
  const item = entry.item, clock = /^(\d{2}):(\d{2})/.exec(clean(item.startTime));
  const what = lower(clean(entry.kind === 'work' ? item.type || 'Travail' : item.title || 'Tâche')), where = parcels.get(item.parcelId)?.nom;
  const time = clock ? `à ${Number(clock[1])} h${clock[2] === '00' ? '' : ` ${clock[2]}`}, ` : '';
  return `${time}${what}${where ? ` sur ${where}` : ''}`;
}

/** Créneau de traitement du jour : seulement pour une ferme qui traite, et avec une météo fraîche. */
function sprayWords(data, weather, now) {
  const sprays = (data.interventions || []).some(w => !w.deletedAt && (w.isPhytosanitary || weatherRuleFor(w.type) === 'Pulvérisation'));
  if (!sprays || weatherAge(weather, now).state !== 'fresh') return '';
  const slot = todayWindow(weather, 'Pulvérisation', now);
  if (!slot) return 'Pas de créneau favorable pour traiter aujourd’hui.';
  const span = !slot.current ? `de ${frenchClock(slot.start)} à ${slot.endsToday ? frenchClock(slot.end) : 'ce soir'}` : slot.endsToday ? `jusqu’à ${frenchClock(slot.end)}` : 'jusqu’à ce soir';
  return `Pour traiter, créneau favorable ${span}, à confirmer sur place.`;
}

/**
 * @param {any} data @param {any} weather @param {{now?: number, cockpit?: any}} [options]
 * @returns {{text: string, seconds: number}}
 */
export function morningScript(data, weather, {now = Date.now(), cockpit = null} = {}) {
  const date = new Date(now), today = localDay(date), situation = cockpit || dailySituation(data, today);
  const parcels = new Map((data.parcelles || []).filter(p => !p.deletedAt).map(p => [p.id, p])), name = clean(data.preferences?.userName);
  const open = situation.entries.filter(e => isPending(e.item, e.kind)), dayOf = e => clean(agendaDate(e.item, e.kind)).slice(0, 10);
  const hour = e => clean(e.item.startTime) || '99';
  const todays = open.filter(e => dayOf(e) === today).sort((a, b) => hour(a).localeCompare(hour(b))), late = open.filter(e => dayOf(e) && dayOf(e) < today);
  const day = date.toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'}), rest = todays.length - SHOWN;
  const list = todays.slice(0, SHOWN).map(e => entryWords(e, parcels)).join(' ; ');
  const plan = todays.length ? `${count(todays.length)} ${todays.length > 1 ? 'travaux' : 'travail'} aujourd’hui : ${list}${rest > 0 ? `, et ${rest === 1 ? 'un autre' : `${lower(count(rest))} autres`}` : ''}.`
    : 'Rien de prévu aujourd’hui.';
  const behind = late.length === 1 ? `Un travail en retard : ${entryWords(late[0], parcels)}.` : late.length ? `${count(late.length)} travaux en retard.` : '';
  const text = [`Bonjour${name ? ` ${name}` : ''}.`, `${day.charAt(0).toLocaleUpperCase('fr')}${day.slice(1)}.`, weatherWords(weather, now), plan, behind, sprayWords(data, weather, now)]
    .filter(Boolean).join(' ');
  const seconds = Math.min(40, Math.max(10, Math.round(text.split(/\s+/).length / WORDS_PER_SECOND / 5) * 5));
  return {text, seconds};
}
