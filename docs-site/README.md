# Documentation utilisateur de Balise

Site [Docus](https://docus.dev), indépendant de l'application : ses dépendances ne touchent pas celles de Balise.

```
cd docs-site
pnpm install
pnpm dev        # http://localhost:3000
```

Les pages sont dans `content/`, en Markdown avec les composants MDC de Docus. Le préfixe numérique des fichiers et des dossiers fixe l'ordre dans la navigation.

## Publier

La doc est publiée sur GitHub Pages, https://sixpacks123.github.io/balise/, par le workflow `.github/workflows/docs.yml` à chaque push sur `main` qui touche `docs-site/`. On peut aussi le lancer à la main depuis l'onglet Actions.

Pour la générer ailleurs :

```
NUXT_SITE_URL=https://docs.example.com pnpm generate
```

Le site statique est dans `.output/public`, à servir par n'importe quel hébergement statique. `NUXT_SITE_URL` est obligatoire pour générer le sitemap. Si le site n'est pas à la racine du domaine, ajoutez `NUXT_APP_BASE_URL` (`/balise/` pour GitHub Pages).
