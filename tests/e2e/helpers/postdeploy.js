export function resolveApiUrl(targetUrl, path) {
  const target = new URL(targetUrl);
  const apiOrigin = ['mangeshraut712.github.io', 'mangeshrautarchive.vercel.app'].includes(
    target.hostname
  )
    ? 'https://assistme-chat.mangeshraut712.workers.dev'
    : target.origin;
  return new URL(path, apiOrigin).toString();
}
