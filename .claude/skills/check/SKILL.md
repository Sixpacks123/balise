---
name: check
description: Exécute la checklist « Avant de considérer une tâche finie » de Balise (typecheck, lint, tests, migration, OpenAPI) et rapporte ce qui manque.
---

Exécute, dans cet ordre, et arrête-toi pour corriger au premier échec :

1. `pnpm typecheck`
2. `pnpm lint`
3. `pnpm test`. Si la base de test ne répond pas, dis-le et propose `docker compose up -d`.
4. `git diff --name-only main...HEAD` et `git status --porcelain` :
   - un fichier de `server/db/schema/` modifié sans nouveau fichier dans `server/db/migrations/` : lance `pnpm db:generate` ;
   - un fichier de `server/api/v1/` ou `server/v1/` modifié sans changement de `server/v1/openapi.ts` : mets la spec à jour ;
   - un service modifié sans changement du `*.test.ts` voisin : vérifie qu'un test couvre le nouveau comportement.

Termine par un tableau court : étape, résultat.
