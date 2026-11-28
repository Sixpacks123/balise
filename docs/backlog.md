# Backlog

Ce qui reste à faire après les phases 1 et 2 (PR #8). Chaque point a son issue GitHub.

## Phase 3 — Confort

- **Sous-tâches** (#9) : une tâche peut avoir une tâche parente. Liste des sous-tâches et progression dans le slideover, création depuis la tâche parente, API v1 et MCP.
- **Tâches récurrentes** (#10) : règle de récurrence (quotidienne, hebdomadaire, mensuelle). Un job Nitro crée l'occurrence suivante quand la précédente est terminée ou à date.
- **Rappels** (#11) : rappel sur une tâche (date et heure) et rappel automatique avant l'échéance. Notification dans l'app, en temps réel.

## Administration et comptes

- **Profil utilisateur** (#12) : modifier son nom et son email, changer son mot de passe.
- **Mot de passe oublié** (#13) : lien de réinitialisation par email. SMTP configuré par variables d'environnement.
- **Invitations** (#14) : inviter par email une personne qui n'a pas encore de compte, avec un lien d'invitation à durée limitée.
- **Administration de l'instance** (#15) : le premier compte est administrateur. Inscription ouverte, fermée ou sur invitation. Liste des utilisateurs, désactivation d'un compte.
- **Paramètres du workspace** (#16) : renommer, supprimer, transférer la propriété.
- **Droits dans l'UI** (#17) : vérifier que chaque action est masquée selon le rôle (viewer, member, admin, owner), en plus du contrôle déjà fait côté serveur. Documenter la matrice des droits.

## API

- **Swagger UI** (#18) : page de documentation interactive de `/api/v1/openapi.json`.
- **Décisions ouvertes** (#19) : CLI ou non, `delete_task` dans le MCP, lien automatique entre releases Balise et tags GitLab.

## Exports

Hors des phases prévues : demandés par Aubin le 2026-11-28.

- **Export de la roadmap** (#20) : Markdown, et Word si besoin.
- **Export de la liste des tâches** (#21) : Excel, avec les filtres en cours.

## Accueil

- **Page d'accueil personnelle** (#22) : en dehors des workspaces, les projets où on a des tâches, les tâches qui restent, de petits graphiques (tâches par statut, terminées par semaine).

- **Vue transverse des tâches** (#23) : toutes les tâches du workspace, tous projets confondus, avec les mêmes filtres que la liste d'un projet (projet, statut, assigné, label, échéance) et en vue liste ou kanban.

## Mise en production

- **Déploiement** (#24) : Dockerfile, compose de production, liste des variables d'environnement, sauvegarde de la base.

## Pilotage de portefeuille (inspiré de GitLab Ultimate)

Demandé par Aubin le 2026-11-28. ⚠️ indique ce qui touche le hors-périmètre de CLAUDE.md ou la phase 4.

- **Epics multi-niveaux et tableau d'epics** (#28) : objectifs, programmes, puis tâches, sur plusieurs projets ; kanban des epics. À arbitrer avec les sous-tâches et les jalons.
- **Roadmap chronologique avec progression pondérée** (#29) ⚠️ : frise des jalons, releases et epics. Le poids (story points) est un champ d'estimation proche du time tracking et des champs custom ; la frise ressemble au Gantt de la phase 4.
- **Dépendances entre tâches** (#30) : bloque / est bloquée par, alerte sur le chemin critique.
- **Value Stream Analytics** (#31) ⚠️ phase 4 : temps passé par statut jusqu'au déploiement.
- **Métriques DORA** (#32) ⚠️ phase 4 : à partir des pipelines et déploiements GitLab.
- **Insights** (#33) ⚠️ phase 4 : vélocité, bugs, respect des échéances.
- **Rôle invité** (#34) : lecture et commentaire pour les parties prenantes, en complément du rôle viewer.
- **Cycles sur plusieurs projets, burndown et burnup** (#35).

## Phase 4 — seulement si le besoin est réel

- Pages collaboratives, Gantt, analytics (#25).
