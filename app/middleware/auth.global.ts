const publicPages = ['/login', '/register', '/forgot-password', '/reset-password']

export default defineNuxtRouteMiddleware((to) => {
  // Open with or without a session.
  if (to.path.startsWith('/invite/') || to.path.startsWith('/forms/') || to.path === '/unsubscribe') {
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
  // A link from an email names its workspace: switch to it, then drop it from the URL.
  if (loggedIn.value && typeof to.query.workspace === 'string') {
    useCurrentWorkspaceId().value = to.query.workspace
    const { workspace: _, ...query } = to.query
    return navigateTo({ path: to.path, query, hash: to.hash }, { replace: true })
  }
})
