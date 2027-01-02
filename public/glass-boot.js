// @ts-nocheck — browser runtime shim loaded directly from /glass-boot.js
(() => {
  'use strict';
  const script = typeof document !== 'undefined' ? document.currentScript : null;
  if (!script) return;
  const project = script.getAttribute('data-project') || '';
  const host = script.getAttribute('data-host') || '';
  const persistence = script.getAttribute('data-persistence') || 'cookieless';
  const allowedOrigin = script.getAttribute('data-origin') || '';
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(project) || host !== '/_glass' || persistence !== 'cookieless') return;
  if (!allowedOrigin || typeof location === 'undefined' || location.origin !== allowedOrigin) return;

  const isGlassUrl = (input) => {
    const raw = typeof input === 'string'
      ? input
      : input && typeof input.url === 'string'
        ? input.url
        : input instanceof URL
          ? input.href
          : '';
    if (!raw) return false;
    try {
      const parsed = new URL(raw, location.href);
      return parsed.origin === location.origin && (parsed.pathname === host || parsed.pathname.startsWith(host + '/'));
    } catch {
      return false;
    }
  };

  const guardKey = Symbol.for('mvneves.glassBoot.wrapped');
  const wrapped = typeof window !== 'undefined' && typeof WeakSet === 'function'
    ? (window[guardKey] || (window[guardKey] = new WeakSet()))
    : null;
  const origFetch = typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (origFetch && (!wrapped || !wrapped.has(window.fetch))) {
    const guardedFetch = (input, init) => {
      if (!isGlassUrl(input)) return origFetch(input, init);
      const next = init && typeof init === 'object' ? { ...init } : {};
      next.referrerPolicy = 'no-referrer';
      // Same-origin /_glass requests must never carry first-party site cookies (e.g. mn-lang).
      next.credentials = 'omit';
      return origFetch(input, next);
    };
    wrapped?.add(guardedFetch);
    window.fetch = guardedFetch;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && origFetch && (!wrapped || !wrapped.has(navigator.sendBeacon))) {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    const guardedBeacon = (url, data) => {
      if (!isGlassUrl(url)) return origBeacon(url, data);
      try {
        origFetch(url, { method: 'POST', body: data, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {});
        return true;
      } catch {
        return false;
      }
    };
    wrapped?.add(guardedBeacon);
    try { navigator.sendBeacon = guardedBeacon; } catch {}
  }

  const cleanUrl = (raw) => {
    if (typeof raw !== 'string' || !raw) return null;
    try {
      const u = new URL(raw, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      u.search = '';
      u.hash = '';
      return u.href;
    } catch {
      return null;
    }
  };

  const cleanReferrer = (raw) => {
    if (typeof raw !== 'string' || !raw) return null;
    try {
      const u = new URL(raw, location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (u.origin === location.origin) {
        u.search = '';
        u.hash = '';
        return u.href;
      }
      return u.origin;
    } catch {
      return null;
    }
  };

  const beforeSend = (ev) => {
    if (!ev || typeof ev !== 'object') return null;
    ev.distinct_id = null;
    ev.user_id = null;
    ev.session_id = null;
    ev.url = cleanUrl(ev.url) || location.origin + location.pathname;
    ev.referrer = cleanReferrer(ev.referrer);
    if (ev.props && typeof ev.props.source === 'string') ev.props.source = cleanUrl(ev.props.source) || '';
    return ev;
  };

  const initGlass = () => {
    if (typeof window === 'undefined' || typeof window.glass?.init !== 'function') return;
    window.glass.init({
      host,
      project,
      persistence: 'cookieless',
      replay: false,
      flags: false,
      autocapture: { pageviews: true, clicks: false, errors: true, webVitals: true },
      beforeSend,
    });
  };

  if (typeof window !== 'undefined' && typeof window.glass?.init === 'function') {
    initGlass();
    return;
  }

  const loader = document.createElement('script');
  loader.src = host + '/s.js';
  loader.async = true;
  loader.referrerPolicy = 'no-referrer';
  loader.addEventListener('load', initGlass);
  document.head.appendChild(loader);
})();
