<p><img src="public/brand/balise-logo-horizontal.svg" alt="Balise" width="260"></p>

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

Pour des données de démo, avec le serveur de dev lancé : `pnpm db:seed`, puis connexion avec `demo@balise.local` / `demo1234`.
Le seed crée deux workspaces (« Acme Software », dont demo est owner, et « Northwind Studio », dont demo est admin), 7 projets dont un archivé,
des tâches, sous-tâches, tâches récurrentes, commentaires, jalons, releases, sprints, filtres sauvegardés et rappels. Les dates sont relatives au jour du seed.
Autres comptes, même mot de passe : `alice`, `bruno`, `chloe`, `david`, `emma`, `farid`, `gael`, `hugo` (`@balise.local`).
Relancer le seed recrée ces deux workspaces : les modifications faites dedans sont perdues.

## Production

`docker compose -f docker-compose.prod.yml up -d --build`, après avoir copié `.env.production.example` en `.env` et l'avoir rempli. Migrations au démarrage, healthcheck sur `/api/health`. Détails, reverse proxy et sauvegardes : page Déploiement de la doc (`docs-site/content/3.administration/0.deploiement.md`).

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

## Comptes et administration

- Le premier compte créé est administrateur de l'instance (page Administration : utilisateurs, désactivation, mode d'inscription ouvert, sur invitation ou fermé). Une instance sans administrateur actif en retrouve un à la connexion suivante : le compte actif le plus ancien.
- Un compte désactivé ne peut plus se connecter, ses sessions sont rejetées et ses tokens API ne fonctionnent plus.
- Mot de passe oublié et invitations envoient un email si `NUXT_SMTP_URL` est renseigné (ex. `smtps://user:pass@smtp.example.com:465`, expéditeur `NUXT_SMTP_FROM`). Sans SMTP, l'email est écrit dans les logs en développement, et le lien d'invitation reste affiché à l'admin qui l'a créé.
- `NUXT_APP_URL` (adresse publique de Balise) est obligatoire en production : les liens des emails en dépendent, pas de l'en-tête `Host` de la requête.

## Sécurité

- Sessions : chaque connexion est une ligne en base (appareil, IP, dernière activité). Paramètres > Sécurité liste ses sessions et permet de les fermer ; l'admin peut déconnecter un compte partout. Durée maximale : `NUXT_SESSION_MAX_AGE_DAYS`. Derrière un reverse proxy, `NUXT_TRUST_PROXY=true` pour lire l'IP réelle.
- Journal d'audit (Administration > Audit log) : connexions, échecs, changements de mot de passe, 2FA, actions d'admin, tokens. Purgé après `NUXT_AUDIT_RETENTION_DAYS` jours par le job `maintenance:purge`.
- Corbeille (Paramètres > Corbeille) : une tâche supprimée y reste `NUXT_TRASH_RETENTION_DAYS` jours (30 par défaut), puis le job `maintenance:purge` la supprime définitivement.
- Connexion : limitée par IP, compte bloqué 15 minutes après `NUXT_LOGIN_MAX_ATTEMPTS` échecs (l'admin peut le débloquer). Mots de passe d'au moins `NUXT_PASSWORD_MIN_LENGTH` caractères, mots de passe courants refusés.
- Tokens API : expiration à 30, 90 ou 365 jours (90 par défaut), ou sans expiration.
- Double authentification (TOTP, avec codes de secours) : facultative, ou exigée pour les admins ou pour tous (Administration > Settings). Le secret est chiffré avec une clé dérivée de `NUXT_APP_SECRET`.
- SSO : connexion avec GitLab (`NUXT_OAUTH_GITLAB_*`) et/ou un fournisseur OIDC (`NUXT_OAUTH_OIDC_*`), voir `.env.example`. URL de redirection à déclarer chez le fournisseur : `https://<balise>/auth/gitlab` ou `https://<balise>/auth/oidc`. Un compte existant est rattaché par son email vérifié ; sinon un compte est créé selon le mode d'inscription (en mode invitation, seulement si une invitation attend cet email). L'admin peut réserver le mot de passe aux administrateurs (« Single sign-on only »), qui gardent ainsi un accès de secours.

## Droits

Rôles d'un workspace, du plus faible au plus fort : viewer, guest, member, admin, owner. Chaque rôle a les droits des rôles inférieurs, sauf la limite par projet du guest : il ne voit que les projets qu'un admin lui ouvre, et pas le journal d'activité. Le serveur vérifie tout (services) ; l'UI masque ou désactive les actions non permises.

| Action | viewer | guest | member | admin | owner |
| --- | :-: | :-: | :-: | :-: | :-: |
| Voir projets, tâches, roadmap, membres | ✓ | ✓ (ses projets) | ✓ | ✓ | ✓ |
| Voir l'activité du workspace | ✓ | | ✓ | ✓ | ✓ |
| Filtres sauvegardés et rappels (personnels), tokens API (limités à son rôle) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Quitter le workspace | ✓ | ✓ | ✓ | ✓ | ✓ (s'il reste un owner) |
| Commenter ; modifier ou supprimer son propre commentaire | | ✓ | ✓ | ✓ | ✓ |
| Créer, modifier, supprimer des tâches | | | ✓ | ✓ | ✓ |
| Créer et modifier labels, jalons, cycles, releases | | | ✓ | ✓ | ✓ |
| Supprimer le commentaire d'un autre | | | | ✓ | ✓ |
| Supprimer labels, jalons, cycles, releases | | | | ✓ | ✓ |
| Créer, modifier, archiver un projet ; lier un projet GitLab | | | | ✓ | ✓ |
| Inviter, changer le rôle, retirer un membre (hors owners) ; choisir les projets d'un guest | | | | ✓ | ✓ |
| Renommer le workspace | | | | ✓ | ✓ |
| Nommer ou retirer un owner, transférer la propriété, supprimer le workspace | | | | | ✓ |

Rôle par projet : un member ou un viewer peut recevoir sur un projet le rôle viewer, member ou admin, qui remplace son rôle de workspace pour ce projet (les droits « projet » du tableau : tâches, commentaires, jalons, cycles, releases, modifier le projet, GitLab). Un projet privé n'est visible que des admins et owners du workspace et des personnes qui y ont un rôle.

L'administrateur de l'instance est un droit à part : il gère les comptes et l'inscription, pas le contenu des workspaces dont il n'est pas membre.

La documentation utilisateur (site Docus) est dans [docs-site](./docs-site), publiée sur https://sixpacks123.github.io/balise/.

Les règles du projet sont dans [CLAUDE.md](./CLAUDE.md).
