/**
 * Métadonnées SEO partagées par le portail.
 *
 * L'origine de production peut être surchargée avec VITE_SITE_URL lors du
 * build. Par défaut on utilise le domaine public déjà configuré dans
 * capacitor.config.json pour l'application Android.
 */
export const SITE_URL = String(import.meta.env?.VITE_SITE_URL || 'https://qcm-app.duckdns.org')
  .trim()
  .replace(/\/+$/, '');

export const SITE_TITLE = 'QCM App · Plateforme d’évaluation QCM en ligne';

export const DEFAULT_DESCRIPTION =
  'QCM App : évaluations QCM chronométrées, corrections détaillées, rattrapages et emploi du temps public pour les étudiants.';

export const OG_IMAGE = `${SITE_URL}/og-image.png`;

/** Descriptions uniques par page : évite la "description en double". */
export const SEO_DESCRIPTIONS = {
  Accueil:
    'Préparez et passez vos QCM en ligne sur QCM App : épreuves chronométrées, corrections détaillées, rattrapages et planning public.',
  Connexion:
    'Connectez-vous à votre compte étudiant QCM App pour consulter vos UE, passer vos épreuves et suivre vos résultats.',
  Inscription:
    'Créez votre compte étudiant QCM App en quelques minutes pour accéder aux QCM, aux ressources de cours et à votre planning.',
  'Mot de passe oublié':
    'Récupérez l’accès à votre compte étudiant QCM App et reprenez vos révisions et évaluations en ligne.',
  'Emploi du temps':
    'Consultez le planning public des QCM et évaluations QCM App : épreuves à venir, en cours et passées, sans connexion.',
  'Mon espace étudiant':
    'Votre espace QCM App : Unités d’enseignement, résultats, rattrapages, ressources et tuteur IA de révision.',
  'Mes UE':
    'Parcourez vos Unités d’enseignement QCM App : cours, épreuves, corrections et ressources regroupés par matière.',
  'Ressources de cours':
    'Consultez et partagez les supports de cours de votre filière sur QCM App pour produire ensemble vos QCM et exercices.',
  "Générateur d'exercices":
    'Générez des exercices de révision à partir de vos cours et corrigez-les avec le tuteur IA intégré à QCM App.',
  'Générateur d’exercices':
    'Générez des exercices de révision à partir de vos cours et corrigez-les avec le tuteur IA intégré à QCM App.',
  "Contacter l'administration":
    'Contactez l’administration de QCM App pour signaler un problème, proposer une amélioration ou poser une question.',
  'Contacter l’administration':
    'Contactez l’administration de QCM App pour signaler un problème, proposer une amélioration ou poser une question.',
  Administration:
    'Espace d’administration QCM App : gestion des étudiants, des QCM, des résultats et des paramètres de la plateforme.',
  'Page introuvable':
    'La page demandée est introuvable sur QCM App. Revenez à l’accueil ou consultez le planning public des évaluations.',
  'UI Kit': 'Aperçu du système de design et des composants partagés de QCM App.',
  Correction:
    'Consultez la correction détaillée de votre épreuve QCM sur QCM App : bonnes réponses, note et explications.',
  UE: 'Retrouvez les cours, QCM, corrections et ressources de cette Unité d’enseignement sur QCM App.'
};

/**
 * Retrouve une description à partir du titre, y compris les titres dynamiques
 * comme « UE MAT101 » ou « Correction · quiz-id ».
 */
export function descriptionForTitle(title = '') {
  const exact = SEO_DESCRIPTIONS[title];
  if (exact) return exact;
  const prefix = Object.keys(SEO_DESCRIPTIONS)
    .sort((a, b) => b.length - a.length)
    .find(key => String(title).startsWith(key));
  return prefix ? SEO_DESCRIPTIONS[prefix] : DEFAULT_DESCRIPTION;
}
