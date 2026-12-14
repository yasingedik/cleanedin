// The manifest owns the origin. Both filtering and the embedded panel are
// home-feed features, not post-detail, search or prefix-matched features.
export function isFeedRoute({ pathname }: URL): boolean {
  return pathname === '/' || pathname === '/feed' || pathname === '/feed/';
}
