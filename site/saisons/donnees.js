// Section « Vos données » : le dessin montre ce que dit la ligne qui passe à sa hauteur (styles : .donnees[data-etat]).
/** Observe les lignes ; celle qui coupe le repère de lecture donne son état au dessin. */
export function mountData(section) {
  const rows = [...section.querySelectorAll('dl > [data-etat]')], tall = matchMedia('(max-width: 47rem), (orientation: portrait)');
  let eye = null;
  function watch() {
    eye?.disconnect();
    // En portrait, le dessin occupe le haut de l'écran : le repère descend sous lui.
    const line = tall.matches ? 64 : 56;
    eye = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) section.dataset.etat = e.target.dataset.etat; }, {rootMargin: `-${line}% 0px -${99 - line}% 0px`});
    rows.forEach(row => eye.observe(row));
  }
  section.dataset.etat = rows[0].dataset.etat;
  tall.addEventListener('change', watch);
  watch();
}
