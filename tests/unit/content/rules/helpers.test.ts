import { describe, expect, it } from 'vitest';
import { hasExternalLink } from '../../../../src/features/linkedin/classifier';
import { observePost } from '../../../../src/sites/linkedin/observations';
import { postScope } from '../../../../src/sites/linkedin/scope';

function buildPostWithLinks(links: string[]) {
  const root = document.createElement('article');
  for (const href of links) {
    const link = document.createElement('a');
    link.href = href;
    root.append(link);
  }
  return observePost(postScope(root)).linkHosts;
}

describe('rules/helpers hasExternalLink', () => {
  it('returns false for linkedin root and subdomain hosts', () => {
    const post = buildPostWithLinks([
      'https://linkedin.com/feed/',
      'https://www.linkedin.com/in/example/',
      'https://jobs.linkedin.com/listings',
      'https://www.linkedin.com./feed/'
    ]);

    expect(hasExternalLink(post)).toBe(false);
  });

  it('returns true for non-linkedin hosts', () => {
    const post = buildPostWithLinks(['https://example.com/story']);

    expect(hasExternalLink(post)).toBe(true);
  });

  it('returns true for deceptive hosts containing linkedin.com as a substring', () => {
    const post = buildPostWithLinks([
      'https://www.linkedin.com.evil.example/path',
      'https://evil-linkedin.com/path'
    ]);

    expect(hasExternalLink(post)).toBe(true);
  });
});
