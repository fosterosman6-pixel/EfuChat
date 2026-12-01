/**
 * Turns links from outside the app into screens. Share links look like
 * https://efulogistixtech.com/efuchat/<kind>#<id>; that page opens efuchat://<kind>/<id>.
 * Kinds: reel, post, user (a profile), item (a Market listing), join (a group invite).
 */
const ID = /^[A-Za-z0-9]{6,40}$/;

export function linkTarget(url: string): string | null {
  const m =
    url.match(/^efuchat:\/\/(reel|post|user|item)\/([^/?#]+)/) ??
    url.match(/^https:\/\/(?:www\.)?efulogistixtech\.com\/efuchat\/(reel|post|user|item)\/?#([^/?#]+)/);
  if (m && ID.test(m[2])) {
    const id = m[2];
    if (m[1] === 'reel') return `/reels?start=${id}`;
    if (m[1] === 'post') return `/post/${id}`;
    if (m[1] === 'user') return `/profile/${id}`;
    return `/market/${id}`;
  }
  const j = url.match(/^https:\/\/(?:www\.)?efulogistixtech\.com\/efuchat\/join\/?#(.+)$/);
  if (j) return `/join/${j[1]}`;
  return null;
}

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return linkTarget(path) ?? path;
  } catch {
    return path;
  }
}
