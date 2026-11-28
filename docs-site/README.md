# Documentation utilisateur de Balise

Site [Docus](https://docus.dev), indépendant de l'application : ses dépendances ne touchent pas celles de Balise.

```
cd docs-site
pnpm install
pnpm dev        # http://localhost:3000
```

Les pages sont dans `content/`, en Markdown avec les composants MDC de Docus. Le préfixe numérique des fichiers et des dossiers fixe l'ordre dans la navigation.

## Publier

```
NUXT_SITE_URL=https://docs.example.com pnpm generate
```

Le site statique est dans `.output/public`, à servir par n'importe quel hébergement statique. `NUXT_SITE_URL` est obligatoire pour générer le sitemap.
