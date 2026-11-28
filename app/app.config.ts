export default defineAppConfig({
  ui: {
    colors: {
      primary: 'green',
      secondary: 'violet',
      accent: 'orange',
      pop: 'pink',
      info: 'sky',
      warning: 'amber',
      neutral: 'zinc'
    },
    empty: {
      slots: {
        avatar: 'shrink-0 mb-2 bg-primary/10 ring-8 ring-primary/5 [&>[data-slot=icon]]:text-primary'
      }
    }
  }
})
