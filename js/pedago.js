// Préparation pédagogique : définitions des fiches (d'après les modèles de l’enseignante)
// et règles de liaison entre programmation, progression, séquence, séance et cahier journal.
import * as store from './store.js';
import * as model from './model.js';

// ───────── Phases de séance : chaque type a ses propres rubriques (modèle « Fiche séance »).
const F = (key, label, placeholder = '', type = 'textarea') => ({ key, label, placeholder, type });
const DUREE = F('duration', 'Durée (min)', '', 'number');
const COMMUNS = [
  F('but', 'But'), F('consigne', 'Consigne exacte à donner'), F('modalite', 'Modalité', 'collectif / oral / ardoise…', 'text'),
  F('enseignant', 'Actions de l’enseignant'), F('eleves', 'Activité attendue des élèves'),
  F('reponses', 'Réponses attendues / éléments à faire émerger'), F('difficultes', 'Difficultés anticipées'),
  F('differenciation', 'Différenciation / rôle AESH'), F('criteres', 'Critères de réussite'),
];
export const PHASE_KINDS = {
  rappel: { label: 'Mise en route / rappel', fields: [DUREE, ...COMMUNS] },
  recherche: { label: 'Recherche / découverte', fields: [DUREE, ...COMMUNS] },
  institution: { label: 'Mise en commun / institutionnalisation', fields: [DUREE, F('but', 'But'), F('relances', 'Questions / relances prévues'),
    F('tableau', 'Ce qu’il faut écrire / afficher au tableau'), F('reponses', 'Réponses attendues'),
    F('trace', 'Trace écrite', 'texte exact ou référence au document'), F('traceLieu', 'Où la trace est-elle collée / copiée ?', 'cahier / partie', 'text'),
    F('differenciation', 'Différenciation')] },
  entrainement: { label: 'Entraînement / application', fields: [DUREE, F('exercices', 'Exercice(s)', 'référence et page vérifiées'), F('consigne', 'Consigne exacte'),
    F('criteres', 'Critères de réussite'), F('correction', 'Correction'), F('differenciation', 'Différenciation', 'quantité, aide, support, manipulation…'),
    F('autonomie', 'Travail d’autonomie si terminé')] },
  bilan: { label: 'Bilan / retour sur l’objectif', fields: [DUREE, F('question', 'Question de bilan', 'Qu’avons-nous appris aujourd’hui ?'),
    F('verification', 'Vérification rapide', 'oral / ardoise / mini-exercice / ticket de sortie'), F('suite', 'Annonce de la suite')] },
  libre: { label: 'Phase libre', fields: [DUREE, ...COMMUNS] },
};
export function defaultPhases() {
  return [['rappel', 5], ['recherche', null], ['institution', null], ['entrainement', null], ['bilan', 5]]
    .map(([kind, duration]) => ({ id: store.uid(), kind, title: '', duration }));
}

// ───────── Déroulés par discipline : noms, ordre et durées des phases propres à une discipline.
// Le modèle de fiche (rubriques, mise en page, impression) ne change pas ; seules les phases sont nommées autrement.
// Déroulés proposés (modifiables : l'enseignante enregistre le sien depuis une fiche) :
export const DEROULES_PROPOSES = [
  { match: /arts plastiques/i, steps: [['libre', 'Installation (espace, ambiance, matériaux à toucher)', null], ['rappel', 'Motivation et incitation (consignes, matériel)', 15],
    ['recherche', 'Pratique', 40], ['institution', 'Verbalisation', 10], ['libre', 'Lien aux œuvres (2 ou 3 œuvres)', 10]] },
  { match: /langue|anglais|english|allemand|espagnol|\blve\b/i, steps: [['rappel', 'Rituels (greetings, date, weather)', 5], ['rappel', 'Réactivation', 5],
    ['recherche', 'Découverte (lexique ou structure)', 10], ['entrainement', 'Entraînement et mémorisation (jeux)', 10], ['institution', 'Production : vers la tâche finale', 10], ['bilan', 'Bilan (What did we learn today?)', 5]] },
  { match: /scien|questionner le monde|technolog/i, steps: [['rappel', 'Situation de départ', 10], ['recherche', 'Mise en hypothèses', 10], ['recherche', 'Investigation', 25],
    ['institution', 'Mise en commun et institutionnalisation', 10], ['entrainement', 'Application dans de nouveaux contextes', 10]] },
];
/** Déroulé d'une discipline : le sien s'il a été enregistré, sinon celui proposé, sinon null. */
export function derouleOf(subject) {
  if (!subject) return null;
  const own = store.getSettings().deroules?.[subject];
  if (Array.isArray(own) && own.length) return { own: true, steps: own.map(x => ({ kind: PHASE_KINDS[x.kind] ? x.kind : 'libre', title: x.title || '', duration: x.duration ?? null })) };
  const p = DEROULES_PROPOSES.find(d => d.match.test(subject));
  return p ? { own: false, steps: p.steps.map(([kind, title, duration]) => ({ kind, title, duration })) } : null;
}
export const proposedDeroule = (subject) => DEROULES_PROPOSES.find(d => d.match.test(subject || '')) || null;
/** Phases d'une nouvelle fiche dans cette discipline (ou selon une trame de la bibliothèque, si elle est choisie). */
export function phasesFor(subject, trameId = null) {
  const t = trameId ? trameById(trameId) : null;
  if (t) return trameSteps(t).map(x => ({ id: store.uid(), ...x }));
  const d = derouleOf(subject);
  return d ? d.steps.map(x => ({ id: store.uid(), kind: x.kind, title: x.title, duration: x.duration })) : defaultPhases();
}

