// GET /api/news — fresh LFC headlines and top stories as JSON (cached at Netlify's edge).
import { fetchAllNews, newsOptions } from '../../lib/news.mjs';
import siteConfig from '../../site.config.mjs';
import topEdits from '../../content/top-stories.mjs';

// (the third argument is only ever passed by the local test preview, so the real pinned stories
// don't change the test headlines; Netlify calls this with just the request and its context)
export default async (_req, _context, { edits = topEdits } = {}) => {
  // KOPON_NOW is only ever set by the local preview and tests (a fixed "now" for the test headlines)
  const now = process.env.KOPON_NOW || undefined;
  const data = await fetchAllNews(siteConfig.news.sources, newsOptions(siteConfig, { edits, ...(now ? { now } : {}) }));
  const ok = data.items.length > 0;
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Browsers may reuse it for 5 minutes; Netlify's CDN for 15 minutes,
      // then serves the old copy while fetching a new one in the background.
      'Cache-Control': 'public, max-age=300',
      'Netlify-CDN-Cache-Control': ok
        ? 'public, durable, s-maxage=900, stale-while-revalidate=3600'
        : 'public, s-maxage=60',
    },
  });
};

export const config = { path: '/api/news' };
