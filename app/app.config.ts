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
    button: {
      slots: {
        base: 'rounded-full'
      }
    },
    input: {
      slots: {
        base: 'rounded-full'
      }
    },
    select: {
      slots: {
        base: 'rounded-full'
      }
    },
    selectMenu: {
      slots: {
        base: 'rounded-full'
      }
    },
    table: {
      slots: {
        base: 'border-separate border-spacing-0',
        thead: '[&>tr]:after:content-none',
        tbody: 'divide-y-0 [&>tr]:transition-colors [&>tr]:data-[selectable=true]:hover:bg-primary/5 [&>tr]:last:[&>td]:border-b-0',
        tr: 'data-[selected=true]:bg-primary/10',
        th: 'py-2.5 text-xs font-medium tracking-wide text-muted uppercase border-b border-default',
        td: 'py-3.5 text-default border-b border-default/60',
        separator: 'hidden'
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
    dashboardPanel: {
      slots: {
        root: 'bg-default lg:my-2 lg:me-2 lg:min-h-0 lg:rounded-2xl lg:shadow-xs lg:ring lg:ring-default lg:not-last:border-e-0'
      }
    },
    dashboardNavbar: {
      slots: {
        left: 'gap-2.5',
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