// ───────── Bibliothèque de trames (d'après la bibliothèque de fiches de l'enseignante) : par discipline et par activité,
// les phases d'une séance, les points de vigilance et les objectifs d'une séquence type en 6 séances.
// [type de phase, titre, durée indicative, champs pré-remplis]
const T = (id, label, match, steps, vigilance, seq, opts = {}) => ({ id, label, match, steps, vigilance, seq, ...opts });
export const TRAMES = [
  T('fr-langue', 'Étude de la langue', /fran[cç]ais|grammaire|orthographe|conjugaison|vocabulaire|[ée]tude de la langue/i,
    [['rappel', 'Rappel'], ['recherche', 'Observation du corpus'], ['recherche', 'Manipulation / recherche'], ['institution', 'Mise en commun'], ['institution', 'Institutionnalisation'], ['entrainement', 'Entraînement']],
    'Corpus, manipulations, régularités, métalangage, exemples et contre-exemples.', ['Observer', 'Manipuler', 'Structurer', 'Entraîner', 'Transférer', 'Évaluer']),
  T('fr-lecture', 'Lecture compréhension', /fran[cç]ais|lecture|litt[ée]rature|compr[ée]hension/i,
    [['rappel', 'Mise en projet'], ['recherche', 'Lecture'], ['recherche', 'Recherche / compréhension'], ['institution', 'Échanges et justification'], ['institution', 'Explicitation des stratégies'], ['entrainement', 'Réinvestissement']],
    'Texte, obstacles, implicite, stratégies, justification par indices.', ['Découvrir', 'Comprendre', 'Inférer', 'Justifier', 'Transférer', 'Évaluer']),
  T('fr-ecrit', 'Production écrite', /fran[cç]ais|production|r[ée]daction|[ée]crit/i,
    [['rappel', 'Mise en projet'], ['recherche', 'Planification'], ['entrainement', 'Mise en texte'], ['institution', 'Relecture / retour'], ['entrainement', 'Révision / réécriture'], ['bilan', 'Valorisation / bilan']],
    'Destinataire, genre, consigne, critères, aides, révision et réécriture.', ['Découvrir le genre', 'Planifier', 'Rédiger', 'Relire', 'Réécrire', 'Publier / évaluer']),
  T('fr-oral', 'Oral', /fran[cç]ais|oral|langage/i,
    [['rappel', 'Mise en situation'], ['recherche', 'Préparation'], ['entrainement', 'Production orale'], ['institution', 'Écoute / échanges'], ['institution', 'Retour explicite'], ['entrainement', 'Nouvel essai']],
    'Situation de communication, écoute, tours de parole, critères observables.', ['Diagnostiquer', 'Observer', 'Préparer', 'S’exercer', 'Ajuster', 'Présenter']),
  T('fr-graphisme', 'Écriture / graphisme', /fran[cç]ais|[ée]criture|graphisme/i,
    [['rappel', 'Mise en condition'], ['institution', 'Observation / démonstration'], ['entrainement', 'Entraînement guidé'], ['entrainement', 'Pratique autonome'], ['bilan', 'Retour sur le geste']],
    'Posture, tenue, geste, sens du tracé, lignage et lisibilité.', ['Observer', 'Tracer', 'Automatiser', 'Enchaîner', 'Transférer', 'Évaluer']),
  T('maths', 'Mathématiques', /math|num[ée]ration|calcul|g[ée]om[ée]trie|grandeurs/i,
    [['rappel', 'Rappel / calcul mental si pertinent'], ['recherche', 'Recherche'], ['institution', 'Mise en commun'], ['institution', 'Institutionnalisation'], ['entrainement', 'Entraînement'], ['bilan', 'Bilan']],
    'Problème, procédures, matériel, représentations, erreurs anticipées.', ['Diagnostiquer', 'Découvrir', 'Structurer', 'Entraîner', 'Réinvestir', 'Évaluer']),
  T('sciences', 'Sciences — vivant, matière, objets', /scien|questionner le monde|technolog|le vivant|mati[eè]re/i,
    [['rappel', 'Situation déclenchante'], ['recherche', 'Question / hypothèses'], ['recherche', 'Investigation'], ['institution', 'Résultats'], ['institution', 'Confrontation'], ['institution', 'Structuration / trace']],
    'Question, hypothèses, investigation, résultats, sécurité, trace.', ['Questionner', 'Émettre des hypothèses', 'Investiguer', 'Comparer', 'Structurer', 'Réinvestir']),
  T('histoire', 'Histoire — le temps', /questionner le monde|histoire(?! des arts)|\btemps\b/i,
    [['rappel', 'Rappel / repères'], ['rappel', 'Problématique'], ['recherche', 'Étude de documents'], ['institution', 'Mise en commun'], ['institution', 'Structuration / trace'], ['entrainement', 'Réinvestissement']],
    'Repères temporels, sources, contextualisation, distinction passé-présent.', ['Questionner', 'Observer', 'Situer', 'Comparer', 'Structurer', 'Évaluer']),
  T('geographie', 'Géographie — l’espace', /questionner le monde|g[ée]ographie|espace/i,
    [['rappel', 'Situation de départ'], ['rappel', 'Questionnement'], ['recherche', 'Étude de documents'], ['recherche', 'Localisation / comparaison'], ['institution', 'Mise en commun'], ['entrainement', 'Trace / réinvestissement']],
    'Échelles, cartes, légendes, observation et localisation.', ['Observer', 'Localiser', 'Décrire', 'Comparer', 'Représenter', 'Évaluer']),
  T('emc', 'EMC', /\bemc\b|moral|civique/i,
    [['rappel', 'Situation déclenchante'], ['rappel', 'Questionnement'], ['recherche', 'Réflexion'], ['institution', 'Échange argumenté'], ['institution', 'Synthèse'], ['entrainement', 'Réinvestissement']],
    'Situation concrète, règles du débat, argumentation, distinction opinion/savoir.', ['Questionner', 'Identifier', 'Débattre', 'Argumenter', 'Construire des repères', 'Réinvestir']),
  T('arts', 'Arts plastiques', /arts plastiques|arts visuels/i,
    [['libre', 'Installation'], ['rappel', 'Motivation / incitation', 15], ['recherche', 'Pratique', 40], ['institution', 'Verbalisation', 10], ['libre', 'Lien avec 2–3 œuvres', 10]],
    'Composante plastique, incitation, contraintes matérielles, techniques libres ; œuvres après la pratique.', ['Explorer', 'Expérimenter', 'Diversifier', 'Approfondir', 'Créer', 'Présenter et verbaliser']),
  T('hda', 'Histoire des arts', /arts plastiques|histoire des arts|[ée]ducation musicale|musique/i,
    [['rappel', 'Rencontre avec l’œuvre'], ['libre', 'Expression du ressenti'], ['recherche', 'Observation / description'], ['institution', 'Contextualisation'], ['institution', 'Interprétation'], ['bilan', 'Trace culturelle']],
    'Œuvre, contexte, description, ressenti argumenté, vocabulaire et liens.', ['Rencontrer', 'Décrire', 'Contextualiser', 'Comparer', 'Interpréter', 'Réinvestir']),
  T('chant', 'Musique — chant', /musique|musicale|chant|chorale/i,
    [['rappel', 'Échauffement : posture, respiration, vocalisation'], ['recherche', 'Présentation du chant'], ['libre', 'Code gestuel'], ['entrainement', 'Imitation par phrases'], ['entrainement', 'Entraînement'], ['institution', 'Interprétation'], ['bilan', 'Écoute critique']],
    'Tessiture, note de départ, code gestuel, justesse, rythme ; imitation sans paroles écrites.', ['Découvrir', 'Imiter', 'Enchaîner', 'Mémoriser', 'Interpréter', 'Écouter et ajuster']),
  T('ecoute', 'Musique — écoute', /musique|musicale|[ée]coute/i,
    [['rappel', 'Première écoute'], ['libre', 'Expression du ressenti'], ['recherche', 'Écoute ciblée'], ['recherche', 'Comparaison / repérage'], ['institution', 'Mise en commun'], ['entrainement', 'Réinvestissement']],
    'Extrait, consigne d’écoute, timbre, hauteur, durée, intensité ; références culturelles.', ['Découvrir', 'Discriminer', 'Identifier', 'Comparer', 'Nommer', 'Réinvestir']),
  T('eps', 'EPS — activités', /\beps\b|sport|natation|athl[ée]tisme|jeux collectifs/i,
    [['rappel', 'Échauffement'], ['rappel', 'Situation de référence ou rappel'], ['recherche', 'Situation d’apprentissage 1'], ['entrainement', 'Situation d’apprentissage 2'], ['entrainement', 'Réinvestissement'], ['bilan', 'Retour au calme']],
    'Champ d’apprentissage, dispositif, sécurité active/passive, variables, temps moteur.', ['Diagnostiquer', 'Explorer', 'Progresser', 'Complexifier', 'Réinvestir', 'Évaluer']),
  T('danse', 'EPS — danse', /\beps\b|danse/i,
    [['rappel', 'Mise en disponibilité'], ['recherche', 'Exploration'], ['institution', 'Structuration'], ['entrainement', 'Composition / mémorisation'], ['libre', 'Présentation / observation'], ['bilan', 'Retour au calme']],
    'Inducteur ; corps, espace, temps, énergie, relations ; sécurité physique et affective.', ['Explorer', 'Varier', 'Structurer', 'Composer', 'Répéter', 'Présenter']),
  T('anglais', 'Langues vivantes — 5 phases', /langue|anglais|english|allemand|espagnol|\blve\b/i,
    [['rappel', 'Rituels / réactivation', null, { capacites: 'Écouter, prendre part à un échange' }], ['recherche', 'Découverte / présentation', null, { capacites: 'Comprendre à l’oral' }],
      ['entrainement', 'Appropriation / entraînement', null, { capacites: 'Écouter, répéter, mémoriser' }], ['institution', 'Production / interaction', null, { capacites: 'Parler en continu ou interagir' }],
      ['bilan', 'Bilan / réinvestissement', null, { capacites: 'Mobiliser les acquis ; écrit si pertinent' }]],
    'Priorité à l’oral, modèle sonore, lexique, structures, interaction et culture.', ['Découvrir', 'Comprendre', 'Répéter', 'Interagir', 'Réinvestir', 'Évaluer']),
];
const SHORT = {"sciences": "Sciences", "histoire": "Histoire", "geographie": "Géographie", "chant": "Chant", "ecoute": "Écoute", "eps": "Autres activités", "danse": "Danse", "anglais": "5 phases", "hda": "Histoire des arts", "arts": "Arts plastiques"};
/** Nom court (étiquette) d'une trame. */
export const trameShort = (t) => SHORT[t.id] || t.label;
export const trameById = (id) => TRAMES.find(t => t.id === id) || null;
export const tramesFor = (subject) => (subject ? TRAMES.filter(t => t.match.test(subject)) : []);
export function trameSteps(t) { return t.steps.map(([kind, title, duration = null, extra = {}]) => ({ kind, title, duration, ...extra })); }
/** Trame choisie pour une fiche (les trames sont facultatives : sans choix, la fiche garde les phases de sa discipline). */
export function trameOf(s) { return trameById(s?.trameId) || null; }
/** Renomme les phases d'une fiche selon un déroulé, sans rien perdre : le contenu écrit reste dans chaque phase,
 *  les durées déjà saisies sont gardées, les phases en trop restent à la fin. */
