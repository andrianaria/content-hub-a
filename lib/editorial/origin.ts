export function sameOriginRequest(headers: Headers, requestUrl: string): boolean {
  if (headers.get("sec-fetch-site") === "cross-site") return false
  const origin = headers.get("origin")
  if (!origin) return true
  try {
    const expected = new URL(requestUrl)
    const host = headers.get("host")
    if (host) {
      if (!/^[a-zA-Z0-9.\-:\[\]]+$/.test(host)) return false
      expected.host = host
    }
    const supplied = new URL(origin)
    return ["http:", "https:"].includes(supplied.protocol) && supplied.origin === origin && supplied.origin === expected.origin
  } catch {
    return false
  }
}
