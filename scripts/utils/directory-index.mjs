import express from 'express';
import { rateLimit } from 'express-rate-limit';

/** Resolve only the two generated indexes; never use a request path as a redirect destination. */
export function directoryIndex(path) {
  switch (path.toLowerCase()) {
    case '/blog':
    case '/blog/':
      return { directory: 'blog', destination: '/blog/' };
    case '/case-studies':
    case '/case-studies/':
      return { directory: 'case-studies', destination: '/case-studies/' };
    default:
      return null;
  }
}

export function createDirectoryIndexRouter(root, { limit = 120, windowMs = 60_000 } = {}) {
  const router = express.Router();
  const limiter = rateLimit({ windowMs, limit, standardHeaders: 'draft-8', legacyHeaders: false });
  router.get(['/blog', '/case-studies'], limiter, (req, res) => {
    const target = directoryIndex(req.path);
    if (!target) return res.sendStatus(404);
    if (!req.path.endsWith('/')) {
      // URLSearchParams serializes controls and delimiters; the path is a fixed allowlist value.
      const query = new URL(req.originalUrl, 'http://local.invalid').searchParams.toString();
      return res.redirect(308, target.destination + (query ? '?' + query : ''));
    }
    return res.sendFile(`${target.directory}/index.html`, { root }, err => {
      if (err && !res.headersSent) {
        res
          .status(err.statusCode || 404)
          .type('text')
          .send('Directory index not found');
      }
    });
  });
  return router;
}
