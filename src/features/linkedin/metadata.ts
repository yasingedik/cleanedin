import type { ConnectionLevel, ProfileType } from './types';
import type { PostObservations } from './observations';

const RELATIVE_TOKEN_PATTERN =
  /(\d+)\s*(years?|yrs?|yr|y|months?|mos?|mo|weeks?|wks?|wk|w|days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m(?!o\b)|seconds?|secs?|sec|s)\b/gi;
const RELATIVE_TOKEN_FALLBACK_PATTERN =
  /(\d+)\s*(?:years?|yrs?|yr|y|months?|mos?|mo|weeks?|wks?|wk|w|days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m(?!o\b)|seconds?|secs?|sec|s)\b/i;
const RELATIVE_TOKEN_HEADER_PATTERN =
  /(?:^|[•·|])\s*(\d+\s*(?:years?|yrs?|yr|y|months?|mos?|mo|weeks?|wks?|wk|w|days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m(?!o\b)|seconds?|secs?|sec|s))\b/i;
const LEAD_ACTIVITY_NAME_PATTERNS = [
  /^(.+?)\s+(?:reposted|reshared|shared)\s+(?:this|a post)\b/i,
  /^(.+?)\s+(?:commented|liked|loves?|supports?|celebrates?|followed)\b/i,
  /^(.+?)\s+[•·|]\s*(?:following|1st|2nd|3rd\+?)\b/i,
  /^(.+?)\s+posted\b/i
] as const;

const HOURS_BY_UNIT: Record<string, number> = {
  y: 24 * 365,
  yr: 24 * 365,
  yrs: 24 * 365,
  year: 24 * 365,
  years: 24 * 365,
  mo: 24 * 30,
  mos: 24 * 30,
  month: 24 * 30,
  months: 24 * 30,
  w: 24 * 7,
  wk: 24 * 7,
  wks: 24 * 7,
  week: 24 * 7,
  weeks: 24 * 7,
  d: 24,
  day: 24,
  days: 24,
  h: 1,
  hr: 1,
  hrs: 1,
  hour: 1,
  hours: 1,
  m: 1 / 60,
  min: 1 / 60,
  mins: 1 / 60,
  minute: 1 / 60,
  minutes: 1 / 60,
  s: 1 / 3600,
  sec: 1 / 3600,
  secs: 1 / 3600,
  second: 1 / 3600,
  seconds: 1 / 3600
};

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function extractLeadTimestampToken(leadText: string): string | null {
  const head = leadText.slice(0, 220);
  const explicit = head.match(RELATIVE_TOKEN_HEADER_PATTERN)?.[1] ?? null;
  if (explicit) {
    return explicit;
  }

  return head.match(RELATIVE_TOKEN_FALLBACK_PATTERN)?.[0] ?? null;
}

function parseDateHours(raw: string, nowMs: number): number | null {
  const parsedDate = Date.parse(raw);
  if (Number.isNaN(parsedDate)) {
    return null;
  }

  const deltaHours = (nowMs - parsedDate) / (1000 * 60 * 60);
  return deltaHours >= 0 ? deltaHours : null;
}

function parseRelativeHours(raw: string): number | null {
  let totalHours = 0;
  let tokenCount = 0;

  for (const match of raw.matchAll(RELATIVE_TOKEN_PATTERN)) {
    if (!match[1] || !match[2]) {
      continue;
    }

    const value = Number(match[1]);
    const multiplier = HOURS_BY_UNIT[match[2].toLowerCase()];

    if (Number.isNaN(value) || typeof multiplier !== 'number') {
      continue;
    }

    tokenCount += 1;
    totalHours += value * multiplier;
  }

  return tokenCount > 0 ? totalHours : null;
}

export function parseAgeHours(rawTimestamp: string | null, nowMs: number): number | null {
  if (!rawTimestamp) {
    return null;
  }

  const source = normalizeText(rawTimestamp).toLowerCase();
  const looksLikeDate = /\d{4}-\d{2}-\d{2}/.test(source) || /\d{1,2}:\d{2}/.test(source) || source.includes('t');

  if (looksLikeDate) {
    const parsed = parseDateHours(source, nowMs);
    if (parsed !== null) {
      return parsed;
    }
  }

  const relative = parseRelativeHours(source);
  if (relative !== null) {
    return relative;
  }

  return parseDateHours(source, nowMs);
}

function normalizeActorName(value: string): string | null {
  const normalized = normalizeText(value)
    .replace(/\s+/g, ' ')
    .replace(/^[·•|,:;\-]+/, '')
    .replace(/[·•|,:;\-]+$/, '');

  if (normalized.length < 2 || normalized.length > 120) {
    return null;
  }

  const lower = normalized.toLowerCase();
  const blocked = ['follow', 'connect', 'message', 'see more', 'view profile', 'learn more', 'subscribe'];
  if (blocked.some((token) => lower === token)) {
    return null;
  }

  if (/\b(?:hours?|days?|weeks?|months?|years?|1st|2nd|3rd\+?)\b/i.test(normalized) && normalized.length < 8) {
    return null;
  }

  return normalized;
}

