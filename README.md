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

## API et MCP

- API publique : `/api/v1`, spec OpenAPI sur `/api/v1/openapi.json`.
- Authentification par token (Paramètres > API tokens), scopes `read` et `write`, limité à un workspace.
- Serveur MCP sur `/mcp` (HTTP). Pour Claude Code :

```
claude mcp add --transport http balise http://localhost:3000/mcp --header "Authorization: Bearer bal_..."
```

Dans ce dépôt, `.mcp.json` déclare déjà le serveur : il suffit de définir `BALISE_TOKEN` (et `BALISE_URL` si besoin).

Les règles du projet sont dans [CLAUDE.md](./CLAUDE.md).
