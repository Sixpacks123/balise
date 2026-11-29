export function isAllowedOrigin(headers: Headers, allowedOrigins: string[]) {
  const origin = headers.get('origin')
  if (!origin) {
    return headers.get('sec-fetch-site') !== 'cross-site'
  }
  return allowedOrigins.includes(origin)
}

export function appOrigins(requestUrl: URL | string, appUrl: string) {
  const origins = [new URL(requestUrl).origin]
  if (appUrl) {
    origins.push(new URL(appUrl).origin)
  }
  return origins
}
