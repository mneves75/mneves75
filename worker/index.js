// Root language for mvneves.dev, run only for "/" and "/lang" (assets.run_worker_first in wrangler.jsonc). Only the
// default export may live here: workerd refuses a main module with a named export that is not a handler (see
// language.js). Security headers come directly from worker/site-headers.js (emitted by scripts/csp-headers.mjs from
// dist/_headers "/*"), eliminating runtime HEAD / asset subrequests and any chance of leaking edge subrequest headers.
import { choiceCookie, explicitChoice, isLanguage, isSameOrigin, redirectsToPortuguese } from './language.js';
import { SITE_HEADERS } from './site-headers.js';

const VARY = 'Accept-Language, Cookie';

// Pre-built static Headers templates (Response copies headers from init.headers, so templates are never mutated).
const LANG_NO_STORE = new Headers(SITE_HEADERS);
LANG_NO_STORE.set('cache-control', 'no-store');

const LANG_405 = new Headers(LANG_NO_STORE);
LANG_405.set('allow', 'POST');

const LANG_204_EN = new Headers(LANG_NO_STORE);
LANG_204_EN.append('set-cookie', choiceCookie('en'));

const LANG_204_PT = new Headers(LANG_NO_STORE);
LANG_204_PT.append('set-cookie', choiceCookie('pt'));

const REDIRECT_BASE = new Headers(LANG_NO_STORE);
REDIRECT_BASE.set('vary', VARY);

const REDIRECT_PT_PLAIN = new Headers(REDIRECT_BASE);
REDIRECT_PT_PLAIN.set('location', '/pt-br/');

const REDIRECT_PT_COOKIE = new Headers(REDIRECT_PT_PLAIN);
REDIRECT_PT_COOKIE.append('set-cookie', choiceCookie('pt'));

/**
 * Parse ?set=en|pt from a query string without allocating URLSearchParams on the common exact form.
 * @param {string} search
 */
function readSetParam(search) {
  if (search === '?set=en') return 'en';
  if (search === '?set=pt') return 'pt';
  if (!search) return null;
  return new URLSearchParams(search).get('set');
}

/**
 * POST /lang?set=en|pt, sent by the language control on click: the choice as an HTTP cookie, which Safari keeps its
 * full year (a document.cookie one only 7 days). Only the site's own pages may set it.
 * @param {Request} request
 * @param {string} ownOrigin
 * @param {string} search
 */
function storeChoice(request, ownOrigin, search) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: LANG_405 });
  if (!isSameOrigin(request, ownOrigin)) return new Response(null, { status: 403, headers: LANG_NO_STORE });
  const choice = readSetParam(search);
  if (!isLanguage(choice)) return new Response(null, { status: 400, headers: LANG_NO_STORE });
  return new Response(null, { status: 204, headers: choice === 'pt' ? LANG_204_PT : LANG_204_EN });
}

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> } }} env
   */
  async fetch(request, env) {
    const rawUrl = request.url;
    const schemeEnd = rawUrl.indexOf('://');
    const pathStart = schemeEnd === -1 ? -1 : rawUrl.indexOf('/', schemeEnd + 3);
    const qIdx = pathStart === -1 ? -1 : rawUrl.indexOf('?', pathStart);
    const hashIdx = pathStart === -1 ? -1 : rawUrl.indexOf('#', qIdx === -1 ? pathStart : qIdx);
    const urlEnd = hashIdx === -1 ? rawUrl.length : hashIdx;
    const pathEnd = qIdx === -1 ? urlEnd : qIdx;
    const pathLen = pathStart === -1 ? 0 : pathEnd - pathStart;
    const hasSearch = qIdx !== -1 && qIdx + 1 < urlEnd;

    if (pathLen === 5 && rawUrl.startsWith('/lang', pathStart)) {
      const search = hasSearch ? rawUrl.slice(qIdx, urlEnd) : '';
      return storeChoice(request, rawUrl.slice(0, pathStart), search);
    }

    const isRoot = pathLen === 1 && rawUrl.charCodeAt(pathStart) === 47; // '/'
    if (!isRoot) return env.ASSETS.fetch(request);

    const choice = explicitChoice(request);
    if (redirectsToPortuguese(request, choice)) {
      // Fixed path plus the request's own query: no open redirect. Never cached, since it depends on the visitor.
      if (!hasSearch) {
        return new Response(null, { status: 302, headers: choice ? REDIRECT_PT_COOKIE : REDIRECT_PT_PLAIN });
      }
      const headers = new Headers(REDIRECT_BASE);
      headers.set('location', `/pt-br/${rawUrl.slice(qIdx, urlEnd)}`);
      if (choice) headers.append('set-cookie', choiceCookie(choice));
      return new Response(null, { status: 302, headers });
    }

    const response = await env.ASSETS.fetch(request);
    // The English root must not be reused for a visitor who would have been redirected.
    const varied = new Response(response.body, response);
    varied.headers.append('vary', VARY);
    if (choice) {
      varied.headers.append('set-cookie', choiceCookie(choice));
      varied.headers.set('cache-control', 'private, max-age=0, must-revalidate');
    }
    return varied;
  },
};
