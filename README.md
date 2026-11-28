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

Les règles du projet sont dans [CLAUDE.md](./CLAUDE.md).
