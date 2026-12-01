# Bibliothèque de frises (v1.0, CC0)

`frises.json` est la source de vérité de l'Atelier de frises (Préparer › Créer › Atelier de frises). Le dessin est fait
par `js/frises-renderer.js`, copie fidèle du moteur fourni (`renderer.mjs`) : les tracés pédagogiques ne sont jamais modifiés.
Contenus et moteur sous licence CC0 (voir `LICENSE.txt`).

## Ajouter un motif
1. Ajouter un objet dans `motifs` avec un identifiant stable et nouveau : `geo-<niveau>-NN` ou `cal-<niveau>-NN`
   (niveau : cp, ce1, ce2, cm1, cm2 ; NN : deux chiffres). Ne jamais réutiliser ni renommer un identifiant existant :
   l'historique et les favoris des enseignantes s'y réfèrent.
2. Champs obligatoires : `category` (`geometrie` ou `calligraphie`), `level` (CP à CM2), `difficulty`, `title`, `goal`,
   `instruction`, `gestureFamilies`, `unitWidth` (multiple de 4, au plus 40), `top`, `bottom`, `repeatMode`, `strokes`, `fills`.
   Une unité = un interligne Seyès (2 mm) ; y = 0 ligne de base, y négatif vers le haut.
3. Chaque stroke : `d` (chemin SVG : seulement des commandes et des nombres), `start` {x, y}, `end`, `arrows` [{x, y, angle}].
   Chaque fill : `d` et `paletteSlot` (entier).
4. Au chargement, `js/frises.js` (`validate`) écarte tout motif invalide (identifiant, catégorie, niveau, largeur, chemins
   avec autre chose que des nombres et des commandes, flèches non numériques, doublon) : aucun SVG arbitraire n'est accepté.
5. Lancer `node tests/e2e-frises.mjs` : le test « 15 par niveau et par type » est à adapter si la répartition change.

## Motifs ajoutés par Neko (v0.23)
Les motifs `-06` à `-15` de chaque niveau et de chaque type (100 motifs) sont des créations originales de Neko, sous la même
licence CC0. Ils sont produits par `tools/frises/nouveaux-motifs.py`, qui ne modifie jamais les motifs `-01` à `-05`.

## Motifs modifiés ou supprimés par l’enseignante
Dans l’atelier, « Modifier… » change le titre, l’objectif, la consigne, le niveau et la difficulté d’un motif, et « Supprimer »
le retire de la galerie (liste « Motifs supprimés » pour le remettre). Ces choix sont gardés dans les réglages
(`settings.frises.edits` et `settings.frises.hidden`, donc dans les sauvegardes) : ce fichier n’est jamais réécrit.