function extractActorNames(source: PostObservations, leadText: string): string[] {
  const namesByKey = new Map<string, string>();

  const registerName = (value: string | null): void => {
    if (!value) {
      return;
    }

    const key = value.toLowerCase();
    if (!namesByKey.has(key)) {
      namesByKey.set(key, value);
    }
  };

  for (const anchor of source.actorLinks) {
    const normalized = normalizeActorName(anchor);
    registerName(normalized);

    if (namesByKey.size >= 20) {
      break;
    }
  }

  for (const pattern of LEAD_ACTIVITY_NAME_PATTERNS) {
    const match = leadText.match(pattern);
    const candidate = match?.[1] ?? null;
    if (!candidate) {
      continue;
    }

    const normalized = normalizeActorName(candidate);
    registerName(normalized);
  }

  for (const signal of source.actorTexts) {
    const text = normalizeText(signal);
    if (!text) {
      continue;
    }

    const headByMarker = text.split(/[•·|]/)[0] ?? '';
    const beforeRelativeToken = headByMarker.replace(
      /\s+\d+\s*(?:years?|yrs?|yr|y|months?|mos?|mo|weeks?|wks?|wk|w|days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b.*$/i,
      ''
    );
    const normalized = normalizeActorName(beforeRelativeToken);
    registerName(normalized);

    if (namesByKey.size >= 20) {
      break;
    }
  }

  return [...namesByKey.values()];
}

function extractConnectionLevelFromSignal(signal: string): ConnectionLevel | null {
  const hasMarkerBoundToken = (token: string): boolean =>
    new RegExp(`(?:^|[•·|])\\s*${token}\\b`).test(signal) || new RegExp(`\\b${token}\\b\\s*(?:[•·|]|$)`).test(signal);

  const hasFollowingToken = /\bfollowing(?!\s*up\b)/.test(signal);
  const hasFollowersToken = /\bfollowers?\b/.test(signal);
  const hasConnectionMarkers = /[•·|]/.test(signal) || /\b(?:1st|2nd|3rd\+?)\b/.test(signal);
  const hasFollowingWithRelativeAge = /\bfollowing(?!\s*up\b)\s*\d+\s*(?:y|yr|yrs|mo|mos|w|wk|wks|d|h|m|s)\b/.test(
    signal
  );
  const hasFollowingAfterMarker = /(?:^|[•·|])\s*following(?!\s*up\b)/.test(signal);
  const hasFollowingNearTimestamp =
    /\bfollowing(?!\s*up\b)[^a-z0-9]{0,12}.{0,80}\b\d+\s*(?:y|yr|yrs|mo|mos|w|wk|wks|d|h|hr|hrs|m|min|mins)\b/.test(
      signal
    );

  if (
    !/\bfollowed\b/.test(signal) &&
    (hasFollowingAfterMarker ||
      /\bfollowing(?!\s*up\b)\s*(?:[•·|]|$)/.test(signal) ||
      hasFollowingWithRelativeAge ||
      (!hasFollowersToken && hasFollowingNearTimestamp) ||
      (hasFollowingToken && hasConnectionMarkers))
  ) {
    return 'following';
  }

  if (hasMarkerBoundToken('1st')) {
    return 'first';
  }

  if (hasMarkerBoundToken('2nd')) {
    return 'second';
  }

  if (hasMarkerBoundToken('3rd\\+?')) {
    return 'third_plus';
  }

  return null;
}

function connectionFrom(source: PostObservations): ConnectionLevel | null {
  if (source.controlTexts.some((text) => /\bfollowing\b(?!\s+up\b)|\bunfollow\b/i.test(text))) return 'following';
  for (const text of [...source.actorTexts.slice(0, 8), ...source.actorLinks.slice(0, 12), source.headerText]) {
    const level = extractConnectionLevelFromSignal(normalizeText(text).toLowerCase().slice(0, 280));
    if (level) return level;
  }
  return null;
}

function extractProfileType(
  source: PostObservations,
  actorNames: string[],
  connectionLevel: ConnectionLevel | null
): ProfileType {
  const actorHref = source.profilePath;
  if (actorHref) {
    if (actorHref.includes('/in/')) {
      return 'individual';
    }

    if (actorHref.includes('/company/')) {
      return 'company';
    }

    if (actorHref.includes('/groups/')) {
      return 'group';
    }
  }

  const head = source.headerText.toLowerCase().slice(0, 200);
  const actorSignalText = normalizeText(source.actorTexts[0] ?? '').toLowerCase();
  if (head.includes('group')) {
    return 'group';
  }

  if (head.includes('followers')) {
    return 'company';
  }

  if (head.includes('company')) {
    return 'company';
  }

  if (/\b(?:following|1st|2nd|3rd\+?)\b/.test(actorSignalText)) {
    return 'individual';
  }

  if (connectionLevel || actorNames.length > 0) {
    return 'individual';
  }

  return 'other';
}

export function publicationSignal(source: PostObservations): string | null {
  if (source.timestampText || !source.markers.recognizedContainer) return source.timestampText;
  return extractLeadTimestampToken(source.headerText.slice(0, 360));
}

export function interpretMetadata(source: PostObservations, nowMs: number) {
  const lead = source.headerText.slice(0, 360);
  const actorNames = extractActorNames(source, lead);
  const connectionLevel = connectionFrom(source);
  const profileType = extractProfileType(source, actorNames, connectionLevel);
  const timestamp = publicationSignal(source);
  const hours = parseAgeHours(timestamp, nowMs);
  return {
    actorNames,
    connectionLevel,
    profileType,
    hasTimestamp: Boolean(timestamp),
    publishedAtMs: hours === null ? null : nowMs - hours * 3_600_000
  };
}
