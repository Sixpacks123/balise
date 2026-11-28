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
- **Décisions ouvertes** (#19) : CLI ou non, `delete_task` dans le MCP. Lien entre releases Balise et tags GitLab : par le nom du tag (#74).

## Exports

Hors des phases prévues : demandés par Aubin le 2026-11-28.

- **Export de la roadmap** (#20) : Markdown, et Word si besoin.
- **Export de la liste des tâches** (#21) : Excel, avec les filtres en cours.

## Accueil

- **Page d'accueil personnelle** (#22) : en dehors des workspaces, les projets où on a des tâches, les tâches qui restent, de petits graphiques (tâches par statut, terminées par semaine).

- **Vue transverse des tâches** (#23) : toutes les tâches du workspace, tous projets confondus, avec les mêmes filtres que la liste d'un projet (projet, statut, assigné, label, échéance) et en vue liste ou kanban.

## Organisation personnelle

Demandé par Aubin le 2026-11-28.

- **To-do perso** (#63) : liste privée de chaque membre, hors projets (en retard, aujourd'hui, à venir, sans date), transformable en tâche de projet. API v1 et MCP.
- **Boîte de tri** (#64) : demandes déposées sans projet par les membres et les invités, acceptées en tâche dans un projet ou refusées.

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

## Administration avancée

Demandé par Aubin le 2026-11-28, après l'administration de base (#12 à #17). ⚠️ indique ce qui touche le hors-périmètre de CLAUDE.md ou la phase 4.

- **Journal d'audit de l'instance** (#39) : connexions, actions d'admin, tokens, suppressions ; page filtrable, rétention configurable.
- **Gestion des utilisateurs** (#40) : recherche, filtres, fiche utilisateur, création de compte par l'admin, lien de reset sans SMTP, suppression.
- **Sessions** (#41) : déconnexion forcée, invalidation après changement de mot de passe, « se déconnecter partout ».
- **Tokens API** (#42) : expiration, vue et révocation par les admins.
- **Sécurité de connexion** (#43) : limite de débit, verrouillage après échecs, politique de mot de passe.
- **Double authentification TOTP** (#44) : codes de secours, obligatoire pour les admins en option.
- **SSO GitLab et OIDC** (#45) : via nuxt-auth-utils, LDAP à décider à part.
- **Paramètres et état de l'instance** (#46) ⚠️ : état de la config et email de test, sans secret dans l'UI (règle « secrets par variables d'environnement »).
- **Workspaces vus par l'admin** (#47) : liste, workspaces orphelins, suppression tracée.
- **RBAC** (#48) ⚠️ : rôles par projet et projets privés d'abord ; rôles personnalisés proches des « workflows configurables », à décider.
- **Statistiques d'usage** (#49) ⚠️ phase 4 : compteurs simples sur la page Administration.
- **Données personnelles** (#50) : export JSON et suppression de son compte.

## GitLab bidirectionnel

Demandé par Aubin le 2026-11-28 : point fort de Balise face aux autres outils. Validé par Aubin le 2026-11-28 : la règle GitLab de CLAUDE.md est mise à jour. Ordre proposé : #66, #67, #68, #69, puis #70 à #74.

- **Socle de l'écriture** (#66) : mode `read` ou `two_way` par projet, token au scope `api` vérifié, file d'écriture avec reprises, correspondance 1:1, anti-boucle et fusion à trois voies par snapshot, jamais de suppression côté GitLab, token absent des logs et erreurs.
- **Membres ↔ utilisateurs GitLab** (#67) : pour les assignés et les auteurs de commentaires.
- **Issue GitLab depuis une tâche** (#68) : créer, lier, délier, importer ; API v1 et MCP. Automatique depuis le 2026-11-28 : import des issues (filtre état et labels), issue créée pour chaque nouvelle tâche.
- **Champs d'une tâche liée** (#69) : titre, description, statut ↔ état, échéance, assigné, labels, jalon, priorité en label scopé.
- **Labels** (#70), **jalons ↔ milestones** (#71), **commentaires ↔ notes** (#72).
- **Branche et MR depuis une tâche** (#73), avec statut suivi par la MR en option.
- **Releases et tags** (#74) : publier une release Balise crée le tag et la release GitLab (admin, avec confirmation).

Non proposés : epics, itérations et liens « blocks » (GitLab Premium), pipelines (restent en lecture).

## Phase 4 — seulement si le besoin est réel

- Pages collaboratives, Gantt, analytics (#25).
