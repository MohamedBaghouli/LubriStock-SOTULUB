// Coordonnées du filet dans la photo originale (hauteur, axe, demi-largeur).
const profil = [
  [1010, 529, 78], [1150, 465, 71], [1290, 438, 79], [1430, 441, 102],
  [1550, 471, 116], [1700, 553, 147], [1800, 625, 175], [1930, 729, 188],
  [2050, 789, 180], [2200, 888, 185], [2340, 924, 193], [2480, 925, 210],
  [2620, 883, 243], [2720, 853, 278],
];

const cadre = document.querySelector('figure');
const scene = cadre.querySelector('svg');
const lueur = document.querySelector('#lueur');
const photo = document.querySelector('#bidon');
const front = document.querySelector('#front');
const reflets = document.querySelector('#reflets');
const minimiser = matchMedia('(prefers-reduced-motion: reduce)');

function verser() {
  if (!scene.clientHeight) return;
  const parcours = document.documentElement.scrollHeight - innerHeight;
  const avance = minimiser.matches || parcours <= 0 ? 1 : Math.min(1, Math.max(0, scrollY / parcours));
  // La pointe doit atteindre le bord du cadre à la fin de la lecture,
  // même quand la photo est recadrée en bandeau sur mobile.
  const bas = (cadre.clientHeight - scene.getBoundingClientRect().top) / scene.clientHeight * 2720;
  const y = 1080 + (Math.min(2720, bas) - 1080) * avance;
  const i = profil.findIndex(([h]) => h >= y);
  const [h, x, r] = profil[i - 1];
  const [h2, x2, r2] = profil[i];
  const t = (y - h) / (h2 - h);
  const centre = x + (x2 - x) * t;
  const rayon = r + (r2 - r) * t;
  const position = `translate(${centre} ${y}) scale(${rayon})`;
  front.setAttribute('transform', position);
  reflets.setAttribute('transform', position);
  lueur.setAttribute('stroke-dashoffset', String(-2000 * avance));
  photo.setAttribute('transform', `rotate(${7 * (1 - avance)} 570 920)`);
}

let attente = false;
function actualiser() {
  if (attente) return;
  attente = true;
  requestAnimationFrame(() => {
    attente = false;
    verser();
  });
}
function adapterMouvement() {
  if (minimiser.matches) removeEventListener('scroll', actualiser);
  else addEventListener('scroll', actualiser, { passive: true });
  verser();
}
addEventListener('pageshow', actualiser);
addEventListener('resize', actualiser);
minimiser.addEventListener('change', adapterMouvement);
adapterMouvement();
