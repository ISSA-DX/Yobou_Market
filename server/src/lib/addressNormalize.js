// Normalisation d'adresse pour la déduplication (NS-007).
// Deux adresses du même utilisateur sont identiques si leurs champs
// d'identité normalisés sont égaux : on compare en minuscules, sans
// accents, sans ponctuation, espaces contractés. Le téléphone et le
// pin carte ne participent PAS à la clé : corriger son numéro ou
// déplacer son pin ne doit pas créer de doublon.

function fold(value) {
  return String(value || '')
    .normalize('NFD') // sépare les accents…
    .replace(/[\u0300-\u036f]/g, '') // …puis les supprime
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ') // ponctuation -> espace
    .trim()
    .replace(/\s+/g, ' '); // espaces contractés
}

function normalizeAddressKey(addr) {
  return [
    fold(addr.line1),
    fold(addr.neighborhood),
    fold(addr.city),
    fold(addr.state),
    fold(addr.postal),
  ].filter(Boolean).join(' | ');
}

module.exports = { normalizeAddressKey };