export function applyDeroule(phases = [], steps = []) {
  const out = steps.map((st, i) => phases[i] ? { ...phases[i], kind: st.kind, title: st.title, duration: phases[i].duration ?? st.duration ?? null } : { id: store.uid(), kind: st.kind, title: st.title, duration: st.duration ?? null });
  return [...out, ...phases.slice(steps.length)];
}
export const phaseIsEmpty = (ph) => Object.entries(ph).every(([k, v]) => ['id', 'kind', 'title', 'duration'].includes(k) || v == null || v === '' || (Array.isArray(v) && !v.length));
/** Enregistre (ou oublie, steps = null) le déroulé d'une discipline. */
export async function saveDeroule(subject, phases) {
  const all = { ...(store.getSettings().deroules || {}) };
  if (phases) all[subject] = phases.map(ph => ({ kind: ph.kind, title: ph.title || PHASE_KINDS[ph.kind]?.label || '', duration: ph.duration ?? null })); else delete all[subject];
  await store.setSettings({ deroules: all });
}

// ───────── Modèles de fiche : choisi selon la discipline, modifiable sur chaque fiche.
// « Langues vivantes » reprend la fiche de préparation d'anglais de l'enseignante : thème, objectifs culturels,
// pragmatiques (tâche finale) et linguistiques, déroulement en 4 colonnes, page d'analyse de la séance.
export const FICHE_MODELS = [['classique', 'Classique'], ['lve', 'Langues vivantes (anglais…)']];
const LVE_SUBJECT = /langue|anglais|english|allemand|espagnol|\blve\b/i;
export const modelFor = (subject) => (LVE_SUBJECT.test(subject || '') ? 'lve' : 'classique');
export const modelOf = (s) => (FICHE_MODELS.some(m => m[0] === s?.ficheModel) ? s.ficheModel : modelFor(s?.subject));
export const LVE_OBJECTIFS = [
  F('theme', 'Thème', 'ex. Animals, Christmas, My family…', 'text'),
  F('objCulturels', 'Objectifs culturels'),
  F('tacheFinale', 'Objectifs pragmatiques — tâche finale', 'L’élève sera capable de…'),
];
export const LVE_LINGUISTIQUES = [F('lingLexicaux', 'Lexicaux'), F('lingGrammaticaux', 'Grammaticaux / syntaxe'), F('lingPhonologiques', 'Phonologiques')];
export const COMPETENCES_LANGAGIERES = ['Comprendre l’oral', 'S’exprimer oralement en continu', 'Prendre part à une conversation', 'Lire et comprendre', 'Écrire', 'Découvrir quelques aspects culturels'];
export const LVE_PHASE_FIELDS = [DUREE, F('enseignant', 'Ce que dit la PE', 'phrases exactes en anglais'), F('eleves', 'Ce que font les élèves'),
  F('capacites', 'Capacités mises en œuvre — compétences langagières', COMPETENCES_LANGAGIERES.join(' · ')), F('modalite', 'Modalité', 'collectif / binômes / groupes…', 'text')];
