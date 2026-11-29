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

Hors périmètre tant que ce n'est pas décidé : time tracking, champs custom, import Jira/Plane.
Statuts personnalisés par projet décidés par Aubin le 2026-11-28 (#140) : chaque statut a une catégorie fixe, sur laquelle s'appuient rapports, jalons et synchro GitLab.
Ne pas ajouter de fonctionnalité qui n'est pas dans la phase en cours.

Phases en cours : 1, 2 et 3. Aubin a décidé le 2026-11-28 de les enchaîner sans attendre l'usage quotidien des précédentes.
Le reste à faire est dans `docs/backlog.md` (une issue GitHub par point).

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
docker compose up -d  # PostgreSQL local (bases balise et balise_test)
pnpm dev            # serveur de dev
pnpm db:generate    # générer une migration après modif du schéma
pnpm db:migrate     # appliquer les migrations
pnpm db:seed        # compte de démo demo@balise.local / demo1234 (serveur de dev lancé)
pnpm test           # tests (vitest)
pnpm test --coverage  # couverture, la CI exige 90 % des lignes de server/services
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
  v1/                 # forme compacte de l'API publique, spec OpenAPI, serveur MCP
  ws/                 # handlers WebSocket
shared/               # schémas Zod et types partagés
docs-site/            # doc utilisateur (Docus), app séparée avec ses propres dépendances
```

## Modèle de données

Workspace → Member (rôle : owner, admin, member, viewer)
Workspace → Project → Task, Milestone, Release, ProjectStatus (catégorie fixe ; `tasks.status` = catégorie de `tasks.status_id`)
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
- Lecture par défaut : projets, issues, MR, pipelines, tags et releases.
- Synchro dans les deux sens, activée par projet par un admin (`gitlab_links.mode = two_way`, token au scope `api`) : une tâche ↔ une issue
  (titre, description, état, échéance, assigné, labels, priorité en label scopé `priority::`, jalon), et ses commentaires ↔ les notes (chaque commentaire a une seule source).
  Les issues voulues par le filtre d'import du projet deviennent des tâches, et chaque nouvelle tâche reçoit son issue. Décidé par Aubin le 2026-11-28, suite dans `docs/backlog.md` (#66 à #74).
- Écriture vers GitLab : la modif Balise est enregistrée d'abord, puis poussée par le job `gitlab:push` (reprises espacées).
  Fusion à trois voies sur le dernier état commun (`snapshot`), qui sert aussi à ignorer l'écho des webhooks. Jamais de suppression côté GitLab.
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

## Conventions

- Langue : code et messages d'erreur API en anglais. UI en anglais et en français (voir Traductions). Docs, commits et PR en français.
- Imports serveur depuis `nuxt/server` (`defineEventHandler`, `readValidatedBody`, `getValidatedQuery`, `createError`).
- Paramètres de route validés avec `readValidatedParams(event, schema)` (`server/utils/params.ts`).
- Un service prend `(db, actorId, workspaceId, ...)`, commence par `requireRole(...)` et filtre par `workspaceId`.
  Erreurs : `createError({ status, message })`. Un objet d'un autre workspace répond 404, pas 403.
- Toute écriture passe par une transaction qui appelle `logActivity(tx, ...)` : c'est ce qui déclenche le `NOTIFY`.
  Exception : les données personnelles (rappels, notifications) ne vont pas dans le journal partagé et notifient avec `publishEvent`.
- Les routes `server/api/` (session) et `server/api/v1/` (token) appellent les mêmes services. La forme compacte
  de l'API publique est dans `server/v1/operations.ts`, partagée avec le serveur MCP (`server/v1/mcp.ts`, route `/mcp`).
- Les tâches sont désignées par une référence `CLE-123` (clé du projet + numéro), stable et lisible par un LLM.
- Tests : vitest contre une vraie base PostgreSQL (`balise_test`, migrée par `test/setup-db.ts`).
  Un fichier `*.test.ts` à côté du service. Utiliser `createTestUser` et `createTestWorkspace` de `test/db.ts`.
- Schéma : modifier `server/db/schema/*.ts`, puis `pnpm db:generate`. Ne jamais écrire une migration à la main.

### Front : appels API

Suivre le guide Data fetching de Nuxt (MCP `nuxt`) et les composants Nuxt UI (MCP `nuxt-ui`).

- Aucun `useFetch` ni `$fetch` dans les pages et les composants. Tout appel API passe par un composable
  de domaine dans `app/composables/` : `useProjects`, `useTasks`, `useTaskComments`, `useTaskHandoff`, `useLabels`, `useMembers`,
  `usePlanning`, `useSavedFilters`, `useProjectGitlab`, `useTaskGitlab`, `useTokens`, `useActivity`, `useAuth`, `useWorkspaces`,
  `useProfile`, `useInvitations`, `useInstanceAdmin`, `useWorkspaceSettings`, `useTodos`, `useIntake`, `useSearch`, `useProjectStatuses`, `useAgents`, `useTableLayout`, `useWebhooks`. Les droits côté UI viennent de `usePermissions`.
- Un composable expose les données (`useFetch`, rendu côté serveur) et les mutations (`$fetch`), qui rafraîchissent
  les données après succès. Il s'abonne lui-même aux événements temps réel (`useActivityEvents`) de son domaine.
- Une liste du workspace courant se charge avec `useWorkspaceFetch` (`createUseFetch` : vide par défaut,
  rechargée quand le workspace change).
- Les URL partent de `useWorkspaceApi().base`. Les listes partagées entre composants ont une `key` explicite
  (`tasks-<workspace>-<project>`), pour que deux appels du même composable partagent le même cache.
- Les types de données viennent de l'API, pas d'une copie à la main :
  `InternalApi['/api/workspaces/:workspaceId/tasks']['get'][number]` (import depuis `nitropack/types`).
  Les entrées utilisent les types des schémas Zod de `shared/schemas/`.
- Les mutations lèvent l'erreur ; le composant l'affiche (`toast.add({ title: errorMessage(error), color: 'error' })`),
  ou passe par `useToastAction().run(action, succès?)` plutôt que de recopier un try/catch.
- Un nouveau domaine = un nouveau composable `useX.ts`, pas une requête dans un composant.

### Front : traductions

- `@nuxtjs/i18n`, sans préfixe d'URL. Langue par défaut : celle du navigateur, puis le choix du profil (cookie `balise_locale`).
  La locale Nuxt UI suit la langue (`UApp :locale` dans `app/app.vue`).
- Aucun texte visible en dur dans `app/` : `t('cle')` (via `useI18n()`) dans le script, `$t('cle')` dans le template.
- Clés dans `i18n/locales/en.json` et `fr.json`, toujours ajoutées dans les deux fichiers, groupées par page ou composant
  (`profile.password.title`), libellés réutilisés dans `common` (`common.save`, `common.cancel`).
- Les messages d'erreur de l'API restent en anglais ; `errorMessage` ne traduit que le message de repli.
- Dates et nombres : `useI18n().d()` / `n()` ou `Intl` avec la locale courante, jamais un format en dur.

## Outils Claude Code

- `.claude/settings.json` : permissions du projet et hooks (eslint sur chaque fichier modifié, typecheck en fin de tour).
- `/check` : la checklist ci-dessous, exécutée.
- Agent `reviewer` : relit un diff contre les règles de ce fichier.
- `.mcp.json` : le serveur MCP de Balise lui-même (variables `BALISE_URL` et `BALISE_TOKEN`), et les MCP de documentation
  `nuxt` (nuxt.com/mcp) et `nuxt-ui` (ui.nuxt.com/mcp). Les consulter avant d'écrire du front.

## Avant de considérer une tâche finie

1. `pnpm typecheck` et `pnpm lint` passent.
2. Les tests du domaine touché passent, et un test couvre le nouveau comportement.
3. Une modif de schéma a sa migration générée.
4. Une modif de `server/api/v1/` met à jour la spec OpenAPI.
5. Un changement visible par l'utilisateur met à jour la page concernée de `docs-site/content/`.
