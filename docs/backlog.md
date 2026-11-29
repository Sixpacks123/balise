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
- **Décisions ouvertes** (#19) : tranchées par Aubin le 2026-11-28 : pas de CLI (API v1 et MCP suffisent), `delete_task` ajouté au MCP. Lien entre releases Balise et tags GitLab : par le nom du tag (#74).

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

- **Epics multi-niveaux et tableau d'epics** (#28) : objectifs, programmes, puis tâches ; kanban des epics. Fait (PR #86 et #117) : objet epic séparé, choisi par Aubin, API v1 et MCP, champ epic sur la page de tâche. Puis labels et regroupement par label, et epics rattachés à un projet à la demande d'Aubin (2026-11-28).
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
- **Paramètres et état de l'instance** (#46) ⚠️ : état de la config et email de test, sans secret dans l'UI (règle « secrets par variables d'environnement »). Fait (PR #86 et #117) : état, email de test, domaines autorisés, annonce, nom d'instance, rôle par défaut d'une invitation.
- **Workspaces vus par l'admin** (#47) : liste, workspaces orphelins, suppression tracée. Fait (PR #86).
- **RBAC** (#48) ⚠️ : rôles par projet et projets privés d'abord (fait, PR #86) ; rôles personnalisés proches des « workflows configurables » : pas maintenant (choix d'Aubin le 2026-11-28), à reprendre si le besoin apparaît.
- **Statistiques d'usage** (#49) ⚠️ phase 4 : compteurs simples sur la page Administration.
- **Données personnelles** (#50) : export JSON et suppression de son compte. Fait (PR #86).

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

## Quotidien du développeur

Demandé par Aubin le 2026-11-28 : un outil tout-en-un, gratuit, simple. Le suivi du temps et les champs personnalisés sortent du hors-périmètre de CLAUDE.md (à mettre à jour avec ces issues). ❓ indique ce qui reste à discuter.

- **Suivi du temps** (#87) : estimé, passé, timer, page « Mes temps », export Excel des feuilles de temps.
- **Dépendances sur la roadmap** (#88) : badge « Bloquée », alerte sur les jalons et releases à risque, filtre bloquées / bloquantes.
- **Modèles de tâches et de projets** (#89) : Bug, Spike, Mise en production fournis par défaut ; projet créé depuis un modèle.
- **Boîte de réception** (#90) : mentions @, suivi de tâche, nouveaux types de notification, résumé par email. Fait : boîte de réception (/inbox, filtres), mentions `@email` avec menu dans l'éditeur, suivi de tâche, notifications assigné, mentionné, commenté, statut, demande traitée, préférences par type (app, e-mail, aucun), e-mails immédiats et résumé quotidien ou hebdo, désinscription par lien signé, v1 et MCP. Fait (PR #212) : boîte de réception `/inbox` (non lues, toutes, mentions), mentions `@email` avec menu dans l'éditeur, suivi de tâche, notifications assigné, mentionné, commenté, statut changé et demande traitée, canal par type (app, e-mail, aucun), e-mails immédiats et résumé quotidien ou hebdo, désinscription par lien signé, v1 et MCP.
- **Vues sauvegardées partagées** (#91) : filtres, tri, colonnes et affichage, personnelles ou partagées.
- **Champs personnalisés** (#92) : texte, nombre, date, listes, membre ; filtrables, dans l'export.
- **Journal de bord quotidien** (#93) : commits, MR et tâches du jour, copie pour le daily, export Markdown.
- **Environnements** (#94) : tâche déployée en recette ou en prod, lu depuis les déploiements GitLab.
- **Liens vers le code** (#95) : fichier et lignes rattachés à une tâche, tâches d'un fichier depuis l'IDE via le MCP.
- **Mode focus** (#96) : la tâche en cours, son timer, sa branche, sa MR et sa checklist sur un écran.
- **Notes techniques et ADR** (#97) ❓ : Aubin doute de l'utilité d'un wiki, à arbitrer avec #25.
- **Ce qui m'attend** (#98) : tâches, MR à relire, pipelines cassés, en une liste triée par urgence.
- **Statut piloté par la CI GitLab** (#99) ❓ : badge de pipeline ou statut automatique, rien à coder avant décision.
- **Temps réel partout** (#100) : pages encore statiques, présence, conflits d'édition, reconnexion.
- **Documents du projet** (#101) : fichiers, dossiers, versions, pièces jointes des tâches, stockage local ou S3.
- **Diagrammes Mermaid et Excalidraw** (#175) : rendus dans les descriptions, les commentaires et les documents ; Mermaid d'abord (texte, compatible GitLab et MCP), Excalidraw avec #101. Demandé par Aubin le 2026-11-29.

Liste complémentaire, validée par Aubin le 2026-11-28 :

- **Création rapide en langage naturel** (#103) : `Corriger le login demain @paul #bug !p1`, parseur partagé avec l'API v1 et le MCP. Fait (PR #201) : champ en haut de la liste et du kanban du projet (Entrée crée, Maj+Entrée ouvre le formulaire pré-rempli), `quick` dans `create_task` (API v1 et MCP) ; pas encore dans Cmd+K ni la to-do perso.
- **Raccourcis clavier** (#105) : création, navigation j/k, actions sur la tâche, aide sur `?`. Fait : `c` crée une tâche dans le projet ouvert ; les actions a/i/s/p/l/d/m portent sur la tâche ouverte.
- **Favoris et récents** (#106) : dans la barre latérale et Cmd+K. Fait : projets, tâches et filtres sauvegardés (les documents n'existent pas encore).
- **Corbeille et annulation** (#107) : « Annuler » après une action, restauration sous 30 jours.
- **Notes de version** (#108) : générées depuis les tâches d'une release, groupées par label. Fait (PR #117).
- **Page publique en lecture** (#109) : roadmap ou release partagée par lien, champs limités.
- **Formulaire public de demande** (#110) : vers la boîte de tri, avec anti-abus. Fait : formulaire par workspace ou par projet, sans champs supplémentaires ni pièces jointes (pas encore de documents).
- **Flux iCal** (#111) : échéances, rappels, jalons et releases dans Outlook ou Google Agenda. Fait (PR #117).
- **Webhooks sortants** (#112) : signés HMAC, reprises, protection SSRF. Fait (PR #165) : paramètres du workspace, API v1, historique des 50 derniers envois, désactivation après 5 échecs avec notification aux admins.
- **PWA et notifications push** (#113) : installable, lecture hors ligne.
- **Application desktop** (#189) ❓ : Tauri (Rust) autour du front existant, connexion à une instance self-hosted, notifications natives, raccourci global, deep links `balise://`, mises à jour automatiques. Demandé par Aubin le 2026-11-29, pour plus tard.
- **Charge par personne et absences** (#114) : capacité, congés, réassignation.
- **Relations doublon de et liée à** (#115) : en plus de « bloque ». Fait (PR #117).
- **Rétrospective de cycle** (#116) : Bien, À améliorer, Actions transformées en tâches.

Non retenu : estimation assistée par Claude (refusée par Aubin).

## Chefs de projet

Proposé le 2026-11-28, validé par Aubin : ce qui manque à un chef de projet qui n'est pas développeur. Chaque fonctionnalité est documentée dans la doc Docus (`docs-site/`). ⚠️ indique ce qui touche le hors-périmètre de CLAUDE.md.

- **Point d'avancement hebdo** (#127) : sans IA, rapport calculé (terminé, en retard, échéances à venir, bloqué, nouvelles demandes, santé des jalons), météo choisie à la main et commentaire libre ; publié dans le projet, exportable et envoyé par email.
- **Réunions et comptes rendus** (#128) : date, participants, ordre du jour ; les lignes « Action : … @paul » du compte rendu deviennent des tâches.
- **Page Projets enrichie** (#129) : santé, avancement, prochaine échéance et retard de chaque projet, plutôt qu'une vue portefeuille séparée.
- **Risques et décisions** (#130) : registre simple par projet, action de réduction transformable en tâche. Fait (PR #169) : registre des risques (criticité probabilité × impact, revue, jalon ou release) et journal des décisions (tâches liées, remplacement), API v1 et MCP.
- **Validation** (#131) : une tâche ou une release demande l'approbation de valideurs désignés, avec la trace de qui a validé.
- **Import Jira, Trello, Plane et CSV** (#132) ⚠️ : l'import est hors périmètre dans CLAUDE.md, à mettre à jour avec l'issue.
- **Prise en main** (#133) : projet exemple, checklist de démarrage, états vides guidants.

Non retenu : budget (jours prévus contre consommés), jugé inutile par Aubin.

## Agents de code

Demandé par Aubin le 2026-11-28, ❓ à discuter : Aubin n'est pas sûr de garder cette direction.

- **Piloter les agents de code** (#150) ❓ : tokens d'agent avec nom et badge, garde-fous par token (outils, projets, jamais de merge), `start_task` et `submit_task` avec validation humaine, vue Agents, et MCP économe en tokens (contexte de tâche en un appel, champs choisis, pagination, commentaires bornés, métriques).
- **Brancher d'autres agents que Claude** (#173) ❓ : clients MCP testés et documentés (Codex, modèles locaux via Ollama ou équivalent), bonne config affichée dans Settings > Agents, pont stdio, outils lisibles par un petit modèle. Demandé par Aubin le 2026-11-29, pour plus tard.

### Agents économes en tokens

Proposé le 2026-11-29, validé par Aubin. Dans l'ordre : mesurer d'abord, puis éviter que chaque agent redécouvre ce que le précédent savait. Aucun résumé généré par IA : la mémoire et les passations sont écrites par des humains ou par les agents eux-mêmes.

- **Mesurer les tokens** (#176) : outil et tâche dans `agent_usage`, estimation en tokens par outil, par tâche et pour la liste d'outils, dans la vue Agents.
- **Profils d'outils** (#177) : développeur, planification, complet, par token ou par agent ; descriptions raccourcies.
- **Passation structurée** (#178) : fait, fichiers touchés, reste à faire, pièges, rendue en tête de `get_task_context`.
- **Réponses « depuis »** (#179) : `since` ou jeton d'état sur `get_task_context`, `search_tasks` et l'activité.
- **Mémoire de projet** (#180) : notes courtes par projet (fait, convention, décision, piège), outils `remember` et `recall`, éditables dans Balise. Rejoint #97.
- **Sorties stables pour le cache du client** (#181) : liste d'outils et ordre des clés stables, pas de valeurs relatives.
- **Format tabulaire optionnel** (#182) : `format: table` pour les listes longues, à garder seulement si la mesure le justifie.
- **Ressources MCP** (#183) : `balise://task/WEB-12`, mentionnables avec `@`.
- **Export Markdown compatible Obsidian** (#184) : mémoire et décisions d'un projet en fichiers Markdown avec en-tête YAML.
- **Recherche étendue** (#185) : commentaires, décisions et mémoire dans la recherche plein texte et le MCP ; sémantique reportée.
- **RTK dans la doc** (#186) : conseiller RTK pour les sorties shell, rien à coder.

## Phase 4 — seulement si le besoin est réel

- Pages collaboratives, Gantt, analytics (#25).
