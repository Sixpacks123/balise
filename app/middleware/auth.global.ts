const publicPages = ['/login', '/register', '/forgot-password', '/reset-password']

export default defineNuxtRouteMiddleware((to) => {
  if (to.path.startsWith('/invite/') || to.path.startsWith('/forms/') || to.path.startsWith('/share/')) {
    return
  }
  const { loggedIn } = useUserSession()
  const isPublic = publicPages.includes(to.path)
  if (!loggedIn.value && !isPublic) {
    return navigateTo('/login')
  }
  if (loggedIn.value && isPublic) {
    return navigateTo('/')
  }
})
