---
seo:
  title: Balise
  description: Gestion de projet self-hosted, multi-utilisateur, temps réel, connectée à GitLab et utilisable par Claude Code.
---

::u-page-hero
#title
Balise

#description
Projets, tâches, roadmap et releases sur votre propre serveur. Multi-utilisateur, en temps réel, connecté à GitLab, avec une API et un serveur MCP pour Claude Code.

#links
  :::u-button
  ---
  color: neutral
  size: xl
  to: /demarrer/introduction
  trailing-icon: i-lucide-arrow-right
  ---
  Commencer
  :::

  :::u-button
  ---
  color: neutral
  icon: i-simple-icons-github
  size: xl
  to: https://github.com/Sixpacks123/balise
  variant: outline
  ---
  Code source
  :::
::

::u-page-section
#title
Ce que fait Balise

#features
  :::u-page-feature
  ---
  icon: i-lucide-square-kanban
  to: /utilisation/projets-et-taches
  ---
  #title
  Projets et tâches

  #description
  Statut, priorité, assigné, échéance, labels, sous-tâches et tâches récurrentes. Vues liste, kanban et calendrier.
  :::

  :::u-page-feature
  ---
  icon: i-lucide-milestone
  to: /utilisation/planification
  ---
  #title
  Planification

  #description
  Jalons, releases et cycles, réunis dans une roadmap par projet, exportable en Markdown ou Word.
  :::

  :::u-page-feature
  ---
  icon: i-lucide-users
  to: /utilisation/workspaces-et-roles
  ---
  #title
  Équipes

  #description
  Workspaces, rôles, invitations et mises à jour en temps réel pour tous les membres.
  :::

  :::u-page-feature
  ---
  icon: i-simple-icons-gitlab
  to: /administration/gitlab
  ---
  #title
  GitLab

  #description
  Issues, merge requests, pipelines, tags et releases rattachés aux tâches, en lecture seule.
  :::

  :::u-page-feature
  ---
  icon: i-lucide-bot
  to: /api/mcp
  ---
  #title
  Claude Code

  #description
  Serveur MCP intégré : Claude lit et met à jour vos tâches avec un token API.
  :::

  :::u-page-feature
  ---
  icon: i-lucide-server
  to: /demarrer/installation
  ---
  #title
  Self-hosted

  #description
  Une application Nuxt et une base PostgreSQL. Vos données restent chez vous.
  :::
::