export const LVE_ANALYSE = {
  qualites: [F('anaDisciplinaire', 'Disciplinaire (maîtrise de la LVE)'),
    F('anaDidactique', 'Didactique (contenus disciplinaires)', 'Quelles connaissances faire passer ? Comment les élèves vont-ils les intégrer ? Quel processus d’apprentissage ?'),
    F('anaPedagogique', 'Pédagogique (style d’enseignement)', 'Quelle organisation ? Quelle transmission des savoirs dans la classe ? Quel enchaînement dans les applications ?')],
  methodes: [F('anaImmersion', 'Immersion ?'), F('anaActionnelle', 'Approche actionnelle ?'), F('anaTacheFinale', 'Tâche finale ?'), F('anaAttitude', 'Attitude et performance des élèves ?'),
    F('anaEfficacite', 'Efficacité de la séance ?'), F('anaEvaluation', 'Évaluation ?'), F('anaProlongement', 'Prolongement ?')],
  autre: F('anaCommentaire', 'Autre commentaire'),
};

// ───────── Rubriques de la fiche de séance (hors phases)
export const SESSION_SECTIONS = [
  { title: 'Objectifs et compétences', fields: [
    F('objective', 'Objectif d’apprentissage de la séance', 'formulé avec un verbe observable'),
    F('competencesText', 'Compétence(s) travaillée(s)'),
    F('criteres', 'Critère(s) de réussite annoncé(s) aux élèves'),
    F('prerequis', 'Prérequis mobilisés'),
    F('vocabulaire', 'Vocabulaire / notion'),
    F('problematique', 'Problématique', 'la question posée aux élèves'),
    F('socle', 'Domaine du socle', 'ex. D1 — les langages pour penser et communiquer', 'text'), F('attendus', 'Attendus de fin de cycle'),
    F('interdisciplinarite', 'Interdisciplinarité', '', 'text')] },
  { title: 'Préparation matérielle', fields: [
    F('avant', 'À préparer avant la séance'), F('projeter', 'À projeter'), F('imprimer', 'À imprimer'),
    F('distribuer', 'À distribuer / faire coller', 'quoi ? dans quel cahier ?'), F('cahier', 'Trace et cahier', 'où la trace est copiée ou collée : cahier rouge, petit cahier bleu…', 'text'),
    F('correction', 'Correction', 'collective / individuelle / projetée', 'text')] },
  { title: 'Institutionnalisation, correction et évaluation', fields: [
    F('trace', 'Trace ou synthèse', 'la règle ou le savoir construit, formulé comme les élèves l’écriront'),
    F('correctionAttendue', 'Correction attendue', 'réponses justes, exemples précis'),
    F('evaluation', 'Évaluation', 'ce qui est observé, comment (ardoise, cahier, ticket de sortie…)'),
    F('prolongement', 'Prolongement', 'séance suivante, réinvestissement')] },
];
export const AFTER_FIELDS = [
  { key: 'atteint', label: 'Objectif atteint ?', type: 'select', options: ['', 'oui', 'partiellement', 'non'] },
  F('reussites', 'Réussites observées'), F('erreurs', 'Obstacles rencontrés / erreurs fréquentes'), F('aReprendre', 'Élèves à reprendre'),
  F('remediation', 'Remédiation prévue'), F('modifReuse', 'Modification avant réutilisation'),
];
export const VISIT_CHECKLIST = [
  ['objectif', 'Objectif clair et observable'], ['lien', 'Lien avec la programmation / progression'], ['consignes', 'Consignes écrites à l’avance'],
  ['materiel', 'Matériel prêt'], ['differenciation', 'Différenciation réellement prévue'], ['aesh', 'Rôle éventuel de l’AESH explicité'],
  ['criteres', 'Critères de réussite identifiés'], ['trace', 'Trace écrite prête'], ['correction', 'Correction anticipée'], ['suite', 'Bilan et suite prévus'],
];

