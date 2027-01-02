// Root language decision for worker/index.js. Kept apart because workerd treats every named export of the main
// module as an entrypoint and refuses the Worker when one is not a handler.

const LANGUAGE_COOKIE = 'mn-lang';
const CHOICE_COOKIE_EN = `${LANGUAGE_COOKIE}=en; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
const CHOICE_COOKIE_PT = `${LANGUAGE_COOKIE}=pt; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;

/** @param {unknown} value @returns {value is 'en' | 'pt'} */
export const isLanguage = (value) => value === 'en' || value === 'pt';

/** @param {string} s @param {number} start @param {number} end */
function skipSpace(s, start, end) {
  while (start < end && s.charCodeAt(start) <= 32) start++;
  return start;
}

/** @param {string} s @param {number} start @param {number} end */
function trimSpaceEnd(s, start, end) {
  while (end > start && s.charCodeAt(end - 1) <= 32) end--;
  return end;
}

/**
 * RFC 9110 §12.4.2 qvalue > 0 check without regex or Number() (which accepts 1e0 / 0x1).
 * Valid qvalue: ( "0" [ "." 0*3DIGIT ] ) / ( "1" [ "." 0*3("0") ] ).
 * @param {string} header
 * @param {number} start
 * @param {number} end
 */
function isPositiveQValue(header, start, end) {
  const len = end - start;
  if (len === 0 || len > 5) return false;
  const first = header.charCodeAt(start);
  if (first === 49) { // '1'
    if (len === 1) return true;
    if (header.charCodeAt(start + 1) !== 46) return false; // '.'
    for (let i = start + 2; i < end; i++) if (header.charCodeAt(i) !== 48) return false;
    return true;
  }
  if (first !== 48 || len < 3 || header.charCodeAt(start + 1) !== 46) return false; // '0.'
  let nonZero = false;
  for (let i = start + 2; i < end; i++) {
    const code = header.charCodeAt(i);
    if (code < 48 || code > 57) return false;
    if (code !== 48) nonZero = true;
  }
  return nonZero;
}

/** @param {string} s @param {number} code @param {number} start @param {number} end */
function findChar(s, code, start, end) {
  for (let i = start; i < end; i++) if (s.charCodeAt(i) === code) return i;
  return -1;
}

/**
 * Check whether a semicolon-separated parameter slice [pPos, comma) accepts the range (no q= param, or first q= > 0).
 * Bounded strictly within [pPos, comma) so repeated items never scan quadratically.
 * @param {string} header
 * @param {number} pPos
 * @param {number} comma
 */
function acceptsParams(header, pPos, comma) {
  while (pPos < comma) {
    const semi = findChar(header, 59, pPos, comma);
    const nextSemi = semi === -1 ? comma : semi;
    const pStart = skipSpace(header, pPos, nextSemi);
    const pEnd = trimSpaceEnd(header, pStart, nextSemi);
    if (pEnd - pStart >= 2 && (header.charCodeAt(pStart) | 32) === 113 && header.charCodeAt(pStart + 1) === 61) {
      return isPositiveQValue(header, pStart + 2, pEnd);
    }
    pPos = nextSemi + 1;
  }
  return true;
}

/**
 * Portuguese when the browser accepts Portuguese at all: any pt or pt-* range with a q above 0, wherever it sits in
 * the list. English for everything else: the owner's rule, "pt-br or other → us". Reading only the top language
 * served English to a Brazilian whose browser lists English first (the owner's own Chrome sends
 * "en-US,en;q=0.9,pt;q=0.8,..."). q=0 excludes; a range whose q is not a valid qvalue is ignored; `*` names no language.
 * Strict O(N) single-pass ASCII scanner: zero intermediate string/array allocations on the Worker hot path.
 * @param {string | null} header
 * @returns {'en' | 'pt'}
 */
