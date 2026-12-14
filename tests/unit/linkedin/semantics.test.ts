import { describe, expect, it } from 'vitest';
import { interpretPost } from '../../../src/features/linkedin/interpret';
import type { PostObservations } from '../../../src/features/linkedin/observations';

const now = Date.UTC(2026, 0, 3);

function sample(): PostObservations {
  return {
    textContent: '',
    headerText: '',
    timestampText: null,
    profilePath: null,
    activityHeaders: [],
    headerLabels: [],
    actorTexts: [],
    actorLinks: [],
    controlTexts: [],
    linkHosts: [],
    activityTypes: [],
    images: [],
    markers: {
      explicitAd: false,
      sponsored: false,
      promoted: false,
      suggested: false,
      recommendationModule: false,
      reshare: false,
      video: false,
      poll: false,
      carousel: false,
      commentary: false,
      recognizedContainer: true
    }
  };
}

describe('LinkedIn semantics from plain observations', () => {
  it('reports every matching source in category priority order', () => {
    const source = sample();
    source.markers.sponsored = true;
    source.markers.video = true;
    source.activityTypes = ['LOVE', 'LIKE'];
    source.activityHeaders = ['Fixture Person liked this'];
    source.images = [{ width: 200, height: 200 }];
    source.linkHosts = ['www.linkedin.com', 'linkedin.com.example.org'];
    const { classification, facts } = interpretPost(source, now);
    expect(facts.labels).toEqual(['ad', 'video', 'liked', 'loved', 'image', 'link']);
    expect(classification.evidence).toEqual({
      ad: ['structural'],
      video: ['structural'],
      liked: ['activity-attribute', 'header'],
      loved: ['activity-attribute'],
      image: ['image-size'],
      link: ['external-host']
    });
  });

  it('uses actor, profile and relative time signals with the caller clock', () => {
    const source = sample();
    source.actorTexts = ['Fixture Person • Following • 2d'];
    source.profilePath = '/in/fixture/';
    source.timestampText = '2d';
    const { facts, classification } = interpretPost(source, now);
    expect(facts).toMatchObject({
      connectionLevel: 'following',
      profileType: 'individual',
      publishedAtMs: now - 48 * 3600000
    });
    expect(classification.evidence.followed).toEqual(['relationship']);
  });

  it('distinguishes a compact activity lead from a follow invitation or ordinary prose', () => {
    const source = sample();
    source.textContent = 'Suggested: I liked this. Promoted to manager. Following up.';
    source.controlTexts = ['Follow', 'Following up'];
    source.profilePath = '/company/example/';
    source.linkHosts = ['linkedin.com', 'news.linkedin.com'];
    source.images = [{ width: 0, height: 0 }];
    expect(interpretPost(source, now).facts).toMatchObject({
      labels: [],
      profileType: 'company',
      connectionLevel: null
    });
    source.headerText = 'FeedpostFixturePersoncelebratesthis';
    expect(interpretPost(source, now).classification.evidence).toEqual({ celebrated: ['lead'] });
  });

  it('distinguishes an unsupported structure from a recognized post with no matches', () => {
    const source = sample();
    source.markers.recognizedContainer = false;
    expect(interpretPost(source, now).classification).toMatchObject({
      structure: 'unknown',
      missing: ['actor', 'connection', 'profile', 'timestamp', 'text'],
      evidence: {}
    });
    source.markers.recognizedContainer = true;
    source.textContent = 'Plain update';
    expect(interpretPost(source, now).classification).toMatchObject({
      structure: 'recognized',
      missing: ['actor', 'connection', 'profile', 'timestamp'],
      evidence: {}
    });
  });
});
