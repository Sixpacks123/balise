export function describeDevice(userAgent: string | null) {
  if (!userAgent) {
    return 'Unknown device'
  }
  const browser = ['Edg', 'Firefox', 'Chrome', 'Safari'].find(name => userAgent.includes(`${name}/`))
  const os = ['Windows', 'Mac OS', 'Android', 'iPhone', 'Linux'].find(name => userAgent.includes(name))
  return [browser === 'Edg' ? 'Edge' : browser, os].filter(Boolean).join(' on ') || userAgent.slice(0, 60)
}
