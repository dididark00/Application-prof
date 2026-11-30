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
5. Lancer `node tests/e2e-frises.mjs` : le test « 5 par niveau et par type » est à adapter si la répartition change.
