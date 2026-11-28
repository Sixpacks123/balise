export default defineAppConfig({
  docus: {
    locale: 'fr'
  },
  ui: {
    colors: {
      primary: 'violet',
      neutral: 'mauve'
    },
    button: {
      slots: {
        base: 'rounded-full'
      }
    },
    badge: {
      slots: {
        base: 'rounded-full'
      }
    }
  },
  seo: {
    title: 'Balise',
    description: 'Documentation de Balise, outil de gestion de projet self-hosted connecté à GitLab.'
  },
  header: {
    title: 'Balise'
  },
  github: {
    url: 'https://github.com/Sixpacks123/balise',
    branch: 'main',
    rootDir: 'docs-site'
  }
})
