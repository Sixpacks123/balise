# Charte graphique

Le logo de Balise : un « b » violet traversé d'une flèche orange et rose qui monte, suivi du mot « balise » en Fredoka et d'un point orange et rose.

Les fichiers sont dans `public/brand/` (vectoriels, texte vectorisé, aucune police à charger).

| Fichier | Usage |
| --- | --- |
| `balise-symbol.svg` | Symbole seul, fond clair |
| `balise-symbol-dark.svg` | Symbole seul, fond sombre |
| `balise-symbol-white.svg` / `-black.svg` | Monochrome (fond coloré, impression, tampon) |
| `balise-logo-horizontal.svg` | Logo principal : en-têtes, README, présentations |
| `balise-logo-stacked.svg` | Logo empilé : écrans d'accueil, supports verticaux |
| `*-dark.svg` | Variante mode sombre : « b » violet clair, texte blanc |
| `*-white.svg` / `*-black.svg` | Logo complet monochrome |

Icônes de l'application, dans `public/` :

| Fichier | Taille |
| --- | --- |
| `favicon.svg` | Vectoriel, suit le thème clair/sombre du navigateur |
| `favicon.ico` | 16, 32 et 48 px |
| `apple-touch-icon.png` | 180 px |
| `icon-192.png`, `icon-512.png` | Icônes PWA (`site.webmanifest`) |
| `icon-maskable-512.png` | Icône PWA masquable (symbole dans la zone sûre) |
| `og-image.png` | Aperçu de lien, 1200 × 630 |

Dans l'app, le logo s'affiche avec le composant `AppLogo` (`symbol` pour le symbole seul), qui choisit la variante claire ou sombre.

## Couleurs

| Rôle | Nom | HEX | RGB | Usage |
| --- | --- | --- | --- | --- |
| Principale | Violet Balise | `#7C3AED` | 124, 58, 237 | Boutons principaux, liens actifs (couleur `primary` de l'app) |
| Accent 1 | Orange Signal | `#F97316` | 249, 115, 22 | Flèche, point final, notifications (couleur `accent`) |
| Accent 2 | Rose Impulsion | `#EC4899` | 236, 72, 153 | Pointe de la flèche, badges (couleur `pop`) |
| Logo | Violet Profond | `#5B21B6` | 91, 33, 182 | « b » du symbole et texte du logotype sur fond clair |
| Arrière-plan | Lavande Pâle | `#F5F3FF` | 245, 243, 255 | Fonds doux, cartes, image de partage |
| Conteneur d'icône | Lavande | `#EDE9FE` | 237, 233, 254 | Fond des icônes d'application |

Sur fond sombre (`#0F172A`, `#1E1B4B`) : « b » en `#A78BFA`, texte en blanc, ou la version blanche intégrale.

Le violet du logo (`#5B21B6`) est plus foncé que le violet d'interface (`#7C3AED`), comme sur la planche de référence : à la taille d'un logo, le violet d'interface paraît trop clair à côté de l'orange.
Les couleurs d'interface correspondent aux teintes Tailwind déjà utilisées par le thème (`violet-600`, `orange-500`, `pink-500`, `violet-800`, `violet-50`, `violet-100`), il n'y a pas de couleur à ajouter.

## Typographie

- Logotype et titres : Fredoka, auto-hébergée (`public/fonts/fredoka.woff2`). Le mot « balise » du logo est en Fredoka SemiBold (600), toujours en minuscules, suivi du point orange et rose.
- Texte courant : Public Sans, la police actuelle de l'interface.

## Règles d'utilisation

- Zone de protection : un espace libre égal à la moitié de la hauteur du symbole sur les quatre côtés.
- Taille minimale : 16 × 16 px pour le symbole seul, 90 px de large pour le logo complet.
- Ne pas déformer, recolorer hors des variantes prévues, ajouter d'ombre ni séparer la flèche du « b ».
- Sur une photo ou un fond chargé, utiliser la version blanche ou noire.
