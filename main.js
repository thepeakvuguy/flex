(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- ASCII wordmarks ---------- */

  const Ascii = window.FlexAscii;
  if (Ascii) {
    const heroFilm = $('#hero-ascii');
    if (heroFilm) {
      new Ascii.AsciiRibbons(heroFilm, $('#lookup'), { reduced: Ascii.reduced });
    }
    const heroWord = $('#hero-rotator');
    if (heroWord) {
      new Ascii.AsciiHeadline(heroWord, {
        box: true,
        boxFill: 0.62,
        wave: 0.62,
        introDuration: 900,
        reduced: Ascii.reduced
      });
    }
    const footerWord = $('#footer-word');
    if (footerWord) {
      // Keep the footer word fixed while its glyphs keep changing.
      new Ascii.AsciiHeadline(footerWord, {
        fixedWord: true,
        reduced: Ascii.reduced
      });
    }
  }

  /* ---------- Top bar ---------- */

  const topbar = $('#topbar');
  function updateTopbar() {
    if (!topbar) return;
    topbar.classList.toggle('is-scrolled', (window.scrollY || window.pageYOffset || 0) > 24);
  }
  updateTopbar();
  window.addEventListener('scroll', updateTopbar, { passive: true });

  /* ---------- Section reveals ---------- */

  const revealItems = $$('.reveal');
  if (!reduced && 'IntersectionObserver' in window && revealItems.length) {
    document.documentElement.classList.add('motion-ready');
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    revealItems.forEach((item) => revealObserver.observe(item));
  }

  /* ---------- Small helpers ---------- */

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
  }

  function first(...values) {
    for (const value of values) {
      if (value === undefined || value === null) continue;
      if (typeof value === 'string' && value.trim() === '') continue;
      return value;
    }
    return null;
  }

  function numOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function validCoords(lat, lon) {
    return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  }

  function joinParts(parts, separator = ' · ') {
    return parts.filter((part) => part !== null && part !== undefined && String(part).trim() !== '').join(separator);
  }

  function titleCase(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return '';
    if (text === text.toUpperCase()) {
      return text.split(/\s+/).map((word) => {
        if (/^[A-Z0-9]{1,3}$/.test(word) && /[A-Z]/.test(word)) return word;
        return word.charAt(0) + word.slice(1).toLowerCase();
      }).join(' ');
    }
    return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  }

  function extractAsnNumber(...values) {
    for (const value of values) {
      if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
      if (typeof value === 'string') {
        const match = /^(?:AS)?\s*(\d+)$/i.exec(value.trim());
        if (match) {
          const parsed = Number(match[1]);
          if (Number.isInteger(parsed) && parsed > 0 && parsed <= 4294967295) return parsed;
        }
      }
    }
    return null;
  }

  function muted(text = 'Not available') {
    return `<span class="muted">${esc(text)}</span>`;
  }

  function val(value, fallback = 'Not available') {
    if (value === null || value === undefined || String(value).trim() === '') return muted(fallback);
    return esc(value);
  }

  function field(label, value, options = {}) {
    const content = (value === null || value === undefined || String(value).trim() === '')
      ? muted(options.fallback || 'Not available')
      : esc(value);
    return `<div class="field${options.wide ? ' field--wide' : ''}"><dt>${esc(label)}</dt><dd${options.mono ? ' class="mono"' : ''}>${content}</dd></div>`;
  }

  function fieldHTML(label, html, options = {}) {
    const content = html === null || html === undefined || html === '' ? muted(options.fallback || 'Not available') : html;
    const cls = options.cls || (options.mono ? 'mono' : '');
    return `<div class="field${options.wide ? ' field--wide' : ''}"><dt>${esc(label)}</dt><dd${cls ? ` class="${cls}"` : ''}>${content}</dd></div>`;
  }

  /* ---------- IP parsing ---------- */

  function parseIPv4(value) {
    const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
    if (!match) return null;
    const parts = match.slice(1);
    if (parts.some((part) => (part.length > 1 && part[0] === '0') || Number(part) > 255)) return null;
    const octets = parts.map(Number);
    return { family: 4, normalized: octets.join('.'), octets };
  }

  function parseIPv6Groups(value) {
    if (value === '') return [];
    const tokens = value.split(':');
    const groups = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (!token) return null;
      if (token.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIPv4(token);
        if (!v4) return null;
        groups.push((v4.octets[0] << 8) | v4.octets[1], (v4.octets[2] << 8) | v4.octets[3]);
      } else if (/^[0-9a-fA-F]{1,4}$/.test(token)) {
        groups.push(parseInt(token, 16));
      } else {
        return null;
      }
    }
    return groups;
  }

  function compressIPv6(groups) {
    let bestStart = -1;
    let bestLen = 0;
    let start = -1;
    for (let i = 0; i <= groups.length; i += 1) {
      const isZero = i < groups.length && groups[i] === 0;
      if (isZero && start === -1) start = i;
      if ((!isZero || i === groups.length) && start !== -1) {
        const len = i - start;
        if (len > 1 && len > bestLen) {
          bestStart = start;
          bestLen = len;
        }
        start = -1;
      }
    }
    const hex = groups.map((group) => group.toString(16));
    if (bestStart === -1) return hex.join(':');
    const left = hex.slice(0, bestStart).join(':');
    const right = hex.slice(bestStart + bestLen).join(':');
    return `${left}::${right}`;
  }

  function parseIPv6(value) {
    const input = value.toLowerCase();
    if (!input.includes(':')) return null;
    const doubleIndex = input.indexOf('::');
    if (doubleIndex !== -1 && input.indexOf('::', doubleIndex + 2) !== -1) return null;
    let groups;
    if (doubleIndex !== -1) {
      const left = parseIPv6Groups(input.slice(0, doubleIndex));
      const right = parseIPv6Groups(input.slice(doubleIndex + 2));
      if (!left || !right) return null;
      const missing = 8 - left.length - right.length;
      if (missing < 1) return null;
      groups = [...left, ...new Array(missing).fill(0), ...right];
    } else {
      groups = parseIPv6Groups(input);
      if (!groups || groups.length !== 8) return null;
    }
    return { family: 6, groups, normalized: compressIPv6(groups) };
  }

  function specialAddress(parsed) {
    if (parsed.family === 4) {
      const [a, b, c, d] = parsed.octets;
      if (a === 0) return 'It belongs to the "this network" range (0.0.0.0/8).';
      if (a === 10) return 'It is a private address (10.0.0.0/8).';
      if (a === 100 && b >= 64 && b <= 127) return 'It is in the shared address space used for carrier-grade NAT (100.64.0.0/10).';
      if (a === 127) return 'It is a loopback address (127.0.0.0/8).';
      if (a === 169 && b === 254) return 'It is a link-local address (169.254.0.0/16).';
      if (a === 172 && b >= 16 && b <= 31) return 'It is a private address (172.16.0.0/12).';
      if (a === 192 && b === 0 && c === 0) return 'It is in the IETF protocol assignments range (192.0.0.0/24).';
      if (a === 192 && b === 0 && c === 2) return 'It is in a documentation range (192.0.2.0/24).';
      if (a === 192 && b === 88 && c === 99) return 'It is in the deprecated 6to4 relay anycast range (192.88.99.0/24).';
      if (a === 192 && b === 168) return 'It is a private address (192.168.0.0/16).';
      if (a === 198 && (b === 18 || b === 19)) return 'It is in the benchmarking range (198.18.0.0/15).';
      if (a === 198 && b === 51 && c === 100) return 'It is in a documentation range (198.51.100.0/24).';
      if (a === 203 && b === 0 && c === 113) return 'It is in a documentation range (203.0.113.0/24).';
      if (a === 255 && b === 255 && c === 255 && d === 255) return 'It is the limited broadcast address (255.255.255.255).';
      if (a >= 224 && a <= 239) return 'It is a multicast address (224.0.0.0/4).';
      if (a >= 240) return 'It is reserved for future use (240.0.0.0/4).';
      return null;
    }

    const g = parsed.groups;
    const g0 = g[0];
    if (g.every((part) => part === 0)) return 'It is the unspecified address (::).';
    if (g.slice(0, 7).every((part) => part === 0) && g[7] === 1) return 'It is the loopback address (::1).';
    if (g.slice(0, 5).every((part) => part === 0) && g[5] === 0xffff) return 'It is an IPv4-mapped IPv6 address (::ffff:0:0/96). Enter the IPv4 form instead.';
    if (g0 === 0x0064 && g[1] === 0xff9b) return 'It is in the IPv4/IPv6 translation prefix (64:ff9b::/96).';
    if (g0 === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return 'It is in the discard-only range (100::/64).';
    if (g0 === 0x2001 && g[1] === 0x0db8) return 'It is in the documentation range (2001:db8::/32).';
    if (g0 === 0x2001 && g[1] === 0x0002 && g[2] === 0) return 'It is in the benchmarking range (2001:2::/48).';
    if (g0 === 0x3fff && (g[1] & 0xf000) === 0) return 'It is in the documentation range (3fff::/20).';
    if ((g0 & 0xfe00) === 0xfc00) return 'It is a unique local address (fc00::/7).';
    if ((g0 & 0xffc0) === 0xfe80) return 'It is a link-local address (fe80::/10).';
    if ((g0 & 0xff00) === 0xff00) return 'It is a multicast address (ff00::/8).';
    if ((g0 & 0xe000) !== 0x2000) return 'It is outside the public unicast range (2000::/3).';
    return null;
  }

  function parseIPAddress(raw) {
    let value = String(raw == null ? '' : raw).trim();
    if (!value) return null;
    if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1);
    let parsed;
    if (value.includes(':')) {
      const v6 = parseIPv6(value);
      if (!v6) return null;
      parsed = { family: 6, normalized: v6.normalized, groups: v6.groups };
    } else {
      const v4 = parseIPv4(value);
      if (!v4) return null;
      parsed = { family: 4, normalized: v4.normalized, octets: v4.octets };
    }
    parsed.special = specialAddress(parsed);
    return parsed;
  }

  function reverseDnsName(parsed) {
    if (parsed.family === 4) return `${parsed.octets.slice().reverse().join('.')}.in-addr.arpa`;
    const nibbles = parsed.groups.map((group) => group.toString(16).padStart(4, '0')).join('');
    return `${nibbles.split('').reverse().join('.')}.ip6.arpa`;
  }

  /* ---------- Formatting ---------- */

  function formatCoords(lat, lon) {
    if (!validCoords(lat, lon)) return null;
    const ns = lat >= 0 ? 'N' : 'S';
    const ew = lon >= 0 ? 'E' : 'W';
    return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
  }

  function formatDateOnly(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  }

  function formatDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const datePart = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
    const timePart = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(date);
    return `${datePart} · ${timePart} UTC`;
  }

  function formatLocalTime(timeZone, utcOffset) {
    if (!timeZone) return '';
    try {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      const hour = parts.find((part) => part.type === 'hour');
      const minute = parts.find((part) => part.type === 'minute');
      if (!hour || !minute) return '';
      let offsetLabel = utcOffset ? `UTC${utcOffset}` : '';
      if (!offsetLabel) {
        const offsetPart = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((part) => part.type === 'timeZoneName');
        if (offsetPart) offsetLabel = offsetPart.value.replace('GMT', 'UTC');
      }
      return offsetLabel ? `${hour.value}:${minute.value} · ${offsetLabel}` : `${hour.value}:${minute.value}`;
    } catch (error) {
      return '';
    }
  }

  function updateLocalTimes() {
    $$('[data-local-time]').forEach((el) => {
      const text = formatLocalTime(el.dataset.timezone, el.dataset.offset || '');
      if (text) el.textContent = text;
    });
  }

  function registryFrom(text) {
    const value = String(text || '').toLowerCase();
    if (value.includes('arin')) return 'ARIN';
    if (value.includes('ripe')) return 'RIPE NCC';
    if (value.includes('apnic')) return 'APNIC';
    if (value.includes('lacnic')) return 'LACNIC';
    if (value.includes('afrinic')) return 'AFRINIC';
    return null;
  }

  /* ---------- Requests and sources ---------- */

  const state = {
    current: null,
    requestedIp: null,
    torPromise: null,
    torData: null,
    vpnHostsPromise: null,
    myIpBusy: false,
    map: null
  };
  let lookupSeq = 0;
  let intentSeq = 0;
  let activeLookup = null;

  function cancelLookup() {
    if (activeLookup) {
      activeLookup.abort();
      activeLookup = null;
    }
    lookupSeq += 1;
  }

  function isAbortError(error) {
    return Boolean(error) && (error.name === 'AbortError' || error.code === 20);
  }

  async function fetchJSON(url, options = {}) {
    const { signal, timeout = 9000, cache = 'default' } = options;
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);
    const abortFromOuter = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', abortFromOuter, { once: true });
    }
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache,
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      return await response.json();
    } catch (error) {
      if (timedOut) throw new Error('Request timed out');
      if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
      throw error;
    } finally {
      window.clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', abortFromOuter);
    }
  }

  function timed(promise) {
    const start = performance.now();
    return Promise.resolve(promise).then(
      (value) => ({ ok: true, value, ms: Math.max(0, Math.round(performance.now() - start)) }),
      (error) => ({ ok: false, error, ms: Math.max(0, Math.round(performance.now() - start)) })
    );
  }

  function sourceErrorLabel(result) {
    if (!result || result.ok) return '';
    const text = String(result.error && result.error.message ? result.error.message : '');
    if (/timed out/i.test(text)) return 'Timed out';
    if (/\(429\)|too many requests/i.test(text)) return 'Rate limited';
    if (isAbortError(result.error)) return 'Stopped';
    return 'No answer';
  }

  function enableTorChip(tor) {
    const chip = $('[data-example-tor]');
    if (!chip || !tor || !tor.ips.length) return;
    chip.hidden = false;
    chip.title = 'Try a random address from the public Tor exit list';
    chip.setAttribute('aria-label', 'Try a random Tor exit node');
  }

  async function loadTorList() {
    if (!state.torPromise) {
      state.torPromise = (async () => {
        const data = await fetchJSON('data/tor-exit-list.json', { timeout: 6000, cache: 'no-cache' });
        const rawList = Array.isArray(data && data.ips) ? data.ips : null;
        if (!rawList || rawList.length < 50) throw new Error('Exit list is empty');
        const set = new Set();
        const ips = [];
        for (const raw of rawList) {
          const parsed = parseIPAddress(raw);
          if (!parsed || parsed.special) continue;
          if (!set.has(parsed.normalized)) {
            set.add(parsed.normalized);
            ips.push(parsed.normalized);
          }
        }
        if (!set.size) throw new Error('Exit list has no usable addresses');
        const tor = {
          set,
          ips,
          count: set.size,
          updated: typeof data.updated === 'string' ? data.updated : null
        };
        state.torData = tor;
        enableTorChip(tor);
        return tor;
      })().catch((error) => {
        state.torPromise = null;
        throw error;
      });
    }
    return state.torPromise;
  }

  // Known VPN provider servers live mostly on hosting ASNs. Live providers
  // often know a provider's IPv4 servers but not its IPv6 exits on the same
  // network, so a matching ASN is kept as a "possible" host network.
  async function loadVpnHosts() {
    if (!state.vpnHostsPromise) {
      state.vpnHostsPromise = (async () => {
        const data = await fetchJSON('data/vpn-host-networks.json', { timeout: 6000, cache: 'no-cache' });
        const hosts = data && data.hosts && typeof data.hosts === 'object' ? data.hosts : null;
        if (!hosts || !Object.keys(hosts).length) throw new Error('VPN host list is empty');
        return hosts;
      })().catch((error) => {
        state.vpnHostsPromise = null;
        throw error;
      });
    }
    return state.vpnHostsPromise;
  }

  async function fetchOwnIP() {
    try {
      const data = await fetchJSON('https://api.ipify.org?format=json', { timeout: 7000 });
      if (data && typeof data.ip === 'string' && parseIPAddress(data.ip)) return data.ip;
    } catch (error) { /* try the backup below */ }
    const who = await fetchJSON('https://ipwho.is/', { timeout: 8000 });
    if (who && typeof who.ip === 'string' && parseIPAddress(who.ip)) return who.ip;
    throw new Error('Could not detect your public IP');
  }

  /* ---------- RDAP parsing ---------- */

  function vcardContact(entity) {
    const contact = { fn: [], org: [], email: [], tel: [], title: [] };
    const items = Array.isArray(entity && entity.vcardArray) && Array.isArray(entity.vcardArray[1]) ? entity.vcardArray[1] : [];
    for (const item of items) {
      if (!Array.isArray(item) || !item.length) continue;
      const key = String(item[0] || '').toLowerCase();
      if (!(key in contact)) continue;
      let value = item[3];
      if (key === 'tel' && Array.isArray(value)) {
        const uri = value.find((part) => typeof part === 'string' && /^tel:/i.test(part));
        value = uri ? uri.replace(/^tel:/i, '') : value.filter((part) => typeof part === 'string').pop();
      }
      if (typeof value === 'string' && value.trim()) contact[key].push(value.trim());
    }
    return contact;
  }

  function collectEntities(list, output = []) {
    if (!Array.isArray(list)) return output;
    for (const entity of list) {
      if (!entity || typeof entity !== 'object') continue;
      const contact = vcardContact(entity);
      output.push({
        handle: entity.handle ? String(entity.handle) : '',
        roles: Array.isArray(entity.roles) ? entity.roles.map((role) => String(role).toLowerCase()) : [],
        ...contact
      });
      collectEntities(entity.entities, output);
    }
    return output;
  }

  function parseNetworkRdap(data, fallbackRir) {
    if (!data || typeof data !== 'object') return null;
    if (!data.handle && !data.startAddress && !data.name) return null;
    const entities = collectEntities(data.entities);
    const hasRole = (entity, role) => entity.roles.includes(role);
    const registrant = entities.find((entity) => hasRole(entity, 'registrant')) || entities[0] || null;
    const abuse = entities.find((entity) => hasRole(entity, 'abuse') && (entity.email.length || entity.tel.length))
      || entities.find((entity) => hasRole(entity, 'abuse'))
      || entities.find((entity) => entity.email.some((email) => /abuse/i.test(email)) || [...entity.fn, ...entity.org].some((text) => /abuse/i.test(text)));

    const events = {};
    for (const event of Array.isArray(data.events) ? data.events : []) {
      if (event && event.eventAction) events[String(event.eventAction).toLowerCase()] = event.eventDate || null;
    }
    const cidrs = [];
    for (const cidr of Array.isArray(data.cidr0_cidrs) ? data.cidr0_cidrs : []) {
      if (!cidr || cidr.length === undefined || cidr.length === null) continue;
      const prefix = cidr.v4prefix || cidr.v6prefix;
      if (prefix) cidrs.push(`${prefix}/${cidr.length}`);
    }
    const selfLink = (Array.isArray(data.links) ? data.links : []).find((link) => link && link.rel === 'self');
    return {
      handle: first(data.handle),
      name: first(data.name),
      type: first(data.type),
      country: first(data.country),
      startAddress: first(data.startAddress),
      endAddress: first(data.endAddress),
      statuses: Array.isArray(data.status) ? data.status.map(String) : [],
      cidrs,
      registered: first(events.registration),
      changed: first(events['last changed']),
      org: registrant ? first(registrant.org[0], registrant.fn[0]) : null,
      abuseName: abuse ? first(abuse.org[0], abuse.fn[0]) : null,
      abuseEmail: abuse ? first(abuse.email[0]) : null,
      abusePhone: abuse ? first(abuse.tel[0]) : null,
      registry: registryFrom(`${data.port43 || ''} ${selfLink && selfLink.href ? selfLink.href : ''}`) || registryFrom(fallbackRir)
    };
  }

  function parseAutnumRdap(data) {
    if (!data || typeof data !== 'object') return null;
    if (!data.handle && !data.name && data.startAutnum === undefined) return null;
    const entities = collectEntities(data.entities);
    const registrant = entities.find((entity) => entity.roles.includes('registrant')) || entities[0] || null;
    const events = {};
    for (const event of Array.isArray(data.events) ? data.events : []) {
      if (event && event.eventAction) events[String(event.eventAction).toLowerCase()] = event.eventDate || null;
    }
    return {
      handle: first(data.handle),
      name: first(data.name),
      startAutnum: data.startAutnum === undefined ? null : data.startAutnum,
      endAutnum: data.endAutnum === undefined ? null : data.endAutnum,
      statuses: Array.isArray(data.status) ? data.status.map(String) : [],
      registered: first(events.registration),
      changed: first(events['last changed']),
      org: registrant ? first(registrant.org[0], registrant.fn[0]) : null
    };
  }

  /* ---------- Risk view ---------- */

  function riskInfo(score) {
    if (score === null || score === undefined) return { label: 'Risk unknown', badge: 'neutral', tone: 'unknown' };
    if (score < 25) return { label: 'Low risk', badge: 'ok', tone: 'low' };
    if (score < 50) return { label: 'Moderate risk', badge: 'warn', tone: 'mid' };
    if (score < 75) return { label: 'Elevated risk', badge: 'elevated', tone: 'elevated' };
    return { label: 'High risk', badge: 'danger', tone: 'high' };
  }

  /* ---------- Security checks: extra providers ---------- */

  const VPN_BRANDS = [
    [/nordvpn|nord vpn/i, 'NordVPN'],
    [/expressvpn|express vpn/i, 'ExpressVPN'],
    [/surfshark/i, 'Surfshark'],
    [/cyberghost/i, 'CyberGhost'],
    [/proton\s?vpn/i, 'Proton VPN'],
    [/private internet access/i, 'PIA'],
    [/mullvad/i, 'Mullvad'],
    [/windscribe/i, 'Windscribe'],
    [/ipvanish/i, 'IPVanish'],
    [/hotspot shield/i, 'Hotspot Shield'],
    [/tunnelbear/i, 'TunnelBear'],
    [/purevpn/i, 'PureVPN'],
    [/hide\.?me/i, 'hide.me'],
    [/ivpn/i, 'IVPN'],
    [/airvpn/i, 'AirVPN'],
    [/azirevpn/i, 'AzireVPN'],
    [/vyprvpn/i, 'VyprVPN'],
    [/astrill/i, 'Astrill'],
    [/strongvpn/i, 'StrongVPN'],
    [/privatevpn/i, 'PrivateVPN'],
    [/perfect privacy/i, 'Perfect Privacy'],
    [/trust\.zone/i, 'Trust.Zone']
  ];

  function vpnBrandFromText(text) {
    if (!text) return null;
    for (const [pattern, name] of VPN_BRANDS) {
      if (pattern.test(text)) return name;
    }
    return null;
  }

  function parseIpinfoWidget(data) {
    const root = data && data.data && typeof data.data === 'object' ? data.data : null;
    if (!root) return null;
    const privacy = root.privacy && typeof root.privacy === 'object' ? root.privacy : null;
    if (!privacy) return null;
    const bool = (key) => (typeof privacy[key] === 'boolean' ? privacy[key] : null);
    return {
      vpn: bool('vpn'),
      proxy: bool('proxy'),
      tor: bool('tor'),
      hosting: bool('hosting'),
      service: typeof privacy.service === 'string' && privacy.service.trim() ? privacy.service.trim() : null,
      hostname: first(root.hostname),
      org: first(root.org)
    };
  }

  function parseProxyCheck(data, ip) {
    if (!data || typeof data !== 'object' || data.status !== 'ok') return null;
    let entry = data[ip];
    if (!entry || typeof entry !== 'object') {
      const key = Object.keys(data).find((name) => name !== 'status' && data[name] && typeof data[name] === 'object');
      entry = key ? data[key] : null;
    }
    if (!entry || typeof entry !== 'object') return null;
    const type = typeof entry.type === 'string' && entry.type.trim() ? entry.type.trim() : null;
    const typeLower = type ? type.toLowerCase() : '';
    const flagged = entry.proxy === true || entry.proxy === 'yes' || entry.proxy === 'partial';
    const vpn = /vpn|wireguard|openvpn/i.test(typeLower);
    const tor = /(^|[^a-z])tor([^a-z]|$)/i.test(typeLower);
    return {
      vpn,
      tor,
      proxy: flagged && !vpn && !tor,
      hosting: /hosting|datacenter|data center/i.test(typeLower),
      risk: numOrNull(entry.risk),
      provider: first(entry.provider, entry.organisation),
      organisation: first(entry.organisation),
      hostname: first(entry.hostname),
      operator: first(entry.operator && typeof entry.operator === 'object' ? entry.operator.name : null)
    };
  }

  // ProxyCheck has no CORS headers. Ask the fast reader relay first, then
  // hedge with AllOrigins if it fails or stalls. One valid answer is enough.
  async function fetchProxyCheck(ip, signal) {
    const target = `https://proxycheck.io/v2/${encodeURIComponent(ip)}?vpn=1&asn=1&risk=1&seen=1`;
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');

    return await new Promise((resolve, reject) => {
      const controllers = [];
      const timers = [];
      let hedgeTimer = 0;
      let allOriginsStarted = false;
      let finished = false;
      let pending = 0;
      let anyTimedOut = false;
      let lastError = null;

      const cleanup = () => {
        window.clearTimeout(hedgeTimer);
        timers.forEach((timer) => window.clearTimeout(timer));
        if (signal) signal.removeEventListener('abort', onOuterAbort);
      };
      const abortAll = () => controllers.forEach((controller) => controller.abort());
      const fail = () => {
        if (finished) return;
        finished = true;
        cleanup();
        if (signal && signal.aborted) reject(new DOMException('Aborted', 'AbortError'));
        else if (anyTimedOut) reject(new Error('Request timed out'));
        else reject(lastError || new Error('No ProxyCheck answer'));
      };

      let startAllOrigins;
      function onOuterAbort() {
        if (finished) return;
        finished = true;
        cleanup();
        abortAll();
        reject(new DOMException('Aborted', 'AbortError'));
      }

      const startRelay = (name, run) => {
        const controller = new AbortController();
        controllers.push(controller);
        pending += 1;
        let timedOut = false;
        const timer = window.setTimeout(() => {
          timedOut = true;
          anyTimedOut = true;
          controller.abort();
        }, 5500);
        timers.push(timer);
        run(controller.signal).then((value) => {
          window.clearTimeout(timer);
          if (!parseProxyCheck(value, ip)) throw new Error(value && value.message ? String(value.message) : 'No ProxyCheck answer');
          pending -= 1;
          if (finished) return;
          finished = true;
          cleanup();
          abortAll();
          resolve({ data: value, relay: name });
        }).catch((error) => {
          window.clearTimeout(timer);
          pending -= 1;
          lastError = error || lastError;
          if (finished) return;
          if (name === 'jina' && !allOriginsStarted) {
            startAllOrigins();
            return;
          }
          if (pending === 0) fail();
        });
      };

      startAllOrigins = () => {
        if (finished || allOriginsStarted) return;
        if (signal && signal.aborted) { fail(); return; }
        allOriginsStarted = true;
        window.clearTimeout(hedgeTimer);
        startRelay('allorigins', (relaySignal) => fetchJSON(`https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`, { signal: relaySignal, timeout: 6000 }));
      };

      if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });
      startRelay('jina', async (relaySignal) => {
        const response = await fetch(`https://r.jina.ai/${target}`, {
          signal: relaySignal,
          headers: { Accept: 'text/plain' }
        });
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        const text = await response.text();
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start < 0 || end <= start) throw new Error('Unreadable relay answer');
        return JSON.parse(text.slice(start, end + 1));
      });
      hedgeTimer = window.setTimeout(startAllOrigins, 1500);
    });
  }

  /* ---------- Gather one lookup ---------- */

  async function gatherLookup(parsed, signal) {
    const ip = parsed.normalized;
    const reverse = reverseDnsName(parsed);

    const [ipqueryR, ipwhoR, infoR, proxyR, rdapR, ptrR, prefixR, torR, vpnHosts] = await Promise.all([
      timed(fetchJSON(`https://api.ipquery.io/${encodeURIComponent(ip)}`, { signal, timeout: 9000 })),
      timed(fetchJSON(`https://ipwho.is/${encodeURIComponent(ip)}`, { signal, timeout: 9000 })),
      timed(fetchJSON(`https://ipinfo.io/widget/demo/${encodeURIComponent(ip)}`, { signal, timeout: 8000 })),
      timed(fetchProxyCheck(ip, signal)),
      timed(fetchJSON(`https://rdap.org/ip/${encodeURIComponent(ip)}`, { signal, timeout: 12000 })),
      timed(fetchJSON(`https://dns.google/resolve?name=${encodeURIComponent(reverse)}&type=PTR`, { signal, timeout: 7000 })),
      timed(fetchJSON(`https://stat.ripe.net/data/prefix-overview/data.json?resource=${encodeURIComponent(ip)}`, { signal, timeout: 9000 })),
      timed(loadTorList()),
      loadVpnHosts().catch(() => null)
    ]);
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

    const iq = ipqueryR.ok && ipqueryR.value && typeof ipqueryR.value === 'object' && ipqueryR.value.ip && (ipqueryR.value.location || ipqueryR.value.isp || ipqueryR.value.risk)
      ? ipqueryR.value
      : null;
    const wh = ipwhoR.ok && ipwhoR.value && ipwhoR.value.success !== false && ipwhoR.value.ip ? ipwhoR.value : null;
    const rdapNet = rdapR.ok ? parseNetworkRdap(rdapR.value, wh && wh.connection ? wh.connection.rir : null) : null;
    const ptrData = ptrR.ok && ptrR.value && typeof ptrR.value.Status === 'number' ? ptrR.value : null;
    const ptrNames = ptrData
      ? [...new Set((Array.isArray(ptrData.Answer) ? ptrData.Answer : [])
        .filter((answer) => answer && answer.type === 12 && typeof answer.data === 'string')
        .map((answer) => answer.data.replace(/\.$/, '')))]
      : null;
    const prefixParsed = prefixR.ok && prefixR.value && prefixR.value.status === 'ok' && prefixR.value.data ? prefixR.value.data : null;
    const tor = torR.ok ? torR.value : null;
    const ipinfo = infoR.ok ? parseIpinfoWidget(infoR.value) : null;
    const proxycheck = proxyR.ok && proxyR.value ? parseProxyCheck(proxyR.value.data, ip) : null;

    const iqOk = Boolean(iq);
    const whOk = Boolean(wh);
    const infoOk = Boolean(ipinfo);
    const pcOk = Boolean(proxycheck);
    const rdapOk = Boolean(rdapNet);
    const ptrOk = ptrData !== null;
    const prefixOk = Boolean(prefixParsed);
    const torOk = Boolean(tor);
    const torUpdatedMs = tor && tor.updated ? new Date(tor.updated).getTime() : NaN;
    const torAgeHours = Number.isFinite(torUpdatedMs) ? (Date.now() - torUpdatedMs) / 3600000 : null;
    // The updater keeps the timestamp only while it is under two weeks old.
    const torStale = torOk && (torAgeHours === null || torAgeHours > 336);

    if (!iqOk && !whOk && !infoOk && !pcOk && !rdapOk && !ptrOk && !prefixOk) {
      throw new Error('No lookup source answered.');
    }

    const prefixAsns = Array.isArray(prefixParsed && prefixParsed.asns) ? prefixParsed.asns : [];
    const asnNumber = extractAsnNumber(
      iq && iq.isp ? iq.isp.asn : null,
      wh && wh.connection ? wh.connection.asn : null,
      prefixAsns.length ? prefixAsns[0].asn : null
    );

    let autnumR = null;
    let autnum = null;
    if (asnNumber !== null) {
      autnumR = await timed(fetchJSON(`https://rdap.org/autnum/${asnNumber}`, { signal, timeout: 10000 }));
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      autnum = autnumR.ok ? parseAutnumRdap(autnumR.value) : null;
    }

    const iqLoc = iq && iq.location && typeof iq.location === 'object' ? iq.location : {};
    const whLoc = wh || {};
    const whConn = wh && wh.connection && typeof wh.connection === 'object' ? wh.connection : {};
    const whTz = wh && wh.timezone && typeof wh.timezone === 'object' ? wh.timezone : {};

    let latitude = numOrNull(iqLoc.latitude);
    let longitude = numOrNull(iqLoc.longitude);
    let coordsSource = validCoords(latitude, longitude) ? 'ipquery.io' : null;
    if (!coordsSource) {
      latitude = numOrNull(whLoc.latitude);
      longitude = numOrNull(whLoc.longitude);
      coordsSource = validCoords(latitude, longitude) ? 'ipwho.is' : null;
      if (!coordsSource) {
        latitude = null;
        longitude = null;
      }
    }

    const location = {
      city: first(iqLoc.city, whLoc.city),
      region: first(iqLoc.state, whLoc.region),
      country: first(iqLoc.country, whLoc.country),
      countryCode: first(iqLoc.country_code, whLoc.country_code),
      postal: first(iqLoc.zipcode, whLoc.postal),
      continent: first(whLoc.continent),
      timezone: first(iqLoc.timezone, whTz.id),
      utcOffset: first(whTz.utc),
      latitude,
      longitude,
      coordsSource,
      isEU: typeof whLoc.is_eu === 'boolean' ? whLoc.is_eu : null
    };
    if (location.countryCode) location.countryCode = String(location.countryCode).toUpperCase();

    const riskRaw = iq && iq.risk && typeof iq.risk === 'object' ? iq.risk : {};
    const flag = (key) => (typeof riskRaw[key] === 'boolean' ? riskRaw[key] : null);
    const providerVpn = flag('is_vpn');
    const providerProxy = flag('is_proxy');
    const providerTor = flag('is_tor');
    const providerHosting = flag('is_datacenter');
    const torListed = tor ? tor.set.has(ip) : null;

    const nameText = [
      ...(ptrNames || []),
      iq && iq.isp ? iq.isp.isp : null,
      iq && iq.isp ? iq.isp.org : null,
      whConn.isp,
      whConn.org,
      whConn.domain,
      ipinfo ? ipinfo.hostname : null,
      ipinfo ? ipinfo.org : null,
      proxycheck ? proxycheck.provider : null,
      proxycheck ? proxycheck.organisation : null,
      proxycheck ? proxycheck.hostname : null
    ].filter(Boolean).join(' ');
    const vpnBrand = vpnBrandFromText(nameText);
    const bareVpnToken = /(^|[^a-z])vpn([^a-z]|$)/i.test(nameText);
    const proxyHint = /(^|[^a-z])(proxy|socks5?)([^a-z]|$)/i.test(nameText);

    const providers = [
      { name: 'ipquery.io', vpn: providerVpn, proxy: providerProxy, tor: providerTor, hosting: providerHosting, risk: numOrNull(riskRaw.risk_score) },
      { name: 'IPinfo', vpn: ipinfo ? ipinfo.vpn : null, proxy: ipinfo ? ipinfo.proxy : null, tor: ipinfo ? ipinfo.tor : null, hosting: ipinfo ? ipinfo.hosting : null, risk: null },
      { name: 'ProxyCheck.io', vpn: proxycheck ? proxycheck.vpn : null, proxy: proxycheck ? proxycheck.proxy : null, tor: proxycheck ? proxycheck.tor : null, hosting: proxycheck ? proxycheck.hosting : null, risk: proxycheck ? proxycheck.risk : null }
    ];
    const observed = (key) => providers.some((provider) => provider[key] !== null);

    // Provider detections add up. A known VPN brand can stand alone, but a bare
    // "vpn" or "proxy" name token only fills in when no provider answered.
    const consensus = (key, strongHint) => {
      if (providers.some((provider) => provider[key] === true) || strongHint) return true;
      if (providers.some((provider) => provider[key] === false)) return false;
      return null;
    };
    const vpnStrongHint = Boolean(vpnBrand) || (!observed('vpn') && bareVpnToken);
    const proxyStrongHint = !observed('proxy') && proxyHint;
    const vpn = consensus('vpn', vpnStrongHint);
    const proxy = consensus('proxy', proxyStrongHint);
    const datacenter = consensus('hosting', false);
    const torDetected = providers.some((provider) => provider.tor === true) || torListed === true;
    const torKnown = providers.some((provider) => provider.tor !== null) || torListed !== null;

    const vpnHostEntry = vpnHosts && asnNumber !== null && vpnHosts[String(asnNumber)] ? vpnHosts[String(asnNumber)] : null;
    const vpnHostBrands = vpnHostEntry && vpnHostEntry.brands && typeof vpnHostEntry.brands === 'object'
      ? Object.entries(vpnHostEntry.brands)
        .filter((entry) => Number.isFinite(entry[1]) && entry[1] > 0)
        .sort((a, b) => b[1] - a[1])
      : [];
    const vpnHostTop = vpnHostBrands.length ? vpnHostBrands[0] : null;
    const vpnHostServers = vpnHostEntry ? numOrNull(vpnHostEntry.servers) : null;
    const vpnHostBrand = vpnHostTop && vpnHostServers && vpnHostTop[1] >= vpnHostServers * 0.8 ? vpnHostTop[0] : null;
    const vpnHost = !vpn && datacenter !== false && vpnHostServers
      ? {
        asn: asnNumber,
        servers: vpnHostServers,
        brand: vpnHostBrand,
        brands: vpnHostBrands.map(([name, count]) => ({ name, count }))
      }
      : null;
    const vpnService = vpn ? first(ipinfo && ipinfo.service, proxycheck && proxycheck.operator, vpnBrand) : null;

    const scoreValues = providers
      .map((provider) => provider.risk)
      .filter((value) => value !== null)
      .map((value) => Math.round(clamp(value, 0, 100)));
    let score = scoreValues.length ? Math.max(...scoreValues) : null;
    if (score === null) {
      if (torDetected) score = 100;
      else if (vpn || proxy) score = 55;
    } else if (torDetected) {
      score = 100;
    } else if (vpn && proxy) {
      score = Math.max(score, 65);
    } else if (vpn || proxy) {
      score = Math.max(score, 55);
    }
    if (vpnHost && (score === null || score < 55)) score = 55;

    const flaggedBy = {
      vpn: providers.filter((provider) => provider.vpn === true).map((provider) => provider.name),
      proxy: providers.filter((provider) => provider.proxy === true).map((provider) => provider.name),
      tor: providers.filter((provider) => provider.tor === true).map((provider) => provider.name),
      datacenter: providers.filter((provider) => provider.hosting === true).map((provider) => provider.name)
    };
    if (vpnStrongHint) flaggedBy.vpn.push('network name');
    if (proxyStrongHint) flaggedBy.proxy.push('network name');
    if (torListed === true) flaggedBy.tor.push('Tor Project');

    const security = {
      score,
      risk: riskInfo(score),
      vpn,
      proxy,
      tor: torDetected ? true : (torKnown ? false : null),
      datacenter,
      mobile: flag('is_mobile'),
      vpnService,
      vpnHost,
      flaggedBy,
      torListed,
      torListCount: tor ? tor.count : null,
      torListUpdated: tor ? tor.updated : null,
      torListStale: torStale,
      torAgeHours
    };

    const asnEntry = prefixAsns.find((entry) => extractAsnNumber(entry && entry.asn) === asnNumber) || prefixAsns[0] || null;
    const asnLabel = asnNumber !== null ? `AS${asnNumber}` : first(iq && iq.isp ? iq.isp.asn : null, whConn.asn);
    const asnHolder = first(asnEntry && asnEntry.holder, autnum && autnum.org, autnum && autnum.name, whConn.org);
    const registry = first(rdapNet && rdapNet.registry, registryFrom(whConn.rir));
    const network = {
      isp: first(iq && iq.isp ? iq.isp.isp : null, iq && iq.isp ? iq.isp.org : null, whConn.isp),
      org: first(iq && iq.isp ? iq.isp.org : null, whConn.org),
      asn: asnLabel,
      asnNumber,
      asnHolder,
      domain: first(whConn.domain),
      rir: registry,
      bgpPrefix: first(prefixParsed && prefixParsed.resource),
      announced: prefixParsed && typeof prefixParsed.announced === 'boolean' ? prefixParsed.announced : null,
      covering: Boolean(prefixParsed && prefixParsed.is_less_specific),
      block: prefixParsed && prefixParsed.block ? joinParts([prefixParsed.block.desc, prefixParsed.block.name]) || null : null,
      connectionType: first(whConn.type),
      mobile: security.mobile,
      reverseDns: ptrNames,
      reverseDnsAvailable: ptrOk
    };

    const registration = {
      network: rdapNet,
      asn: autnum,
      asnNumber,
      registry
    };

    const rdapState = rdapOk && (autnum || asnNumber === null) ? 'ok' : (rdapOk || autnum ? 'partial' : 'failed');
    const msLabel = (result) => `${result.ms} ms`;
    const sources = [
      {
        key: 'ipquery',
        name: 'ipquery.io',
        href: 'https://ipquery.io/',
        role: 'Location, network & risk signals',
        state: iqOk ? 'ok' : 'failed',
        meta: iqOk ? msLabel(ipqueryR) : sourceErrorLabel(ipqueryR)
      },
      {
        key: 'ipinfo',
        name: 'IPinfo',
        href: 'https://ipinfo.io/',
        role: 'VPN, proxy, Tor & hosting checks',
        state: infoOk ? 'ok' : 'failed',
        meta: infoOk ? msLabel(infoR) : sourceErrorLabel(infoR)
      },
      {
        key: 'proxycheck',
        name: 'ProxyCheck.io',
        href: 'https://proxycheck.io/',
        role: 'VPN, proxy & risk checks',
        state: pcOk ? 'ok' : 'failed',
        meta: pcOk ? `${msLabel(proxyR)} · via relay` : `${sourceErrorLabel(proxyR)} · via relay`
      },
      {
        key: 'ipwho',
        name: 'ipwho.is',
        href: 'https://ipwho.is/',
        role: 'Extra location & connection detail',
        state: whOk ? 'ok' : 'failed',
        meta: whOk ? msLabel(ipwhoR) : sourceErrorLabel(ipwhoR)
      },
      {
        key: 'ripe',
        name: 'RIPE Stat',
        href: 'https://stat.ripe.net/',
        role: 'BGP route & ASN holder',
        state: prefixOk ? 'ok' : 'failed',
        meta: prefixOk ? msLabel(prefixR) : sourceErrorLabel(prefixR)
      },
      {
        key: 'rdap',
        name: 'RDAP',
        href: 'https://rdap.org/',
        role: 'Registration & abuse contact',
        state: rdapState,
        meta: rdapState === 'failed' ? sourceErrorLabel(rdapR) : `${rdapR.ms + (autnumR ? autnumR.ms : 0)} ms`
      },
      {
        key: 'dns',
        name: 'Google Public DNS',
        href: 'https://developers.google.com/speed/public-dns/docs/doh',
        role: 'Reverse DNS',
        state: ptrOk ? 'ok' : 'failed',
        meta: ptrOk ? msLabel(ptrR) : sourceErrorLabel(ptrR)
      },
      {
        key: 'tor',
        name: 'Tor Project',
        href: 'https://check.torproject.org/torbulkexitlist',
        role: 'Public exit relay list',
        state: torOk ? (torStale ? 'partial' : 'ok') : 'failed',
        meta: torOk
          ? `${tor.count.toLocaleString('en-US')} exits${tor.updated ? ` · updated ${formatDateOnly(tor.updated)}` : ' · date unknown'}`
          : sourceErrorLabel(torR)
      }
    ];

    const checkedAt = new Date().toISOString();
    const raw = {
      ipquery: iqOk ? ipqueryR.value : null,
      ipwho: whOk ? ipwhoR.value : null,
      ipinfo: infoOk ? infoR.value : null,
      proxycheck: pcOk ? { relay: proxyR.value.relay, response: proxyR.value.data } : null,
      rdapNetwork: rdapR.ok ? rdapR.value : null,
      rdapAutnum: autnumR && autnumR.ok ? autnumR.value : null,
      reverseDns: ptrR.ok ? ptrR.value : null,
      ripeStat: prefixR.ok ? prefixR.value : null,
      tor: torOk ? { listed: torListed, count: tor.count, updated: tor.updated } : null
    };

    const rawRecord = {
      ip,
      family: parsed.family,
      checkedAt,
      location,
      security,
      network,
      registration,
      sources,
      raw
    };

    return {
      ip,
      parsed,
      location,
      security,
      network,
      registration,
      sources,
      checkedAt,
      rawRecord
    };
  }

  /* ---------- Render: summary ---------- */

  function renderSummary(rec) {
    const { ip, parsed, location, network, security } = rec;
    const risk = security.risk;
    const badges = [`<span class="badge">${parsed.family === 4 ? 'IPv4' : 'IPv6'}</span>`];
    if (security.tor === true) badges.push('<span class="badge badge--danger">Tor exit</span>');
    if (security.vpn === true) badges.push(`<span class="badge badge--elevated">VPN${security.vpnService ? ` · ${esc(security.vpnService)}` : ' flagged'}</span>`);
    else if (security.vpnHost) badges.push(`<span class="badge badge--elevated">VPN host${security.vpnHost.brand ? ` · ${esc(security.vpnHost.brand)}` : ' network'}</span>`);
    if (security.proxy === true) badges.push('<span class="badge badge--elevated">Proxy flagged</span>');
    if (security.datacenter === true) badges.push('<span class="badge">Datacenter</span>');
    if (security.mobile === true) badges.push('<span class="badge">Mobile</span>');

    const flagValues = [security.vpn, security.proxy, security.tor, security.datacenter];
    const allFlagsKnown = flagValues.every((value) => value !== null);
    const anyFlagOn = flagValues.some((value) => value === true) || Boolean(security.vpnHost);
    if (!anyFlagOn) {
      badges.push(allFlagsKnown
        ? '<span class="badge badge--ok">No flags</span>'
        : '<span class="badge">Signals incomplete</span>');
    }

    const place = joinParts([location.city, location.region, location.country], ', ')
      || first(location.country, location.region, location.city);
    const networkFact = joinParts([network.isp || network.org, network.asn]);
    const routeFact = first(network.bgpPrefix);
    const riskText = security.score !== null ? `${risk.label.replace(/ risk$/, '')} · ${security.score}/100` : risk.label;

    return `<article class="card summary">
      <div class="summary__top">
        <div class="summary__id">
          <p class="mono-label">[ ADDRESS ]</p>
          <h3 class="summary__ip${ip.length > 20 ? ' summary__ip--long' : ''}">${esc(ip)}</h3>
          <div class="badge-row">${badges.join('')}</div>
        </div>
        <div class="summary__actions">
          <button class="btn btn--ghost btn--small" type="button" data-action="copy-ip">Copy IP</button>
          <button class="btn btn--ghost btn--small" type="button" data-action="copy-link">Copy link</button>
          <button class="btn btn--light btn--small" type="button" data-action="copy-json">Copy JSON</button>
        </div>
      </div>
      <dl class="quickfacts">
        <div><dt>Location</dt><dd>${val(place)}</dd></div>
        <div><dt>Network</dt><dd>${val(networkFact)}</dd></div>
        <div><dt>Route</dt><dd${network.bgpPrefix ? ' class="mono-inline"' : ''}>${val(routeFact)}</dd></div>
        <div><dt>Risk score</dt><dd><span class="tone tone--${risk.badge}">${esc(riskText)}</span></dd></div>
      </dl>
    </article>`;
  }

  /* ---------- Render: security ---------- */

  function renderSecurity(rec) {
    const security = rec.security;
    const risk = security.risk;
    const hasScore = security.score !== null;
    const vpnHost = security.vpnHost;
    const vpnPossible = security.vpn !== true && Boolean(vpnHost);
    const signals = [
      { key: 'vpn', name: 'VPN', state: security.vpn, on: security.vpnService || 'Flagged', off: 'Not flagged', tone: 'alert', possible: vpnPossible ? `Possible · ${vpnHost.brand ? `${vpnHost.brand} host` : 'host network'}` : null },
      { key: 'proxy', name: 'Proxy', state: security.proxy, on: 'Flagged', off: 'Not flagged', tone: 'alert' },
      { key: 'tor', name: 'Tor', state: security.tor, on: 'Exit node', off: 'Not listed', tone: 'danger' },
      { key: 'datacenter', name: 'Datacenter', state: security.datacenter, on: 'Yes', off: 'No', tone: 'info' }
    ];
    const signalHtml = signals.map((signal) => {
      const isPossible = Boolean(signal.possible) && signal.state !== true;
      const stateClass = signal.state === true || isPossible ? `signal--on signal--${signal.tone}${isPossible ? ' signal--possible' : ''}` : signal.state === false ? 'signal--off' : 'signal--unknown';
      const text = signal.state === true ? signal.on : isPossible ? signal.possible : signal.state === false ? signal.off : 'Unknown';
      const sources = security.flaggedBy && security.flaggedBy[signal.key] ? security.flaggedBy[signal.key] : [];
      let title = sources.length ? ` title="Flagged by ${esc(sources.join(', '))}"` : '';
      if (isPossible && signal.key === 'vpn' && vpnHost) {
        const names = vpnHost.brands.map((entry) => `${entry.name} (${entry.count})`).join(', ');
        if (names) title = ` title="${esc(`AS${vpnHost.asn} hosts ${vpnHost.servers} known VPN servers: ${names}`)}"`;
      }
      return `<li class="signal ${stateClass}"${title}><span class="signal__head"><span class="signal__dot" aria-hidden="true"></span>${esc(signal.name)}</span><span class="signal__value">${esc(text)}</span></li>`;
    }).join('');

    return `<article class="card info-card">
      <header class="card__head">
        <div>
          <p class="mono-label">[ 01 / SECURITY ]</p>
          <h3 class="card__title">Risk signals.</h3>
          <p class="risk-caption">
            <span class="badge badge--${risk.badge}">${esc(risk.label)}</span>
            <span class="risk-caption__text">${hasScore ? `Risk score ${security.score}/100` : 'No score'}</span>
          </p>
        </div>
        <div class="risk-dial risk-dial--${risk.tone}" style="--score:${hasScore ? security.score : 0}" role="img" aria-label="${esc(risk.label)}${hasScore ? `, risk score ${security.score} out of 100` : ''}">
          <span class="risk-dial__inner"><span class="risk-dial__num">${hasScore ? esc(security.score) : '—'}</span>${hasScore ? '<span class="risk-dial__den">/100</span>' : ''}</span>
        </div>
      </header>
      <ul class="signals" aria-label="Security signals">${signalHtml}</ul>
      ${security.torListStale ? `<p class="card__note">Tor exit list is old${security.torListUpdated ? ` (last updated ${esc(formatDateOnly(security.torListUpdated))})` : ''}; the Tor signal may be incomplete.</p>` : ''}
    </article>`;
  }

  /* ---------- Render: location ---------- */

  function renderLocation(rec) {
    const location = rec.location;
    const coords = formatCoords(location.latitude, location.longitude);
    const countryHtml = (location.country || location.countryCode)
      ? `${location.countryCode ? `<span class="cc">${esc(location.countryCode)}</span> ` : ''}${location.country ? esc(location.country) : ''}`
      : null;
    const localTime = location.timezone ? formatLocalTime(location.timezone, location.utcOffset || '') : '';
    const localTimeHtml = location.timezone
      ? `<span data-local-time data-timezone="${esc(location.timezone)}" data-offset="${esc(location.utcOffset || '')}">${esc(localTime || '—')}</span>`
      : null;

    const fields = [
      fieldHTML('Country', countryHtml),
      field('Region', location.region),
      field('City', location.city),
      field('Postal code', location.postal, { mono: true }),
      field('Continent', location.continent),
      field('Timezone', location.timezone, { mono: true }),
      fieldHTML('Local time', localTimeHtml),
      fieldHTML('Coordinates', coords ? `<span class="mono-inline">${esc(coords)}</span>` : null, { wide: true })
    ].join('');

    return `<article class="card info-card">
      <header class="card__head">
        <div>
          <p class="mono-label">[ 02 / LOCATION ]</p>
          <h3 class="card__title">Where it points.</h3>
        </div>
      </header>
      <dl class="field-grid">${fields}</dl>
    </article>`;
  }

  /* ---------- Render: network ---------- */

  function renderNetwork(rec) {
    const network = rec.network;
    let reverseHtml = null;
    if (network.reverseDnsAvailable) {
      if (network.reverseDns && network.reverseDns.length) {
        reverseHtml = network.reverseDns.map((name) => `<span class="field__line">${esc(name)}</span>`).join('');
      } else {
        reverseHtml = muted('No PTR record');
      }
    }
    let announcedHtml = null;
    if (network.announced === true) announcedHtml = 'Yes';
    else if (network.announced === false) announcedHtml = 'No';
    const prefixHtml = network.bgpPrefix
      ? `<span class="mono-inline">${esc(network.bgpPrefix)}</span>${network.covering ? ' <span class="muted">(covering prefix)</span>' : ''}`
      : null;
    const mobileHtml = network.mobile === null || network.mobile === undefined ? null : (network.mobile ? 'Yes' : 'No');

    const fields = [
      field('ISP', network.isp),
      field('Organization', network.org),
      fieldHTML('ASN', network.asn ? `<span class="mono-inline">${esc(network.asn)}</span>` : null),
      field('ASN holder', network.asnHolder),
      fieldHTML('BGP prefix', prefixHtml),
      field('Announced', announcedHtml),
      field('Domain', network.domain, { mono: true }),
      field('Registry (RIR)', network.rir),
      field('Connection type', network.connectionType ? titleCase(network.connectionType) : null),
      field('Mobile network', mobileHtml),
      fieldHTML('Reverse DNS', reverseHtml, { mono: true, wide: true }),
      field('Registry block', network.block, { wide: true })
    ].join('');

    return `<article class="card info-card">
      <header class="card__head">
        <div>
          <p class="mono-label">[ 03 / NETWORK ]</p>
          <h3 class="card__title">Who carries it.</h3>
        </div>
      </header>
      <dl class="field-grid">${fields}</dl>
    </article>`;
  }

  /* ---------- Render: registration ---------- */

  function contactHtml(reg) {
    const parts = [];
    if (reg.abuseEmail) {
      const email = String(reg.abuseEmail);
      const validEmail = /^[^\s<>"'@]+@[^\s<>"'@]+\.[^\s<>"'@]+$/.test(email);
      parts.push(validEmail
        ? `<a href="mailto:${esc(encodeURI(email))}">${esc(email)}</a>`
        : esc(email));
    }
    if (reg.abusePhone) {
      const phone = String(reg.abusePhone);
      const digits = phone.replace(/[^\d+]/g, '');
      parts.push(digits.length >= 5
        ? `<a href="tel:${esc(digits)}">${esc(phone)}</a>`
        : esc(phone));
    }
    return parts.length ? parts.map((part) => `<span class="field__line">${part}</span>`).join('') : null;
  }

  function renderRegistration(rec) {
    const registration = rec.registration;
    const net = registration.network;
    const asn = registration.asn;
    let body = '';

    if (net) {
      const rangeHtml = net.startAddress && net.endAddress
        ? `<span class="mono-inline">${esc(net.startAddress)} – ${esc(net.endAddress)}</span>`
        : null;
      const cidrHtml = net.cidrs.length
        ? net.cidrs.map((cidr) => `<span class="mono-inline">${esc(cidr)}</span>`).join(', ')
        : null;
      const fields = [
        field('Network name', net.name),
        field('Handle', net.handle, { mono: true }),
        field('Type', net.type ? titleCase(net.type) : null),
        field('Registry', net.registry || registration.registry),
        fieldHTML('Range', rangeHtml, { wide: true }),
        fieldHTML('CIDR', cidrHtml),
        field('Country', net.country),
        field('Registered', formatDateOnly(net.registered)),
        field('Last changed', formatDateOnly(net.changed)),
        field('Status', net.statuses.length ? net.statuses.map((status) => titleCase(status)).join(', ') : null),
        field('Registrant', net.org),
        fieldHTML('Abuse contact', contactHtml(net), { wide: true })
      ].join('');
      body += `<dl class="field-grid">${fields}</dl>`;
    } else {
      body += `<p class="card__empty">The registration registry did not answer for this address.</p>`;
    }

    if (asn) {
      const asnMain = joinParts([asn.handle || (registration.asnNumber !== null ? `AS${registration.asnNumber}` : null), asn.name, asn.org]);
      const metaParts = [];
      if (asn.registered) metaParts.push(`Registered ${formatDateOnly(asn.registered)}`);
      if (asn.changed) metaParts.push(`Last changed ${formatDateOnly(asn.changed)}`);
      if (asn.statuses.length) metaParts.push(asn.statuses.map((status) => titleCase(status)).join(', '));
      body += `<div class="subrecord">
        <p class="mono-label">[ ASN REGISTRY ]</p>
        <p class="subrecord__main">${val(asnMain)}</p>
        ${metaParts.length ? `<p class="subrecord__meta">${esc(metaParts.join(' · '))}</p>` : ''}
      </div>`;
    }

    return `<article class="card info-card">
      <header class="card__head">
        <div>
          <p class="mono-label">[ 04 / REGISTRATION ]</p>
          <h3 class="card__title">Who registered it.</h3>
        </div>
      </header>
      ${body}
    </article>`;
  }

  /* ---------- Render: raw record ---------- */

  function renderRaw(rec) {
    const json = JSON.stringify(rec.rawRecord, null, 2);
    return `<details class="card raw-card">
      <summary class="raw-card__summary">
        <span>
          <span class="mono-label">[ FULL RECORD ]</span>
          <span class="raw-card__title">Everything we received.</span>
        </span>
        <span class="raw-card__toggle" aria-hidden="true">
          <span class="raw-card__open">Open JSON</span>
          <span class="raw-card__close">Close JSON</span>
          <span class="raw-card__plus">+</span>
        </span>
      </summary>
      <div class="raw-card__body">
        <p class="raw-card__hint">Merged readout plus the raw answers from each source. Copy it or inspect any field.</p>
        <pre class="raw-json" id="raw-json" tabindex="0">${esc(json)}</pre>
      </div>
    </details>`;
  }

  /* ---------- Render: map ---------- */

  const mapSlot = $('#map-slot');

  function destroyMap() {
    if (!state.map) return;
    try {
      state.map.remove();
    } catch (error) { /* ignore */ }
    state.map = null;
  }

  function initMap(lat, lon, rec) {
    if (!window.L || typeof window.L.map !== 'function') return;
    const target = $('#ip-map');
    if (!target) return;
    try {
      const mobile = window.matchMedia('(max-width: 720px)').matches;
      const map = window.L.map(target, {
        zoomControl: false,
        attributionControl: false,
        scrollWheelZoom: false,
        dragging: !mobile,
        touchZoom: false,
        boxZoom: false,
        keyboard: true,
        zoomSnap: 0.5,
        minZoom: 2,
        maxZoom: 18
      });
      state.map = map;
      window.L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
      window.L.control.zoom({ position: 'bottomright' }).addTo(map);
      window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
      }).addTo(map);
      const radius = rec.location.city ? 14000 : rec.location.region ? 80000 : 350000;
      const circle = window.L.circle([lat, lon], {
        radius,
        color: '#6ca6ff',
        weight: 1.2,
        opacity: 0.7,
        dashArray: '4 6',
        fillColor: '#3e80f7',
        fillOpacity: 0.09,
        interactive: false
      }).addTo(map);
      const icon = window.L.divIcon({
        className: 'ip-marker',
        html: '<span class="ip-marker__pulse"></span><span class="ip-marker__dot"></span>',
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });
      window.L.marker([lat, lon], { icon, interactive: false, keyboard: false }).addTo(map);
      // Leaflet needs an initial view before a circle can report its bounds.
      map.setView([lat, lon], 9, { animate: false });
      map.fitBounds(circle.getBounds(), { padding: [30, 30], maxZoom: 11 });
      window.requestAnimationFrame(() => {
        if (state.map === map) map.invalidateSize();
      });
    } catch (error) {
      destroyMap();
    }
  }

  function renderMap(rec) {
    if (!mapSlot) return;
    const location = rec.location;
    if (!validCoords(location.latitude, location.longitude)) {
      mapSlot.innerHTML = `<article class="card map-card">
        <header class="card__head">
          <div><p class="mono-label">[ MAP ]</p><h3 class="card__title">Approximate location.</h3></div>
          <span class="badge map-badge">Unavailable</span>
        </header>
        <div class="map-empty">No coordinates were returned for this address.</div>
      </article>`;
      return;
    }
    const coords = formatCoords(location.latitude, location.longitude);
    const place = joinParts([location.city, location.region, location.country], ', ') || 'an unknown place';
    const lat = location.latitude.toFixed(5);
    const lon = location.longitude.toFixed(5);
    const osmUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=11/${lat}/${lon}`;
    mapSlot.innerHTML = `<article class="card map-card">
      <header class="card__head">
        <div><p class="mono-label">[ MAP ]</p><h3 class="card__title">Approximate location.</h3></div>
        <span class="badge map-badge">Estimate</span>
      </header>
      <div class="map-frame"><div class="map ip-map" id="ip-map" role="img" aria-label="Map showing the approximate location of ${esc(rec.ip)}, near ${esc(place)}"></div></div>
      <div class="map-meta">
        <div class="map-coords"><span class="mono-label">Coordinates</span><span class="map-coords__value">${esc(coords)}</span></div>
        <a class="map-link" href="${esc(osmUrl)}" target="_blank" rel="noopener noreferrer">Open map <span aria-hidden="true">↗</span></a>
      </div>
    </article>`;
    initMap(location.latitude, location.longitude, rec);
  }

  /* ---------- Render: sources ---------- */

  function renderSources(rec) {
    const items = rec.sources.map((source) => {
      const stateLabel = source.state === 'ok' ? 'OK' : source.state === 'partial' ? 'Partial' : 'No answer';
      return `<li class="source source--${esc(source.state)}">
        <div class="source__top">
          <span class="source__dot" aria-hidden="true"></span>
          <a class="source__name" href="${esc(source.href)}" target="_blank" rel="noopener noreferrer">${esc(source.name)}</a>
          <span class="source__state">${esc(stateLabel)}</span>
        </div>
        <p class="source__role">${esc(source.role)}</p>
        <p class="source__meta">${esc(source.meta)}</p>
      </li>`;
    }).join('');
    return `<section class="card sources-card" aria-label="Data sources">
      <header class="card__head">
        <div><p class="mono-label">[ SOURCES ]</p><h3 class="card__title">What answered.</h3></div>
        <p class="sources__time mono-label">Checked ${esc(formatDateTime(rec.checkedAt))}</p>
      </header>
      <ul class="sources-list">${items}</ul>
    </section>`;
  }

  /* ---------- DOM refs and UI state ---------- */

  const lookupForm = $('#lookup-form');
  const input = $('#ip-input');
  const lookupError = $('#lookup-error');
  const lookupLive = $('#lookup-live');
  const resultsSection = $('#results');
  const resultsShell = $('#results-shell');
  const loadingPanel = $('#result-loading');
  const loadingIp = $('#loading-ip');
  const errorPanel = $('#result-error');
  const errorLabel = $('#error-label');
  const errorTitle = $('#error-title');
  const errorText = $('#error-text');
  const retryButton = $('#retry-button');
  const resultRoot = $('#result');
  const summarySlot = $('#summary-slot');
  const securitySlot = $('#security-slot');
  const locationSlot = $('#location-slot');
  const networkSlot = $('#network-slot');
  const registrationSlot = $('#registration-slot');
  const rawSlot = $('#raw-slot');
  const sourcesSlot = $('#sources-slot');
  const toast = $('#toast');
  let toastTimer = 0;

  function announce(message) {
    if (!lookupLive) return;
    lookupLive.textContent = '';
    window.setTimeout(() => { lookupLive.textContent = message; }, 30);
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2400);
  }

  function showInputError(message) {
    if (!lookupError || !lookupForm || !input) return;
    lookupError.textContent = message;
    lookupError.hidden = false;
    lookupForm.classList.add('is-invalid');
    input.setAttribute('aria-invalid', 'true');
  }

  function clearInputError() {
    if (!lookupError || !lookupForm || !input) return;
    lookupError.hidden = true;
    lookupError.textContent = '';
    lookupForm.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  }

  function scrollToResults() {
    if (!resultsSection) return;
    resultsSection.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }

  function focusInput() {
    if (!input) return;
    try {
      input.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    } catch (error) { /* ignore */ }
    const delay = reduced ? 0 : 260;
    window.setTimeout(() => {
      input.focus({ preventScroll: true });
      input.select();
    }, delay);
  }

  function showLoading(ip) {
    destroyMap();
    if (errorPanel) errorPanel.hidden = true;
    if (resultRoot) resultRoot.hidden = true;
    if (loadingIp) loadingIp.textContent = ip;
    if (loadingPanel) loadingPanel.hidden = false;
    if (resultsShell) resultsShell.setAttribute('aria-busy', 'true');
  }

  function showErrorState(title, text, options = {}) {
    destroyMap();
    if (loadingPanel) loadingPanel.hidden = true;
    if (resultRoot) resultRoot.hidden = true;
    if (errorLabel) errorLabel.textContent = options.label || '[ LOOKUP FAILED ]';
    if (errorTitle) errorTitle.textContent = title;
    if (errorText) errorText.textContent = text;
    if (retryButton) retryButton.hidden = options.retry === false;
    if (errorPanel) errorPanel.hidden = false;
    if (resultsShell) resultsShell.setAttribute('aria-busy', 'false');
  }

  function renderResult(rec) {
    destroyMap();
    if (errorPanel) errorPanel.hidden = true;
    if (loadingPanel) loadingPanel.hidden = true;
    if (summarySlot) summarySlot.innerHTML = renderSummary(rec);
    if (securitySlot) securitySlot.innerHTML = renderSecurity(rec);
    if (locationSlot) locationSlot.innerHTML = renderLocation(rec);
    if (networkSlot) networkSlot.innerHTML = renderNetwork(rec);
    if (registrationSlot) registrationSlot.innerHTML = renderRegistration(rec);
    if (rawSlot) rawSlot.innerHTML = renderRaw(rec);
    if (sourcesSlot) sourcesSlot.innerHTML = renderSources(rec);
    if (resultRoot) resultRoot.hidden = false;
    if (resultsShell) resultsShell.setAttribute('aria-busy', 'false');
    updateLocalTimes();
    renderMap(rec);
  }

  /* ---------- URL and clipboard ---------- */

  function setUrlIp(ip) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('ip', ip);
      window.history.replaceState(null, '', url);
    } catch (error) { /* ignore */ }
  }

  function shareLink(ip) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('ip', ip);
      url.hash = '';
      return url.toString();
    } catch (error) {
      return `${window.location.origin}${window.location.pathname}?ip=${encodeURIComponent(ip)}`;
    }
  }

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = typeof document.execCommand === 'function' && document.execCommand('copy');
    } finally {
      document.body.removeChild(area);
    }
    if (!copied) throw new Error('Copy failed');
  }

  async function copyText(text, successMessage) {
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (error) { copied = false; }
    }
    if (!copied) {
      try {
        fallbackCopy(text);
        copied = true;
      } catch (error) { copied = false; }
    }
    showToast(copied ? successMessage : 'Could not copy. Select the text and copy it manually.');
  }

  /* ---------- Lookup flow ---------- */

  async function runLookup(rawInput, options = {}) {
    const source = options.source || 'form';
    const value = String(rawInput == null ? '' : rawInput).trim();
    const parsed = parseIPAddress(value);

    // Every submission takes ownership: older lookups and pending "Use my IP" requests become stale.
    intentSeq += 1;
    state.myIpBusy = false;
    setMyIpBusy(false);

    if (!parsed) {
      const message = value
        ? 'Enter a valid IPv4 or IPv6 address, like 8.8.8.8.'
        : 'Enter an IP address to look up.';
      const hadActive = Boolean(activeLookup);
      const wasLoading = Boolean(loadingPanel && !loadingPanel.hidden);
      cancelLookup();
      showInputError(message);
      state.requestedIp = value || null;
      if (source === 'initial' || source === 'initial-param' || hadActive || wasLoading) {
        state.current = null;
        showErrorState('That is not a valid IP address.', message, { retry: false });
        if (options.scroll) scrollToResults();
      }
      announce(message);
      return;
    }

    clearInputError();
    if (input) input.value = parsed.normalized;
    state.requestedIp = parsed.normalized;
    setUrlIp(parsed.normalized);

    if (parsed.special) {
      cancelLookup();
      state.current = null;
      showErrorState(`${parsed.normalized} is not a public address.`, `${parsed.special} Public lookup sources cannot locate it.`, { retry: false, label: '[ NON-PUBLIC ADDRESS ]' });
      announce(`${parsed.normalized} is not a public address.`);
      if (options.scroll) scrollToResults();
      return;
    }

    cancelLookup();
    const controller = new AbortController();
    activeLookup = controller;
    const seq = lookupSeq;
    state.current = null;
    showLoading(parsed.normalized);
    announce(`Looking up ${parsed.normalized}.`);
    if (options.scroll) scrollToResults();

    try {
      const rec = await gatherLookup(parsed, controller.signal);
      if (seq !== lookupSeq) return;
      state.current = rec;
      renderResult(rec);
      announce(`Readout ready for ${rec.ip}.`);
    } catch (error) {
      if (seq !== lookupSeq) return;
      if (isAbortError(error)) return;
      const detail = String(error && error.message ? error.message : '');
      const message = /No lookup source/i.test(detail)
        ? 'The lookup sources did not answer. Check your connection, then try again.'
        : /timed out/i.test(detail)
          ? 'The lookup sources took too long to answer. Try again.'
          : 'Something went wrong while reading the sources. Try again.';
      showErrorState('The sources did not answer.', message, { retry: true });
      announce('Lookup failed. Try again.');
    } finally {
      if (activeLookup === controller) activeLookup = null;
    }
  }

  function setMyIpBusy(busy) {
    $$('[data-use-my-ip]').forEach((button) => { button.disabled = busy; });
  }

  async function useMyIP() {
    if (state.myIpBusy) return;
    const intent = ++intentSeq;
    const wasLoading = Boolean(loadingPanel && !loadingPanel.hidden);
    cancelLookup();
    state.myIpBusy = true;
    setMyIpBusy(true);
    announce('Finding your public IP address.');
    try {
      const ip = await fetchOwnIP();
      if (intent !== intentSeq) return;
      state.myIpBusy = false;
      setMyIpBusy(false);
      if (input) input.value = ip;
      await runLookup(ip, { source: 'myip', scroll: true });
    } catch (error) {
      if (intent !== intentSeq) return;
      state.myIpBusy = false;
      setMyIpBusy(false);
      const message = 'Could not detect your public IP address. Enter it above instead.';
      if (wasLoading) {
        // Do not strand the page on a loader that belonged to an aborted lookup.
        state.current = null;
        showErrorState('Could not find your public IP.', message, { retry: false, label: '[ MY IP UNAVAILABLE ]' });
        scrollToResults();
      } else {
        showInputError(message);
      }
      announce(message);
    } finally {
      if (intent === intentSeq) {
        state.myIpBusy = false;
        setMyIpBusy(false);
      }
    }
  }

  /* ---------- Events ---------- */

  if (lookupForm && input) {
    lookupForm.addEventListener('submit', (event) => {
      event.preventDefault();
      runLookup(input.value, { source: 'form', scroll: true });
    });
    input.addEventListener('input', () => {
      if (lookupError && !lookupError.hidden) clearInputError();
    });
  }

  $$('[data-example-ip]').forEach((button) => {
    button.addEventListener('click', () => {
      const ip = button.dataset.exampleIp;
      if (!ip || !input) return;
      input.value = ip;
      runLookup(ip, { source: 'example', scroll: true });
    });
  });

  const torChip = $('[data-example-tor]');
  if (torChip) {
    torChip.addEventListener('click', () => {
      const tor = state.torData;
      if (!tor || !tor.ips.length) {
        showToast('The Tor exit list is not ready yet. Try again in a moment.');
        return;
      }
      let index = Math.floor(Math.random() * tor.ips.length);
      let ip = tor.ips[index];
      if (tor.ips.length > 1 && state.current && ip === state.current.ip) {
        index = (index + 1) % tor.ips.length;
        ip = tor.ips[index];
      }
      if (input) input.value = ip;
      runLookup(ip, { source: 'example', scroll: true });
    });
  }

  $$('[data-use-my-ip]').forEach((button) => {
    button.addEventListener('click', useMyIP);
  });

  if (resultsShell) {
    resultsShell.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest('[data-focus-input]')) {
        focusInput();
        return;
      }
      const button = target.closest('[data-action]');
      if (!button || !resultsShell.contains(button)) return;
      const action = button.dataset.action;
      if (action === 'retry') {
        runLookup(state.requestedIp || (input ? input.value : ''), { source: 'retry', scroll: false });
      } else if (action === 'copy-ip') {
        if (state.current) copyText(state.current.ip, 'IP copied');
      } else if (action === 'copy-link') {
        if (state.current) copyText(shareLink(state.current.ip), 'Link copied');
      } else if (action === 'copy-json') {
        if (state.current) copyText(JSON.stringify(state.current.rawRecord, null, 2), 'JSON copied');
      }
    });
  }

  /* ---------- Start ---------- */

  window.setInterval(updateLocalTimes, 30000);

  loadTorList().catch(() => { /* the Tor chip stays hidden if the list is unavailable */ });

  let initialValue = '';
  try {
    initialValue = (new URLSearchParams(window.location.search).get('ip') || '').trim();
  } catch (error) { initialValue = ''; }
  const startValue = initialValue || '8.8.8.8';
  if (input) input.value = startValue;
  runLookup(startValue, { source: initialValue ? 'initial-param' : 'initial', scroll: false });
})();
