# Balise

Outil de gestion de projet self-hosted : projets, tâches, roadmap, releases, connecté à GitLab.
Multi-utilisateur, temps réel, avec une API utilisable par Claude Code (MCP / CLI).

Nom provisoire.

## Périmètre

On avance par phases. On ne commence pas une phase tant que la précédente n'est pas utilisée au quotidien.

- **Phase 0 — Fondations** : PostgreSQL, workspaces, membres et rôles, auth, temps réel, journal d'activité.
- **Phase 1 — MVP** : projets, tâches (statut, priorité, assigné, échéance, labels), vues liste et kanban, commentaires, synchro GitLab en lecture.
- **Phase 2 — Planification** : jalons, roadmap, releases, cycles, vue calendrier, filtres sauvegardés.
- **Phase 3 — Confort** : rappels, tâches récurrentes, sous-tâches.
- **Phase 4** : pages collaboratives, Gantt, analytics. Seulement si le besoin est réel.

Hors périmètre tant que ce n'est pas décidé : time tracking, champs custom, workflows configurables, import Jira/Plane.
Ne pas ajouter de fonctionnalité qui n'est pas dans la phase en cours.

## Stack

- Nuxt 4, Nuxt UI v4, TypeScript strict
- Serveur : Nitro (`server/`), pas de back séparé
- Base : PostgreSQL + Drizzle ORM (migrations avec drizzle-kit)
- Validation : Zod, partagée entre front et serveur
- Auth : nuxt-auth-utils (sessions), tokens API pour la CLI et le MCP
- Temps réel : WebSocket Nitro + `LISTEN/NOTIFY` PostgreSQL
- Jobs planifiés : tâches Nitro (`server/tasks/`)

## Commandes

```
pnpm dev            # serveur de dev
pnpm db:generate    # générer une migration après modif du schéma
pnpm db:migrate     # appliquer les migrations
pnpm test           # tests (vitest)
pnpm lint
pnpm typecheck
```

## Structure

```
app/                  # front Nuxt (pages, composants, composables)
server/
  api/                # routes internes utilisées par le front
  api/v1/             # API publique (CLI, MCP), versionnée
  db/schema/          # schéma Drizzle, un fichier par domaine
  db/migrations/      # générées, ne jamais modifier une migration appliquée
  middleware/         # auth + résolution du workspace
  services/           # logique métier (tasks, releases, gitlab…)
  tasks/              # jobs planifiés (synchro GitLab)
  ws/                 # handlers WebSocket
shared/               # schémas Zod et types partagés
```

## Modèle de données

Workspace → Member (rôle : owner, admin, member, viewer)
Workspace → Project → Task, Milestone, Release
Task ↔ Release (n:n), Task → Comment, Label
Project → GitLabLink (projet GitLab, MR, issues liées)
ActivityLog sur toutes les entités

## Règles

### Multi-tenant
- Toute table métier porte `workspace_id`.
- Toute requête est filtrée par le workspace de la session ou du token. Jamais de requête sans ce filtre.
- Les droits sont vérifiés dans les services, pas seulement dans le front.

### API
- `server/api/v1/` est le contrat public : stable, versionné, documenté en OpenAPI.
- Réponses JSON compactes (pensées pour être lues par un LLM via le MCP) : pas d'objets imbriqués inutiles.
- Authentification par token API (`Authorization: Bearer`), avec scopes en lecture et en écriture.

### GitLab
- Lecture seule en phase 1 : projets, issues, MR, pipelines, tags et releases.
- Synchro par webhook GitLab + job planifié de rattrapage.
- Les webhooks sont vérifiés avec `X-Gitlab-Token`.
- Le token GitLab ne doit jamais apparaître dans les logs, les réponses API ou les erreurs.

### Temps réel
- Un changement en base déclenche un `NOTIFY` sur le canal du workspace.
- Le serveur relaie l'événement aux clients WebSocket abonnés à ce workspace uniquement.
- Le client met à jour son état local, sans recharger la page.

### Sécurité
- Secrets uniquement par variables d'environnement, jamais dans le code ni dans le repo.
- Validation Zod de toute entrée (body, query, params, payload webhook).
- Pas de SQL brut concaténé : passer par Drizzle ou des requêtes paramétrées.
- Ne pas ajouter de dépendance sans le signaler et sans justification.

### UI
- Composants Nuxt UI tels quels, design sobre. Pas de design custom élaboré.
- Une vue = un usage clair. Pas d'écran fourre-tout.

### Code
- Simple et lisible. Pas d'abstraction tant qu'il n'y a pas deux usages réels.
- Scripts et CI : commandes natives des outils, pas de bash alambiqué ni d'echo décoratifs.
- Pas de commentaires qui répètent le code.

## Avant de considérer une tâche finie

1. `pnpm typecheck` et `pnpm lint` passent.
2. Les tests du domaine touché passent, et un test couvre le nouveau comportement.
3. Une modif de schéma a sa migration générée.
4. Une modif de `server/api/v1/` met à jour la spec OpenAPI.
