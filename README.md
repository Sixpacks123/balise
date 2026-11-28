# Balise

Outil de gestion de projet self-hosted : projets, tâches, roadmap, releases, connecté à GitLab.

## Démarrer

```
docker compose up -d
cp .env.example .env
pnpm install
pnpm db:migrate
pnpm dev
```

Pour un compte de démo, avec le serveur de dev lancé : `pnpm db:seed`, puis connexion avec `demo@balise.local` / `demo1234`.

## API et MCP

- API publique : `/api/v1`, spec OpenAPI sur `/api/v1/openapi.json`, documentation interactive (Swagger UI) sur `/api/v1/docs`.
- Authentification par token (Paramètres > API tokens), scopes `read` et `write`, limité à un workspace.
- Serveur MCP sur `/mcp` (HTTP). Pour Claude Code :

```
claude mcp add --transport http balise http://localhost:3000/mcp --header "Authorization: Bearer bal_..."
```

Dans ce dépôt, `.mcp.json` déclare déjà le serveur : il suffit de définir `BALISE_TOKEN` (et `BALISE_URL` si besoin).

## GitLab (lecture seule)

1. Renseigner `NUXT_GITLAB_URL`, `NUXT_GITLAB_TOKEN` (scope `read_api`) et `NUXT_GITLAB_WEBHOOK_SECRET`.
2. Dans un projet Balise, onglet GitLab : saisir le chemin du projet GitLab (`groupe/projet`). Une première synchro est lancée.
3. Dans GitLab, ajouter un webhook vers `https://<balise>/api/webhooks/gitlab` avec le secret, pour les événements issues, merge requests, pipelines, tags et releases.

Un job rattrape toutes les 15 minutes ce que les webhooks ont manqué. Une issue, une MR ou un pipeline qui cite `CLE-123` (titre, branche ou description) est rattaché à la tâche.

Les règles du projet sont dans [CLAUDE.md](./CLAUDE.md).