// ───────── Rubriques de la fiche de séquence (modèle « Fiche de séquence »)
export const SEQUENCE_SECTIONS = [
  { title: 'Informations générales', fields: [F('prerequis', 'Prérequis')] },
  { title: 'Références et objectifs', fields: [
    F('attendus', 'Attendus de fin de cycle / repères'), F('competencesText', 'Compétences travaillées'),
    F('objectifGeneral', 'Objectif général de la séquence'), F('objectifsInter', 'Objectifs intermédiaires'),
    F('notionsVocab', 'Notions / vocabulaire à acquérir'), F('problematique', 'Problématique')] },
  { title: 'Matériel et supports', fields: [
    F('supportsEleves', 'Supports élèves', 'manuel, fiche, cahier, ardoise…'), F('supportsEnseignant', 'Supports enseignant', 'diaporama, affichage, correction…'),
    F('materiel', 'Matériel'), F('documents', 'Documents à projeter / imprimer'), F('traces', 'Traces et cahiers', 'quel cahier, quelle partie', 'text')] },
  { title: 'Différenciation et besoins particuliers', fields: [
    F('adaptations', 'Adaptations prévues', 'lecture facilitée, consignes reformulées, quantité réduite, police adaptée, manipulation…'),
    F('aesh', 'Rôle de l’AESH si nécessaire'), F('fragiles', 'Étayer les élèves fragiles'),
    F('approfondissement', 'Approfondissement / autonomie pour les élèves rapides')] },
  { title: 'Évaluation', fields: [
    F('evalDiag', 'Évaluation diagnostique éventuelle'), F('evalFormative', 'Évaluation formative au fil de la séquence'),
    F('criteres', 'Critères de réussite'), F('evalFinale', 'Évaluation finale / production attendue')] },
  { title: 'Institutionnalisation et prolongement', fields: [
    F('traceSynthese', 'Trace ou synthèse', 'la règle ou le savoir construit'),
    F('correctionAttendue', 'Correction attendue', 'exemples précis'),
    F('prolongement', 'Prolongement', 'séquence suivante et lien avec la progression'),
    F('bilanProgression', 'Bilan de progression', 'réalisé / en cours / à reprendre / reporté', 'text')] },
];
export const SEQUENCE_BILAN = [F('acquis', 'Réussites observées'), F('difficultes', 'Obstacles rencontrés'), F('aReprendre', 'Élèves à reprendre'), F('remediations', 'Remédiations prévues')];
/** Bilan de séquence d'une classe : « Transmission à la binôme » seulement si la classe a une binôme (Réglages › Classes). */
export function sequenceBilan(cls) {
  return model.hasBinome(cls) ? [...SEQUENCE_BILAN, F('transmission', `Transmission à ${cls.binome?.name || 'la binôme'}`)] : SEQUENCE_BILAN;
}
/** Libellé court d'une séance dans sa séquence (« S6 si nécessaire »). */
export const sessionShort = (x, i) => `S${i + 1}${x?.optional ? ' si nécessaire' : ''}`;