export function negotiate(header) {
  if (!header) return 'en';
  const len = header.length;
  let pos = 0;
  while (pos < len) {
    pos = skipSpace(header, pos, len);
    let comma = header.indexOf(',', pos);
    if (comma === -1) comma = len;
    if (pos + 1 < comma && (header.charCodeAt(pos) | 32) === 112 && (header.charCodeAt(pos + 1) | 32) === 116) {
      const semi = findChar(header, 59, pos + 2, comma);
      const rangeLimit = semi === -1 ? comma : semi;
      const rEnd = trimSpaceEnd(header, pos + 2, rangeLimit);
      const isPtRange = rEnd === pos + 2 || header.charCodeAt(pos + 2) === 45;
      if (isPtRange && (rangeLimit === comma || acceptsParams(header, rangeLimit + 1, comma))) return 'pt';
    }
    pos = comma + 1;
  }
  return 'en';
}

/** @param {string} header @param {number} start @param {number} end @returns {'en' | 'pt' | null} */
function parseLanguageToken(header, start, end) {
  if (end - start !== 2) return null;
  const c0 = header.charCodeAt(start);
  const c1 = header.charCodeAt(start + 1);
  if (c0 === 101 && c1 === 110) return 'en';
  if (c0 === 112 && c1 === 116) return 'pt';
  return null;
}

/**
 * The language the visitor picked with the site's language control, if any.
 * Strict O(N) single-pass Cookie scanner matching the first exact "mn-lang" entry (even if malformed without '=').
 * @param {Request} request
 * @returns {'en' | 'pt' | null}
 */
export function explicitChoice(request) {
  const header = request.headers.get('cookie');
  if (!header) return null;
  const len = header.length;
  const nameLen = LANGUAGE_COOKIE.length;
  let pos = 0;
  while (pos < len) {
    let semi = header.indexOf(';', pos);
    if (semi === -1) semi = len;
    const eq = findChar(header, 61, pos, semi);
    const keyLimit = eq === -1 ? semi : eq;
    const kStart = skipSpace(header, pos, keyLimit);
    const kEnd = trimSpaceEnd(header, kStart, keyLimit);
    if (kEnd - kStart === nameLen && header.startsWith(LANGUAGE_COOKIE, kStart)) {
      if (eq === -1) return null;
      const vStart = skipSpace(header, eq + 1, semi);
      const vEnd = trimSpaceEnd(header, vStart, semi);
      return parseLanguageToken(header, vStart, vEnd);
    }
    pos = semi + 1;
  }
  return null;
}

/**
 * The choice as a server-set cookie. BaseLayout.astro writes it with document.cookie, which Safari keeps only 7 days;
 * the same cookie re-issued by the server keeps its year.
 * @param {'en' | 'pt'} choice
 */
export function choiceCookie(choice) {
  return choice === 'pt' ? CHOICE_COOKIE_PT : CHOICE_COOKIE_EN;
}

/**
 * Extract origin from a Fetch Request URL (already normalized by the Request constructor) without allocating a URL.
 * @param {string} rawUrl
 */
export function requestOrigin(rawUrl) {
  const schemeEnd = rawUrl.indexOf('://');
  if (schemeEnd === -1) return new URL(rawUrl).origin;
  const pathStart = rawUrl.indexOf('/', schemeEnd + 3);
  return pathStart === -1 ? rawUrl : rawUrl.slice(0, pathStart);
}

/**
 * A request made by a page of this site: an internal navigation (never redirected) or the language control's POST
 * (the only one allowed to store a choice). Fetch Metadata first; older browsers still send Origin on a POST and, with
 * the site's strict-origin-when-cross-origin policy, a same-origin Referer.
 * @param {Request} request
 * @param {string} [ownOrigin]
 */
export function isSameOrigin(request, ownOrigin) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const own = ownOrigin ?? requestOrigin(request.url);
  const origin = request.headers.get('origin');
  if (origin) return origin === own;
  const referer = request.headers.get('referer');
  if (!referer) return false;
  try {
    return new URL(referer).origin === own;
  } catch {
    return false;
  }
}

/**
 * An arrival at / that should see /pt-br/: the explicit choice wins; without one, a browser that accepts Portuguese.
 * @param {Request} request
 * @param {'en' | 'pt' | null} [choice]
 * @param {string} [ownOrigin]
 */
export function redirectsToPortuguese(request, choice = explicitChoice(request), ownOrigin) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (isSameOrigin(request, ownOrigin)) return false;
  if (choice) return choice === 'pt';
  return negotiate(request.headers.get('accept-language')) === 'pt';
}
