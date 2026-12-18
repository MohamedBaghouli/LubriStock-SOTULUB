// Appliquer le choix enregistré avant le premier affichage.
try {
  document.documentElement.dataset.mode = localStorage.getItem('lubristock-mode') === 'dark' ? 'dark' : 'light';
} catch {
  document.documentElement.dataset.mode = 'light';
}
