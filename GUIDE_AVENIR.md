# Faire vivre Neko, avec ou sans aide

Ce guide explique comment continuer à utiliser et à adapter Neko dans les années qui viennent, sans dépendre de personne.

## 1. Ce qui marche toujours, sans abonnement

- **L'application continue de fonctionner telle quelle.** Elle est hébergée gratuitement (GitHub Pages) et installée sur tes appareils. Elle marche aussi sans internet.
- **Tes données sont sur ton appareil**, dans le navigateur : rien n'est envoyé ailleurs.
- **Aucun service payant n'est nécessaire.** Un abonnement à un assistant (comme Claude) sert seulement à faire *évoluer* l'application, pas à l'utiliser.

## 2. Protéger tes données

- **Sauvegarde chaque semaine** : Réglages › Sauvegarde. Le fichier contient tout : élèves, fiches, cahier journal, évaluations.
- **Range la sauvegarde dans un endroit sûr et privé.** Elle contient des informations sur les élèves (dispositifs, absences, émotions). Ne l'envoie pas par une messagerie publique.
- **Pour changer d'appareil** : fais une sauvegarde sur l'ancien, puis « Restaurer une sauvegarde » sur le nouveau.
- **À ne pas faire sans sauvegarde récente** : effacer les données du navigateur, désinstaller l'application, réinitialiser le téléphone ou la tablette. Ces gestes peuvent tout effacer.

## 3. Ce que tu peux adapter toi-même, sans toucher au code

| Ce que tu veux changer | Où |
|---|---|
| Les cases du LSU (si le livret officiel change), un modèle par niveau (classe à double niveau) | Ma classe › Préparer le LSU › « Modèles de LSU… » (dupliquer le modèle officiel, puis le modifier) |
| Les ceintures (domaines, couleurs, noms) | Ma classe › Ceintures › « Domaines et ceintures… » |
| Les phases d'une fiche pour une matière | Ouvre une fiche, règle les phases, puis « Enregistrer comme déroulé » |
| Les matières | Réglages › Général › Disciplines |
| L'année, les périodes, la classe, la binôme, l'année PES | Réglages › Années et périodes / Classes |
| Les pages qui ne servent pas | Réglages › Modules et mode léger (rien n'est effacé, on peut réafficher) |
| Le calcul mental, les révisions, « À observer » | Réglages › Général (cases à cocher) |
| Les mots du jour, la dictée | Aujourd'hui › Mot du jour et dictée |
| Les frises (modifier, supprimer, restaurer) | Préparer › Atelier de frises |
| L'apparence (ciel, saison, mode sombre, couleurs des impressions) | Réglages › Général et Charte visuelle |

**À chaque rentrée** : crée la nouvelle année (Réglages › Années et périodes), décoche « année PES » si tu es titulaire, puis règle la binôme classe par classe. Les données de l'année précédente restent consultables.

## 4. Si un jour tu veux une modification

Le code de Neko est dans le dépôt GitHub, en fichiers simples (HTML, CSS, JavaScript), sans serveur ni base de données en ligne. N'importe quel développeur ou assistant de programmation peut le reprendre, avec ton accord : la licence réserve les droits à athenarc, c'est donc toi qui autorises. Donne-lui ce guide, puis demande-lui de lire d'abord :

1. `LISEZMOI.md` : comment l'application est organisée et comment la lancer ;
2. `FEUILLE_DE_ROUTE.md` : tout ce qui existe déjà, fonction par fonction ;
3. les règles ci-dessous, à respecter à chaque modification.

**Les règles de Neko**
- Interface en français.
- Gratuité : aucun service payant obligatoire sans accord.
- Données fictives uniquement pour les essais. Aucune donnée personnelle dans le dépôt public.
- Aucun bouton présenté comme fonctionnel s'il ne l'est pas.
- Ne jamais perdre les données existantes. Les impressions déjà en place ne changent pas sans accord.
- Ne pas copier de contenus d'éditeurs ni de documents d'autres enseignants. Chansons : domaine public uniquement.
- Chaque fonction ajoutée est notée dans `js/roadmap.js` (puis `node tools/roadmap-md.mjs`).
- Droits : « © athenarc — tous droits réservés » (voir `LICENCE.md`).

**Avant de publier une modification**
1. Changer le numéro de version (`js/backup.js`, `package.json`, `LISEZMOI.md`).
2. Lancer `node tools/roadmap-md.mjs` puis `node tools/build-sw.mjs`.
3. Lancer les tests : `npm test` (et `node tests/explore.mjs`). Tout doit passer.
4. Publier sur les branches `main` et `production` du dépôt : GitHub Pages met le site à jour tout seul.

## 5. Et si l'hébergement gratuit s'arrêtait un jour ?

L'application installée continue de marcher et tes données restent sur ton appareil. Le site peut être republié sur n'importe quel hébergement de pages statiques, souvent gratuit : il suffit d'y copier les fichiers du dépôt.