// ───────── Progression de période (modèle « Progression période »)
export const PROG_STATUSES = ['À venir', 'En cours', 'Réalisé', 'À reprendre', 'Reporté'];
export const PROG_STATUS_KIND = { 'À venir': 'muted', 'En cours': 'info', 'Réalisé': 'ok', 'À reprendre': 'warn', 'Reporté': 'warn' };
export const PROGRESSION_BILAN = [F('acquis', 'Acquis / réussites'), F('difficultes', 'Difficultés / remédiations'), F('decalees', 'Séances décalées'), F('consequences', 'Conséquences pour la période suivante')];

// ───────── Requêtes
export const ofClass = (type, classId) => store.all(type).filter(r => r.classId === classId);
export function sessionsOfSequence(seqId) {
  return store.all('session').filter(s => s.sequenceId === seqId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export function sessionNumber(s) {
  if (!s?.sequenceId) return null;
  return sessionsOfSequence(s.sequenceId).findIndex(x => x.id === s.id) + 1;
}
export function sessionDuration(s) {
  const sum = (s.phases || []).reduce((t, p) => t + (Number(p.duration) || 0), 0);
  return Number(s.duration) || sum || 0;
}
export function occurrencesOfSession(sessionId) {
  return store.all('occurrence').filter(o => o.sessionId === sessionId).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
export function notionsOf(programmationId) {
  return store.all('notion').filter(n => n.programmationId === programmationId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export function sequenceTitle(seq) { return seq ? `${seq.number ? `Séq. ${seq.number} — ` : ''}${seq.title || 'Sans titre'}` : ''; }
export function sessionTitle(s) {
  if (!s) return '';
  const seq = s.sequenceId ? store.get(s.sequenceId) : null;
  const n = sessionNumber(s);
  return `${seq && n ? `S${n} · ` : ''}${s.title || 'Séance sans titre'}`;
}

/** Avancement d'une séance d'après le cahier journal (aucune mise à jour silencieuse : c'est une indication). */
export function journalProgress(sessionIds) {
  const occ = store.all('occurrence').filter(o => sessionIds.includes(o.sessionId));
  const done = new Set(occ.filter(o => o.status === 'faite').map(o => o.sessionId));
  const partial = new Set(occ.filter(o => o.status === 'partielle').map(o => o.sessionId));
  const planned = new Set(occ.filter(o => o.status === 'prévue').map(o => o.sessionId));
  return { total: sessionIds.length, done: done.size, partial: [...partial].filter(id => !done.has(id)).length, planned: planned.size };
}
export function suggestedStatus(row) {
  const ids = row.sessionId ? [row.sessionId] : row.sequenceId ? sessionsOfSequence(row.sequenceId).map(s => s.id) : [];
  if (!ids.length) return null;
  const p = journalProgress(ids);
  let status = 'À venir';
  if (p.done === p.total) status = 'Réalisé';
  else if (p.partial) status = 'À reprendre';
  else if (p.done) status = 'En cours';
  return { ...p, status };
}

/** Statut d'une notion de programmation, déduit des progressions (jamais saisi deux fois). */
export function notionStatus(notion) {
  const rows = store.all('progression').flatMap(p => p.rows || []).filter(r =>
    (r.notionIds || []).includes(notion.id) || (r.sequenceId && (store.get(r.sequenceId)?.notionIds || []).includes(notion.id)));
  if (!rows.length) return 'prévue';
  if (rows.some(r => r.status === 'À reprendre')) return 'à reprendre';
  if (rows.every(r => r.status === 'Réalisé')) return 'terminée';
  if (rows.some(r => r.status === 'Réalisé' || r.status === 'En cours')) return 'commencée';
  return 'prévue';
}
export const NOTION_KIND = { prévue: 'muted', commencée: 'info', terminée: 'ok', 'à reprendre': 'warn' };

// ───────── Lier / dupliquer
/** Copie indépendante d'une séance : modifier la copie n'altère pas l'original. */
export async function duplicateSession(id, { sequenceId } = {}) {
  const s = store.get(id);
  const copy = structuredClone(s);
  for (const k of ['id', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'deletedAt', 'deletedBy', 'demo']) delete copy[k];
  copy.phases = (copy.phases || []).map(p => ({ ...p, id: store.uid() }));
  copy.copiedFrom = id;
  copy.title = `${s.title || 'Séance'} (copie)`;
  if (sequenceId !== undefined) copy.sequenceId = sequenceId;
  copy.order = (sessionsOfSequence(copy.sequenceId).at(-1)?.order ?? 0) + 1;
  return store.create('session', copy, `Duplication de la séance ${s.title || ''}`);
}

export async function duplicateSequence(id) {
  const s = store.get(id);
  const newId = store.uid();
  const strip = (r) => { const c = structuredClone(r); for (const k of ['id', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'deletedAt', 'deletedBy', 'demo']) delete c[k]; return c; };
  const items = [{ create: { type: 'sequence', data: { ...strip(s), id: newId, title: `${s.title} (copie)`, copiedFrom: id } } }];
  for (const se of sessionsOfSequence(id)) items.push({ create: { type: 'session', data: { ...strip(se), sequenceId: newId, copiedFrom: se.id, phases: (se.phases || []).map(p => ({ ...p, id: store.uid() })) } } });
  await store.batch(items, `Duplication de la séquence ${s.title}`);
  return newId;
}

/** Instantané de ce qui a été réellement fait : une modification future de la fiche ne réécrit pas le passé. */
export function snapshotOf(session) {
  if (!session) return null;
  const keep = ['title', 'subject', 'subdomain', 'sequenceId', 'objective', 'competencesText', 'criteres', 'trace', 'phases', 'fileIds', 'fileRoles', 'manualRefs', 'updatedAt'];
  const snap = {};
  for (const k of keep) if (session[k] !== undefined) snap[k] = structuredClone(session[k]);
  snap.number = sessionNumber(session);
  snap.sequenceTitle = session.sequenceId ? sequenceTitle(store.get(session.sequenceId)) : '';
  return snap;
}

// ───────── Reprise d'une année précédente
/**
 * Copie les modèles d'une classe vers une autre (nouvelle année) : programmations + notions,
 * séquences + séances, leçons (sans distributions), EDT de référence. Ne copie JAMAIS le cahier
 * journal, les devoirs donnés, les résultats, les paiements ou les autorisations.
 */
export async function copyFromClass(srcClassId, dstClassId, what) {
  const src = store.get(srcClassId), dst = store.get(dstClassId);
  const srcPeriods = model.periodsOf(store.get(src.yearId)), dstPeriods = model.periodsOf(store.get(dst.yearId));
  const mapPeriod = (pid) => { const i = srcPeriods.findIndex(p => p.id === pid); return i >= 0 && dstPeriods[i] ? dstPeriods[i].id : null; };
  const strip = (r) => { const c = structuredClone(r); for (const k of ['id', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'deletedAt', 'deletedBy', 'demo']) delete c[k]; return c; };
  const items = [];
  const idMap = {};
  const nid = (old) => (idMap[old] ||= store.uid());
  if (what.programmations) {
    for (const p of ofClass('programmation', srcClassId)) {
      items.push({ create: { type: 'programmation', data: { ...strip(p), id: nid(p.id), classId: dstClassId, copiedFrom: p.id, validated: null, bilan: '' } } });
      for (const n of notionsOf(p.id)) items.push({ create: { type: 'notion', data: { ...strip(n), id: nid(n.id), programmationId: nid(p.id), periodId: mapPeriod(n.periodId), copiedFrom: n.id } } });
    }
  }
  if (what.sequences) {
    for (const s of ofClass('sequence', srcClassId)) {
      items.push({ create: { type: 'sequence', data: { ...strip(s), id: nid(s.id), classId: dstClassId, periodId: mapPeriod(s.periodId), copiedFrom: s.id,
        notionIds: (s.notionIds || []).map(x => idMap[x]).filter(Boolean), acquis: '', difficultes: '', remediations: '', aReprendre: '' } } });
    }
    for (const se of ofClass('session', srcClassId)) {
      items.push({ create: { type: 'session', data: { ...strip(se), id: nid(se.id), classId: dstClassId, sequenceId: se.sequenceId ? nid(se.sequenceId) : null, copiedFrom: se.id,
        phases: (se.phases || []).map(p => ({ ...p, id: store.uid() })), checklist: {} } } });
    }
  }
  if (what.lecons) {
    for (const l of ofClass('lesson', srcClassId)) {
      items.push({ create: { type: 'lesson', data: { ...strip(l), id: nid(l.id), classId: dstClassId, copiedFrom: l.id, distributions: [],
        sessionIds: (l.sessionIds || []).map(x => idMap[x]).filter(Boolean) } } });
    }
  }
  if (what.edt) {
    for (const t of ofClass('timetable', srcClassId)) {
      const last = (t.versions || []).at(-1);
      items.push({ create: { type: 'timetable', data: { classId: dstClassId, name: t.name, periodIds: (t.periodIds || []).map(mapPeriod).filter(Boolean), copiedFrom: t.id,
        versions: [{ from: '', slots: structuredClone(last?.slots || []).map(s => ({ ...s, id: store.uid() })) }] } } });
    }
  }
  if (!items.length) return 0;
  await store.batch(items, `Reprise des modèles de ${src.name} vers ${dst.name}`);
  return items.length;
}
