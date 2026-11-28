export default defineAppConfig({
  ui: {
    colors: {
      primary: 'violet',
      secondary: 'violet',
      accent: 'orange',
      pop: 'pink',
      info: 'sky',
      warning: 'amber',
      neutral: 'mauve'
    },
    badge: {
      variants: {
        size: {
          xs: { base: 'rounded-full' },
          sm: { base: 'rounded-full' },
          md: { base: 'rounded-full' },
          lg: { base: 'rounded-full' },
          xl: { base: 'rounded-full' }
        }
      }
    },
    checkbox: {
      slots: {
        base: 'rounded-[0.3rem]'
      }
    },
    pageCard: {
      slots: {
        root: 'rounded-2xl',
        title: 'font-display text-lg font-semibold'
      }
    },
    modal: {
      slots: {
        title: 'font-display text-lg'
      }
    },
    slideover: {
      slots: {
        title: 'font-display text-lg'
      }
    },
    dashboardNavbar: {
      slots: {
        title: 'font-display text-xl'
      }
    },
    navigationMenu: {
      compoundVariants: [{
        variant: 'pill',
        active: true,
        orientation: 'vertical',
        class: {
          link: 'before:bg-primary/10',
          childLink: 'before:bg-primary/10 text-primary'
        }
      }]
    },
    empty: {
      slots: {
        avatar: 'shrink-0 mb-2 bg-primary/10 ring-8 ring-primary/5 [&>[data-slot=icon]]:text-primary',
        title: 'font-display text-lg'
      }
    }
  }
})
