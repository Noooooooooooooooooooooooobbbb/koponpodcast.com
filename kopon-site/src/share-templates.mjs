// Share buttons for any page: the phone's own share sheet (share.js), plus plain links that work everywhere
import { esc } from '../lib/text.mjs';

export const SHARE_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
export function shareLinks(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title), both = encodeURIComponent(`${title}\n\n${url}`), tx = encodeURIComponent(`${title}\n\n`);
  return [
    ['WhatsApp', `https://wa.me/?text=${both}`],
    ['X', `https://x.com/intent/tweet?text=${tx}&url=${u}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['Bluesky', `https://bsky.app/intent/compose?text=${both}`],
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${t}`],
    ['Email', `mailto:?subject=${t}&body=${both}`],
  ];
}
export function shareBlock(url, title, { heading = 'Share this article' } = {}) {
  return `<div class="share" data-share data-url="${esc(url)}" data-title="${esc(title)}">
<p class="share-h">${esc(heading)}</p>
<div class="share-row"><button type="button" class="btn btn-primary share-btn" hidden>${SHARE_ICON}<span>Share</span></button>
<button type="button" class="btn share-copy" hidden>Copy link</button>
${shareLinks(url, title).map(([name, href]) => `<a class="share-link" href="${esc(href)}" rel="noopener noreferrer"${href.startsWith('mailto:') ? '' : ' target="_blank"'}>${name}</a>`).join('\n')}</div>
<p class="share-status" role="status" aria-live="polite"></p>
</div>`;
}

