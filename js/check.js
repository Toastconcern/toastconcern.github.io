/* check.js — the only file that talks to the outside world.
 *
 * Requests go to the same endpoint the Quest store uses. Two things decide
 * whether they succeed, and both live on the Settings page:
 *
 *   token — an Oculus access token. A public one is built in and is enough for
 *           public LIVE builds; your own may see more.
 *   relay — graph.oculus.com answers with `Access-Control-Allow-Origin:
 *           https://facebook.com`, so a browser on any other domain performs the
 *           request and is then refused the response. Nothing about the token
 *           changes that; it is decided by the page's origin. A relay is a small
 *           service you control that fetches the URL server-side and returns it
 *           with permissive CORS headers.
 */

const ENDPOINT = "https://graph.oculus.com/graphql";
const NODE = "https://graph.oculus.com";

/* Every binary ever uploaded for an app, not just what a channel points at.
   Beat Saber alone returns nearly three thousand. */
const HISTORY_DOC_ID = "2885322071572384";
const RIFT_META_DOC_ID = "24830095600010314";

/** Works for public store data. Replace it on the Settings page if you have your own. */
export const DEFAULT_TOKEN = "OC|1966835873381466|";

/* ---------- settings ---------- */

/* Settings were stored under an oculusdb.* prefix before the rename. Carry them
   over once so nobody has to paste their token again. */
(function migrate() {
  try {
    for (const key of ["token", "acToken", "relay", "images", "details", "devDownloads", "limit", "store"]) {
      const old = localStorage.getItem(`oculusdb.${key}`);
      if (old !== null && localStorage.getItem(`metadb.${key}`) === null) {
        localStorage.setItem(`metadb.${key}`, old);
      }
      localStorage.removeItem(`oculusdb.${key}`);
    }
  } catch {}
})();

/* The settings, read once and then served from memory. Every row a list draws
   asks for them, and reading ~30 keys out of localStorage per row cost thousands
   of reads per redraw. Everything that writes them goes through saveSettings or
   clearSettings below, which drop the copy; another tab writing them fires a
   storage event, which drops it too. */
let settingsCache = null;

try {
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key.startsWith("metadb.")) settingsCache = null;
  });
} catch {}

/** A fresh copy each call, so a caller changing it cannot change the cache. */
export function loadSettings() {
  settingsCache ??= readSettings();
  return { ...settingsCache, hidden: [...settingsCache.hidden] };
}

function readSettings() {
  try {
    return {
      token: localStorage.getItem("metadb.token") || DEFAULT_TOKEN,
      acToken: localStorage.getItem("metadb.acToken") || "",
      /* The FRL (Meta-account) token, upleveled from the signed-in token on the
         Settings page. Empty until the reader fetches it. For requests that need
         the FRL-scoped bearer rather than oc_www_at. */
      frlToken: localStorage.getItem("metadb.frlToken") || "",
      /* The OS-updater app token (authenticate_application, app 1556285957737177),
         saved when first minted for an OTA check so later checks reuse it. */
      upToken: localStorage.getItem("metadb.upToken") || "",
      relay: localStorage.getItem("metadb.relay") || "",
      images: localStorage.getItem("metadb.images") === "1",
      details: localStorage.getItem("metadb.details") === "1",
      devDownloads: localStorage.getItem("metadb.devDownloads") === "1",
      /* Off by default: the box on Apps and games that downloads by binary ID. */
      binDownload: localStorage.getItem("metadb.binDownload") === "1",
      /* Set once the guided tour has been finished or skipped. */
      tourDone: localStorage.getItem("metadb.tourDone") === "1",
      /* On unless turned off: a build with an OBB is no use without it. */
      obb: localStorage.getItem("metadb.obb") !== "0",
      /* Off by default: fetch the library on load and tint apps you own. */
      autoOwned: localStorage.getItem("metadb.autoOwned") === "1",
      /* Off by default: fetch the account's DLC, playtime or cloud backups as
         soon as the page opens, rather than waiting for a Get button. */
      autoDlc: localStorage.getItem("metadb.autoDlc") === "1",
      autoPlaytime: localStorage.getItem("metadb.autoPlaytime") === "1",
      autoBackups: localStorage.getItem("metadb.autoBackups") === "1",
      /* On unless turned off, same as the OBB lookup above. */
      wide: localStorage.getItem("metadb.wide") !== "0",
      /* On unless turned off, like the store button. */
      motion: localStorage.getItem("metadb.motion") !== "0",
      motionSpeed: localStorage.getItem("metadb.motionSpeed") || "180",
      fontSize: localStorage.getItem("metadb.fontSize") || "16",
      limit: localStorage.getItem("metadb.limit") || "",
      /* Starting values for the on-page pickers. */
      hmd: localStorage.getItem("metadb.hmd") || "EUREKA",
      searchSort: localStorage.getItem("metadb.searchSort") || "relevance",
      mineSort: localStorage.getItem("metadb.mineSort") || "az",
      buildSort: localStorage.getItem("metadb.buildSort") || "released",
      /* Which install trigger the Default apps tab starts on. */
      defaultTrigger: localStorage.getItem("metadb.defaultTrigger") || "AUTO_UPDATER",
      /* Which screen opens when the site is loaded on the bare home page. */
      defaultView: localStorage.getItem("metadb.defaultView") || "apps",
      /* Inside the headset app: "downgrade" (its home layout) or "site". */
      layout: localStorage.getItem("metadb.layout") || "downgrade",
      /* Downgrade's "Show apps not installed". */
      dgAll: localStorage.getItem("metadb.dgAll") === "1",
      /* On unless explicitly turned off, so it keeps its old behaviour. */
      store: localStorage.getItem("metadb.store") !== "0",
      /* Check the watchlist automatically when the site opens. On by default. */
      watchAuto: localStorage.getItem("metadb.watchAuto") !== "0",
      /* Show a watch/unwatch control at the left of each app row. On by default. */
      watchButtons: localStorage.getItem("metadb.watchButtons") !== "0",
      /* Pop up a notification when a watched app's build changes during a check.
         On by default; the nav badge and the list still update when it is off. */
      watchNotify: localStorage.getItem("metadb.watchNotify") !== "0",
      /* How long a pop-up stays before it fades, in ms. "0" means it waits for
         a dismiss and never times out. */
      notifyLinger: localStorage.getItem("metadb.notifyLinger") || "9000",
      /* Shortest gap between automatic watchlist checks, in ms — an auto-check
         that lands inside this window of the last one is skipped. "0" checks on
         every open. Default: 15 minutes. (Check now always runs regardless.) */
      watchThrottle: localStorage.getItem("metadb.watchThrottle") || "900000",
      /* Row spacing across the lists: "comfortable" (default) or "compact". */
      density: localStorage.getItem("metadb.density") || "comfortable",
      /* Developer: log every request to the console. Off by default. */
      log: localStorage.getItem("metadb.log") === "1",
      /* Developer: which OCMS version store requests go out as, on the paths the
         site sets the headers itself — the extension relay (at once) and the
         headset app (next launch). "auto" (default) keeps the normal rule (the
         latest-synced set for your own token when newer, else pinned); a version
         string (one of ocmsVersions()) forces that exact set whatever the token;
         "custom" splices ocmsVer/ocmsCode/ocmsInc onto the pinned UA. It does not
         reach the built-in /api or a custom relay — those pick server-side from
         the token (tools/ocms-pick.mjs). */
      ocms: localStorage.getItem("metadb.ocms") || "auto",
      /* For ocms "custom": the OCMS version (FBAV) and, optionally, the version
         code (FBBV) and the build-incremental. They are spliced onto the pinned
         UA by field replacement — the same move tools/ocms-sync.mjs makes when it
         reads a headset — so the rest of the User-Agent stays consistent. All
         blank falls back to the auto rule. */
      ocmsVer: localStorage.getItem("metadb.ocmsVer") || "",
      ocmsCode: localStorage.getItem("metadb.ocmsCode") || "",
      ocmsInc: localStorage.getItem("metadb.ocmsInc") || "",
      /* When a specific version is picked from the list, the full header set to
         send for it, as JSON — snapshotted at pick time so ocmsHeaders() never has
         to hit the network (it runs on every request). */
      ocmsPick: localStorage.getItem("metadb.ocmsPick") || "",
      /* Column classes the user has switched off. */
      hidden: (localStorage.getItem("metadb.hidden") ?? "")
        .split(",")
        .filter(Boolean),
      /* Set once the setup guide has been completed (or skipped). */
      setupDone: localStorage.getItem("metadb.setupDone") === "1",
      /* Top-level screens the reader turned off in the setup guide: each is
         hidden from the nav and never fetched until switched back on. */
      sectionsOff: (localStorage.getItem("metadb.sectionsOff") ?? "")
        .split(",")
        .filter(Boolean),
      /* Per-app panel tabs turned off the same way (reviews, posts, add-ons,
         achievements). */
      panelsOff: (localStorage.getItem("metadb.panelsOff") ?? "")
        .split(",")
        .filter(Boolean),
      /* Extra lookups turned off in the setup guide (EXTRAS in app.js): each is a
         request MetaDB otherwise sends alongside something else. */
      extrasOff: (localStorage.getItem("metadb.extrasOff") ?? "")
        .split(",")
        .filter(Boolean),
    };
  } catch {
    return {
      token: DEFAULT_TOKEN,
      acToken: "",
      frlToken: "",
      upToken: "",
      relay: "",
      images: false,
      details: false,
      devDownloads: false,
      binDownload: false,
      tourDone: false,
      obb: true,
      autoOwned: false,
      autoDlc: false,
      autoPlaytime: false,
      autoBackups: false,
      wide: true,
      motion: true,
      motionSpeed: "180",
      fontSize: "16",
      limit: "",
      hmd: "EUREKA",
      searchSort: "relevance",
      mineSort: "az",
      buildSort: "released",
      defaultTrigger: "AUTO_UPDATER",
      defaultView: "apps",
      store: true,
      watchAuto: true,
      watchButtons: true,
      watchNotify: true,
      notifyLinger: "9000",
      watchThrottle: "900000",
      density: "comfortable",
      ocms: "auto",
      ocmsVer: "",
      ocmsCode: "",
      ocmsInc: "",
      ocmsPick: "",
      hidden: [],
      setupDone: false,
      sectionsOff: [],
      panelsOff: [],
      extrasOff: [],
    };
  }
}

/** Whether an extra lookup (see EXTRAS in app.js) is switched on. */
export function extraOn(name) {
  return !loadSettings().extrasOff.includes(name);
}

/**
 * A patch: only the keys present are written, so callers cannot clear the rest.
 *
 * A switch that is off is written as "0" rather than removed. Removing it is
 * the same as never having set it, and the settings that default to on — the
 * store button, the animations — read "not set" as on, so turning them off did
 * nothing at all. Text and lists still remove when empty, which is what makes
 * an emptied token fall back to the built-in one.
 */
export function saveSettings(patch) {
  settingsCache = null;
  try {
    for (const [key, value] of Object.entries(patch)) {
      const name = `metadb.${key}`;

      if (typeof value === "boolean") {
        localStorage.setItem(name, value ? "1" : "0");
        continue;
      }

      const stored = Array.isArray(value) ? value.join(",") : value;
      if (stored) localStorage.setItem(name, stored);
      else localStorage.removeItem(name);
    }
  } catch {
    throw new Error("this browser refused to store the settings");
  }
}

export function clearSettings() {
  settingsCache = null;
  try {
    for (const key of ["token", "acToken", "frlToken", "upToken", "relay", "images", "details", "devDownloads", "binDownload", "tourDone", "obb", "autoOwned", "autoDlc", "autoPlaytime", "autoBackups", "wide", "motion", "motionSpeed", "fontSize", "hidden", "limit", "store", "watchAuto", "hmd", "searchSort", "mineSort", "buildSort", "defaultTrigger", "log", "ocms", "ocmsVer", "ocmsCode", "ocmsInc", "ocmsPick", "layout", "dgAll", "watchButtons", "setupDone", "sectionsOff", "panelsOff", "extrasOff", "updaterOpts"]) {
      localStorage.removeItem(`metadb.${key}`);
    }
  } catch {}

  /* Reset means reset: the remembered device secrets go with the tokens, even
     though they live in a cookie rather than in localStorage. */
  clearSecrets();
}

/* The site's own relay, when it is hosted somewhere that can run one. Being a
   relative path it is same-origin, so no cross-origin rule applies and there is
   nothing for anyone to configure. A static host has no such endpoint, which is
   what `builtInMissing` ends up recording. */
const BUILT_IN_RELAY = "/api?url={url}";

/* Downloads (APKs, OBBs, Rift manifests and segments) take their own path to the
   same relay, so the host can rate-limit store queries on /api tightly without
   ever cutting off a download: a Rift build is thousands of segment fetches in a
   row. functions/dl.js forwards only the download CDN. */
const BUILT_IN_DOWNLOADS = "/dl?url={url}";
const DOWNLOAD_HOST = /^https:\/\/securecdn(-[a-z0-9-]+)?\.oculus\.com\//;

let builtInMissing = false;

/** True once the built-in relay has turned out not to exist on this host. */
export const needsRelay = () => builtInMissing && !loadSettings().relay;

/* ---------- remembered device secrets ---------- */

/**
 * The headset secrets the CompanionServer tab has been given, kept in a cookie
 * so a reload does not send the reader back to Fetch secret.
 *
 * A cookie rather than localStorage because that is what was asked for, and it
 * is worth being plain about the difference: a cookie is attached to every
 * request the browser makes to this origin, so the secret is sent to whoever
 * serves the page — GitHub, for the published site — on each page load and each
 * script and stylesheet fetch. `SameSite=Strict` keeps it off cross-site
 * requests and `Secure` keeps it off plain HTTP, but neither stops that. It is
 * the one thing here that leaves the browser without being asked to; the
 * tokens, kept in localStorage, never do.
 *
 * Stored as JSON: `[{ label, hex }]`, newest first.
 */
const SECRET_COOKIE = "metadb.secrets";

/* A year, which is as long as a browser will usually keep one anyway. */
const SECRET_MAX_AGE = 60 * 60 * 24 * 365;

/* Browsers drop a cookie over about 4KB whole, name and attributes included, so
   the list is trimmed to fit rather than written and lost. A secret is 64 hex
   characters, so this is a lot of headsets. */
const SECRET_COOKIE_MAX = 3800;

function readCookie(name) {
  try {
    for (const part of document.cookie.split(";")) {
      const at = part.indexOf("=");
      if (at === -1) continue;
      if (part.slice(0, at).trim() !== name) continue;
      return decodeURIComponent(part.slice(at + 1));
    }
  } catch {}
  return "";
}

function writeCookie(name, value, maxAge) {
  try {
    const bits = [
      `${name}=${encodeURIComponent(value)}`,
      "path=/",
      `max-age=${maxAge}`,
      "SameSite=Strict",
    ];
    /* Only meaningful on https, and setting it on http would throw the cookie
       away silently — local development runs on plain http. */
    if (location.protocol === "https:") bits.push("Secure");
    document.cookie = bits.join("; ");
  } catch {}
}

/** The remembered secrets, or an empty list. Never throws. */
export function loadSecrets() {
  try {
    const raw = readCookie(SECRET_COOKIE);
    if (!raw) return [];

    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];

    return list
      .filter((s) => typeof s?.hex === "string" && /^[0-9a-f]{64}$/i.test(s.hex))
      .map((s) => ({ label: typeof s.label === "string" ? s.label : "", hex: s.hex }));
  } catch {
    return [];
  }
}

/**
 * Remember these secrets, newest first, keeping any already stored behind them.
 *
 * Keyed by the secret itself, so fetching the same headset twice does not file
 * it twice, and a headset that has been renamed keeps the newer name.
 */
export function saveSecrets(found) {
  const merged = [];
  const seen = new Set();

  for (const s of [...(found ?? []), ...loadSecrets()]) {
    if (!s?.hex || seen.has(s.hex)) continue;
    seen.add(s.hex);
    merged.push({ label: s.label ?? "", hex: s.hex });
  }

  /* Drop the oldest until it fits, so a long list loses its tail rather than
     the whole cookie. */
  while (merged.length && encodeURIComponent(JSON.stringify(merged)).length > SECRET_COOKIE_MAX) {
    merged.pop();
  }

  writeCookie(SECRET_COOKIE, JSON.stringify(merged), SECRET_MAX_AGE);
  return merged;
}

/** Forget them. Same attributes as the write, or the browser keeps the old one. */
export function clearSecrets() {
  writeCookie(SECRET_COOKIE, "", 0);
}

/**
 * Put a URL through a relay. A relay set in Settings wins; otherwise the site's
 * own /api is used, or /dl for a download. `{url}` is replaced with the encoded target, or the encoded
 * target is appended if the pattern has no placeholder.
 */
function route(url) {
  const relay = loadSettings().relay || (DOWNLOAD_HOST.test(url) ? BUILT_IN_DOWNLOADS : BUILT_IN_RELAY);
  return relay.includes("{url}")
    ? relay.replace("{url}", encodeURIComponent(url))
    : relay + encodeURIComponent(url);
}

/* The target with the access token blanked, for the developer log. The token
   signs in as you and tends to end up pasted into issues, so it is stripped the
   same way the relay strips it from its own output. */
const forLog = (url) => String(url).replace(/(access_token=)[^&]*/i, "$1<token>");

/* The query string with the access token dropped, for the log box: enough to
   tell requests apart, nothing that signs one. */
function withoutToken(query) {
  const p = new URLSearchParams(query);
  p.delete("access_token");
  return p.toString();
}

/* Developer logging emits an event rather than touching the DOM or the console:
   this file only talks to the network, and the Settings page owns the on-page
   log box that listens for these. Nothing listens unless the Developer toggle is
   on, so this is cheap when it is off. */
function emitLog(detail) {
  try {
    window.dispatchEvent(new CustomEvent("metadb:log", { detail }));
  } catch {}
}

const REQUEST_TIMEOUT_MS = 90_000;

/* ---------- the extension as relay ----------
   With the MetaDB Sign-in extension (1.5+) installed, store queries go through it
   instead of the relay: an extension may read graph.oculus.com's answers, a page may
   not, so nothing goes through the site's own /api and nothing is spent on it. app.js
   switches this on when the extension says it can. A relay set in Settings still wins,
   downloads still take /dl, and if the extension fails once the relay takes over again
   for the rest of the visit. */
const EXT_HOSTS = /^https:\/\/(graph|realitylabs-graph)\.oculus\.com\//;
let extRelay = false;
let extSeq = 0;
const extWaiting = new Map();

/** On when the extension has said it can ask the store for this page. */
export function useExtensionRelay(on) {
  extRelay = Boolean(on);
}
export const extensionRelayOn = () => extRelay;

try {
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.metadbExt !== true || e.data.type !== "relay-reply") return;
    const done = extWaiting.get(e.data.id);
    if (done) {
      extWaiting.delete(e.data.id);
      done(e.data);
    }
  });
} catch {}

async function viaExtension(url, init) {
  const headers = { ...(await ocmsHeaders().catch(() => ({}))), ...init.headers };
  const id = ++extSeq;
  const reply = await new Promise((resolve) => {
    extWaiting.set(id, resolve);
    window.postMessage({ metadbPage: true, type: "relay", id, url, method: init.method || "GET", body: init.body ?? null, headers }, location.origin);
    setTimeout(() => {
      if (extWaiting.delete(id)) resolve({ error: "the extension did not answer in time" });
    }, REQUEST_TIMEOUT_MS);
  });
  if (reply.error || typeof reply.status !== "number") throw new Error(reply.error || "no answer from the extension");
  return new Response(reply.text ?? "", {
    status: reply.status,
    headers: { "Content-Type": reply.contentType || "application/json", "X-MetaDB-Relay": "extension" },
  });
}

async function getJSON(url) {
  const { relay, log } = loadSettings();
  const started = log ? performance.now() : 0;

  /* GraphQL requests go as a form POST rather than a query string: the doc_id,
     variables and token ride in the request body, so the browser's Network tab
     lists them as their own form fields instead of one long URL — and the token
     never appears in a URL at all. The node/fields lookup and the downloads keep
     their query strings; only the GraphQL endpoint takes a body. Callers build
     the same URL either way, so nothing above here changed. */
  const q = url.indexOf("?");
  const base = q === -1 ? url : url.slice(0, q);
  const query = q === -1 ? "" : url.slice(q + 1);
  /* meta.graph.meta.com's GraphQL (the headset Gallery's photos) is a POST the same way. */
  const post = base === ENDPOINT || base === "https://meta.graph.meta.com/graphql";

  const target = post ? route(base) : route(url);
  const init = post
    ? {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: query,
      }
    : { headers: { Accept: "application/json" } };

  /* A relay that takes the connection and then stalls would otherwise leave the
     spinner up for good. Generous, since a long-lived app's build history is one
     heavy query. Older engines (the Quest 1's) have no AbortSignal.timeout. */
  if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) {
    init.signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  }

  /* What the log box shows: the endpoint and every field but the token. */
  const logUrl = post ? `${base}?${withoutToken(query)}` : forLog(url);

  let res = null;
  if (extRelay && !relay && EXT_HOSTS.test(post ? base : url)) {
    try {
      res = await viaExtension(post ? ENDPOINT : url, init);
    } catch {
      /* The relay takes over for the rest of the visit. */
      extRelay = false;
    }
  }
  if (!res) try {
    res = await fetch(target, init);
  } catch (err) {
    if (err?.name === "TimeoutError") {
      if (log) emitLog({ url: logUrl, error: "no reply in time" });
      throw new Error("the request timed out — the store or the relay did not answer");
    }
    if (log) emitLog({ url: logUrl, error: "no reply — relay unreachable or blocked" });
    throw new Error(
      relay
        ? "could not reach the relay — check the URL on the Settings page"
        : "the browser blocked this request; set a relay URL on the Settings page"
    );
  }

  /* One line per request, emitted here so every path below — a 404, a bad body,
     a store error, a success — is logged the same way. */
  if (log) {
    const via = res.headers.get("X-MetaDB-Relay") === "extension" ? " (via extension)" : "";
    emitLog({ url: logUrl + via, status: res.status, ms: Math.round(performance.now() - started) });
  }

  /* A static host has no /api, so the built-in relay 404s. Say so once rather
     than letting it read as the store refusing the request. The relay marks every
     reply it forwards, so the store's own 404 (an ID that does not exist) is not
     mistaken for a missing relay. */
  if (!relay && res.status === 404 && !res.headers.has("X-MetaDB-Relay")) {
    builtInMissing = true;
    throw new Error(
      "this site has no built-in relay — set a relay URL on the Settings page"
    );
  }

  const text = await res.text();

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = stitch(text);
  }

  if (!json) {
    /* The built-in /api relay is same-origin, so on a host that has no such
       endpoint the request falls through to the page router and comes back as the
       SPA's index.html — with a 200, not the 404 handled above (serve.mjs and
       other SPA-fallback hosts answer any extensionless path with index.html).
       Recognise that and give the same "set a relay" guidance, rather than a
       baffling "the reply was not JSON — got <!doctype html>". */
    const looksHtml =
      /^\s*<(?:!doctype|html)[\s>]/i.test(text) ||
      (res.headers.get("content-type") || "").includes("text/html");
    if (!relay && looksHtml) {
      builtInMissing = true;
      throw new Error(
        "this site has no built-in relay — set a relay URL on the Settings page"
      );
    }

    /* Quote the start of the body. "Not JSON" on its own is a dead end — an
       empty reply, a relay error page and a login redirect all look the same
       from here, and they need different fixes. */
    const snippet = text.trim()
      ? `${res.status}: ${text.trim().replace(/\s+/g, " ").slice(0, 120)}`
      : `${res.status} with an empty body`;
    throw new Error(
      res.ok
        ? `the reply was not JSON — got ${snippet}`
        : `store returned ${snippet}`
    );
  }

  /* A failing status usually still carries a useful explanation in the body,
     so prefer that over the bare status code. */
  if (!res.ok && !json.error && !json.errors) {
    throw new Error(`store returned ${res.status}`);
  }

  return json;
}

/** Every top-level JSON object in a body that holds several, back to back. */
function split(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }

    if (c === '"') {
      inString = true;
    } else if (c === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (c === "}") {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        try {
          out.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          return out;
        }
        start = -1;
      }
    }
  }

  return out;
}

/**
 * One object out of a reply delivered in instalments.
 *
 * Some store queries answer with GraphQL incremental delivery: the skeleton
 * first, then a run of objects that fill in the slow parts as the server
 * finishes them, concatenated with nothing in between — so `JSON.parse` stops
 * at the second `{`. Each instalment says where it belongs (`path`), so they
 * can be put back where they came from and the caller never has to know the
 * reply arrived in pieces.
 *
 * Returns null when the text is not JSON at all, which is a different problem.
 */
function stitch(text) {
  const parts = split(text);
  const root = parts.find((p) => p.data || p.errors || p.error) ?? null;
  if (!root?.data) return root;

  for (const part of parts) {
    if (part === root || !Array.isArray(part.path)) continue;

    /* A streamed list (@stream) sends its later entries as `items`, the path
       ending at the index the first of them takes. */
    if (Array.isArray(part.items)) {
      let list = root.data;
      for (const step of part.path.slice(0, -1)) list = list?.[step];
      const at = part.path[part.path.length - 1];
      if (Array.isArray(list) && Number.isInteger(at)) list.splice(at, part.items.length, ...part.items);
      continue;
    }

    if (!part.data) continue;
    let node = root.data;
    for (const step of part.path) node = node?.[step];
    if (node && typeof node === "object") Object.assign(node, part.data);
  }

  return root;
}

const day = (secs) => new Date(secs * 1000).toISOString().slice(0, 10);

/* ---------- build history ---------- */

/**
 * Every binary the store holds for an app, newest first, plus the newest build
 * on each channel worked out from the channel links each binary carries.
 *
 * Most builds were never released, so `channels` is empty on the majority of
 * them. That is the difference between `newest` (anything, including internal
 * builds) and `live` (the newest thing actually published to a channel).
 */
function parseHistory(json) {
  if (json?.errors?.length) throw new Error(json.errors[0].message);
  if (json?.error) throw new Error(json.error.message ?? "request rejected");

  const nodes = json?.data?.node?.primary_binaries?.nodes;
  if (!nodes) throw new Error("no build history in the reply");

  const builds = nodes
    .map((b) => ({
      id: b.id,
      version: b.version ?? "—",
      versionCode: b.version_code,
      releasedAt: b.created_date ? day(b.created_date) : null,
      createdAt: b.created_date ?? 0,
      fileName: b.file_name ?? "",
      channels: (b.binary_release_channels?.nodes ?? [])
        .map((c) => c.channel_name)
        .filter(Boolean),
    }))
    .sort((a, b) => b.createdAt - a.createdAt);

  /* Channels are named on every binary that reached one, and carry their own
     ID — which is what the OBB lookup is keyed by, so it is kept here. */
  const channelIds = new Map();
  for (const node of nodes) {
    for (const c of node.binary_release_channels?.nodes ?? []) {
      if (c?.channel_name && c.id) channelIds.set(c.channel_name, String(c.id));
    }
  }

  /* Walking newest-first means the first time a channel appears is its latest. */
  const byChannel = new Map();
  for (const b of builds) {
    for (const name of b.channels) {
      if (byChannel.has(name)) continue;
      byChannel.set(name, {
        name,
        id: channelIds.get(name) ?? null,
        group: name === "LIVE" ? "PRIMARY" : "CUSTOM",
        version: b.version,
        versionCode: b.versionCode,
        releasedAt: b.releasedAt,
      });
    }
  }

  const channels = [...byChannel.values()];
  const live = channels.find((c) => c.name === "LIVE") ?? channels[0] ?? null;

  /* Developer-side submission history, when the token can see it — it rides
     along on the app node beside the binaries rather than in the store listing. */
  const revisions = (json?.data?.node?.revisions?.nodes ?? []).map((r) => ({
    id: r.id ?? null,
    status: r.administration_status ? words(r.administration_status) : null,
    created: r.created_date ? day(r.created_date) : null,
    submissions: r.submission_events?.count ?? 0,
  }));

  return { builds, channels, live, newest: builds[0] ?? null, revisions };
}

export async function fetchHistory(id) {
  return parseHistory(await storeQuery(HISTORY_DOC_ID, { applicationID: String(id) }));
}

/**
 * What the store has for one app.
 *
 * Read from the build history rather than the release-channel query, so the
 * answer covers both halves: `version` is the newest build actually published
 * to a channel, and `newest` is the newest build full stop — often an internal
 * one that is ahead of everything released.
 *
 * Resolves to { version, versionCode, releasedAt, channel, channels, newest,
 * builds, total } or throws.
 */
export async function checkApp(app) {
  const { builds, channels, live, newest, revisions } = await fetchHistory(app.id);

  if (!live && !newest) throw new Error("no published binary");

  const head = live ?? newest;

  return {
    version: head.version,
    versionCode: head.versionCode,
    releasedAt: head.releasedAt,
    channel: live ? live.name : "unreleased",
    channels,
    newest,
    builds,
    total: builds.length,
    revisions,
  };
}

/* The full contents of one store submission (a revision), by its id — the
   developer view behind the Revisions table. Where the revisions list carries
   only a status and a date, this returns the build the submission shipped and
   the store listing it set, so a revision can be opened to see what it was, and
   compared against the one before it. Reads with the same access token the
   revisions list needs.

   The reply also carries review-only fields — the test-login credentials, the
   note to the reviewer, a contact email. Those are deliberately not pulled
   through: this returns the build and the listing, nothing private to review. */
const SUBMISSION_DOC_ID = "28182136738069293";

export async function submissionDetail(submissionID) {
  const json = await storeQuery(SUBMISSION_DOC_ID, { submissionID: String(submissionID) });
  refuse(json, "Viewing a submission");

  const sub = json.data?.fetch__ApplicationSubmission;
  if (!sub) throw new Error("no submission in the reply");

  const p = sub.pdp_metadata_with_fallback ?? {};
  const b = sub.binary_with_fallback ?? sub.binary ?? null;
  const bool = (v) => (typeof v === "boolean" ? v : null);

  return {
    id: sub.id ? String(sub.id) : String(submissionID),
    status: sub.status ? words(sub.status) : null,
    reviewStatus: sub.review_status ? words(sub.review_status) : null,
    releaseType: sub.release_type ? words(sub.release_type) : null,
    releaseStatus: sub.release_status ? words(sub.release_status) : null,
    publishDate: sub.publish_date ? day(sub.publish_date) : null,
    autoApproved: bool(sub.was_auto_approved),
    isInitial: bool(sub.is_initial_release),
    previousId: sub.previous_revision?.id ? String(sub.previous_revision.id) : null,
    binary: b
      ? {
          id: b.id ? String(b.id) : null,
          version: b.version ?? null,
          appMode: b.app_mode ? words(b.app_mode) : null,
          releaseStatus: b.release_status ? words(b.release_status) : null,
        }
      : null,
    listing: {
      publisher: p.publisher_name ?? null,
      website: p.website_url ?? null,
      category: p.category ? words(p.category) : null,
      comfort: p.comfort_rating ? words(p.comfort_rating) : null,
      internet: p.internet_connection ? words(p.internet_connection) : null,
      playArea: p.play_area ? words(p.play_area) : null,
      subscription: p.subscription_type ? words(p.subscription_type) : null,
      earlyAccess: p.early_access_status ? words(p.early_access_status) : null,
      genres: (p.genres ?? []).filter(Boolean).map(String),
      languages: (p.supported_in_app_languages ?? []).filter(Boolean).map(String),
      iarc: p.iarc_cert?.external_id ?? null,
    },
  };
}

/* The headers Meta's own app manager (OCMS) sends, which every relay sends on every
   request: its User-Agent (carrying the OCMS version), the OS build header, and the
   language replies are written in. Two sets, read by the Cloudflare relay and
   tools/relay.mjs too: data/ocms-headers.json, set by hand, and
   data/ocms-headers-latest.json, the newest OCMS seen on a headset. The latest set is
   only for a person's own token, and only while it is newer (the rule in
   tools/ocms-pick.mjs, repeated here). The headset app (1.3 and later) is handed the
   set for the saved token at start-up. Fetched beside this file, with its own ?v=,
   like the other data files. */
const headerFiles = new Map();
function headersFile(name) {
  if (!headerFiles.has(name)) {
    const p = fetch(new URL(`../data/${name}${new URL(import.meta.url).search}`, import.meta.url)).then((res) => {
      if (!res.ok) throw new Error(`${name} answered ${res.status}`);
      return res.json();
    });
    p.catch(() => headerFiles.delete(name));
    headerFiles.set(name, p);
  }
  return headerFiles.get(name);
}

function ocmsNewer(b, a) {
  const v = (h) => (h?.["User-Agent"]?.match(/FBAV\/([\d.]+)/)?.[1] ?? "").split(".").map((n) => Number(n) || 0);
  const x = v(b);
  const y = v(a);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  try {
    return BigInt(b["X-Build-Version-Incremental"] || 0) > BigInt(a["X-Build-Version-Incremental"] || 0);
  } catch {
    return false;
  }
}

/** The FBAV (OCMS version) out of a header set's User-Agent. */
const ocmsFbav = (h) => h?.["User-Agent"]?.match(/FBAV\/([^;\]]*)/)?.[1] ?? null;

/** Splice an OCMS version (FBAV) and version code (FBBV) onto the pinned UA, the
 *  same field-replacement tools/ocms-sync.mjs does, so the rest stays consistent. */
function ocmsHeadersFor(fixed, version, versionCode) {
  const setField = (ua, name, value) => (value ? ua.replace(new RegExp(`(${name}/)[^;\\]]*`), `$1${value}`) : ua);
  let ua = fixed["User-Agent"];
  ua = setField(ua, "FBAV", version);
  ua = setField(ua, "FBBV", versionCode);
  return { ...fixed, "User-Agent": ua };
}

/** Every OCMS version the store knows, from the OCMS app's own build history
 *  (com.oculus.ocms), as [{ version, versionCode }]. Best-effort: needs the user's
 *  own token, so it returns [] signed out or on any failure. */
export async function ocmsStoreVersions() {
  try {
    const hit = await lookupByPackage("com.oculus.ocms");
    if (!hit?.id) return [];
    const { builds } = await fetchHistory(hit.id);
    const seen = new Set();
    const out = [];
    for (const b of builds) {
      const version = b.version && b.version !== "—" ? b.version : null;
      if (!version || seen.has(version)) continue;
      seen.add(version);
      out.push({ version, versionCode: b.versionCode ?? null });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * The OCMS versions the picker offers, newest first and de-duplicated. The full
 * list comes from the OCMS app's store build history (every version Meta has
 * published — needs your own token); the hand-pinned set and the latest set a
 * headset of yours has synced (data/ocms-headers*.json) are always included so
 * there is something signed out. Each entry carries the exact header set to send.
 *   [{ version, source, headers }]
 */
export async function ocmsVersions() {
  const fixed = await headersFile("ocms-headers.json").catch(() => null);
  const latest = await headersFile("ocms-headers-latest.json").catch(() => null);
  const out = [];
  const seen = new Set();
  /* The two local files first: they carry the real, full header set (right OS
     build and language), so they win over a store entry of the same version. */
  for (const [headers, source] of [[latest, "latest synced"], [fixed, "pinned"]]) {
    const version = ocmsFbav(headers);
    if (!version || !headers || seen.has(version)) continue;
    seen.add(version);
    out.push({ version, source, headers });
  }
  /* Then every version from the store, spliced onto the pinned UA. */
  if (fixed) {
    for (const { version, versionCode } of await ocmsStoreVersions()) {
      if (seen.has(version)) continue;
      seen.add(version);
      out.push({ version, source: "store", headers: ocmsHeadersFor(fixed, version, versionCode) });
    }
  }
  out.sort((a, b) => (ocmsNewer(a.headers, b.headers) ? -1 : 1));
  return out;
}

export async function ocmsHeaders() {
  const s = loadSettings();
  const fixed = await headersFile("ocms-headers.json");
  const choice = s.ocms || "auto";

  /* Developer override: a custom version spliced onto the pinned UA. The typed
     OCMS version (FBAV) and version code (FBBV) replace those fields in the pinned
     User-Agent (the same field-replacement tools/ocms-sync.mjs does off a headset),
     so FBDV/FBMF and the rest stay consistent; the language stays the pinned set's.
     All three fields blank behaves as "auto". */
  if (choice === "custom") {
    const ver = (s.ocmsVer || "").trim();
    const code = (s.ocmsCode || "").trim();
    const inc = (s.ocmsInc || "").trim();
    if (ver || code || inc) {
      const setField = (ua, name, value) => ua.replace(new RegExp(`(${name}/)[^;\\]]*`), `$1${value}`);
      let ua = fixed["User-Agent"];
      if (ver) ua = setField(ua, "FBAV", ver);
      if (code) ua = setField(ua, "FBBV", code);
      return {
        "User-Agent": ua,
        "X-Build-Version-Incremental": inc || fixed["X-Build-Version-Incremental"],
        "Accept-Language": fixed["Accept-Language"],
      };
    }
  } else if (choice !== "auto") {
    /* A specific version picked from the list. Its full header set was snapshotted
       into ocmsPick when it was chosen, so this never has to hit the network (it
       runs on every request). A missing/bad snapshot falls through to auto. */
    try {
      const picked = JSON.parse(s.ocmsPick || "null");
      if (picked && typeof picked === "object" && picked["User-Agent"]) return picked;
    } catch {}
  }

  /* auto (default): the latest-synced set for a person's own token when it is
     newer, else the pinned set. A public token ("OC|app id|") keeps the pinned
     set; a person's own has no "|". */
  const token = (s.token || "").trim();
  if (!token || token.includes("|")) return fixed;
  const latest = await headersFile("ocms-headers-latest.json").catch(() => null);
  return latest && ocmsNewer(latest, fixed) ? latest : fixed;
}

/* ---------- GitHub releases ----------
   Apps from unknown sources often publish their APKs as GitHub releases. GitHub's
   API answers any page directly (no relay), and without a sign-in it allows 60
   requests an hour from one address — one per repo opened here. */

/** "owner/repo" out of whatever was pasted: owner/repo, a github.com link, a releases link. */
export function parseRepo(input) {
  const s = String(input ?? "").trim();
  const m =
    s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) ??
    s.match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/* GitHub hands out releases 100 at a time at most. Every page is read, following the
   reply's own link to the next one, up to this many: one request a page, out of the
   60 an hour GitHub allows without a sign-in. */
const GITHUB_PAGES = 10;

/** A repo's releases that carry an APK, newest first: [{ tag, name, published, prerelease, url, assets }]. */
export async function githubReleases(repo) {
  const all = [];
  let url = `https://api.github.com/repos/${repo}/releases?per_page=100`;
  for (let page = 0; url && page < GITHUB_PAGES; page++) {
    let res;
    try {
      res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
    } catch {
      throw new Error("could not reach GitHub");
    }
    if (res.status === 404) throw new Error(`there is no public repo called ${repo}`);
    if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") {
      /* Part of the list is better than none: keep the pages already read. */
      if (all.length) break;
      throw new Error("GitHub's limit of 60 requests an hour is used up — try again in a while");
    }
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    all.push(...(await res.json()));
    url = (res.headers.get("link") ?? "").match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null;
  }
  return all
    .filter((r) => !r.draft)
    .map((r) => ({
      tag: r.tag_name,
      name: r.name || r.tag_name,
      published: (r.published_at ?? "").slice(0, 10),
      prerelease: Boolean(r.prerelease),
      url: r.html_url,
      assets: (r.assets ?? [])
        .filter((a) => /\.apk$/i.test(a.name))
        .map((a) => ({ id: String(a.id), name: a.name, size: a.size, url: a.browser_download_url })),
    }))
    .filter((r) => r.assets.length);
}

/**
 * Store names for many apps in one request: Map of app ID -> display name.
 * The node endpoint takes a list of IDs, so a screenful costs one call.
 */
export async function storeNames(ids) {
  const list = [...new Set(ids.map(String))].filter(Boolean);
  if (!list.length) return new Map();
  const { token } = loadSettings();
  const json = await getJSON(
    `${NODE}/?` + new URLSearchParams({ ids: list.join(","), fields: "display_name", access_token: token })
  );
  if (json.error) throw new Error(json.error.message ?? "request rejected");
  const out = new Map();
  for (const [id, node] of Object.entries(json)) {
    if (node?.display_name) out.set(String(id), node.display_name);
  }
  return out;
}

/** Fetch one app by store ID, name and builds included. */
export async function lookupApp(id) {
  const { token } = loadSettings();

  const meta = await getJSON(
    `${NODE}/${encodeURIComponent(id)}/?` +
      new URLSearchParams({ access_token: token, fields: "display_name,platform" })
  );

  if (meta.error) throw new Error(meta.error.message ?? "app not found");

  const latest = await checkApp({ id });

  /* The app's icon. The node itself will not give a usable image URL (its image
     fields come back with only an id), and the app-page query carries no square
     icon — only the store search does (cover_square or, failing that, the launcher
     icon). So the name is searched and the matching id taken, exactly like the
     watchlist's art refresh. Both of these are non-fatal: a miss (an app not in
     search, or no account token) just falls through, and the app page's poster or
     hero stands in, so an ID search still shows a picture. */
  const hmd = meta.platform === "PC" ? "RIFT" : "EUREKA";
  /* The square launcher icon by ID, the right art for a row. Falls back to the app
     page's poster or hero only when the icon query is refused (no login). */
  let image = await appIcon(id, hmd);
  if (!image) {
    try {
      const page = await appPage(id, hmd);
      const byLabel = (label) => page.media?.find((m) => m.label === label && m.uri)?.uri ?? null;
      image = byLabel("Poster") ?? byLabel("Hero") ?? byLabel("Trailer still") ?? null;
    } catch {}
  }

  return {
    id: String(id),
    name: meta.display_name,
    platform: meta.platform,
    image,
    channels: latest.channels ?? [],
  };
}

/* Store search. Like the package query it wants a logged-in account token —
   an app token comes back "Unauthorized logged out query." hmdType picks which
   headset's store to search; EUREKA is Quest 3. */
const SEARCH_DOC_ID = "3928907833885295";

/* hmdType picks which headset's store is searched. These are the store's own
   codenames: the phone app asks the store for exactly this set of headset
   types (its paired-headsets query), so each is a value the store knows. The
   raw value is shown in the picker so a wrong guess is visible rather than
   silent. */
export const HMD_TYPES = [
  ["EUREKA", "Quest 3"],
  ["PANTHER", "Quest 3S"],
  ["SEACLIFF", "Quest Pro"],
  ["HOLLYWOOD", "Quest 2"],
  ["MONTEREY", "Quest"],
  ["PACIFIC", "Go"],
  ["RIFT", "Rift"],
  ["LAGUNA", "Rift S"],
  ["LOMA", "VR Glasses"],
];

/* The platform each headset's store sells. Every headset is served its own
   catalogue, so this is what a search result's platform falls back to when the
   slug does not spell it out. Anything not listed is a 6DOF Quest store. */
const HMD_PLATFORM = {
  PACIFIC: "ANDROID_3DOF",
  RIFT: "PC",
  LAGUNA: "PC",
};

/**
 * Pull apps out of a search reply.
 *
 * Results arrive grouped into categories — "APPS" and "CONCEPT" (labelled "More
 * Apps and Games") — and the same app can appear in both, so they are collapsed
 * by ID with the first category winning. The node's own `id` is an opaque story
 * ID; the app lives under `target_object`.
 */
function extractApps(json, fallbackPlatform = null) {
  const categories = json?.data?.viewer?.contextual_search?.all_category_results;
  if (!Array.isArray(categories)) return [];

  const out = new Map();

  for (const category of categories) {
    for (const node of category?.search_results?.nodes ?? []) {
      const app = node?.target_object;
      if (!app?.id || out.has(app.id)) continue;

      out.set(app.id, {
        id: String(app.id),
        name: app.display_name || app.canonicalName || app.id,
        slug: app.canonicalName ?? null,
        category: category.display_name ?? category.name ?? null,
        /* The slug usually ends in the platform, e.g. "…-android6d0f". Older
           mobile listings — the Go and Gear VR ones — often carry no marker at
           all, so the store that was searched stands in rather than leaving the
           Device column empty. */
        platform: /android6d0f/i.test(app.canonicalName ?? "")
          ? "ANDROID_6DOF"
          : /android3dof|gearvr|gear-vr/i.test(app.canonicalName ?? "")
            ? "ANDROID_3DOF"
            : fallbackPlatform,
        /* Free apps report "$0.00"; pre-orders and coming-soon carry no price. */
        price: app.current_offer?.price?.formatted ?? null,
        /* What a claim is made against, and whether there is anything to pay.
           `offset_amount` is minor units as a string, so "0" is the only free
           one; a coming-soon offer has no price at all and is not free. */
        offerId: app.current_offer?.id ? String(app.current_offer.id) : null,
        free: app.current_offer?.price?.offset_amount === "0",
        releasedAt: app.release_date
          ? new Date(app.release_date * 1000).toISOString().slice(0, 10)
          : null,
        /* Square cover first, then the launcher/VR icon, then the portrait poster
           or the hero — some apps publish only one of these, so without the chain
           their row is blank. Whatever the search node actually carries is used. */
        image:
          app.cover_square_image?.uri ??
          app.icon_image?.uri ??
          app.vr_icon_image?.uri ??
          app.mobilePoster?.thumbnail?.uri ??
          app.hero_image?.uri ??
          null,
        media: nodeMedia(app),
      });
    }
  }

  return [...out.values()];
}

/* The updater query the headset itself uses to work out what to download. It
   returns the binary's manifest: size, permissions, target SDK, hashes and the
   OS version it needs. Like the other client_doc_id queries it wants a
   logged-in account token. */
const DETAILS_DOC_ID = "38375779192687022983111059848";

const PATCH_ALGORITHMS = [
  "RDIFF",
  "PUFFIN",
  "PUFFIN_LZ4",
  "SUPERPACK_V1",
  "SUPERPACK_V1_NOSOURCE",
];

/**
 * The full manifest for an app's current binary.
 *
 * `installed_version_code` is sent as 0 — the query is phrased as "what should
 * this headset download", and claiming nothing is installed makes the store
 * describe the latest build rather than a patch against something else.
 */
export async function appDetails(id) {
  const json = await storeQuery(DETAILS_DOC_ID, {
    params: {
      app_params: [
        {
          app_id: String(id),
          installed_version_code: "0",
          has_source_stamp: false,
          supported_patch_algorithms: PATCH_ALGORITHMS,
          for_pre_download: false,
          installed_apk_cert_signature: "",
        },
      ],
    },
    fetch_all_assets: false,
    includeLatestAvailableBinary: true,
    fetch_fallback_uris: false,
    compatibilityFilter: "DEFAULT_PSDK",
    gpu_hash: "",
  }, { client: true });
  refuse(json, "The build manifest");

  const update = json?.data?.app_binary_updates?.updates?.[0];
  const binary = update?.new_binary;
  if (!binary) throw new Error("no binary manifest in the reply");

  /* The OS and platform-SDK requirements ride along as dependency configs
     rather than fields. PSDK is the Meta platform SDK the build was made
     against — a headset on an older PSDK is told to update before it can run it. */
  const deps =
    update.application?.latest_available_binary?.dependency_configs?.edges ?? [];
  const depNodes = deps.map((e) => e.node);
  const requiredOs = depNodes.find((n) =>
    /required_os_version/i.test(n?.identifier ?? "")
  )?.version;
  const requiredPsdk = depNodes.find((n) =>
    /required_psdk_version/i.test(n?.identifier ?? "")
  )?.version;

  return {
    ...binaryFields(binary),
    requiredOs: requiredOs ?? null,
    requiredPsdk: requiredPsdk ?? null,
    updateRequired:
      update.application?.latest_available_binary?.is_update_required ?? null,
  };
}

/* What a binary record says about itself, the same in every reply that
   carries one. The download URLs and encryption keys some replies include are
   left behind — the page has no use for them and should not show them. */
function binaryFields(binary) {
  return {
    packageName: binary.package_name ?? null,
    version: binary.version ?? null,
    versionCode: binary.version_code ?? null,
    size: Number(binary.size) || null,
    requiredSpace: Number(binary.required_space) || null,
    fileName: binary.file_name ?? null,
    targetSdk: binary.target_android_sdk_version ?? null,
    headTracking: binary.head_tracking ?? null,
    externalStorage: binary.can_use_external_storage ?? null,
    releasedAt: binary.release_date ? day(binary.release_date) : null,
    sha256: binary.sha256 ?? null,
    checksum: binary.checksum_hash ?? null,
    certSignature: binary.apk_cert_signature ?? null,
    permissions: binary.permissions ?? [],
  };
}

/* AppBinaryCombinedQuery: the same record for one exact build, named by its
   version code, where the manifest above only ever describes the latest. The
   headset's app manager asks it when it needs to know about a build it is not
   installing. */
const BINARY_DOC_ID = "23514803210732035698740817391";

/** One build's details: size, SDK, hashes, permissions, and its OBB if any. */
export async function binaryDetails(appId, versionCode) {
  const json = await storeQuery(BINARY_DOC_ID, {
    params: { app_params: [{ app_id: String(appId), version_code: String(versionCode) }] },
    fetch_fallback_uris: false,
  }, { client: true });
  refuse(json, "Build details");

  const binary = json?.data?.app_binary_info?.info?.[0]?.binary;
  if (!binary) throw new Error("the store has no details for this build");

  return {
    ...binaryFields(binary),
    obbSize: Number(binary.obb_binary?.size) || null,
    obbId: binary.obb_binary?.id ? String(binary.obb_binary.id) : null,
  };
}

/* The query behind the Details panel further down an app's store page. It is
   the one place the store publishes what a game actually supports — modes,
   controllers, headsets, category — and it carries the publisher, comfort
   rating and rating counts too, so one call covers the lot. */
const STORE_DOC_ID = "26038741162490780";

/** SITTING -> Sitting, COMFORTABLE_FOR_SOME -> Comfortable for some. */
const words = (s) =>
  String(s)
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

/* ROOM_SCALE would come out of `words` as "Room scale"; the store writes it
   as one word, and these three are the whole set. */
const PLAYER_MODES = {
  SITTING: "Sitting",
  STANDING: "Standing",
  ROOM_SCALE: "Roomscale",
};

/** Bytes as GB, which is the unit the store prints install sizes in. */
const gb = (bytes) =>
  Number(bytes) ? `${(Number(bytes) / 1024 ** 3).toFixed(2)} GB` : null;

/**
 * What the store says an app is: genres, category, the modes and hardware it
 * supports, who made it, how big it installs.
 *
 * The reply arrives in instalments — the details are a deferred fragment that
 * follows the description — which `getJSON` has already put back together.
 * Two of the fields the store shows are spelled as codes rather than prose
 * (player modes, comfort) and are turned back into words here.
 */
export async function storeListing(id, hmdType = loadSettings().hmd) {
  const json = await storeQuery(STORE_DOC_ID, {
    hmdType,
    itemId: String(id),
    /* The page turns these on to get the metadata line and off to skip
       the AI review summary. Both are required. */
    __relay_internal__pv__MDCAppStorFortheMetadataLineEnablerelayprovider: true,
    __relay_internal__pv__MDCAppStoreGenAIReviewSummaryEnabledrelayprovider: false,
  });
  refuse(json, "The store listing");

  const app = json?.data?.app_store_item;
  if (!app) throw new Error("no listing in the reply");

  /* The description comes back immediately and the details follow. When only
     the first instalment arrives the store has answered, just not with the
     part worth having — say so rather than showing a panel of blanks. */
  if (app.genre_names === undefined && app.category_name === undefined) {
    throw new Error(
      "the store sent the description but not the details — that half needs a " +
        "logged-in access token, set on the Settings page"
    );
  }

  const binary = app.latest_supported_binary ?? {};
  const count = app.quality_rating_i18n_count_string;

  return {
    name: app.display_name ?? null,
    genres: app.genre_names ?? [],
    category: app.category_name ?? null,
    modes: app.user_interaction_mode_names ?? [],
    playerModes: (app.supported_player_modes ?? []).map((m) => PLAYER_MODES[m] ?? words(m)),
    controllers: app.supported_input_device_names ?? [],
    platforms: app.supported_platforms_i18n ?? [],
    publisher: app.publisher_name ?? null,
    developer: app.developer_name ?? null,
    orgId: app.organization?.id ?? null,
    comfort: app.comfort_rating ? words(app.comfort_rating) : null,
    internet: app.internet_connection_name ?? null,
    languages: (app.supported_in_app_languages ?? []).map((l) => l.name),
    installSize: gb(binary.total_installed_space),
    released: app.release_info?.display_date ?? null,
    rating: app.quality_rating_i18n_score_string ?? null,
    ratingCount: count && count !== "0" ? count : null,
    website: app.website_url ?? null,
    hasAds: app.has_in_app_ads ?? null,
  };
}

/* The app-page (above-the-fold) query. It carries the buy button, which is the
   only place an app's claimable offer and its price live — the store listing and
   the build history have neither. It also answers with every piece of artwork
   the store shows above the description: the hero, the screenshot carousel, the
   poster and the trailer. */
const OFFER_DOC_ID = "27653348084360166";

/* dst-jpg_q92_s1440x1440_tt6 — the size the store rendered the file at. It is
   also the largest it is worth showing: past that the CDN is scaling a picture
   up, and so are we. */
const mediaSize = (uri) => Number(/_s(\d+)x/.exec(uri)?.[1] ?? 0);

/**
 * What makes two URLs the same picture.
 *
 * For the store's CDN it is the path: everything after the `?` is the size it
 * was rendered at and the signature for it. The home screen's tile art is the
 * exception — every one of those assets is the same `asset_manager` path and
 * the file is named by `ab_entry` — so that rides along when it is there, or
 * the whole set would collapse into one picture.
 */
function mediaKey(uri) {
  const [path, query = ""] = uri.split("?");
  const entry = new URLSearchParams(query).get("ab_entry");
  return entry ? `${path}?${entry}` : path;
}

/**
 * A collector for one app's artwork.
 *
 * Each entry is `{ label, uri, kind, width }`, `kind` being "image" or "video"
 * — the trailer is an mp4, `poster` is the still to show before it plays, and
 * everything else is a picture.
 *
 * The store names the same file more than once: on the app page the poster and
 * the trailer's still are one image, and every picture comes with a 144px
 * thumbnail copy of itself; the library sends its own copies of art the app
 * page has too. So each file is kept once — `mediaKey` decides what "same
 * file" means — at the largest size any reply asked for, under the first name
 * it was given.
 */
function mediaSet() {
  const found = new Map();

  return {
    add(label, uri, extra = {}) {
      if (!uri) return;

      const key = mediaKey(uri);
      const seen = found.get(key);

      if (!seen) found.set(key, { label, uri, kind: "image", ...extra });
      else if (mediaSize(uri) > mediaSize(seen.uri)) seen.uri = uri;
    },
    list() {
      /* A width the caller knows for itself wins — the CDN spells the size out
         in the store's own URLs, but not in every one. */
      return [...found.values()].map((m) => ({
        ...m,
        width: m.width ?? (mediaSize(m.uri) || null),
      }));
    },
  };
}

/**
 * Put two lots of artwork together — what the library sent with the app, and
 * what its store page holds — as one list with nothing in it twice.
 */
export function mergeMedia(...lists) {
  const set = mediaSet();
  for (const list of lists) {
    for (const m of list ?? []) set.add(m.label, m.uri, m);
  }
  return set.list();
}

/* Every piece of artwork the store hangs off an app node, in the order worth
   showing them, with what to call each one.

   These are the same images a headset draws its own library with. Its app
   manager files them by number rather than name — 1 icon, 2 landscape,
   3 square, 5 icon background, 6 icon foreground, 7 small landscape — and the
   Navigator picks a tile in the order square, icon, landscape, which is the
   order they are listed in here. */
const IMAGE_FIELDS = {
  cover_square_image: "Cover",
  square_image: "Cover",
  cover_landscape_image: "Landscape",
  landscape_image: "Landscape",
  medium_landscape_image: "Landscape (medium)",
  small_landscape_image: "Landscape (small)",
  hero_image: "Hero",
  thumbnail: "Thumbnail",
  icon_image: "Icon",
  vr_icon_image: "Icon (VR)",
  icon_foreground_image: "Icon foreground",
  icon_background_image: "Icon background",
  logo_image: "Logo",
};

/**
 * The artwork on one app node, whichever query it arrived from.
 *
 * The named fields come first, in the order above. Anything else on the node
 * that looks like a picture — a field with "image" or "thumbnail" in its name
 * holding a `uri` — follows under its own name, so a field the store adds later
 * still shows up rather than being silently dropped.
 *
 * Which of these a reply actually carries depends on the query: each asks for
 * the sizes it wants and gets only those. An app with none simply has no art.
 */
function nodeMedia(node) {
  if (!node || typeof node !== "object") return [];

  const set = mediaSet();

  for (const [field, label] of Object.entries(IMAGE_FIELDS)) {
    set.add(label, node[field]?.uri);
  }

  for (const [field, value] of Object.entries(node)) {
    if (field in IMAGE_FIELDS) continue;
    if (!/image|thumbnail|photo|poster|cover/i.test(field)) continue;
    if (typeof value?.uri === "string") set.add(words(field), value.uri);
  }

  return set.list();
}

/* ---------- the home screen's layered tile art ---------- */

/* The background plate and foreground icon a headset composes its shelf tiles
   from. The store publishes neither: they are a table inside the Navigator
   panel app, one CDN entry token per asset, and this repo carries a copy — see
   the readme at the top of the file. Served straight from the CDN with no token
   and no relay, so this is the one fetch here that goes nowhere near the store.

   Busted in step with the rest: this module was itself imported as
   `check.js?v=NN`, so the same NN is read back off its own URL rather than
   being another number to remember to bump. */
const SPATIAL_FILE = new URL(
  `../data/spatial-icons.json${new URL(import.meta.url).search}`,
  import.meta.url
);

/* One fetch per page load, shared by every app that asks. The failed case is
   cached too — a missing file should not be re-fetched once per app. */
let spatialTable = null;

async function spatialAssets() {
  if (!spatialTable) {
    spatialTable = fetch(SPATIAL_FILE)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return spatialTable;
}

/* rlds is the theme before Aura, aura the current one; an app with a single
   pair uses it under either. The labels say which, since a gallery can hold
   both sets at once. */
const SPATIAL_THEMES = {
  both: ["Tile background", "Tile foreground"],
  rlds: ["Tile background (RLDS)", "Tile foreground (RLDS)"],
  aura: ["Tile background (Aura)", "Tile foreground (Aura)"],
};

/**
 * The layered tile art for one package, or an empty list.
 *
 * Each pair is `[background, foreground]` — the plate and the icon that sits on
 * it. Small PNGs with alpha, and not all the same size (150 and 180 px both
 * turn up), so they are marked to render at whatever size the file is rather
 * than being given a width here.
 */
export async function spatialIcons(packageName) {
  if (!packageName) return [];

  const table = await spatialAssets();
  const themes = table?.apps?.[packageName];
  if (!themes) return [];

  const set = mediaSet();

  for (const [theme, entries] of Object.entries(themes)) {
    const labels = SPATIAL_THEMES[theme];
    if (!labels) continue;

    entries.forEach((entry, i) => {
      if (entry) set.add(labels[i], `${table.base}${entry}`, { natural: true });
    });
  }

  return set.list();
}

/** The artwork on an app's store page, in the order the page shows it. */
function pageMedia(app) {
  const set = mediaSet();

  set.add("Hero", app.hero_image?.uri);
  (app.screenshots ?? []).forEach((shot, i) =>
    set.add(`Screenshot ${i + 1}`, shot?.uri)
  );
  set.add("Poster", app.mobilePoster?.thumbnail?.uri);
  set.add("Trailer still", app.trailer?.thumbnail?.uri);
  set.add("Trailer", app.trailer?.uri, {
    kind: "video",
    poster: app.trailer?.thumbnail?.uri ?? null,
  });

  return set.list();
}

/**
 * One app's store page: its current offer, and its artwork.
 *
 * `offer` is null when the store shows none (unpublished, region-locked, or
 * system apps that cannot be claimed) — its ID and whether it costs nothing are
 * what light up the Get-entitlement button on apps that did not arrive from a
 * search. `media` is whatever artwork the page carries, and stands on its own:
 * an app with no offer still has pictures.
 */
export async function appPage(id, hmdType = loadSettings().hmd) {
  const json = await storeQuery(OFFER_DOC_ID, { itemId: String(id), hmdType });
  refuse(json, "The app page");

  const app = json?.data?.app_store_item;
  if (!app) throw new Error("no app in the reply");

  const offer = app.current_offer;

  return {
    offer: offer?.id
      ? {
          offerId: String(offer.id),
          free: offer.price?.offset_amount === "0",
        }
      : null,
    media: pageMedia(app),
  };
}

/* The phone app's product-page query (OCProductDetailSurfaceQuery): the one place an
   app's square launcher icon (coverSquare) can be had by ID. The node gives no usable
   image URL, and the app-page query above carries only the hero and poster. It is
   refused to the built-in public token ("Unauthorized logged out query"), so an icon
   fetched this way appears only once you are signed in. The variables are the app's
   own, as its product route fills them (the two fixed catalog/window values and the
   relay-provider flags the store requires). */
const PDP_DOC_ID = "28952468254442061";
const pdpVariables = (appID, hmdType) => ({
  appID: String(appID),
  hmdType,
  encode: "JPEG",
  LIBRARY_INFO_LAST_ACTIVE_WINDOW: -1,
  SELECTED_DEVICE_SERIAL: null,
  metaStoreCatalogID: "517700695939066",
  shouldShowNewPostPurchaseCTAs: false,
  shouldRenderRelatedItemsSubsection: false,
  shouldShowUninstallAction: false,
  __relay_internal__pv__loggingPriceTyperelayprovider: false,
  __relay_internal__pv__showPremiumBundlerelayprovider: false,
  __relay_internal__pv__showPreOrderBundlerelayprovider: false,
  __relay_internal__pv__showExclusiveIapForBundlesrelayprovider: false,
  __relay_internal__pv__horizonPlusBadgerelayprovider: false,
  __relay_internal__pv__shouldEnableMetaCreditrelayprovider: false,
});

/**
 * An app's square launcher icon by ID (coverSquare), from the phone app's
 * product-page query — the right art for a row, not a landscape hero. Falls through
 * square → landscape. Resolves to a URL or null (the store refusing it, or having
 * none). hmdType picks which store is asked; a cross-store title answers on any.
 */
export async function appIcon(id, hmdType = "EUREKA") {
  try {
    const json = await storeQuery(PDP_DOC_ID, pdpVariables(id, hmdType));
    const it = json?.data?.item;
    return it?.coverSquare?.uri ?? it?.coverLandscape?.uri ?? null;
  } catch {
    return null;
  }
}

/** Search the store by name. Resolves to [{ id, name, price, … }] or throws. */
export async function searchStore(query, { limit = 5, hmdType = "EUREKA" } = {}) {
  const json = await storeQuery(SEARCH_DOC_ID, {
    query,
    hmdType,
    firstSearchResultItems: limit,
  });
  refuse(json, "Store search");

  return extractApps(json, HMD_PLATFORM[hmdType] ?? "ANDROID_6DOF").slice(0, limit);
}

/* The apps Meta pre-installs on a headset. This is the same persisted query the
   on-device app manager (OCMS) runs to decide what a fresh or updating headset
   should have: it asks the store for the default set for one headset and one
   install trigger. Addressed by `client_doc_id` like the other account-gated
   queries, but a public app token reads it fine — the set is store content, not
   account data. The doc_id, store node and trigger values were read out of the
   OCMS APK and confirmed against the live store. */
const DEFAULT_APPS_DOC_ID = "401634805713809711258408144";

/* OCULUS_6DOF_STORE_ID — the Quest store node the app manager asks against. */
const DEFAULT_APPS_STORE_ID = "215871315640047";

/* The three triggers OCMS passes. Each returns a different set: AUTO_UPDATER is
   the full auto-update list, NUX_BLOCKING the apps first-run setup waits on, and
   NUX_NON_BLOCKING the rest of the first-run set. The store rejects anything
   else, so these are the only three. */
export const DEFAULT_APP_TRIGGERS = [
  ["AUTO_UPDATER", "AUTO_UPDATER"],
  ["NUX_BLOCKING", "NUX_BLOCKING"],
  ["NUX_NON_BLOCKING", "NUX_NON_BLOCKING"],
];

/* The image sizes OCMS reads from server config; the store accepts any sensible
   WxH, so these fixed ones match what its store attributes already request. */
const DEFAULT_APPS_VARS = {
  iconImageSize: "360x360",
  landscapeImageSize: "720x405",
  coverSquareImageSize: "360x360",
};

/**
 * The default apps for a headset and install trigger.
 *
 * Resolves to the same plain app objects the rest of the UI renders, so the
 * list drops straight into a table. `hmdType` is a store codename (EUREKA,
 * HOLLYWOOD, …); a headset with no 6DOF store, like the Go, simply comes back
 * empty.
 */
export async function defaultApps(hmdType = "HOLLYWOOD", trigger = "AUTO_UPDATER") {
  const json = await storeQuery(DEFAULT_APPS_DOC_ID, {
    hmd: hmdType,
    node_id: DEFAULT_APPS_STORE_ID,
    install_trigger: trigger,
    ...DEFAULT_APPS_VARS,
  }, { client: true });
  refuse(json, "Default apps");

  const nodes = json.data?.fetch__AppStore?.default_applications ?? [];
  return nodes.map(defaultAppRow);
}

/* One default-apps node -> the app object shape the rows expect. The binary the
   store hands back rides along as `latest`, so the version and build columns
   fill in without a check having to run. */
function defaultAppRow(n) {
  const b = n.latest_supported_binary;
  return {
    id: String(n.id),
    name: n.display_name || n.package_name || String(n.id),
    packageName: n.package_name ?? null,
    platform: n.platform ?? null,
    image: n.cover_square_image?.uri ?? n.icon_image?.uri ?? null,
    /* This query asks for icon, landscape and square art by size, so a default
       app arrives with more than the one picture the row shows. */
    media: nodeMedia(n),
    category: n.category ?? null,
    price: null,
    offerId: null,
    free: false,
    channels: [],
    latest: b
      ? {
          version: b.version ?? null,
          versionCode: b.version_code ?? null,
          releasedAt: null,
          id: b.id ? String(b.id) : null,
          size: Number(b.size) || null,
          channels: [],
        }
      : null,
  };
}

/* Maps Android package names to store app IDs. Takes an array, so a whole
   screen's worth resolves in one request. Note this one uses `client_doc_id`,
   not `doc_id`, and it is refused unless the token belongs to a logged-in
   account — an app token comes back "Unauthorized logged out query." */
const PACKAGE_DOC_ID = "130289649615311830816220616253";

/**
 * Walk a reply of unknown shape and pick out { package name -> id, name }.
 *
 * The exact structure this query returns is not documented, so rather than
 * hard-code a path, look for any object that carries a store-shaped id
 * alongside one of the package names that was asked for.
 */
function extractPackageIds(json, wanted) {
  const want = new Set(wanted);
  const found = new Map();

  const isId = (v) => typeof v === "string" && /^\d{8,}$/.test(v);

  (function walk(node) {
    if (!node || typeof node !== "object") return;

    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }

    const values = Object.values(node);
    const pkg = values.find((v) => typeof v === "string" && want.has(v));
    const id = [node.id, node.appId, node.application_id, ...values].find(isId);

    if (pkg && id && !found.has(pkg)) {
      /* This query tends to echo the package back as the name. Curated names in
         the data file are better than that, so only report a name when it is
         genuinely a display name. */
      const display =
        node.display_name || node.displayName || node.name || node.appName;

      found.set(pkg, {
        id: String(id),
        name: display && display !== pkg ? display : null,
        platform: node.platform ?? "ANDROID_6DOF",
      });
    }

    values.forEach(walk);
  })(json);

  return found;
}

/**
 * Resolve many package names at once.
 * Resolves to a Map of package name -> { id, name, platform }.
 */
export async function lookupPackages(packageNames) {
  const json = await storeQuery(PACKAGE_DOC_ID, { package_names: packageNames }, { client: true });
  refuse(json, "Package lookup");

  const found = extractPackageIds(json, packageNames);

  if (!found.size) {
    throw new Error(
      "the reply carried no recognisable app IDs — the response shape may have changed"
    );
  }

  return found;
}

/** Resolve one package name into a full catalog record, channels included. */
export async function lookupByPackage(packageName) {
  const hit = (await lookupPackages([packageName])).get(packageName);
  if (!hit) throw new Error("no app matched that package name");

  /* No name key at all when the store had nothing better than the package, so
     merging this over an existing record leaves its name alone. */
  const out = { id: hit.id, packageName, platform: hit.platform };
  if (hit.name) out.name = hit.name;

  try {
    out.channels = (await checkApp({ id: out.id })).channels ?? [];
  } catch {
    out.channels = [];
  }

  /* A package search names the app but carries no art; fetch its icon by ID so the
     row is not blank. */
  out.image = await appIcon(out.id, hit.platform === "PC" ? "RIFT" : "EUREKA");

  return out;
}

/* The library queries the client itself runs — every entitlement on the
   account, with the binary each one is currently allowed to install. One per
   store: the headset asks for its Android library, the desktop app for the
   Rift one. Like the other client_doc_id queries they want a logged-in account
   token, and both take the same variables. */
const ENTITLEMENTS_DOC_IDS = {
  quest: "412097616712440770934752951129",
  pc: "2890869346616033607941569925",
  /* ExpiredEntitlements: what the account used to own — ended trials, lapsed
     subscriptions. Same variables and the same reply shape as the Quest
     library, filed under `app_entitlements` instead. */
  expired: "92428577213436624608621763230",
};

/* Sent as the headset sends them. Most are artwork sizes this page never uses,
   but the query is persisted: it takes the variables it was built with or
   nothing. `cursorID` is the one that changes, a page at a time. */
const ENTITLEMENTS_VARIABLES = {
  smallLandscapeImageSize: "180x100",
  skipFetchingRequiredUpdates: true,
  coverSquareImageSize: "225x225",
  iconImageSize: "64x64",
  landscapeImageSize: "405x720",
  fetch_fallback_uris: true,
  machine_id: "1",
  imageScale: 1.0,
  cursorID: null,
  count: 1000,
  allFields: true,
  onlyDefaultApps: false,
  excludePackages: null,
  fetchAchievementBasedTrialInfo: false,
  compatibilityFilter: "DEFAULT",
};

/* A thousand at a time, and the reply still says there is more — so this pages.
   The cap is what stops a cursor that never advances from looping forever. */
const ENTITLEMENT_PAGES = 10;

/**
 * One entitlement edge as a row.
 *
 * The edge's own `id` is the entitlement ("<user>:<app>"), not the app — the
 * app is `item`, and that is the ID everything else here is keyed by.
 * `latest_supported_binary` is the build this account may install right now,
 * which is what fills the version columns before any check has run.
 */
function entitlementApp(node, platform, owned = true) {
  const app = node?.item;
  if (!app?.id) return null;

  const binary = app.latest_supported_binary ?? null;

  return {
    id: String(app.id),
    name: app.display_name || app.package_name || String(app.id),
    packageName: app.package_name ?? null,
    /* Each library is one store's worth, so the query answers this rather than
       the row — unless the reply says otherwise for itself. */
    platform: app.platform ?? platform,
    /* Marks the row as coming from a library rather than the store, which says
       nothing about channels either way. An expired entitlement is not owned. */
    owned,
    /* PAID_OFFER, NUX, DEVELOPER, OCULUS_KEYS … how it was come by. */
    grant: node.grant_reason ?? null,
    /* PERMANENT, or a lease with an expiry — a trial or a subscription. */
    state: node.active_state ?? null,
    /* The query asks for artwork — the sizes are in its variables — but the
       capture this was built from came back without any. Whichever of these
       the store does fill in is used; with none, the row simply has no art. */
    image:
      app.cover_square_image?.uri ??
      app.icon_image?.uri ??
      app.cover_landscape_image?.uri ??
      null,
    /* The rest of what the library sent — the launcher icon and its two layers,
       the landscape art, the square cover. Small: the sizes the query asks for
       are the ones a headset draws its own library with. */
    media: nodeMedia(app),
    lastUsed: node.last_used || null,
    latest: binary
      ? {
          version: binary.version ?? null,
          versionCode: binary.version_code ?? null,
          id: binary.id ?? null,
          releasedAt: null,
        }
      : null,
  };
}

/**
 * The connection holding the entitlements, whatever this library calls it.
 *
 * The Quest reply files them under `active_android_entitlements`; the Rift one
 * uses its own name. Both put a single connection under `entitlements`, so it
 * is taken by shape rather than by a name that has to be guessed at.
 */
function entitlementConnection(json) {
  const root = json?.data?.entitlements;
  if (!root || typeof root !== "object") return null;
  return Object.values(root).find((v) => v && Array.isArray(v.edges)) ?? null;
}

/**
 * Everything the signed-in account owns, from one store's library.
 *
 * `kind` is "quest" for the Android library, "pc" for the Rift one, or
 * "expired" for what the account used to own — three queries, same variables,
 * same shape. Entitlements belong to a person, so
 * this reads the access token (`oc_www_at`); the built-in public one has no
 * account behind it and is refused.
 */
export async function myEntitlements(kind = "quest") {
  const clientDocId = ENTITLEMENTS_DOC_IDS[kind];
  if (!clientDocId) throw new Error(`no entitlements query for "${kind}"`);

  const platform = kind === "pc" ? "PC" : "ANDROID_6DOF";

  const out = new Map();
  let cursor = null;

  for (let page = 0; page < ENTITLEMENT_PAGES; page++) {
    const json = await storeQuery(clientDocId, {
      ...ENTITLEMENTS_VARIABLES,
      cursorID: cursor,
    }, { client: true });
    refuse(json, "Your entitlements");

    const list = entitlementConnection(json);
    if (!list) {
      throw new Error(
        "the store returned no entitlements list — this one needs an access " +
          "token belonging to a logged-in account, set on the Settings page"
      );
    }

    for (const edge of list.edges ?? []) {
      const app = entitlementApp(edge?.node, platform, kind !== "expired");
      if (app && !out.has(app.id)) out.set(app.id, app);
    }

    if (!list.page_info?.has_next_page) break;
    cursor = list.page_info.end_cursor ?? null;
    if (!cursor) break;
  }

  return [...out.values()];
}

/* ---------- the account's own data ----------
   Read-only queries the headset's app manager (OCMS) runs about the signed-in
   account. All of them are client_doc_id queries that want a logged-in access
   token; the variable names were read out of the OCMS APK and confirmed
   against the live store. */

/** The store's refusal as an Error, or nothing when the reply is usable. */
function accountError(json, what) {
  if (json.errors?.length) {
    const msg = json.errors[0].message ?? "query refused";
    return new Error(
      /logged out|unauthorized/i.test(msg)
        ? `${msg} ${what} needs your own access token, set on the Settings page.`
        : msg
    );
  }
  if (json.error) return new Error(json.error.message ?? "request rejected");
  return null;
}

/** Throw the store's refusal, if it refused. `what` names the feature in the hint. */
function refuse(json, what) {
  const err = accountError(json, what);
  if (err) throw err;
}

/**
 * One persisted GraphQL query, as the reply's JSON. `id` is a doc_id, or a
 * client_doc_id when `client` is set — the app manager's queries are addressed
 * that way. Every store query in this file goes through here, so the request
 * is built in one place.
 */
async function storeQuery(id, variables, { client = false } = {}) {
  const { token } = loadSettings();
  return getJSON(
    `${ENDPOINT}?` +
      new URLSearchParams({
        access_token: token,
        [client ? "client_doc_id" : "doc_id"]: id,
        variables: JSON.stringify(variables),
      })
  );
}

async function accountQuery(clientDocId, variables, what) {
  const json = await storeQuery(clientDocId, variables, { client: true });
  refuse(json, what);
  return json.data ?? {};
}

/* ReleaseChannelsQuery: the release channels this account can see for one app,
   and which of them it is on (`viewer_release_channel`). The build history
   already names every channel a build reached; this is the one thing it cannot
   say — where you are. The ID is the Horizon OS shell's (systemux 207); the
   app manager's older one answers identically. */
const RELEASE_CHANNELS_DOC_ID = "18030355666629348722465830248";

/**
 * The channel this account is on for an app, and the channels it can see.
 * Resolves to null without a request on the built-in token, which has no
 * account to be on anything.
 */
export async function myReleaseChannels(appId) {
  if (loadSettings().token === DEFAULT_TOKEN) return null;

  const data = await accountQuery(
    RELEASE_CHANNELS_DOC_ID,
    { app_id: String(appId) },
    "Your release channel"
  );
  const app = data.fetch__Application;
  if (!app) return null;

  return {
    current: app.viewer_release_channel?.id ? String(app.viewer_release_channel.id) : null,
    channels: (app.release_channels?.edges ?? [])
      .map((e) => e?.node)
      .filter((n) => n?.id)
      .map((n) => ({
        id: String(n.id),
        name: n.channel_name ?? String(n.id),
        live: Boolean(n.is_live),
        public: Boolean(n.is_public),
        version: n.latest_supported_binary?.version ?? null,
        versionCode: n.latest_supported_binary?.version_code ?? null,
      })),
  };
}

/* UserInstalledAppTimeSpent: time in each installed app over the last 28 days,
   for one headset. The app manager uses it to suggest what to uninstall. */
const PLAYTIME_DOC_ID = "73337722012186324592102292727";

/** [{ appId, packageName, seconds }] for one headset serial. */
export async function headsetPlaytime(serial) {
  const data = await accountQuery(
    PLAYTIME_DOC_ID,
    { input: { device_serial: serial } },
    "Playtime"
  );
  return (data.xoc_user_installed_app_time_spent ?? [])
    .filter((r) => r?.platform_app?.id)
    .map((r) => ({
      appId: String(r.platform_app.id),
      packageName: r.platform_app.package_name ?? null,
      seconds: Number(r.immersive_time_spent_sec_28d) || 0,
    }));
}

/* GetUserCloudBackups: the app-data backups Meta holds for the given headsets.
   Reading only — restoring and deleting are separate mutations, and neither is
   used here. An empty `application_ids` means every app. */
const CLOUD_BACKUPS_DOC_ID = "212972260414518954213137032242";

/** [{ id, appId, packageName, serial, size, backedUpAt, type }] for these serials. */
export async function cloudBackups(serials) {
  const data = await accountQuery(
    CLOUD_BACKUPS_DOC_ID,
    { input: { device_serials: serials, application_ids: [] } },
    "Cloud backups"
  );
  return (data.xoc_oculus_cloud_backups?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => ({
      id: String(n.id),
      appId: n.application?.id ? String(n.application.id) : null,
      packageName: n.application?.package_name ?? null,
      serial: n.device_serial ?? null,
      size: Number(n.file_size) || 0,
      /* Seconds since the epoch. */
      backedUpAt: Number(n.backup_time) || null,
      /* FULL, or KEY_VALUE for the small settings-style backup. */
      type: n.backup_type ?? null,
    }));
}

/* OCDevManagePlatformServicesCloudStorageViewQuery, from the developer dashboard
   (developers.meta.com → Platform Services → Cloud Storage): whether an app's data is
   backed up to the cloud at all, and the paths its developer left out of the backup.
   What a backup holds is the app's data minus those paths. The same persisted query
   answers on graph.oculus.com with a signed-in token. */
const BACKUP_RULES_DOC_ID = "24749575598037757";

/* FetchUserCloudBackup (OCMS, client_doc_id): one backup's download details by its id —
   where the encrypted blob lives, its size and checksum, and the crypto envelope. The blob
   is end-to-end encrypted with a key sealed in the headset's keystore (and an optional user
   PIN), so it can be downloaded but only restored to a headset, never read off-device.
   Recovered from OCMS.apk. Reading only; restore and delete are separate mutations MetaDB
   does not send. The reply shape is nested (an Application, segments), so the fields are
   pulled out wherever they sit, the way riftMetadata does. */
const FETCH_BACKUP_DOC_ID = "27955676008592068447410816227";

/** { downloadUri, fallbackUris, size, checksum, type, backedUpAt, segments, encrypted }. */
export async function fetchCloudBackup(backupId) {
  /* fetch__UserCloudBackup(id:) — the Meta fetch__Type convention; the backup's node id
     from GetUserCloudBackups. (backup_id resolves the node to null and the store throws.) */
  const json = await storeQuery(FETCH_BACKUP_DOC_ID, { id: String(backupId) }, { client: true });
  refuse(json, "Backup details");

  /* The reply's layout is not documented, so rather than trust one field name every
     web address in it is collected with the path it sits at. The download is the one
     whose name says so, else a lone address outside any segment; a backup uploaded
     in segments has one address per segment, kept in order. Pictures (icons, covers)
     are left out. The field names seen are kept too, so a reply that hides its
     address somewhere new can be read off the screen and handled. */
  let size, checksum, type, time, segments, fallbacks;
  const links = [];
  const fields = new Set();
  (function walk(n, path) {
    if (!n || typeof n !== "object") return;
    for (const [k, v] of Object.entries(n)) {
      const p = path ? `${path}.${k}` : k;
      if (!/^\d+$/.test(k)) fields.add(k);
      if (typeof v === "string") {
        if (/^https?:\/\//i.test(v) && !/image|icon|photo|thumbnail|cover|logo|avatar/i.test(p)) {
          links.push({ path: p, key: k, url: v });
        } else if (/(checksum|sha256)/i.test(k) && !checksum) checksum = v;
        else if (/backup_type/i.test(k) && !type) type = v;
      } else if (typeof v === "number") {
        if (/(file|total)_size/i.test(k) && !size) size = v;
        else if (/backup_time/i.test(k) && time == null) time = v;
      } else if (Array.isArray(v)) {
        if (/fallback/i.test(k) && !fallbacks) fallbacks = v.filter((x) => typeof x === "string");
        else if (/segment/i.test(k) && segments == null) segments = v.length;
      }
      walk(v, p);
    }
  })(json.data, "");

  const inSegment = (l) => /segment/i.test(l.path);
  const segmentUris = links.filter(inSegment).map((l) => l.url);
  const whole = links.filter((l) => !inSegment(l) && !/fallback/i.test(l.path));
  const downloadUri =
    whole.find((l) => /download/i.test(l.key))?.url ??
    whole.find((l) => /ur[il]$/i.test(l.key))?.url ??
    (whole.length === 1 ? whole[0].url : null);

  if (!downloadUri && !segmentUris.length && size == null) throw new Error("the store returned no details for this backup");
  return {
    downloadUri: downloadUri ?? null,
    segmentUris,
    fallbackUris: fallbacks ?? [],
    size: Number(size) || null,
    checksum: checksum ?? null,
    type: type ?? null,
    backedUpAt: Number(time) || null,
    segments: segments ?? (segmentUris.length || null),
    /* Only what the reply was made of — names, never values — for when no address
       turns up. */
    fields: [...fields].sort(),
    encrypted: true,
  };
}

/** { enabled, excluded: [path] } for one app. */
export async function backupRules(appId) {
  const json = await storeQuery(BACKUP_RULES_DOC_ID, { applicationID: String(appId) });
  refuse(json, "Backup settings");
  const node = json.data?.node;
  if (!node) throw new Error("the store did not say how this app is backed up");
  return {
    enabled: typeof node.cloud_backup_enabled === "boolean" ? node.cloud_backup_enabled : null,
    excluded: (node.cloud_backup_rules?.excluded_file_paths ?? []).filter((p) => typeof p === "string" && p),
  };
}

/* SavedWorldsV2: the Horizon worlds this account has saved. The one variable
   is the size of the square art, as a number of pixels. */
const SAVED_WORLDS_DOC_ID = "27679804063342994800600718755";

/** { count, worlds: [{ id, name, image }] } */
export async function savedWorlds() {
  const data = await accountQuery(
    SAVED_WORLDS_DOC_ID,
    { coverSquareImageSize: 225 },
    "Saved worlds"
  );
  const saved = data.me?.horizon_saved_worlds;
  const worlds = (saved?.edges ?? [])
    .map((e) => e?.node?.horizon_world)
    .filter((w) => w?.id)
    .map((w) => ({
      id: String(w.id),
      name: w.name || String(w.id),
      image: w.square_image?.image_uri ?? w.image?.image_uri ?? null,
      /* The world's place in the VR shell, which the details query is keyed by. */
      destinationId: w.oc_destination?.id ? String(w.oc_destination.id) : null,
    }));
  return { count: Number(saved?.count) || worlds.length, worlds };
}

/* HorizonWorldDestination: everything the shell knows about a world's
   destination — when you were last there, the link it launches with, the apps
   that can open it, and the world itself with all of its pictures. A world
   with no destination falls back to HorizonWorld, which has the pictures. */
const WORLD_DESTINATION_DOC_ID = "20471214089623756944511508210";
const WORLD_DOC_ID = "55217164010924076863732658967";

/**
 * Any Horizon world by its ID, saved or not, as the same record Saved worlds
 * lists — so a looked-up world opens to the same details.
 */
export async function lookupWorld(id) {
  const data = await accountQuery(WORLD_DOC_ID, { id: String(id), coverSquareImageSize: 225 }, "World lookup");
  const w = data.fetch__XFBHorizonWorld;
  if (!w?.id) throw new Error("no Horizon world has that ID");
  return {
    id: String(w.id),
    name: w.name || String(w.id),
    image: w.square_image?.image_uri ?? w.image?.image_uri ?? null,
    destinationId: w.oc_destination?.id ? String(w.oc_destination.id) : null,
  };
}

/** A world ID out of a bare ID or a horizon.meta.com / meta.com world link. */
export function parseWorldId(input) {
  const text = String(input).trim();
  if (/^\d{5,}$/.test(text)) return text;
  const m = text.match(/world\/(?:[^/?#]*\/)?(\d{5,})/i) ?? text.match(/(\d{8,})/);
  return m ? m[1] : null;
}

/** Every picture a world carries, labelled. */
function worldImages(w) {
  return [
    ["Cover", w?.image?.image_uri],
    ["Square", w?.square_image?.image_uri],
    ["Travel preview", w?.travel_preview_img?.image_uri],
    ["Portal", w?.portal_img?.image_uri],
    ["Portal fallback", w?.portal_fallback_img?.image_uri],
  ]
    .filter(([, uri]) => uri)
    .map(([label, uri]) => ({ label, uri }));
}

/** A world's destination, read with HorizonWorldDestination. */
async function worldDestination(destinationId) {
  const data = await accountQuery(
    WORLD_DESTINATION_DOC_ID,
    { id: destinationId, coverSquareImageSize: 225 },
    "World details"
  );
  const d = data.fetch__ApplicationPresenceStatusDefinition;
  if (!d) throw new Error("the store has no details for this world");
  return {
    world: d.horizon_world ?? null,
    details: {
      destinationId: d.destination_id ?? destinationId,
      /* The store's id for the destination, which its similar-worlds list is keyed by. */
      storeDestinationId: d.app_store_destination_id ? String(d.app_store_destination_id) : null,
      /* Seconds since the epoch, when the account has been there at all. */
      lastVisit: Number(d.last_visit_time) || null,
      launchLink: d.launch_deeplink ?? null,
      apps: (d.vr_apps_for_deeplink_target ?? []).map((a) => a?.package_name).filter(Boolean),
      images: worldImages(d.horizon_world),
    },
  };
}

/** { lastVisit, launchLink, apps, destinationId, images: [{ label, uri }] } */
export async function worldDetails(world) {
  if (world.destinationId) return (await worldDestination(world.destinationId)).details;

  const data = await accountQuery(WORLD_DOC_ID, { id: world.id, coverSquareImageSize: 225 }, "World details");
  return {
    destinationId: null,
    lastVisit: null,
    launchLink: null,
    apps: [],
    images: worldImages(data.fetch__XFBHorizonWorld),
  };
}

/* HorizonWorldsContentQuery and HorizonMheNativeExperienceQuery, from the
   Horizon phone app: whether a world is a beta, and whether it can be
   cloud-streamed. Their variables (`world_id`, `worldId`) were read out of that
   app's dex. */
const WORLD_CONTENT_DOC_ID = "21452207710938225055198250166";
const WORLD_STREAMING_DOC_ID = "1322008781734439435276996443";

/* WorldDoorInfoPanelImplQuery and XScreenDoorContainerQuery, from the Horizon
   Worlds desktop editor: the panel a world's door shows — its creator, comfort
   rating and description, whether phones/desktops and mixed reality can visit,
   how many are in its best instance, and the large screenshot. Plain doc_id
   Relay queries; their variables (`world_id`, `application_id`,
   `large_image_size`) were read out of the editor's ReactVR bundle. */
const WORLD_DOOR_DOC_ID = "30578118995168669";
const WORLD_XSCREEN_DOC_ID = "25515318978074838";
/* HorizonWorldDoorsQuery, from the editor's C# client (multifetch by `ids`):
   capacity, maturity rating, members-only, publish privacy and whether search
   lists it — the fields of a world's door that answer a web token. */
const WORLD_DOORS_DOC_ID = "24918885697713173";
/* CoordinatedTravelPortalWorldInformationQuery, also from the C# client (by
   `id`): whether under-18s may enter, and which runtime the world is built for
   (HUR or HSR, as the editor names them). */
const WORLD_PORTAL_INFO_DOC_ID = "24888047720798282";
const HORIZON_APP_ID = "2057013231240274";

const bool = (v) => (typeof v === "boolean" ? v : null);

/**
 * { beta, streamable, creator, creatorImage, comfort, description, xscreen,
 *   mixedReality, playersNow, screenshot, capacity, maturity, membersOnly, privacy,
 *   searchable, youth, runtime } — each null when the store would not say.
 */
export async function worldFlags(id) {
  const [content, streaming, door, xscreen, portal, info] = await Promise.allSettled([
    accountQuery(WORLD_CONTENT_DOC_ID, { world_id: String(id) }, "World details"),
    accountQuery(WORLD_STREAMING_DOC_ID, { worldId: String(id) }, "World details"),
    relayQuery(WORLD_DOOR_DOC_ID, { world_id: String(id) }, "World details"),
    relayQuery(
      WORLD_XSCREEN_DOC_ID,
      { application_id: HORIZON_APP_ID, world_id: String(id), large_image_size: 512 },
      "World details"
    ),
    relayQuery(WORLD_DOORS_DOC_ID, { ids: [String(id)] }, "World details"),
    relayQuery(WORLD_PORTAL_INFO_DOC_ID, { id: String(id) }, "World details"),
  ]);
  const i = info.value?.world;
  const p = portal.value?.multifetch__XFBHorizonWorld?.[0]?.node;
  const capacity = Number(p?.capacity);
  const d = door.value?.fetch__XFBHorizonWorld;
  const x = xscreen.value?.fetch__XFBHorizonWorld;
  const players = Number(x?.population_for_best_instance);
  return {
    beta: bool(content.value?.xoc_horizon_worlds_content?.is_beta),
    streamable: bool(streaming.value?.fetch__XFBHorizonWorld?.is_mhe_native_experience_enabled),
    creator: d?.owner_together_app_user?.owner_name ?? null,
    creatorImage: d?.owner_together_app_user?.image_source_uri ?? null,
    comfort: d?.comfort_level ?? null,
    description: d?.localized_description ?? x?.localized_description ?? null,
    xscreen: bool(d?.is_world_xscreen_visitable ?? x?.is_world_xscreen_visitable),
    mixedReality: bool(d?.is_world_mr_visitable ?? x?.is_world_mr_visitable),
    playersNow: Number.isFinite(players) && x?.population_for_best_instance != null ? players : null,
    screenshot: x?.large_primary_screenshot?.image_uri ?? i?.primary_screenshot?.image_large_uri ?? null,
    capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : null,
    maturity: p?.maturity_rating ?? null,
    membersOnly: bool(p?.is_members_only),
    privacy: p?.published_privacy ?? null,
    searchable: bool(p?.searchable_when_public),
    youth: i?.youth_content_gating_status ?? null,
    runtime: i?.runtime_env ?? null,
  };
}

/* ---------- worlds, from the Horizon phone app ----------
   Relay queries read out of the phone app's JS bundle (TwilightBundle.js.hbc),
   called by plain doc_id. Their replies can carry errors for one tile while the
   rest is fine, so the data is kept whenever there is any. */

async function relayQuery(docId, variables, what) {
  const json = await storeQuery(docId, variables);
  if (!json.data) {
    const err = accountError(json, what);
    throw err ?? new Error(`the store returned nothing for ${what}`);
  }
  return json.data;
}

/* A feature flag the app's queries declare; off keeps the replies lean. */
const HZW_FLAGS = { __relay_internal__pv__showSocialContextInHzwFeedsrelayprovider: false };

/** One world tile from the phone app's feeds, as the Worlds table's row. */
function worldTile(edge) {
  const t = edge?.node?.target_object;
  /* The lists mix in the odd app tile; only worlds belong on this screen. */
  if (!/World/.test(t?.__typename ?? "")) return null;
  const dest = t.vr_destination;
  const id = dest?.horizon_world?.id ?? t.id;
  if (!id) return null;
  return {
    id: String(id),
    name: t.name || String(id),
    image: edge.node.image?.uri ?? null,
    destinationId: dest?.id ? String(dest.id) : null,
    visits: Number(dest?.horizon_world?.lifetime_visit_count) || null,
    online: dest?.concurrent_user_count ?? null,
    likes: dest?.reactor_count ?? null,
  };
}

/** A paged world list: { worlds, cursor } — cursor is null on the last page. */
function worldPage(conn) {
  return {
    worlds: (conn?.edges ?? []).map(worldTile).filter(Boolean),
    cursor: conn?.page_info?.has_next_page ? conn.page_info.end_cursor : null,
  };
}

/* OCHorizonWorldsV2ViewPopularPaginationQuery: any of the app's named world
   shelves, paged. The shelf is `feedSource`; WORLD_SHELVES are the ones that
   answer a web token. */
const WORLD_SHELF_DOC_ID = "26668802406145854";

export const WORLD_SHELVES = [
  ["HORIZON_TWILIGHT_CURATED_TOP_WORLDS", "Top worlds"],
  ["HORIZON_TWILIGHT_TRENDING_WORLDS", "Trending"],
  ["HORIZON_TWILIGHT_TRENDING_NEW_WORLDS", "New and trending"],
  ["HORIZON_TWILIGHT_HIGH_CONCURRENCY_WORLDS", "Most played now"],
  ["HORIZON_TWILIGHT_TOP_MOBILE_WORLDS", "Top on mobile"],
  ["HORIZON_TWILIGHT_HIDDEN_GEMS_MOBILE_WORLDS", "Hidden gems"],
  ["HORIZON_TWILIGHT_ACTION_WORLDS", "Action"],
  ["HORIZON_TWILIGHT_ADVENTURE_WORLDS", "Adventure"],
  ["HORIZON_TWILIGHT_BATTLE_ROYALE_WORLDS", "Battle royale"],
  ["HORIZON_TWILIGHT_CARD_GAMES_WORLDS", "Card games"],
  ["HORIZON_TWILIGHT_CREATIVITY_WORLDS", "Creativity"],
  ["HORIZON_TWILIGHT_EXPLORATION_WORLDS", "Exploration"],
  ["HORIZON_TWILIGHT_HANGOUT_WORLDS", "Hangout"],
  ["HORIZON_TWILIGHT_PARTY_WORLDS", "Party"],
  ["HORIZON_TWILIGHT_PUZZLE_WORLDS", "Puzzle"],
  ["HORIZON_TWILIGHT_RACING_WORLDS", "Racing"],
  ["HORIZON_TWILIGHT_SIMULATION_WORLDS", "Simulation"],
  ["HORIZON_TWILIGHT_SPORTS_WORLDS", "Sports"],
  ["HORIZON_TWILIGHT_STORY_WORLDS", "Story"],
  /* Not a shelf: the headset's own Worlds feed (HorizonWorldsFeedQuery), one page. */
  ["HEADSET_FEED", "Your headset's feed"],
];

/* HorizonWorldsFeedQuery: the worlds the headset's home suggests to this account.
   Each is a destination; its world ID rides in the launch link. Meta sign-in first. */
const WORLD_FEED_DOC_ID = "18313389642418814290992361446";

async function worldFeed() {
  const d = await accountRead(WORLD_FEED_DOC_ID);
  const worlds = (d.viewer?.hubble?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.target_object?.id || n?.target_object_id)
    .map((n) => {
      const dest = String(n.target_object?.id ?? n.target_object_id);
      let link = n.cta_info?.oculus_deeplink ?? "";
      try {
        link = JSON.parse(link)?.ovr_social_launch?.deeplink_message ?? link;
      } catch {}
      const worldId = String(link).match(/world_id=(\d+)/)?.[1] ?? null;
      return {
        id: worldId ?? dest,
        name: n.title || worldId || dest,
        image: n.thumbnail_image?.uri ?? null,
        destinationId: dest,
        visits: null,
        online: null,
        likes: null,
      };
    });
  return { worlds, cursor: null };
}

/** One page of a world shelf. */
export async function worldShelf(feedSource, cursor = null) {
  if (feedSource === "HEADSET_FEED") return worldFeed();
  const data = await relayQuery(
    WORLD_SHELF_DOC_ID,
    { count: 30, cursor, feedSource, ...HZW_FLAGS },
    "Top worlds"
  );
  return worldPage(data.viewer?.pipelines?.popular);
}

/* OCPeopleSearchViewQuery: accounts by username or name. */
const PEOPLE_SEARCH_DOC_ID = "26529290379993220";

/** [{ id, alias, name }] */
export async function searchPeople(text) {
  const data = await relayQuery(
    PEOPLE_SEARCH_DOC_ID,
    {
      count: 10,
      cursor: null,
      query_string: String(text),
      __relay_internal__pv__IsInternUserIndicatorEnabledrelayprovider: false,
    },
    "People search"
  );
  return (data.user_search?.results?.edges ?? [])
    .map((e) => e?.node?.user)
    .filter((u) => u?.id)
    .map((u) => ({ id: String(u.id), alias: u.alias ?? null, name: u.display_name ?? null }));
}

/* OCHorizonWorldsV2View3PPublishedWorldsPaginationQuery: the worlds one
   account has published, paged. */
const PUBLISHED_WORLDS_DOC_ID = "26869339619355285";

/** One page of a user's published worlds. */
export async function publishedWorlds(userId, cursor = null) {
  const data = await relayQuery(
    PUBLISHED_WORLDS_DOC_ID,
    { count: 30, cursor, userID: String(userId), ...HZW_FLAGS },
    "Published worlds"
  );
  return worldPage(data.user?.world_data?.published_worlds_list);
}

/* OCStoreDiscoReviewsSurfaceQuery and OCStoreDiscoReviewsViewItemQuery, from
   the Horizon phone app's store. The store's own star ratings and written
   reviews for any app, by its store ID — the same data the PDP shows. The
   summary query carries the average, the per-star histogram and the counts;
   the list query pages the reviews themselves. Public store data, so the
   built-in token reads them like it reads public LIVE builds. The variable
   shapes — the summary's `itemID` with `ratingScores`/`sortOrder` left null,
   and the list's `id`+`itemID` with `sort_order` one of the two orderings the
   store returns — were read off a real request. */
const REVIEWS_SUMMARY_DOC_ID = "29127926413476795";
const REVIEWS_LIST_DOC_ID = "27358267370522650";

/* The sort orders the store offers its own reviews in, as [value, label]. The
   values are the `key`s of the store's `ordering_reviews`. */
export const REVIEW_SORTS = [
  ["top", "Most relevant"],
  ["most_recent", "Most recent"],
];

/**
 * An app's rating summary: the average, how many rated and reviewed it, and the
 * 1–5 star breakdown.
 * { score, scoreText, ratingCount, ratingCountText, reviewCount,
 *   histogram: [{ star, count }] newest-first 5→1, canReview }
 */
export async function appReviewSummary(appId) {
  const data = await relayQuery(
    REVIEWS_SUMMARY_DOC_ID,
    { itemID: String(appId), ratingScores: null, sortOrder: null },
    "App reviews"
  );
  const it = data.item;
  if (!it) throw new Error("the store has no page for this app");
  const histogram = (it.quality_rating_histogram_aggregate_all ?? [])
    .map((h) => ({ star: Number(h?.star_rating), count: Number(h?.count) || 0 }))
    .filter((h) => h.star >= 1 && h.star <= 5)
    .sort((a, b) => b.star - a.star);
  const ratingCount = Number(it.quality_rating_count);
  return {
    score: typeof it.quality_rating_score === "number" ? it.quality_rating_score : null,
    scoreText: it.quality_rating_i18n_score_string ?? null,
    ratingCount: Number.isFinite(ratingCount) ? ratingCount : null,
    ratingCountText: it.quality_rating_i18n_count_string ?? null,
    reviewCount: Number(it.quality_review_count) || 0,
    histogram,
    canReview: Boolean(it.can_viewer_review),
  };
}

/**
 * One page of an app's written reviews.
 * { reviews: [{ id, title, body, score, helpful, date, earlyAccess,
 *               author: { name, alias, image }, devResponse }], cursor }
 * cursor is null on the last page.
 */
export async function appReviews(appId, { count = 15, cursor = null, sort = "top" } = {}) {
  const data = await relayQuery(
    REVIEWS_LIST_DOC_ID,
    { count, cursor, id: String(appId), itemID: String(appId), rating_scores: null, sort_order: sort },
    "App reviews"
  );
  const conn = data.node?.user_reviews2;
  const reviews = (conn?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => {
      const dr = n.developer_response;
      return {
        id: String(n.id),
        title: n.translated_review_title ?? n.review_title ?? null,
        body: n.translated_review_description ?? n.review_description ?? null,
        score: Number(n.score) || null,
        helpful: Number(n.review_helpful_count) || 0,
        /* Seconds since the epoch. */
        date: Number(n.date) || null,
        earlyAccess: Boolean(n.is_early_access_review),
        author: {
          name: n.author?.display_name ?? n.author?.alias ?? "Anonymous",
          alias: n.author?.alias ?? null,
          image: n.author?.profile_photo?.uri ?? null,
        },
        /* Rare, and its body comes back under one of a couple of names. */
        devResponse: dr
          ? n.translated_developer_response_body ?? dr.body ?? dr.review_description ?? null
          : null,
      };
    });
  return {
    reviews,
    cursor: conn?.page_info?.has_next_page ? conn.page_info.end_cursor : null,
  };
}

/* AppReleaseNotesQuery (from the PC client): the per-version changelog text for
   an app — the human "what's new" the mobile store query only ever returned
   null for. By app ID; the notes hang off each supported binary. Returns a map
   of versionCode -> { version, notes } so the Builds tab can caption each build.
   Variable shape (just `id`) read off a real request. */
const RELEASE_NOTES_DOC_ID = "9533163156782107";

/** Map<versionCode(string), { version, notes }> — only versions that have notes. */
export async function releaseNotes(appId) {
  const data = await relayQuery(RELEASE_NOTES_DOC_ID, { id: String(appId) }, "Release notes");
  const edges = data.node?.supportedBinaries?.edges ?? [];
  const map = new Map();
  for (const e of edges) {
    const n = e?.node;
    if (!n?.versionCode) continue;
    const notes = (n.changeLog ?? "").trim() || (n.richChangeLog ?? "").trim();
    if (notes) map.set(String(n.versionCode), { version: n.version ?? null, notes });
  }
  return map;
}

/* RelayLocalUserQuery (from the PC client, no variables): the viewer's own user
   ID — needed to key the per-user achievements query. Fetched once per token:
   saving another account's token or signing out must not reuse the old ID, and
   callers that ask at the same time share one request. */
const VIEWER_DOC_ID = "9593089467434564";
let viewer = { token: null, id: null };
export function viewerId() {
  const { token } = loadSettings();
  if (viewer.token !== token) {
    const entry = { token, id: null };
    entry.id = relayQuery(VIEWER_DOC_ID, {}, "Account").then((data) => {
      const id = data.viewer?.user?.id;
      if (!id) throw new Error("the store would not say who this token belongs to");
      return String(id);
    });
    entry.id.catch(() => {
      if (viewer === entry) viewer = { token: null, id: null };
    });
    viewer = entry;
  }
  return viewer.id;
}

/* ---------- your account ----------
   The headset's own account queries, as its Settings and profile panels ask them
   (client_doc_ids out of the system apps' oculus-schema persist lists). None takes a
   variable. They answer the Meta (FRL) sign-in, so that token is tried first and the
   access token after. Each is read on its own and is non-fatal: a part the store will
   not give is simply null. */
const ACCOUNT_DOC = {
  /* HorizonMyUserProfileQuery: id, email, name, alias, profile photo. */
  profile: "15781071945474818381929742825",
  /* IsSalsaQuery: is_salsa, and the account's age (frlm_age). */
  salsa: "11463303871393809524197000268",
  /* UserAccountQuery: whether the account is a developer account. */
  account: "31772769717381786053600513641",
  /* LivestreamCheckFbAccountLinkedQuery: whether a Facebook account is linked. */
  facebook: "13622734023337182406839690626",
  /* IntegrityProfileCCVEStatusQuery: policy violations on the profile. */
  standing: "113253097215972460514425058861",
  /* PrivateProfile: the account's privacy settings — asked only when the audience
     query below is refused. */
  privacy: "413585144715035790835233513414",
  /* UserStatusQuery: the active-status setting — likewise only a fallback. */
  status: "281760966115686460002451747815",
  /* AudienceAndVisibilityQuery: every audience setting with the choice it is set to,
     in the words the headset's Settings shows. Supersedes privacy + status when it answers. */
  audience: "61321609115891111603464934425",
  /* OCVoiceChannelQuery: who can talk to you by default, and whether a parent set it. */
  voice: "296047381212925687328552986458",
  /* XMFCFetaSupervisionNotificationSettingsQuery: supervision notifications — asked
     only for a supervised (Salsa) account, where it means something. */
  supervision: "8021600106917781191779105",
  /* OCCommunityCreationEligibility: which kinds of community you may create. */
  communities: "39795877206476994265164377408",
  /* HorizonPlusSubscriptionStatusQuery: whether this account has Horizon+ now. */
  horizonPlus: "159912708818125870982669045338",
  /* ProfileBackgroundQuery: the picture behind your profile — only with images on. */
  background: "8892860606036005149334457836",
};

/* The sign-in the account queries last answered, tried first next time, so a refused
   Meta token does not cost a wasted request on every query. */
let accountTokenOk = null;

/** One of the account queries, asked with the Meta token first, then the access token. */
/* `plain`: a React Native (Relay) query, sent by doc_id rather than client_doc_id;
   `endpoint`: another GraphQL host (meta.graph.meta.com for the Gallery). */
async function accountRead(docId, variables = {}, { plain = false, endpoint = ENDPOINT } = {}) {
  const { token, frlToken } = loadSettings();
  const tokens = [...new Set([(frlToken || "").trim(), (token || "").trim()])].filter(
    (t) => t && !t.includes("|")
  );
  if (accountTokenOk && tokens.includes(accountTokenOk)) tokens.sort((a, b) => (b === accountTokenOk) - (a === accountTokenOk));
  let last = "no signed-in token saved";
  for (const t of tokens) {
    try {
      const json = await getJSON(
        `${endpoint}?` +
          new URLSearchParams({ access_token: t, [plain ? "doc_id" : "client_doc_id"]: docId, variables: JSON.stringify(variables) })
      );
      /* Data with only warnings beside it (a field the store could not fill) is an
         answer; errors with nothing in the data are a refusal. */
      const fatal = (json?.errors ?? []).some((e) => e?.severity !== "WARNING");
      if (json?.data && (!fatal || Object.values(json.data).some((v) => v != null))) {
        accountTokenOk = t;
        return json.data;
      }
      last = json?.errors?.[0]?.message ?? json?.error?.message ?? "the store refused";
    } catch (err) {
      last = err.message;
    }
  }
  throw new Error(last);
}

/* ---------- people ----------
   The headset's People tab (SocialPlatform): who you follow and who follows you, each
   with their online status and what they are doing, and the counts above it. Neither
   query takes a variable; both answer the Meta sign-in first, like the account ones. */
const PEOPLE_DOC = {
  /* PeopleFollowCountsQuery: followers, following, follow requests, recently met. */
  counts: "1517111573189500436995675608",
  /* PeopleTabFollowsQuery: followers and following together, with presence. */
  list: "209115519317059146500281110007",
  /* PeopleTabFollowRequestsQuery: who has asked to follow you. */
  requests: "6867526546653215924743625714",
  /* PeopleTabRecentlyMetQuery: people you were in a world or app with, and where. */
  met: "35520022493517897887369417634",
  /* RecentlyMetRosterQuery: the same people, with when you last met them. */
  metRoster: "75720102512560747509655454325",
  /* PeopleTabNearbyQuery: who is in the same lobby as you right now. */
  nearby: "24887553057711262502737685",
  /* PeopleTabGroupsQuery: your chats, with their last message. */
  chats: "51633306317420163998488732751",
  /* PeopleTabPYMKQuery: people you may know. { initial_load, first } */
  suggested: "33314788255216183693165770553",
  /* OculusFollowersQuery / OculusFollowsQuery: every follower and everyone you follow,
     paged — complete where the blended list above stops short, but with no photos.
     { node_id, first, after, profile_picture_size_string } */
  followers: "12787062841172923645609902350",
  follows: "252407844718047616381546991557",
  /* MiniProfileUserQDSQuery: one person, as the headset's mini profile shows them. { user_id } */
  person: "307214475610106213041554219891",
  /* OculusFollowCountsQuery: anyone's follower and following counts, and the
     Instagram accounts they show. { node_id } */
  personCounts: "3653406633392707327058615055",
};

/** One person off any People-tab query, in one shape. */
function personOf(u) {
  return {
    id: String(u.id),
    name: u.profile_name || u.display_name || u.alias || String(u.id),
    alias: u.alias ?? null,
    photo: (u.profile_picture ?? u.profile_photo)?.uri ?? null,
    online: u.presence_status === "ONLINE",
    presence:
      (u.rich_presence ?? []).map((r) => r?.content?.text).filter(Boolean).join(" · ") ||
      (typeof u.presence === "string" && !/^(online|offline)$/i.test(u.presence) ? u.presence : null),
    follow: u.follow_status ?? null,
    canMessage: Boolean(u.can_viewer_message),
    salsa: Boolean(u.is_salsa),
    suspended: Boolean(u.is_social_suspended),
    blocked: Boolean(u.is_blocked_by_viewer),
    /* Why the store shows them ("Followed by …"), when it says. */
    context:
      [u.mutual_context_string, ...(u.profile_contexts ?? []).map((c) => c?.content?.text)].filter(Boolean).join(" · ") || null,
  };
}

/** { followers, following, requests, recentlyMet, contacts } — any the store left out is null. */
export async function peopleCounts() {
  const d = await accountRead(PEOPLE_DOC.counts);
  const u = d.viewer?.user ?? {};
  const n = (c) => (Number.isFinite(Number(c?.count)) ? Number(c.count) : null);
  return {
    followers: n(u.followers),
    following: n(u.follows),
    requests: n(u.follower_requests_received),
    recentlyMet: n(d.viewer?.recently_met),
    contacts: n(u.approved_contacts),
  };
}

/**
 * The people you follow and who follow you, as the headset's People tab lists them:
 * [{ id, name, alias, photo, online, presence, follow, canMessage, salsa, suspended }].
 * `presence` is the store's own line ("Playing Beat Saber", "Last seen 1 day ago");
 * `follow` is FOLLOWS_EACH_OTHER, FOLLOWED_BY_USER (follows you) or FOLLOWING.
 */
export async function peopleList() {
  /* The blended list carries photos and presence but stops short; the two complete
     lists fill in whoever it leaves out. All three at once, each non-fatal. */
  /* Your id, from the profile query alone (not the whole dashboard batch). */
  const me = extraOn("fullFollows")
    ? await accountRead(ACCOUNT_DOC.profile).then((d) => (d.viewer?.user?.id ? String(d.viewer.user.id) : null), () => null)
    : null;
  const [blended, followers, follows] = await Promise.all([
    accountRead(PEOPLE_DOC.list).catch((e) => ({ error: e })),
    me && extraOn("fullFollows") ? everyPage(PEOPLE_DOC.followers, me, "followers").catch(() => null) : null,
    me && extraOn("fullFollows") ? everyPage(PEOPLE_DOC.follows, me, "follows").catch(() => null) : null,
  ]);
  const conn = blended.error ? null : blended.viewer?.user?.blended_followers_and_following;
  if (!conn && !followers && !follows) throw blended.error ?? new Error("the store gave no people");
  const byId = new Map();
  for (const u of (conn?.edges ?? []).map((e) => e?.node)) if (u?.id && !u.is_viewer) byId.set(String(u.id), personOf(u));
  /* Which list each person is on gives the relation when the store leaves it out. */
  const inFollowers = new Set((followers?.nodes ?? []).map((u) => String(u?.id)));
  const inFollows = new Set((follows?.nodes ?? []).map((u) => String(u?.id)));
  for (const u of [...(followers?.nodes ?? []), ...(follows?.nodes ?? [])]) {
    if (!u?.id || u.is_viewer) continue;
    const id = String(u.id);
    const had = byId.get(id);
    const p = personOf(u);
    p.follow ??=
      inFollowers.has(id) && inFollows.has(id)
        ? "FOLLOWS_EACH_OTHER"
        : inFollowers.has(id)
          ? "PROFILE_FOLLOWS_VIEWER"
          : "VIEWER_FOLLOWS_PROFILE";
    byId.set(id, had ? { ...p, ...Object.fromEntries(Object.entries(had).filter(([, v]) => v != null && v !== "")) } : p);
  }
  const people = await fillPhotos([...byId.values()]);
  return {
    people,
    total: people.length,
    more: false,
    followers: followers?.count ?? null,
    following: follows?.count ?? null,
  };
}

/** Every page of a follower/follows list: { count, nodes }. */
async function everyPage(docId, nodeId, key) {
  const nodes = [];
  let after = null;
  let count = null;
  for (let i = 0; i < 20; i++) {
    const d = await accountRead(docId, { node_id: String(nodeId), first: 100, after, profile_picture_size_string: "96" });
    const c = d.node?.[key];
    count ??= Number(c?.count) || null;
    nodes.push(...(c?.edges ?? []).map((e) => e?.node).filter(Boolean));
    if (!c?.page_info?.has_next_page || !c.page_info.end_cursor) break;
    after = c.page_info.end_cursor;
  }
  return { count, nodes };
}

/** People you may know: { people, total, more }. */
export async function peopleSuggested() {
  const d = await accountRead(PEOPLE_DOC.suggested, { initial_load: true, first: 50 });
  const conn = d.viewer?.people_you_may_know;
  const people = (conn?.edges ?? []).map((e) => e?.node).filter((u) => u?.id && !u.is_viewer).map(personOf);
  return { people, total: people.length, more: Boolean(conn?.page_info?.has_next_page) };
}

/**
 * One person's mini profile: { name, alias, bio, photo, privateProfile, facebookName,
 * friends, canCall, unread, presence, follow }.
 */
export async function personDetails(userId) {
  const [d, c] = await Promise.all([
    accountRead(PEOPLE_DOC.person, { user_id: String(userId) }),
    extraOn("personCounts") ? accountRead(PEOPLE_DOC.personCounts, { node_id: String(userId) }).catch(() => null) : null,
  ]);
  const u = d.node;
  const cn = c?.node ?? {};
  const num = (x) => (Number.isFinite(Number(x?.count)) ? Number(x.count) : null);
  if (!u?.id) throw new Error("the store has no profile for this person");
  return {
    name: u.profile_name ?? null,
    alias: u.profile_username ?? null,
    bio: u.biography || null,
    photo: u.profile_picture?.uri ?? null,
    privateProfile: u.profile_status ? u.profile_status === "PRIVATE_PROFILE" : null,
    facebookName: u.facebook_name || null,
    canCall: u.can_viewer_vr_call ?? null,
    unread: typeof u.has_unread_message === "boolean" ? u.has_unread_message : null,
    presence:
      (u.rich_presence ?? []).map((r) => r?.content?.text).filter(Boolean).join(" · ") || u.presence || null,
    follow: u.follow_status ?? null,
    joinable: Boolean(u.is_presence_deeplink_joinable),
    followers: num(cn.followers),
    following: num(cn.follows),
    instagram: (cn.instagram_usernames ?? []).filter((x) => typeof x === "string" && x),
  };
}

/** Who has asked to follow you: { people, total, more }. */
export async function peopleRequests() {
  const d = await accountRead(PEOPLE_DOC.requests);
  const conn = d.me?.follower_requests_received ?? d.viewer?.user?.follower_requests_received;
  const people = (conn?.edges ?? []).map((e) => e?.node).filter((u) => u?.id && !u.is_viewer).map(personOf);
  return { people, total: Number(conn?.count) || people.length, more: Boolean(conn?.page_info?.has_next_page) };
}

/**
 * People you were recently in a world or app with: { people, total, more }, each with
 * `met` (the store's line, "Met in Worlds") and `metAt` (seconds) when the roster
 * query gives it.
 */
export async function peopleRecentlyMet() {
  const [list, roster] = await Promise.all([
    accountRead(PEOPLE_DOC.met),
    extraOn("metTimes") ? accountRead(PEOPLE_DOC.metRoster).catch(() => null) : null,
  ]);
  const when = new Map(
    (roster?.viewer?.recently_met?.edges ?? [])
      .map((e) => e?.node)
      .filter((n) => n?.peer?.id)
      .map((n) => [String(n.peer.id), Number(n.last_encounter_time) || null])
  );
  const conn = list.viewer?.recently_met;
  const people = (conn?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.peer?.id)
    .map((n) => ({ ...personOf(n.peer), met: n.detailed_context_string ?? null, metAt: when.get(String(n.peer.id)) ?? null }));
  return { people, total: Number(conn?.count) || people.length, more: Boolean(conn?.page_info?.has_next_page) };
}

/** Who is in the same lobby as you right now: { people, total, more }. */
export async function peopleNearby() {
  const d = await accountRead(PEOPLE_DOC.nearby);
  const conn = d.viewer?.user?.lobby_roster;
  const people = (conn?.edges ?? [])
    .map((e) => e?.node?.user ?? e?.node?.peer ?? e?.node)
    .filter((u) => u?.id && !u.is_viewer)
    .map(personOf);
  return { people, total: Number(conn?.count) || people.length, more: Boolean(conn?.page_info?.has_next_page) };
}

/**
 * Your chats, as the People tab lists them: [{ id, name, members: [person], snippet,
 * unread, active, oneToOne }]. `name` is the chat's own when it has one, else who is
 * in it besides you. Also { party } — whether you are in a party now.
 */
export async function peopleChats() {
  const d = await accountRead(PEOPLE_DOC.chats);
  const chats = (d.vr_group_list?.vr_group ?? [])
    .filter((c) => c?.id)
    .map((c) => {
      const members = (c.group?.users?.edges ?? [])
        .map((e) => e?.node)
        .filter((u) => u?.id && !u.is_viewer)
        .map(personOf);
      return {
        id: String(c.id),
        name: c.group?.name || members.map((m) => m.name).join(", ") || "Chat",
        members,
        photo: c.group?.group_thread_image?.uri ?? members[0]?.photo ?? null,
        snippet: c.last_message_snippet ?? null,
        unread: Boolean(c.is_unread),
        active: Boolean(c.has_active_member),
        oneToOne: Boolean(c.group?.is_one_to_one),
      };
    });
  return { chats, party: Boolean(d.viewer?.user?.current_party) };
}

/* HzGlobalSearchHorizonEntitiesForSearchQuery: the headset's own search box — apps,
   movies, TV series, sports events, Xbox cloud games, people and events, each up to
   ten. { query, include_movies, include_tvseries, include_sports_events, include_xbox } */
const GLOBAL_SEARCH_DOC_ID = "30670291099668386557224565653";
/* HzGlobalSearchHorizonEntitiesPrefetchQuery: what the search box shows before you
   type — your recent apps (with when), people and websites. No variables. */
const GLOBAL_SUGGEST_DOC_ID = "2985838347370243137379424618";

/**
 * { apps, movies, series, sports, xbox, people, events } — each a list of
 * { id, title, image, … } with the fields its kind carries.
 */
export async function globalSearch(text) {
  /* An empty box asks for the suggestions instead. */
  const d = String(text).trim()
    ? await accountRead(GLOBAL_SEARCH_DOC_ID, {
        query: String(text),
        include_movies: true,
        include_tvseries: true,
        include_sports_events: true,
        include_xbox: true,
      })
    : await accountRead(GLOBAL_SUGGEST_DOC_ID);
  const pe = d.partitioned_entities ?? {};
  const list = (k) => (pe[k]?.edges ?? []).map((e) => e?.node).filter((n) => n?.id);
  const base = (n) => ({ id: String(n.id), title: n.title || n.display_name || String(n.id), image: n.icon?.uri ?? null });
  const people = await fillPhotos(
    list("people").map((n) => ({
      ...base(n),
      alias: n.alias ?? null,
      presence: n.presence_string ?? null,
      follow: n.viewer_follow_status ?? null,
    })),
    "image"
  );
  return {
    apps: list("apps").map((n) => ({
      ...base(n),
      packageName: n.package_name ?? null,
      lastOpened: Number(n.last_considered_time) || null,
    })),
    movies: list("movie").map((n) => ({
      ...base(n),
      year: n.release_year ?? null,
      genre: n.genre ?? null,
      runtime: Number(n.run_time_in_seconds) || null,
    })),
    series: list("series").map((n) => ({ ...base(n), year: n.release_year ?? null, genre: n.genre ?? null, seasons: n.season_count ?? null })),
    sports: list("sports_events").map((n) => ({
      ...base(n),
      start: Number(n.start_time) || null,
      end: Number(n.end_time) || null,
      live: Boolean(n.is_live),
      app: n.app_name ?? null,
    })),
    xbox: list("xbox").map((n) => ({ ...base(n), link: /^https:\/\//.test(n.launch_deeplink ?? "") ? n.launch_deeplink : null })),
    people,
    events: list("events").map((n) => ({ ...base(n), start: Number(n.start_time) || null })),
    websites: list("browser").map((n) => ({
      ...base(n),
      image: n.icon_url ?? n.icon?.uri ?? null,
      link: /^https?:\/\//.test(n.website_url ?? "") ? n.website_url : null,
    })),
  };
}

/* OcExpressoAvatarStickers: the animated stickers made from this account's avatar,
   as the headset's messaging offers them. No variables. */
const AVATAR_STICKERS_DOC_ID = "28923220153412598514073512516";

/** [{ id, url }] */
export async function avatarStickers() {
  const d = await accountRead(AVATAR_STICKERS_DOC_ID);
  return (d.viewer?.user?.avatar_v3?.messaging?.stickers?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.preview_url?.url)
    .map((n) => ({ id: String(n.stable_id ?? n.storage_key), url: n.preview_url.url }));
}

/* ---------- from the headset's React Native apps ----------
   Relay queries read out of the Gallery and Store bundles (Hermes bytecode), sent by
   doc_id. They answer the Meta (FRL) sign-in. */

/* HzOSGalleryMediaQuery (Gallery, on meta.graph.meta.com): the photos and videos this
   account's headsets have uploaded, newest first, paged. */
const GALLERY_MEDIA_DOC_ID = "37605900805721531";

/**
 * One page: { items: [{ id, video, thumb, url, app, world, taken, size, width, height,
 * duration, favorite, stereo }], cursor } — cursor is null on the last page.
 */
export async function headsetPhotos(cursor = null) {
  const d = await accountRead(
    GALLERY_MEDIA_DOC_ID,
    {
      first: 48,
      after: cursor,
      filter_options: null,
      server_updated_after: null,
      mediaHeight: 1080,
      mediaWidth: 1920,
      thumbnailHeight: 320,
      thumbnailWidth: 320,
    },
    { plain: true, endpoint: "https://meta.graph.meta.com/graphql" }
  );
  const conn = d.viewer?.account?.photos_hub?.filtered_media_items;
  const items = (conn?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id && (n.thumbnail_url || n.screen_size_media_url))
    .map((n) => ({
      id: String(n.id),
      video: /video/i.test(`${n.__typename} ${n.oculus_media_type}`) || Number(n.duration_in_ms) > 0,
      thumb: n.thumbnail_url ?? n.screen_size_media_url,
      url: n.screen_size_media_url ?? n.thumbnail_url,
      app: n.oculus_app_display_name || null,
      world: n.horizon_world_name || null,
      taken: Number(n.datetime_taken) || null,
      size: Number(n.server_file_size) || null,
      width: Number(n.width) || null,
      height: Number(n.height) || null,
      duration: Number(n.duration_in_ms) || null,
      favorite: Boolean(n.is_favorited),
      stereo: n.stereoscopic_mode && n.stereoscopic_mode !== "MONO" ? n.stereoscopic_mode : null,
    }));
  return { items, cursor: conn?.page_info?.has_next_page ? conn.page_info.end_cursor : null };
}

/* The headset Store app's account queries: credit balance, store settings, and the
   subscriptions this account pays for. No variables. */
const STORE_DOC = {
  credit: "25329845226649988", // useStoreCreditBalanceQuery
  settings: "27957534520541894", // StoreAccountSettingsContainerQuery
  subscriptions: "27994220820231578", // StoreSubscriptionsMgmtContainerQuery
  creditHistory: "38930029713262720", // StoreWalletCreditHistoryQuery
  related: "28316143671418456", // StoreDiscoPDPRelatedItemsViewQuery { appID, imageScale, isControllerConnected }
  includedIn: "28175204638768052", // StoreDiscoPDPIncludedInViewPaginationQuery { id, count, cursor, … }
  referrals: "28323344543939008", // StoreAppReferralHubContainerQuery
  worldPage: "35508296145483891", // StoreWorldPDPRootQuery { itemID, imageScale }
  similarWorlds: "38384761897836065", // StoreWorldPDPSimilarWorldsViewQuery { worldID: store destination id, … }
  avatars: "25033180872976625", // AvatarEditorMaxSwitcherSideSheetQuery (Avatar Editor bundle)
  users: "24033352489605925", // relayFetchUsersQuery { userIDs } — many people in one request
  media: "28354221460895045", // StoreMiniMediaPDPRootQuery { itemID, enableTVODContent, imageScale }
};

/**
 * A movie or TV series, as the headset Store's media page shows it: { kind, title,
 * description, art, rating, genres, year, runtime, seasons, watch: [{ provider,
 * url, appId }] } — `watch` is where it streams, each with the link that opens it.
 */
export async function mediaDetails(itemId) {
  const d = await accountRead(STORE_DOC.media, { enableTVODContent: true, imageScale: 1, itemID: String(itemId) }, { plain: true });
  const m = d.item;
  if (!m) throw new Error("the store has no page for this title");
  return {
    kind: /Series/.test(m.__typename ?? "") ? "series" : "movie",
    title: m.title ?? null,
    description: m.description ?? null,
    art: m.images?.art?.nodes?.[0]?.uri ?? null,
    rating: m.media_age_rating ?? null,
    genres: Array.isArray(m.media_genres) ? m.media_genres.filter(Boolean) : [],
    year: m.release_year ?? null,
    runtime: Number(m.run_time_in_seconds) || null,
    seasons: Number(m.seasons?.count) || null,
    watch: (m.watch_options?.nodes ?? [])
      .filter((w) => w?.provider_name)
      .map((w) => ({
        provider: w.provider_name,
        url: /^https:\/\//.test(w.deeplink?.data ?? "") ? w.deeplink.data : null,
        appId: w.provider_app?.id ? String(w.provider_app.id) : null,
      })),
  };
}

/** Profile photos for many people at once: Map id → uri (50 to a request). */
async function userPhotos(ids) {
  const out = new Map();
  const list = [...new Set(ids.map(String))];
  for (let i = 0; i < list.length; i += 50) {
    const d = await accountRead(STORE_DOC.users, { userIDs: list.slice(i, i + 50) }, { plain: true }).catch(() => null);
    for (const u of d?.user_or_blocked_users ?? []) {
      const id = String(u?.id ?? u?.possibly_blocked_real_user_id ?? "");
      if (id && u?.profile_photo?.uri) out.set(id, u.profile_photo.uri);
    }
  }
  return out;
}

/** Fill in the photo of every person in `people` that has none (personPhotos extra). */
async function fillPhotos(people, key = "photo") {
  if (!extraOn("personPhotos")) return people;
  const missing = people.filter((p) => !p[key]).map((p) => p.id);
  if (!missing.length) return people;
  const photos = await userPhotos(missing).catch(() => new Map());
  for (const p of people) if (!p[key] && photos.has(p.id)) p[key] = photos.get(p.id);
  return people;
}

/** The bundles an app is sold in: [{ id, name, price }]. */
export async function appBundles(appId) {
  const d = await accountRead(
    STORE_DOC.includedIn,
    { id: String(appId), count: 20, cursor: null, imageScale: 1, isControllerConnected: true },
    { plain: true }
  );
  const n = d.node ?? {};
  return [...(n.premium_bundles ?? []), ...(n.included_bundles_connection?.edges ?? []).map((e) => e?.node)]
    .filter((b) => b?.id)
    .map((b) => ({
      id: String(b.id),
      name: b.display_unit_title || b.display_name || String(b.id),
      price: b.surfaced_price_display?.text ?? null,
    }));
}

/** { accepted, redeemed, earned, limit } — the app-referral program's yearly totals. */
export async function storeReferrals() {
  const d = await accountRead(STORE_DOC.referrals, {}, { plain: true });
  const s = d.viewer?.user?.app_referral_program?.program_stats;
  if (!s) return null;
  return {
    accepted: Number(s.num_sent_app_referrals_accepted) || 0,
    redeemed: Number(s.num_sent_app_referrals_reward_redeemed) || 0,
    earned: s.yearly_credit_earned_formatted ?? null,
    limit: s.yearly_credit_limit_formatted ?? null,
  };
}

/**
 * What the headset Store's world page adds: { genres, rating, visited, creator,
 * population, likes, mixedReality, similar: [{ name, price }] }.
 */
export async function worldStoreExtras(worldId, storeDestinationId) {
  const [page, similar] = await Promise.all([
    accountRead(STORE_DOC.worldPage, { itemID: String(worldId), imageScale: 1 }, { plain: true }).catch(() => null),
    storeDestinationId
      ? accountRead(
          STORE_DOC.similarWorlds,
          { worldID: String(storeDestinationId), imageScale: 1, isControllerConnected: true },
          { plain: true }
        ).catch(() => null)
      : null,
  ]);
  const w = page?.item?.oc_destination?.vr_destination?.app_store_destination?.destination?.horizon_world ?? {};
  return {
    genres: Array.isArray(w.world_genre_names) ? w.world_genre_names.filter(Boolean) : [],
    rating: w.horizon_content_rating?.content_rating_text ?? null,
    visited: typeof w.viewer_has_visited === "boolean" ? w.viewer_has_visited : null,
    creator: w.owner?.owner_name ?? null,
    population: Number.isFinite(Number(w.total_population)) ? Number(w.total_population) : null,
    likes: Number(w.oc_destination?.reactor_count) || null,
    similar: (similar?.node?.related_items_v1 ?? [])
      .map((r) => r?.item)
      .filter((i) => i?.id)
      .map((i) => ({ name: i.display_unit_title || String(i.id), price: i.surfaced_price_display?.text ?? null })),
  };
}

/** Every avatar on the account: [{ id, kind, body, face, profiles: [name] }]. */
export async function accountAvatars() {
  const d = await accountRead(STORE_DOC.avatars, {}, { plain: true });
  return (d.xfb_avatar_max_get_avatars?.all_avatars ?? [])
    .filter((a) => a?.avatar_id || a?.id)
    .map((a) => ({
      id: String(a.avatar_id ?? a.id),
      kind: a.avatar_class ?? null,
      body: a.full_body_preview_uri ?? null,
      face: a.face_tile_preview_uri ?? null,
      profiles: (a.assigned_identities ?? [])
        .map((i) => {
          const where = { FRL: "Meta", FB: "Facebook", FACEBOOK: "Facebook", IG: "Instagram", INSTAGRAM: "Instagram" }[i?.profile_platform] ?? i?.profile_platform;
          return [i?.name, where].filter(Boolean).join(" on ");
        })
        .filter(Boolean),
    }));
}

/**
 * { credit, pinSet, contentFilter, subscriptions: [{ name, app, appId, active, next }] }
 * — each part null when the store would not give it.
 */
export async function storeAccount() {
  const read = (doc) => accountRead(doc, {}, { plain: true }).catch(() => null);
  const [credit, settings, subs] = await Promise.all([read(STORE_DOC.credit), read(STORE_DOC.settings), read(STORE_DOC.subscriptions)]);
  const su = settings?.viewer?.user;
  return {
    credit: credit?.viewer?.user?.payment_account?.credit?.balance?.formatted_amount ?? null,
    pinSet: typeof su?.is_pin_set === "boolean" ? su.is_pin_set : null,
    contentFilter: su?.store_content_filter_preference ?? null,
    subscriptions: subs
      ? (subs.viewer?.user?.digital_subscriptions?.nodes ?? [])
          .filter((n) => n?.item)
          .map((n) => ({
            name: n.item.display_name ?? null,
            app: n.item.parent_application?.display_name ?? null,
            appId: n.item.parent_application?.id ? String(n.item.parent_application.id) : null,
            active: Boolean(n.is_active),
            next: n.term_expiration_details ?? null,
          }))
      : null,
  };
}

/** { balance, entries: [{ type, time, title, amount, icon }], more } */
export async function storeCreditHistory() {
  const d = await accountRead(STORE_DOC.creditHistory, {}, { plain: true });
  const c = d.viewer?.user?.payment_account?.credit;
  return {
    balance: c?.balance?.formatted_amount ?? null,
    entries: (c?.transactions?.edges ?? [])
      .map((e) => e?.node)
      .filter(Boolean)
      .map((n) => ({
        type: n.type ?? null,
        time: Number(n.time) || null,
        title: n.title ?? null,
        detail: n.subtitle ?? null,
        amount: n.value?.formatted_amount ?? null,
        icon: n.icon?.uri ?? null,
      })),
    more: Boolean(c?.transactions?.page_info?.has_next_page),
  };
}

/** The store's "more like this" for an app: [{ id, name, price, image, owned }]. */
export async function relatedApps(appId) {
  const d = await accountRead(STORE_DOC.related, { appID: String(appId), imageScale: 1, isControllerConnected: true }, { plain: true });
  return (d.node?.related_items_with_ranking_trace?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => ({
      id: String(n.id),
      name: n.display_unit_title || String(n.id),
      price: n.surfaced_price_display?.text ?? null,
      image: n.assets?.square_image_180?.uri ?? n.assets?.icon_image_80?.uri ?? null,
      owned: Boolean(n.is_viewer_entitled),
    }));
}

/* AppSubdestinationsQuery: the places inside an app you can launch straight into
   (a mode, a map, a lobby), each with how many can go in one group. { app_id } */
const APP_DESTINATIONS_DOC_ID = "416618167111068373708718042057";

/** [{ id, name, capacity, image }] for one app. */
export async function appDestinations(appId) {
  const d = await accountRead(APP_DESTINATIONS_DOC_ID, { app_id: String(appId) });
  return (d.node?.grouping?.destinations?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => ({
      id: String(n.id),
      name: n.display_name || String(n.id),
      capacity: Number(n.max_group_launch_capacity) || null,
      image: typeof n.image === "string" ? n.image : n.image?.uri ?? null,
    }));
}

/* GetAppTaxonomy: the store's traits for apps — player modes, genres, art style,
   comfort, whether it needs the internet — as the headset's library groups them.
   { appIds } */
const APP_TAXONOMY_DOC_ID = "196995623014805601402940604810";
const taxonomyCache = new Map();

/** [{ key, name }] for one app, cached for the visit. */
export function appTraits(appId) {
  const id = String(appId);
  if (!taxonomyCache.has(id)) {
    const p = accountRead(APP_TAXONOMY_DOC_ID, { appIds: [id] }).then((d) =>
      ((d.multifetch__Application ?? []).find((a) => String(a?.node?.id) === id)?.node?.ordered_dimensions ?? [])
        .filter((x) => x?.dimension_key && x?.untranslated_display_name)
        .map((x) => ({ key: x.dimension_key, name: x.untranslated_display_name }))
    );
    p.catch(() => taxonomyCache.delete(id));
    taxonomyCache.set(id, p);
  }
  return taxonomyCache.get(id);
}

/* Who the saved sign-in belongs to, for the home dashboard:
   { id, name, alias, email, photo, details: { age, salsa, developer, facebookLinked,
   violations, privacy: [{ name, value }] }, detailsError }. Fetched once per sign-in
   pair, shared by callers. */
let profileCache = { token: null, p: null };
export function accountProfile() {
  const { token, frlToken, images, extrasOff } = loadSettings();
  /* Keyed on both sign-ins (saving the Meta token later should ask again), on
     images and on the extras, which decide what else is asked for. */
  const key = `${token}\n${frlToken}\n${images}\n${extrasOff.join(",")}`;
  if (profileCache.token === key && profileCache.p) return profileCache.p;
  const p = (async () => {
    const read = (doc) => accountRead(doc).then((d) => ({ d }), (e) => ({ e: e.message }));
    const none = { d: null };
    /* Asked together: the ones every dashboard shows. The rest only when they add
       something — the older privacy and status queries if the audience one is
       refused, supervision only for a Salsa account, the background only with
       images on. */
    const salsaP = read(ACCOUNT_DOC.salsa);
    const audienceP = read(ACCOUNT_DOC.audience);
    const [profile, salsa, account, facebook, standing, audience, voice, communities, hplus, background, [privacy, status], supervision] =
      await Promise.all([
        read(ACCOUNT_DOC.profile),
        salsaP,
        read(ACCOUNT_DOC.account),
        read(ACCOUNT_DOC.facebook),
        read(ACCOUNT_DOC.standing),
        audienceP,
        extraOn("homeSettings") ? read(ACCOUNT_DOC.voice) : none,
        extraOn("homeSettings") ? read(ACCOUNT_DOC.communities) : none,
        extraOn("homeHplus") ? read(ACCOUNT_DOC.horizonPlus) : none,
        images && extraOn("homeBackground") ? read(ACCOUNT_DOC.background) : none,
        audienceP.then((a) =>
          a.d?.viewer?.user?.privacy_settings_list?.edges?.length
            ? [none, none]
            : Promise.all([read(ACCOUNT_DOC.privacy), read(ACCOUNT_DOC.status)])
        ),
        salsaP.then((r) => (r.d?.viewer?.user?.is_salsa ? read(ACCOUNT_DOC.supervision) : none)),
      ]);
    const u = profile.d?.viewer?.user ?? {};
    const out = {
      id: u.id ? String(u.id) : null,
      name: u.name ?? null,
      alias: u.alias ?? u.profile_name ?? null,
      email: u.email ?? null,
      photo: u.profile_photo?.uri ?? null,
      background: null,
      details: {},
      detailsError: null,
    };

    /* The "who am I" query as a fallback for the header when the profile query is
       refused. */
    if (!out.id) {
      try {
        const v = (await relayQuery(VIEWER_DOC_ID, {}, "Account")).viewer?.user ?? {};
        out.id = v.id ? String(v.id) : null;
        out.name ??= v.display_name ?? v.name ?? null;
        out.alias ??= v.alias ?? null;
        out.photo ??= (v.profile_photo ?? v.profilePhoto)?.uri ?? null;
      } catch {}
    }

    const su = salsa.d?.viewer?.user ?? {};
    const age = Number(su.frlm_age);
    const cc = standing.d?.viewer?.user?.profile_ccve_status;
    const violations = cc
      ? (Array.isArray(cc.violations) ? cc.violations.length : 0) +
        (Array.isArray(cc.active_profile_violations_l7) ? cc.active_profile_violations_l7.length : 0)
      : null;
    /* The audience settings, each with the name of the option it is set to ("Online",
       "Appear offline"); the older two queries only when that one is refused. */
    const audienceList = (audience.d?.viewer?.user?.privacy_settings_list?.edges ?? [])
      .map((e) => e?.node)
      .filter((n) => n?.key || n?.description)
      .map((n) => ({
        key: n.key ?? null,
        name: String(n.description || n.key),
        value: n.selected_value ?? null,
        valueName: (n.options ?? []).find((o) => o?.key === n.selected_value)?.name ?? null,
      }));
    const privacyList = audienceList.length
      ? audienceList
      : (privacy.d?.viewer?.user?.privacy_settings_list?.edges ?? [])
          .map((e) => e?.node)
          .filter((n) => n?.name)
          .map((n) => ({ key: null, name: String(n.name), value: n.selected_value ?? null, valueName: null }));
    const linked = facebook.d?.viewer?.is_fb_linked_with_sso_enabled;

    const active = audienceList.some((a) => a.key === "ACTIVE_STATUS")
      ? null
      : status.d?.viewer?.user?.activeStatus?.edges?.[0]?.node?.selected_value ?? null;
    const vu = voice.d?.viewer?.user?.together_app_user;
    const sup = supervision.d?.xfb_youth_platform?.feta_supervision?.notification_settings;
    const cv = communities.d?.viewer;
    const bg = background.d?.viewer?.user?.profile_background;
    const bool = (v) => (typeof v === "boolean" ? v : null);
    out.background = bg?.uri ? { uri: bg.uri, color: bg.contextual_color ?? null, type: bg.background_type ?? null } : null;
    out.details = {
      voiceChannel: vu?.oc_voice_channel ?? null,
      voiceParental: bool(vu?.oc_parental_controls_enabled_for_voice_channel),
      supervisionNotifications: bool(sup?.is_supervision_notification_enabled),
      communities: cv
        ? { adult: bool(cv.can_create_adult_only_communities), minor: bool(cv.can_create_minor_eligible_communities) }
        : null,
      horizonPlus:
        typeof hplus.d?.viewer?.user?.platform_subscription_details?.item?.is_viewer_entitled === "boolean"
          ? hplus.d.viewer.user.platform_subscription_details.item.is_viewer_entitled
          : null,
      activeStatus: active,
      age: Number.isFinite(age) && age > 0 ? age : null,
      salsa: typeof su.is_salsa === "boolean" ? su.is_salsa : null,
      developer: typeof account.d?.viewer?.user?.is_developer === "boolean" ? account.d.viewer.user.is_developer : null,
      facebookLinked: typeof linked === "boolean" ? linked : null,
      violations,
      privacy: privacyList,
    };
    const anyDetail = Object.values(out.details).some((v) => (Array.isArray(v) ? v.length : v != null));
    if (!anyDetail) out.detailsError = salsa.e ?? profile.e ?? account.e ?? "the store refused";
    /* Nothing at all came back (a network blip, say): ask again next time rather
       than keep the failure for the visit. */
    if (!out.id && !anyDetail && profileCache.p === p) profileCache = { token: null, p: null };
    return out;
  })();
  profileCache = { token: key, p };
  return p;
}

/* Leaderboards, from the PC (Meta Horizon desktop) client like Add-ons and
   Achievements: AppLeaderboardsRouterQuery lists an app's leaderboards (id + title),
   AppLeaderboardsQuery reads one — its entries for a view (GLOBAL, FRIENDS, or SELF:
   the entries around your own), your best entry's rank, and how many friends are on
   it. The reply fields carry the client's own aliases (application, viewerLeaderboards,
   myEntry, friendsWithEntries, profilePhoto); the raw names are read too in case the
   store ever answers without them. Both want a logged-in token. */
const LEADERBOARDS_DOC_ID = "9565763956824872";
const LEADERBOARD_DOC_ID = "9537594396277058";
export const LEADERBOARD_VIEWS = [
  ["GLOBAL", "Everyone"],
  ["FRIENDS", "Friends"],
  ["SELF", "Around you"],
];

/** An app's leaderboards: [{ id, title }]. */
export async function appLeaderboards(appId) {
  const data = await relayQuery(LEADERBOARDS_DOC_ID, { applicationId: String(appId) }, "Leaderboards");
  const app = data.application ?? data.node ?? {};
  const conn = app.platform_services?.viewerLeaderboards ?? app.platform_services?.viewer_leaderboards;
  return (conn?.nodes ?? [])
    .filter((n) => n?.id)
    .map((n) => ({ id: String(n.id), title: n.title || String(n.id) }));
}

/**
 * One leaderboard in one view.
 * { id, title, myRank, friends, entries: [{ rank, score, name, photo }] }
 */
export async function leaderboardEntries(leaderboardId, view = "GLOBAL") {
  const data = await relayQuery(
    LEADERBOARD_DOC_ID,
    { leaderboardId: String(leaderboardId), selectedType: view },
    "Leaderboards"
  );
  const lb = data.leaderboard ?? data.node;
  if (!lb) throw new Error("the store returned no leaderboard");
  const photo = (u) => (u?.profilePhoto ?? u?.profile_photo)?.uri ?? null;
  return {
    id: String(lb.id ?? leaderboardId),
    title: lb.title ?? null,
    myRank: (lb.myEntry ?? lb.my_top_entry)?.rank ?? null,
    friends: (lb.friendsWithEntries ?? lb.friends_with_entries)?.count ?? null,
    entries: (lb.entries ?? []).map((e) => ({
      rank: e?.rank ?? null,
      score: e?.entry?.score ?? null,
      name: e?.entry?.user?.alias ?? null,
      photo: photo(e?.entry?.user),
    })),
  };
}

/* AppDownloadableContentSectionQuery (from the PC client): an app's purchasable
   add-ons / DLC / in-app items — the catalog, with each item's price and whether
   this account already owns it. The connection sits under the app's latest
   binary; it is paged by `first`+`after` (forward), and the total `count` tells
   us when there is no more (the connection has no has_next_page). The variable
   shape (id + first/after + the forward/before/last cursor fields) was read off
   a real request. */
const ADDONS_DOC_ID = "10041200072603920";
const ADDONS_PAGE = 24;

/**
 * One page of an app's add-ons.
 * { items: [{ id, name, description, owned, price, strikethrough, offerType }],
 *   total, cursor }  — cursor is null once everything is loaded.
 */
export async function appAddons(appId, { count = ADDONS_PAGE, cursor = null, loaded = 0 } = {}) {
  const data = await relayQuery(
    ADDONS_DOC_ID,
    { id: String(appId), first: count, forward: true, after: cursor, before: null, last: null },
    "Add-ons"
  );
  const conn = data.node?.latest_supported_binary?.firstIapItems;
  const edges = conn?.edges ?? [];
  const items = edges
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => ({
      id: String(n.id),
      name: n.display_name ?? String(n.id),
      description: n.display_short_description ?? null,
      owned: Boolean(n.is_viewer_entitled),
      price: n.current_offer?.price?.formatted ?? null,
      strikethrough: n.current_offer?.strikethrough_price?.formatted ?? null,
      offerType: n.current_offer?.offer_type ?? null,
    }));
  const total = Number(conn?.count) || 0;
  const nextLoaded = loaded + items.length;
  return {
    items,
    total,
    /* No has_next_page on this connection — more remains while we're short of
       the reported total and the store still handed back a page. */
    cursor: items.length && nextLoaded < total ? conn?.page_info?.end_cursor ?? null : null,
  };
}

/* ProfileAppAchievmentsQuery (from the PC client): an app's achievements and
   THIS account's progress in each. By app ID + the viewer's user ID. Returns
   the definitions with art, the unlock description, whether each is secret, and
   `progress_for_user` (unlocked / count / bitfield). Verified off a real request. */
const ACHIEVEMENTS_DOC_ID = "9661547673890799";

/**
 * An app's achievements with the account's progress.
 * { achievements: [{ id, title, description, unlockedDescription, type, target,
 *     secret, unlocked, countProgress, image }], earned, total, secretRemaining }
 */
export async function appAchievements(appId) {
  const uid = await viewerId();
  const data = await relayQuery(ACHIEVEMENTS_DOC_ID, { appId: String(appId), userId: uid }, "Achievements");
  const ps = data.node?.platform_services;
  if (!ps) throw new Error("the store has no achievements for this app");
  const achievements = (ps.achievement_definitions?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => {
      const unlocked = Boolean(n.progress_for_user?.is_unlocked);
      return {
        id: String(n.id),
        title: n.title ?? null,
        description: (unlocked && n.unlocked_description_override) || n.description || null,
        type: n.achievement_type ?? null,
        target: Number(n.target) || 0,
        secret: Boolean(n.is_secret),
        unlocked,
        countProgress: Number(n.progress_for_user?.count_progress) || 0,
        image: (unlocked ? n.unlocked_image?.uri : n.locked_image?.uri) ?? n.locked_image?.uri ?? null,
      };
    });
  return {
    achievements,
    earned: achievements.filter((a) => a.unlocked).length,
    total: achievements.length,
    secretRemaining: Number(ps.unearned_secret_achievement_count) || 0,
  };
}

/* OCPurchaseHistorySurfaceQuery / OCPurchaseHistoryViewQuery: the account's
   order history — every purchase with what was paid, when, its status, and the
   card or credit it went on. The surface query takes no variables and carries
   the first page off `viewer.user.payment_account.digital_orders`; the view
   query pages it by the payment account's own ID (`encode` is the art format).
   Account-gated, so the user's own token is needed. Shapes read off a real
   request (values never recorded). */
const PURCHASES_DOC_ID = "28070162192637804";
const PURCHASES_PAGE_DOC_ID = "27988212250838578";

/* One connection of digital orders -> a flat list the Purchases screen draws. */
function parsePurchases(conn, accountId) {
  const orders = (conn?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id)
    .map((n) => {
      const a = n.app_store_item ?? {};
      const pm = n.payment_method;
      const payment = pm
        ? `${pm.card_type ?? pm.display_name ?? "Card"}${pm.last4 ? ` ••${pm.last4}` : ""}`
        : n.is_platform_currency
          ? "Meta credit"
          : n.funding_source ?? null;
      return {
        id: String(n.id),
        name: a.display_name ?? a.display_unit_title ?? String(a.id ?? n.id),
        image:
          a.icon_image?.uri ??
          a.cover_square_image?.uri ??
          a.parent_application?.icon_image?.uri ??
          a.parent_application?.cover_square_image?.uri ??
          null,
        amount: n.purchase?.total?.formatted ?? null,
        /* Seconds since the epoch. */
        date: Number(n.purchase?.purchase_time) || Number(n.purchase?.creation_time) || null,
        status: n.order_status ?? null,
        refundStatus: n.refund_status ?? null,
        refundable: Boolean(n.item_entitlement?.is_refundable),
        payment,
        /* Empty for a whole app; set for DLC / in-app purchases. */
        iapType: a.iap_type ?? null,
        /* The app this order is for, so a row can open it. A DLC/IAP order's
           own item ID isn't an app, so prefer the parent application when there
           is one; a whole-app order has no parent and uses its own ID. */
        appId: a.parent_application?.id ? String(a.parent_application.id) : a.id ? String(a.id) : null,
      };
    });
  return {
    accountId: accountId ? String(accountId) : null,
    orders,
    cursor: conn?.page_info?.has_next_page ? conn.page_info.end_cursor : null,
  };
}

/** { accountId, orders: [...], cursor } — the first page of the account's purchases.
    `accountId` is the viewer's user ID: the page query is keyed by it, not by the
    payment account (which does not resolve as a node). */
export async function purchaseHistory() {
  const data = await relayQuery(PURCHASES_DOC_ID, {}, "Purchases");
  const user = data.viewer?.user;
  const acct = user?.payment_account;
  if (!acct) throw new Error("the store returned no purchase history for this account");
  return parsePurchases(acct.digital_orders, user.id);
}

/* How many orders a page of history asks for. A page that comes back short is
   the last one, whatever has_next_page claims. */
export const PURCHASES_PAGE = 20;

/** One more page of purchases, keyed by the viewer's user ID. The page query
    returns the orders nested under the user's payment account. */
export async function morePurchases(accountId, cursor) {
  const data = await relayQuery(
    PURCHASES_PAGE_DOC_ID,
    { count: PURCHASES_PAGE, cursor, encode: "PNG", id: String(accountId) },
    "Purchases"
  );
  return parsePurchases(data.node?.payment_account?.digital_orders, accountId);
}

/* HorizonPlusItemsQuery: the Horizon+ subscription's games — the monthly
   claimable ones, and the rotating catalog. No variables. The apps are plain
   store apps, so they come back in the shape every list renders. */
const HORIZON_PLUS_DOC_ID = "98891515114376018422795109374";

/** [{ …app, plus: "monthly" | "catalog", claimed }] */
export async function horizonPlus() {
  const data = await accountQuery(HORIZON_PLUS_DOC_ID, {}, "Horizon+");
  const item = data.viewer?.user?.platform_subscription_details?.item;
  if (!item) throw new Error("the store returned no Horizon+ catalog for this account");

  const row = (n, plus) => ({
    id: String(n.id),
    name: n.display_name || n.package_name || String(n.id),
    packageName: n.package_name ?? null,
    platform: "ANDROID_6DOF",
    /* Square cover, then the launcher icon, then the VR icon — never blank when
       the store sent any of them. */
    image: n.cover_square_image?.uri ?? n.icon_image?.uri ?? n.vr_icon_image?.uri ?? null,
    media: nodeMedia(n),
    price: null,
    offerId: null,
    free: false,
    channels: [],
    plus,
    /* The account holds an entitlement for it — claimed, or bought outright. */
    claimed: Boolean(n.entitlement),
  });
  const nodes = (conn) => (conn?.edges ?? []).map((e) => e?.node).filter((n) => n?.id);

  const out = new Map();
  for (const n of nodes(item.platform_subscription_items)) out.set(String(n.id), row(n, "monthly"));
  for (const n of nodes(item.platform_subscription_catalog_items)) {
    if (!out.has(String(n.id))) out.set(String(n.id), row(n, "catalog"));
  }
  return [...out.values()];
}

/* ---------- Horizon+ as the headset Store shows it ----------
   The Store app's Horizon+ tab ("Quest+" in the store's own names) is a set of
   sections the server picks — monthly titles, the catalog, the indie catalog, the
   Xbox Game Pass titles — and whatever it adds later (movies, say) arrives the same
   way. StoreHomeRootPageQuery lists the store's tabs with their sections; the
   Horizon+ ones are found by name. HomeDiscoStoreBrowseUnitsViewPaginationQuery
   pages one section. Both answer the Meta sign-in. */
const STORE_HOME_DOC_ID = "28677966775147985";
const STORE_SECTION_UNITS_DOC_ID = "38780697354876824";

/** The Horizon+ sections, in the store's order: [{ id, name }]. */
export async function horizonPlusSections() {
  const d = await accountRead(
    STORE_HOME_DOC_ID,
    {
      count: 50,
      cursor: null,
      hmdType: "EUREKA",
      imageScale: 1,
      isControllerConnected: true,
      isOsDefaultApp: false,
      seedID: null,
      shouldOnlyReturnFirstView: false,
      storeIDOverride: null,
      storeViewFilter: null,
      storeViewTypes: ["STORE_VIEWS_WITH_CATEGORY_CONTEXT"],
      useTestStore: false,
    },
    { plain: true }
  );
  const out = new Map();
  for (const v of d.viewer?.appStore?.store_views ?? []) {
    if (!/^\s*(quest|horizon)\s*\+/i.test(v?.untranslated_display_name ?? "")) continue;
    for (const s of (v.subsections?.edges ?? []).map((e) => e?.node)) {
      if (s?.id && s.section_name && !out.has(String(s.id))) out.set(String(s.id), { id: String(s.id), name: s.section_name });
    }
  }
  return [...out.values()];
}

/**
 * Everything in one Horizon+ section, every page: { apps, others } — `apps` in the
 * shape every list renders; `others` is what is not an app (an Xbox cloud game, a
 * movie, a series): [{ id, title, kind, image, genres, note }].
 */
export async function horizonPlusSection(sectionId) {
  const apps = [];
  const others = [];
  let cursor = null;
  for (let page = 0; page < 20; page++) {
    const d = await accountRead(
      STORE_SECTION_UNITS_DOC_ID,
      {
        id: String(sectionId),
        count: 50,
        cursor,
        imageScale: 1,
        initialCount: 50,
        isControllerConnected: true,
        seedID: null,
        storeViewFilter: null,
        ageRatingAnyFilter: null,
        contentTopics: null,
        interactionMode: null,
        languageAnyFilter: null,
        priceRange: null,
        ratingAbove: null,
        saleTypeAnyFilter: null,
        sortOrder: null,
        supportedControllers: null,
        supportedPlayerModes: null,
        surface: null,
        unifiedTaxonomyDimensionIds: null,
      },
      { plain: true }
    );
    const units = d.node?.units;
    for (const u of (units?.edges ?? []).map((e) => e?.node)) {
      if (!u?.id) continue;
      const a = u.assets ?? {};
      const image = a.square_image_180?.uri ?? a.icon_image_80?.uri ?? a.square_image_360?.uri ?? null;
      const title = u.display_unit_title || u.title || u.display_name || String(u.id);
      if (u.__typename === "Application") {
        apps.push({
          id: String(u.id),
          name: title,
          packageName: null,
          platform: "ANDROID_6DOF",
          image,
          media: [],
          price: null,
          offerId: null,
          free: false,
          channels: [],
          claimed: Boolean(u.is_viewer_entitled),
        });
      } else {
        const t = `${u.__typename} ${u.destination_content_type ?? ""}`;
        others.push({
          id: String(u.id),
          title,
          kind: /XBOX/i.test(t) ? "Xbox cloud game" : /Series/i.test(t) ? "TV series" : /Movie|Media/i.test(t) ? "Movie" : "Other",
          media: /Movie|Series|Media/i.test(t),
          image,
          genres: u.third_party_game?.genre_names_ranked ?? u.media_genres ?? [],
          note: u.surfaced_price_display?.text ?? null,
        });
      }
    }
    cursor = units?.page_info?.has_next_page ? units.page_info.end_cursor : null;
    if (!cursor) break;
  }
  return { apps, others };
}

/* ---------- the store front, from the Horizon phone app ----------
   The phone app's Store tab, read out of its JS bundle. The store page is a
   list of sections the server picks for one headset — each drawn its own way
   (a shelf, a top chart, a spotlight, a sale card), named by its
   `rendering_strategy` — and every section pages through its apps on its own.
   Here each section is offered by name and its apps come back as ordinary rows.

   OCStoreSurfaceQuery: the sections, and the store's other views (Games,
   Apps, …). `storeViewTypes` is what the app sends: the Quest stores ask for
   the views with categories, the PC and Go stores for the 2D one. The four
   `__relay_internal__pv__` flags are the app's own settings for this query. */
const STORE_FRONT_DOC_ID = "27955155650852217";

/* OCStoreSectionViewModernPaginationQuery: one section's apps, a page at a time.
   Every filter is left out, which is the section as the store orders it. */
const STORE_SECTION_DOC_ID = "28264408599874874";

/* XOCStoreSectionRenderingStrategySpotlight -> "Spotlight". */
const LAYOUTS = {
  Default: "Shelf",
  List: "List",
  Spotlight: "Spotlight",
  MerchEditorial: "Editorial",
  MerchLaunch: "New release",
  MerchTimebound: "Limited time",
  CategoryStrip: "Categories",
};
const layoutName = (type) => {
  const key = /RenderingStrategy(\w+)$/.exec(type ?? "")?.[1];
  return key ? LAYOUTS[key] ?? key : null;
};

/**
 * One headset's store front: { views, viewId, sections }. `views` are the
 * store's tabs ({ id, name }); `sections` are the sections of the view asked
 * for (the first one when `viewId` is null), in the store's order, each
 * { id, name, layout, ordered }.
 */
export async function storeFront(hmdType = loadSettings().hmd, viewId = null) {
  const quest = (HMD_PLATFORM[hmdType] ?? "ANDROID_6DOF") === "ANDROID_6DOF";
  const data = await relayQuery(
    STORE_FRONT_DOC_ID,
    {
      appStoreID: null,
      hmdType,
      useTestStore: false,
      storeViewTypes: [quest ? "STORE_VIEWS_WITH_CATEGORY_CONTEXT" : "IN_2D"],
      storeViewID: viewId,
      seedID: null,
      shouldShowBalance: false,
      __relay_internal__pv__storeInitialShelvesCountrelayprovider: 60,
      __relay_internal__pv__topChartsCardrelayprovider: false,
      __relay_internal__pv__horizonPlusBadgerelayprovider: false,
      __relay_internal__pv__hasTWNewMerchUnitsLaunchEnabledrelayprovider: false,
    },
    "The store front"
  );

  const store = data.viewer?.app_store;
  if (!store) throw new Error("the store returned no store front for this headset");
  const view = store.store_views?.[0] ?? null;

  const sections = (view?.streamed_subsections?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.id && n.section_name)
    .map((n) => ({
      id: String(n.id),
      name: n.section_name,
      layout: layoutName(n.rendering_strategy?.__typename),
      ordered: Boolean(n.is_ordered_list),
    }));

  return {
    views: (store.all_store_views ?? [])
      .filter((v) => v?.id)
      .map((v) => ({ id: String(v.id), name: v.translated_display_name || String(v.id) })),
    viewId: view?.id ? String(view.id) : null,
    sections,
  };
}

/**
 * One page of a store section: { apps, cursor } — cursor is null on the last
 * page. Banners, worlds and videos share the shelves with the apps; only the
 * apps are kept, and `rank` is their place in the section.
 */
/* The headset Store search's own "Apps you might like" (SearchNullStateShelvesQuery):
   picked for this account. Shown on Store front as a section of its own. */
export const FOR_YOU_SECTION = { id: "HEADSET_FOR_YOU", name: "Apps you might like (for your account)" };
const STORE_NULL_STATE_DOC_ID = "28810240491893654";

async function headsetForYou(hmdType) {
  const d = await accountRead(
    STORE_NULL_STATE_DOC_ID,
    { imageScale: 1, isControllerConnected: true, shelfCount: 10, shelfCursor: null },
    { plain: true }
  );
  const platform = HMD_PLATFORM[hmdType] ?? "ANDROID_6DOF";
  const apps = [];
  for (const s of (d.viewer?.vr_search?.null_state?.shelves?.edges ?? []).map((e) => e?.node)) {
    for (const u of (s?.rendering_strategy?.section?.units?.edges ?? []).map((e) => e?.node)) {
      if (u?.__typename !== "Application" || !u.id || apps.some((a) => a.id === String(u.id))) continue;
      const a = u.assets ?? {};
      apps.push({
        id: String(u.id),
        name: u.display_unit_title || String(u.id),
        packageName: null,
        platform,
        image: a.square_image_180?.uri ?? a.icon_image_80?.uri ?? a.square_image_360?.uri ?? null,
        media: [],
        price: u.surfaced_price_display?.text ?? null,
        offerId: null,
        free: /^free$/i.test(u.surfaced_price_display?.text ?? ""),
        channels: [],
        rank: apps.length + 1,
      });
    }
  }
  return { apps, cursor: null };
}

export async function storeSection(sectionId, hmdType = loadSettings().hmd, cursor = null, start = 0) {
  if (sectionId === FOR_YOU_SECTION.id) return headsetForYou(hmdType);
  const data = await relayQuery(
    STORE_SECTION_DOC_ID,
    {
      id: String(sectionId),
      count: 50,
      cursor,
      encode: "JPEG",
      __relay_internal__pv__horizonPlusBadgerelayprovider: false,
    },
    "The store section"
  );

  const units = data.node?.units;
  const platform = HMD_PLATFORM[hmdType] ?? "ANDROID_6DOF";
  const apps = [];
  for (const edge of units?.edges ?? []) {
    const n = edge?.node;
    if (n?.__typename !== "Application" || !n.id) continue;
    const offer = n.current_offer;
    const a = n.assets ?? {};
    apps.push({
      id: String(n.id),
      name: n.display_name || n.display_unit_title || String(n.id),
      packageName: n.package_name ?? null,
      platform,
      /* The icon before the landscape: a row shows a small square, and a wide
         banner cropped into it is the wrong picture. */
      image:
        a.cover_square_image?.uri ??
        a.icon_image?.uri ??
        n.cover_square_image?.uri ??
        n.icon_image?.uri ??
        a.vr_icon_image?.uri ??
        n.vr_icon_image?.uri ??
        n.cover_landscape_image?.uri ??
        null,
      media: [...nodeMedia(a), ...nodeMedia(n)],
      /* The store words the price itself ("Free", "$19.99", "Coming soon"),
         so that is shown as it is. */
      price: n.price_or_status_display?.text || offer?.price?.formatted || null,
      offerId: offer?.id ? String(offer.id) : null,
      free: offer?.price?.offset_amount === "0",
      channels: [],
      rank: start + apps.length + 1,
    });
  }

  return {
    apps,
    cursor: units?.page_info?.has_next_page ? units.page_info.end_cursor : null,
  };
}

/* OCStoreTopChartsScreenQuery: the store's top charts. The app opens them from
   one fixed parent section (TOP_CHARTS_PARENT_SECTION_ID in its bundle); its
   units are one banner per chart, each pointing at the section that holds the
   chart's apps, which then pages like any other section. */
const TOP_CHARTS_DOC_ID = "26156053534020750";
const TOP_CHARTS_SECTION_ID = "1359505205516508";

/** One headset's top charts, in the store's order: [{ id, name, layout, ordered }]. */
export async function topCharts(hmdType = loadSettings().hmd) {
  const data = await relayQuery(
    TOP_CHARTS_DOC_ID,
    { hmdType, sectionID: TOP_CHARTS_SECTION_ID },
    "The top charts"
  );
  return (data.section?.units?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.banner_target?.id && n.display_unit_title)
    .map((n) => ({
      id: String(n.banner_target.id),
      name: n.display_unit_title,
      layout: "Top chart",
      ordered: true,
    }));
}

/* The account's wishlist is a store section too: one fixed ID
   (STORE_WISHLIST_SECTION_ID in the app's bundle) that the store answers with
   the asking account's own list. The app's wishlist screen pages it as a
   section, so it is read with storeSection. */
const WISHLIST_SECTION_ID = "1694291617673045";

/** One page of the account's wishlist: { apps, cursor }. */
export function wishlist(hmdType = loadSettings().hmd, cursor = null, start = 0) {
  return storeSection(WISHLIST_SECTION_ID, hmdType, cursor, start);
}

/* OCPDPDiscoDeveloperPostsQueryRendererQuery: the posts on an app's store page
   in the phone app — the developer's news and update notes. They come as story
   collections whose previews each carry a rendering strategy; a developer post
   is XOCTwilightDevPostStoryRenderingStrategy. The variables are what the app's
   product page sends: the headset's store and platform, -1 for the library
   window, and no device serials. The eight `__relay_internal__pv__` flags are
   the app's own, all off. */
const DEV_POSTS_DOC_ID = "28585215657832212";
const DEV_POST_FLAGS = Object.fromEntries(
  [
    "showSocialContextInHzwFeeds", "shouldEnableMetaCredit", "showSocialContextInHzwFeedsThreeTiles",
    "EnableStoryDebugInfo", "IsEnhancedUserTile", "IsCoinflipUserTile", "ArePostLikesEnabled",
    "AreHorizonWorldsPostShown",
  ].map((n) => [`__relay_internal__pv__${n}relayprovider`, false])
);

/**
 * An app's developer posts in the store's order:
 * [{ id, title, body, time, image, author }] — `time` is the store's own words
 * ("2 days ago").
 */
export async function appDevPosts(appId, hmdType = loadSettings().hmd) {
  const data = await relayQuery(
    DEV_POSTS_DOC_ID,
    {
      itemID: String(appId),
      hmdType,
      platform: HMD_PLATFORM[hmdType] ?? "ANDROID_6DOF",
      LIBRARY_INFO_LAST_ACTIVE_WINDOW: -1,
      ...DEV_POST_FLAGS,
    },
    "Developer posts"
  );
  const app = data.app;
  if (!app) throw new Error("the store has no page for this app");

  const seen = new Set();
  const posts = [];
  for (const post of app.posts ?? []) {
    for (const s of post?.target_object?.story_previews ?? []) {
      const r = s?.tw_tile_rendering_strategy;
      if (r?.__typename !== "XOCTwilightDevPostStoryRenderingStrategy" || !r.story) continue;
      const st = r.story;
      const id = String(st.target_object?.id ?? st.id ?? "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      posts.push({
        id,
        title: st.title || null,
        body: st.description_plain_text || null,
        time: st.display_time || null,
        image: st.largeImageForSingleStoryTile?.uri ?? st.image?.uri ?? null,
        author: st.source?.name ?? null,
      });
    }
  }
  return posts;
}

/* MostRecentPresenceQuery: when the account was last active in VR, and where.
   No variables. */
const PRESENCE_DOC_ID = "30449252678782676021745973837";

/* ViewerRosterFollowStatusQuery, from the Horizon Worlds desktop editor's C#
   client: the same presence, plus whether it is in a lobby or a match and how
   many are in the lobby with it. No variables. */
const ROSTER_DOC_ID = "9609976019080474";

/** { lastActive, current, app, destination, lobby, match, party } or null when there is none. */
export async function recentPresence() {
  const [data, roster] = await Promise.all([
    accountQuery(PRESENCE_DOC_ID, {}, "Last active"),
    relayQuery(ROSTER_DOC_ID, {}, "Last active").catch(() => null),
  ]);
  const p = data.viewer?.user?.most_recent_presence;
  if (!p) return null;
  const r = roster?.viewer?.user;
  const party = Number(r?.lobby_roster?.count);
  /* Every other plain fact the presence carries — status text, platform, how it
     shows to others… — read off both replies, so nothing the store says about where
     you are is dropped. Ids, links and the fields read above are left out. */
  const rp = r?.most_recent_presence ?? {};
  const facts = {};
  /* Read above already — not repeated as facts. */
  const READ = new Set([
    "vr_last_active_time", "is_current", "destination_api_name", "lobby_session_id", "match_session_id",
    "application_display_name", "application_name", "destination_display_name", "destination_name",
    "lobby_roster_count",
  ]);
  /* Plain values, and those inside small objects too (two levels down: a destination,
     an application, a status), named by their path — "destination_display_name". */
  const collect = (o, prefix, depth) => {
    for (const [k, v] of Object.entries(o || {})) {
      if (k.startsWith("__") || k === "most_recent_presence") continue;
      /* Who you are is the account header's, not presence's — not repeated here. */
      if (/^(alias|name|display_name|profile_name|unique_name|email)$/.test(k)) continue;
      if (/(^|_)id$|Id$|ur[il]$|image|photo|token|session|cursor|hash/i.test(k)) continue;
      const key = prefix ? `${prefix}_${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        if (depth < 2) collect(v, key, depth + 1);
        continue;
      }
      if (v == null || Array.isArray(v) || READ.has(key) || key in facts) continue;
      if (typeof v === "string" && (/^https?:/i.test(v) || v.length > 80 || !v.trim())) continue;
      facts[key] = v;
    }
  };
  collect(p, "", 0);
  collect(rp, "", 0);
  if (r) collect(r, "", 0);
  return {
    lobby: r ? Boolean(rp.lobby_session_id) : null,
    match: r ? Boolean(rp.match_session_id) : null,
    party: Number.isFinite(party) && party > 0 ? party : null,
    /* Seconds since the epoch. */
    lastActive: Number(p.vr_last_active_time) || null,
    current: Boolean(p.is_current),
    app: p.application?.display_name ?? p.application?.name ?? rp.application?.display_name ?? null,
    destination: p.destination_api_name ?? rp.destination_api_name ?? null,
    destinationName:
      p.destination?.display_name ?? p.destination?.name ?? rp.destination?.display_name ?? null,
    facts,
  };
}

/* ---------- avatar, from the Horizon Worlds desktop editor ----------
   Three account-only queries the editor runs before it opens the avatar editor
   (doc_ids out of its C# client and ReactVR bundle; none takes a real variable):
   AvatarStyle2Query — the style this account's avatar is on and whether it has
   to move; AvatarHorizonGatingHookQuery — the one avatar gate the editor checks;
   AvatarDynamicInitialInfoPanelQuery — every saved setting of the avatar: the
   chosen item for each part, and each slider's value. */
const AVATAR_STYLE_DOC_ID = "8293863540666138";
const AVATAR_GATING_DOC_ID = "28812331135048217";
const AVATAR_CONFIG_DOC_ID = "23879280514998626";

/** "FLOAT_RANGE:float:0.5" / "BOOL:bool:true" / "<asset>:id:<item>" as { kind, value, asset }. */
function avatarValue(raw) {
  const [head, kind, ...rest] = String(raw ?? "").split(":");
  const value = rest.join(":");
  if (kind === "float") return { kind: "slider", value: Number(value) };
  if (kind === "bool") return { kind: "switch", value: value === "true" };
  if (kind === "id") return { kind: "item", value, asset: head };
  return { kind: "other", value: String(raw ?? "") };
}

/**
 * { style, hasAvatar, eligible, migrate, blockedForOs, gates: [[name, on]],
 *   settings: [{ key, kind, value, asset }] } — parts the store would not say are null.
 */
export async function avatarInfo() {
  const [style, gating, config] = await Promise.allSettled([
    relayQuery(AVATAR_STYLE_DOC_ID, {}, "Avatar"),
    relayQuery(AVATAR_GATING_DOC_ID, { data: {} }, "Avatar"),
    relayQuery(AVATAR_CONFIG_DOC_ID, { data: {} }, "Avatar"),
  ]);
  if (style.status === "rejected" && gating.status === "rejected" && config.status === "rejected") {
    throw style.reason;
  }
  const s = style.value?.avatar_vr_convergence_2;
  const gates = Object.entries(gating.value?.avatar_horizon_gating_values ?? {}).filter(
    ([, v]) => typeof v === "boolean"
  );
  const entries = config.value?.dyn_editor_info?.config_entries ?? [];
  return {
    style: s?.avatar_style_id ?? null,
    hasAvatar: bool(s?.has_existing_avatar),
    eligible: bool(s?.is_style_2_eligible),
    migrate: bool(s?.should_user_migrate),
    blockedForOs: bool(s?.should_block_user_for_os_update),
    gates,
    settings: entries
      .filter((e) => e?.entry_key)
      .map((e) => ({ key: String(e.entry_key), ...avatarValue(e.serialized_entry_value) })),
  };
}

/* DurableIapEntitlement: the Quest library again, but carrying the in-app
   purchases the account owns inside each app — DLC, unlocks, subscriptions.
   Same variables and paging as the library query itself; the apps come back
   with only their ID, so names and art still come from ActiveEntitlements. */
const OWNED_IAPS_DOC_ID = "28180342483188919025162781957";

/** A connection that may arrive as a plain list, as nodes, or as edges. */
function listOf(v) {
  if (Array.isArray(v)) return v;
  if (Array.isArray(v?.nodes)) return v.nodes;
  if (Array.isArray(v?.edges)) return v.edges.map((e) => e?.node);
  return [];
}

/**
 * Every in-app purchase the account owns, by app.
 * Resolves to a Map of app ID -> [{ id, name, sku, type, grantedAt, expiresAt, state }].
 */
export async function ownedIaps() {
  const out = new Map();
  let cursor = null;

  for (let page = 0; page < ENTITLEMENT_PAGES; page++) {
    const json = await storeQuery(OWNED_IAPS_DOC_ID, { ...ENTITLEMENTS_VARIABLES, cursorID: cursor }, { client: true });
    refuse(json, "DLC you own");

    const list = entitlementConnection(json);
    if (!list) throw new Error("the store returned no library to read DLC from");

    for (const edge of list.edges ?? []) {
      const app = edge?.node?.item;
      if (!app?.id) continue;
      const iaps = listOf(app.iap_entitlements)
        .filter((e) => e?.item)
        .map((e) => ({
          id: String(e.id ?? e.item.id),
          name: e.item.display_name || e.item.sku || String(e.item.id),
          sku: e.item.sku ?? null,
          /* DURABLE, CONSUMABLE, SUBSCRIPTION … */
          type: e.item.iap_type ?? null,
          /* Seconds since the epoch; an expiry of 0 means it never lapses. */
          grantedAt: Number(e.grant_time) || null,
          expiresAt: Number(e.expiration_time) || null,
          state: e.active_state ?? null,
        }));
      if (iaps.length) out.set(String(app.id), iaps);
    }

    if (!list.page_info?.has_next_page) break;
    cursor = list.page_info.end_cursor ?? null;
    if (!cursor) break;
  }

  return out;
}

/* Claiming a free app — the mutation behind the store's own Get button. It is
   an offer that is claimed, not an app, and only one with nothing to pay: the
   store refuses anything priced, which is why the button is only offered where
   the price is zero. Like a download it acts as you, but on the access token
   (`oc_www_at`) rather than the account one. */
const CLAIM_DOC_ID = "24220194524234992";

/**
 * Add a free app to the signed-in account.
 *
 * Resolves when the store accepts it; throws with the store's own words when
 * it does not — already owned, priced, or a token with no account behind it.
 */
export async function claimOffer(offerId, hmdType = loadSettings().hmd) {
  const json = await storeQuery(CLAIM_DOC_ID, {
    input: {
      offer_id: String(offerId),
      hmd_type: hmdType,
      include_entitlement: true,
      client_mutation_id: "1",
    },
  });
  refuse(json, "Claiming");

  /* The reply nests the result under the mutation's own name. Rather than
     hard-code that, take the first object under `data` and let the caller
     treat anything at all as acceptance — the errors above are the failures. */
  return Object.values(json.data ?? {})[0] ?? {};
}

/* The headset test-channel switch — the per-device opt-in, not a per-app one.
   It is keyed by device serial: a headset is on the test channel or it is not,
   and every app it runs follows from that. One mutation does both directions,
   `is_enabled` picking which.

   doc_id and variable shape were read off a real request. `actor_id` came from
   that capture too; it names the account doing the acting, so if the store
   refuses with something about the actor, this is the value to check first.
   `client_mutation_id` is only a tag the caller chooses, and nothing reads it
   back. No serial is stored here — each one comes from the device row it was
   pressed on. */
const DEVICE_PTC_DOC_ID = "4595761627188741";
const PTC_ACTOR_ID = 49;

/**
 * Turn a headset's test channel on or off.
 *
 * `serial` is the device serial as Your Devices lists it; `enabled` true opts
 * the headset in, false takes it back out. Resolves when the store accepts it,
 * throws with the store's own words when it does not.
 */
export async function setDevicePTC(serial, enabled) {
  const json = await storeQuery(DEVICE_PTC_DOC_ID, {
    setStatusData: {
      device_serial: String(serial),
      is_enabled: Boolean(enabled),
      actor_id: PTC_ACTOR_ID,
      client_mutation_id: PTC_ACTOR_ID,
    },
  });
  refuse(json, "Changing a headset's test channel");

  return Object.values(json.data ?? {})[0] ?? {};
}

/* The read beside that switch: whether a headset may join the test channel,
   and whether it is on it. */
const DEVICE_PTC_STATUS_DOC_ID = "7735473863144745";

/** { allowed, enabled } for one headset serial. */
export async function devicePTCStatus(serial) {
  const json = await storeQuery(DEVICE_PTC_STATUS_DOC_ID, { device_serial: String(serial) });
  refuse(json, "Test channel status");
  const s = json.data?.public_test_channel_status;
  if (!s) throw new Error("the store gave no test channel status");
  return { allowed: Boolean(s.is_allowed), enabled: Boolean(s.is_enabled) };
}

/* One release channel: the binaries on it and the app's recent uploads, each
   with the ID of its OBB expansion file where there is one. Nothing else here
   reports OBBs — not the build history, not the manifest — and it costs a
   request per channel, which is why it sits behind a setting. */
const CHANNEL_DOC_ID = "3973666182694273";

/**
 * Binary ID -> OBB binary ID, for one release channel.
 *
 * Both halves of the reply carry the pairing: `binaries` is what is on the
 * channel, `application.primary_binaries` the app's latest uploads whatever
 * channel they are on. Both are read, and both are one page — this query takes
 * a channel and nothing else, so there is no cursor to follow.
 */
export async function channelObbs(releaseChannelID) {
  const json = await storeQuery(CHANNEL_DOC_ID, { releaseChannelID: String(releaseChannelID) });
  refuse(json, "The OBB lookup");

  const node = json.data?.node;
  if (!node) throw new Error("the store returned no such release channel");

  const pairs = new Map();

  const take = (binary) => {
    if (binary?.id && binary.obb_binary?.id) {
      pairs.set(String(binary.id), String(binary.obb_binary.id));
    }
  };

  for (const edge of node.application?.primary_binaries?.edges ?? []) take(edge?.node);
  for (const edge of node.binaries?.edges ?? []) take(edge?.node);
  take(node.latest_supported_binary);

  return pairs;
}

/* ---------- an organization's apps ---------- */

/* The dashboard's grid pagination query. Unlike the initial loader (which is
   pinned to the first 20 and ignores every cursor argument), this one honours
   `after`, so walking it end to end returns the whole list. Twenty per page is
   the server's fixed size; `platform` filters to nothing here, so it is left
   null and the platform filtering is done on what comes back. */
const ORG_APPS_DOC_ID = "27915674441422265";

/**
 * Every app an organization has published, walked page by page so nothing is
 * cut off at 20. Each app carries its own `platform`, so the caller can filter.
 *
 * The org id is the numeric one in a dashboard URL. This needs a signed-in
 * `oc_www_at` — the built-in public token sees nothing here — so an empty result
 * on a real org usually means the token is missing.
 */
const ORG_PAGE_KEY = "metadb.orgPageSize";

export async function orgApps(orgID, { onPage = null } = {}) {
  const out = new Map();
  let after = null;
  /* Pages are cursor-chained, so they cannot be asked in parallel — the speed comes
     from asking for as much per page as the store allows (fewest round trips) and
     from handing each page to the screen as it lands (onPage). A store that quietly
     caps the page is fine: the cursor carries on from wherever it stopped. */
  /* As many a page as the store will take: 500, else 100, else the phone app's 20.
     The size that worked is remembered, so later lookups start there instead of
     spending a refused request finding it again. */
  const SIZES = [500, 100, 20];
  let si = Math.max(0, SIZES.indexOf(Number(localStorage.getItem(ORG_PAGE_KEY))));
  let size = SIZES[si];

  /* Safety cap: 200 pages is far past any real organization at any size. */
  for (let page = 0; page < 200; page += 1) {
    const ask = () =>
      storeQuery(ORG_APPS_DOC_ID, {
        after,
        display_name: null,
        exclude_hyperscapes: true,
        exclude_platforms: ["HORIZON_WORLD", "HORIZON_UNITY_WORLD"],
        first: size,
        orderby: "DISPLAY_NAME",
        platform: null,
        id: String(orgID),
      });
    let json = await ask();
    /* A refused first page is asked again one size smaller, down to 20. */
    for (;;) {
      try {
        refuse(json, "An organization's apps");
        break;
      } catch (err) {
        if (page !== 0 || si >= SIZES.length - 1) throw err;
        size = SIZES[++si];
        json = await ask();
      }
    }
    if (page === 0) {
      try {
        localStorage.setItem(ORG_PAGE_KEY, String(size));
      } catch {}
    }

    const conn =
      json.data?.node?.applications ?? json.data?.organization?.applications ?? {};

    /* Same app shape the store search returns, so an org's apps render and
       expand through exactly the same list code as every other tab. */
    for (const edge of conn.edges ?? []) {
      const n = edge?.node;
      if (!n?.id || out.has(String(n.id))) continue;
      out.set(String(n.id), {
        id: String(n.id),
        name: n.display_name || String(n.id),
        slug: null,
        category: null,
        platform: n.platform ?? null,
        price: null,
        offerId: null,
        free: false,
        releasedAt: null,
        /* Square cover or icon first; the landscape only when it is all there is. */
        image:
          n.cover_square_image?.uri ??
          n.icon_image?.uri ??
          n.vr_icon_image?.uri ??
          n.cover_landscape_image?.uri ??
          null,
        media: nodeMedia(n),
      });
    }

    const pi = conn.page_info ?? {};
    const more = Boolean(pi.has_next_page && pi.end_cursor);
    if (onPage) onPage([...out.values()], more);
    if (!more) break;
    after = pi.end_cursor;
  }

  return [...out.values()];
}

/* ---------- the account's devices ---------- */

const DEVICES_DOC_ID = "26205914622391442";

/**
 * The headsets on the signed-in account, with their model. Needs the account's
 * own `oc_www_at`; the built-in public token returns nothing here.
 *
 * Returns both the account's **owned** headsets (`owned_devices.nodes`) and the
 * **shared** ones it can use (`all_usable_devices`), each tagged with
 * `ownership`. Deduped by serial, with owned winning if a device is in both.
 * (`all_device_manifests` is a separate thing and deliberately ignored.)
 */
export async function accountDevices() {
  const json = await storeQuery(DEVICES_DOC_ID, {});
  refuse(json, "Headsets");

  const root = json.data?.xoc_oc_user_from_frl ?? {};
  const owned = root.owned_devices?.nodes ?? [];
  const shared = root.all_usable_devices ?? [];

  const out = new Map();
  const add = (n, ownership) => {
    if (!n?.serial || out.has(n.serial)) return;
    out.set(n.serial, {
      id: n.id ?? null,
      serial: n.serial,
      model: n.hwm_mapped_device_type ?? null, // e.g. "Meta Quest 3"
      deviceType: n.hwm_device_type ?? null, // e.g. "OCULUS_EUREKA"
      wipeStatus: n.hwm_ent_persisted_config?.remote_wipe_status ?? null,
      ownership, // "owned" | "shared"
    });
  };
  owned.forEach((n) => add(n, "owned"));
  shared.forEach((n) => add(n, "shared"));
  return [...out.values()];
}

/**
 * The store's own download endpoint for one binary, put through the relay.
 *
 * Downloads authenticate with the account token (`oc_ac_at`), not the one every
 * other request here uses. Meta decides whether to serve it: the account has to
 * be entitled to the app, so this is not a way around ownership.
 *
 * It goes through the relay rather than straight to the CDN so the request can
 * carry the companion app's `User-Agent`. That is a forbidden header name in a
 * browser — a page cannot set it on a link or a fetch — so the relay attaches it
 * on the way past. Everything here already needs a relay to work at all, so
 * this costs nothing that was not being paid.
 */
export function downloadURL(binaryId) {
  const { acToken } = loadSettings();
  return route(
    `https://securecdn.oculus.com/binaries/download/?${new URLSearchParams({
      id: String(binaryId),
      access_token: acToken,
    })}`
  );
}

/** Whether a download can be attempted at all. */
/* Rift (PC) builds do not download as one file the way a Quest APK does. The
   store hands back a manifest and a segment base; the build is hundreds of
   content-addressed, zlib-compressed segments that get inflated and stitched
   into a tree of files. These three functions are the network half of that —
   the metadata lookup, the manifest fetch and one segment fetch — and app.js
   does the reassembly. Read out of ovr-platform-util's DownloadRiftBuild path.

   The metadata query is signed with the www token like every other query; the
   two CDN fetches are signed with the account token, the same one downloadURL
   uses, because the store still checks entitlement on the bytes. */

/** Resolve a binary id to its PC manifest: where the manifest and segments live. */
export async function riftMetadata(binaryId) {
  const json = await storeQuery(RIFT_META_DOC_ID, { binary_id: String(binaryId) });
  refuse(json, "A Rift download");

  /* The query aliases the node as `metadata`, but the reply shape has shifted
     before; pull the three fields out wherever they sit rather than trusting a
     fixed path. */
  let manifest_uri, segments_base_uri, platform;
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    if (n.manifest_uri) manifest_uri = n.manifest_uri;
    if (n.segments_base_uri) segments_base_uri = n.segments_base_uri;
    if (n.platform && platform == null) platform = n.platform;
    for (const k in n) walk(n[k]);
  })(json);

  return { manifestUri: manifest_uri, segmentsBaseUri: segments_base_uri, platform };
}

/* A Rift (PC) build fetch, marked for the relay with pc=1: the relay then adds no
   headers of its own — no Quest User-Agent, no OCMS headers, not even Accept — and does
   not ask again as other headsets. Without the mark it goes out as every other download. */
function routePc(url) {
  const r = route(url);
  return `${r}${r.includes("?") ? "&" : "?"}pc=1`;
}

/* Why a CDN fetch was refused, in the words that came back: the status, which host,
   and the start of the reply (Meta's JSON error, or the relay's own "host not
   allowed"). A 4xx is not always entitlement — an expired account token, a host the
   relay will not forward and a bad signature all answer 4xx too — so it is not
   guessed at. The URL is left out: it carries the account token. */
async function cdnRefusal(what, url, res) {
  const text = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim();
  const msg = text.match(/"message"\s*:\s*"([^"]+)"/)?.[1] || text.slice(0, 160);
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {}
  return new Error(`${what} was refused (HTTP ${res.status}${host ? ` from ${host}` : ""})${msg ? `: ${msg}` : ""}`);
}

/** An address's shape for an error: host, path and the names of its parameters —
    never their values, which hold the account token and the signature. */
function urlShape(url) {
  try {
    const u = new URL(url);
    const names = [...new Set([...u.searchParams.keys()])];
    return `${u.hostname}${u.pathname}${names.length ? `?${names.join("&")}` : ""}`;
  } catch {
    return "";
  }
}

/* The credentials a Rift manifest is asked for with, in order, all with no headers
   added (pc). The manifest address is the same binaries/download endpoint a Quest APK
   comes from (…?id=…&get_manifest=…). The oc tokens go first — the account token
   (oc_ac_at, what Rift downloads have always signed with), then the access token
   (oc_www_at). The Meta account (FRL) token that Sign in with Meta saves is the
   fallback: when the oc tokens have got a 404 (signed in, but no build), it has been
   served. The first that answers is kept for the build's segments. */
const RIFT_WAYS = [
  { token: "acToken", pc: true, label: "account token" },
  { token: "token", pc: true, label: "access token" },
  { token: "frlToken", pc: true, label: "FRL token" },
  { token: null, pc: true, label: "no token" },
];
let riftWay = RIFT_WAYS[0];

function riftFetchUrl(url, way) {
  const value = way.token ? (loadSettings()[way.token] || "").trim() : "";
  const u = value ? `${url}${url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(value)}` : url;
  return way.pc ? routePc(u) : route(u);
}

/** The manifest address the way community Rift downloaders build it — the build id
    and get_manifest=1 and nothing else — for when the one the store gives (lately with
    extra parameters such as fcl) answers a signed-in request with 404. */
function riftPlainManifestUrl(manifestUri) {
  try {
    const u = new URL(manifestUri);
    const id = u.searchParams.get("id");
    if (!id) return null;
    const plain = `https://${u.hostname}/binaries/download/?id=${encodeURIComponent(id)}&get_manifest=1`;
    return plain === manifestUri ? null : plain;
  } catch {
    return null;
  }
}

/** The manifest for a Rift build — a zip whose one entry is manifest.json. Every way
    is tried on the address the store gave, then on the plain one. */
export async function riftManifestBytes(manifestUri) {
  const addresses = [["as given", manifestUri]];
  const plain = riftPlainManifestUrl(manifestUri);
  if (plain) addresses.push(["plain", plain]);
  const tried = [];
  let last = null;
  for (const [name, address] of addresses) {
    const results = [];
    for (const way of RIFT_WAYS) {
      if (way.token && !(loadSettings()[way.token] || "").trim()) continue;
      const res = await fetch(riftFetchUrl(address, way)).catch(() => null);
      if (res?.ok) {
        riftWay = way;
        return new Uint8Array(await res.arrayBuffer());
      }
      results.push(`${way.label} ${res ? res.status : "unreachable"}`);
      if (res) last = res;
    }
    tried.push(`${name} (${urlShape(address)}): ${results.join(", ")}`);
  }
  if (!last) throw new Error("could not reach the manifest through the relay");
  const err = await cdnRefusal("the build's manifest", manifestUri, last);
  err.message += ` — tried ${tried.join("; ")}`;
  throw err;
}

/** The same segment straight from Meta's CDN — signed, not routed — which the worker
    tries first: when the CDN lets the page read it, it costs the relay nothing. */
export function riftSegmentDirectUrl(segmentsBaseUri, sha256) {
  const sep = segmentsBaseUri.includes("?") ? "&" : "?";
  const url = `${segmentsBaseUri}${sep}segment_sha256=${encodeURIComponent(sha256)}`;
  const value = riftWay.token ? (loadSettings()[riftWay.token] || "").trim() : "";
  return value ? `${url}&access_token=${encodeURIComponent(value)}` : url;
}

/** A build segment's URL — routed through the relay and signed the way the manifest
    last answered — for js/rift-worker.js, which fetches and inflates it off the page. */
export function riftSegmentUrl(segmentsBaseUri, sha256) {
  const sep = segmentsBaseUri.includes("?") ? "&" : "?";
  return new URL(riftFetchUrl(`${segmentsBaseUri}${sep}segment_sha256=${encodeURIComponent(sha256)}`, riftWay), document.baseURI).href;
}

export const canDownload = () => Boolean(loadSettings().acToken);

/* ---------- CompanionServer device secret ----------
   The account holds a per-headset "device secret" — the 32-byte key the
   on-device CompanionServer authenticates a pairing against. This persisted
   query returns the viewer's headsets with their secrets, so the CompanionServer
   tab can fill the secret field rather than making the reader dig it out. Needs
   the account's own oc_www_at; the built-in public token owns no devices. */
const DEVICE_SECRET_DOC_ID = "7400628006644133";

export async function deviceSecrets() {
  const { token } = loadSettings();
  const json = await getJSON(
    `${ENDPOINT}?` +
      new URLSearchParams({ access_token: token, doc_id: DEVICE_SECRET_DOC_ID })
  );
  if (json.errors?.length) throw new Error(json.errors[0].message ?? "query refused");
  if (json.error) throw new Error(json.error.message ?? "request rejected");
  return json.data ?? {};
}

/* ---------- headset account sign-in: minting the app-scoped token ----------
   The headset's auth service will not accept a plain web access token (oc_www_at).
   During setup the Meta app first MINTS a short-lived, app-scoped ("second-party")
   token from the account and sends THAT. This reproduces that mint with the signed-in
   token as the bearer — the same GraphQL backend MetaDB already uses. The mint is
   account-scoped (no device binding), so a web client can do it with just the token.

   The persisted-query doc_id and the input shape were recovered by reverse-engineering
   the app and are NOT independently verified; Meta keeps the input schema server-side,
   so if the request shape is off, Meta's own error is surfaced verbatim to correct the
   exact field name / app id. A wrong doc_id simply fails the request — it cannot do
   anything else. Used only for signing a reader's OWN headset into their OWN account. */
const HEADSET_LOGIN_APP_ID = "625733718350566"; // the companion app id the BLE HELLO reports
const MINT_TOKEN_DOC_ID = "9736340426408688"; // OCAuthAuthenticateApplicationMutation (unverified)

/** Mint the app-scoped login token the CompanionServer auth service accepts.
 *  Resolves to the token string, or throws with Meta's error so the shape can be fixed. */
export async function mintHeadsetToken(appId = HEADSET_LOGIN_APP_ID) {
  const { token } = loadSettings();
  if (!token) throw new Error("no signed-in token — set yours in Settings first");
  const variables = { input: { application_id: appId } };
  const json = await getJSON(
    `${ENDPOINT}?` +
      new URLSearchParams({ access_token: token, doc_id: MINT_TOKEN_DOC_ID, variables: JSON.stringify(variables) })
  );
  if (json.errors?.length) throw new Error("Meta refused the token mint: " + json.errors.map((e) => e.message).join("; "));
  if (json.error) throw new Error("token mint rejected: " + (json.error.message ?? "unknown"));
  const minted =
    json.data?.application_generate_user_token?.user_token ||
    json.data?.xfr_accounts_get_session_for_app?.access_token;
  if (!minted) {
    throw new Error(
      "The token mint returned no token — the request shape is probably wrong. Meta replied: " +
        JSON.stringify(json.data ?? json).slice(0, 400)
    );
  }
  return minted;
}

/* ---------- combined headset sign-in tokens ----------
   The headset's combined sign-in (META_SET_ACCESS_TOKEN_COMBINED, 2302) wants a Meta
   (com.meta) token and a Horizon (com.oculus) profile token, both minted from an FRLA
   token the way the Meta app does at the end of setup, plus the account id. The FRLA
   token is the one the MetaDB Sign-in extension fills into Settings on Sign in with Meta.
   Both mutations POST to meta.graph.meta.com/graphql with the FRLA token as the bearer
   (no cookies, so the relay can carry them — unlike the native-SSO mint); their doc_ids,
   app ids and variable shapes were read off the app. The response field names are not
   known, so the token is dug out of the reply wherever it sits. */
const META_GRAPH = "https://meta.graph.meta.com/graphql";
const FRL_META_TOKEN_DOC_ID = "29287053794242903"; // FRLAppAuthGetMetaTokenMutation
const FRL_META_TOKEN_APP_ID = "587541115696873";
const FRL_HZ_PROFILE_DOC_ID = "9689738841108520"; // FRLAppAuthGetProfileTokenMutation
const FRL_HZ_PROFILE_APP_ID = "826037204154824";

/** Find an access_token anywhere in a GraphQL reply's data, whatever the field is called. */
function digAccessToken(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 5) return null;
  if (typeof obj.access_token === "string" && obj.access_token) return obj.access_token;
  for (const x of Object.values(obj)) {
    const hit = digAccessToken(x, depth + 1);
    if (hit) return hit;
  }
  return null;
}

async function frlGraphMutation(frla, docId, input) {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ access_token: frla, doc_id: docId, variables: JSON.stringify({ input }) }).toString(),
  };
  if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) init.signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let res;
  try { res = await fetch(route(META_GRAPH), init); }
  catch { throw new Error("could not reach meta.graph.meta.com through the relay — check the relay on the Settings page"); }
  const json = await res.json().catch(() => null);
  if (!json) throw new Error("meta.graph returned a non-JSON reply (relay or token problem)");
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; "));
  if (json.error) throw new Error(json.error.message || "meta.graph refused the request");
  return json.data;
}

/** The account id that goes with the FRLA token: graph.oculus.com/me, through the relay. */
async function frlUserId(frla) {
  try {
    const res = await fetch(route(`${NODE}/me?access_token=${encodeURIComponent(frla)}&fields=id`), { headers: { Accept: "application/json" } });
    const json = await res.json().catch(() => null);
    return json?.id || null;
  } catch { return null; }
}

/** Mint the headset's combined sign-in tokens from the FRL token in Settings.
 *  Resolves to { access_token_meta, access_token_horizon_profile, user_id } for
 *  META_SET_ACCESS_TOKEN_COMBINED, or throws with Meta's own error. */
export async function mintCombinedHeadsetTokens() {
  const { frlToken } = loadSettings();
  if (!frlToken) throw new Error("no FRL token yet — press Sign in with Meta in Settings first (it fills the FRL token in)");

  // Field paths confirmed against live replies: the Meta token comes back under
  // xfr_accounts_get_session_for_app, the Horizon one under xfr_create_profile_token.
  // digAccessToken is only a fallback if Meta ever moves them.
  const metaData = await frlGraphMutation(frlToken, FRL_META_TOKEN_DOC_ID, {
    app_id: FRL_META_TOKEN_APP_ID, client_mutation_id: "-1", create_new_session: false,
  });
  const access_token_meta = metaData?.xfr_accounts_get_session_for_app?.access_token || digAccessToken(metaData);
  if (!access_token_meta) throw new Error("the Meta token mint returned no token — Meta replied: " + JSON.stringify(metaData).slice(0, 300));

  const hzData = await frlGraphMutation(frlToken, FRL_HZ_PROFILE_DOC_ID, {
    app_id: FRL_HZ_PROFILE_APP_ID, client_mutation_id: "-1", profile_type: "VR",
  });
  const access_token_horizon_profile = hzData?.xfr_create_profile_token?.profile_tokens?.[0]?.access_token || digAccessToken(hzData);
  if (!access_token_horizon_profile) throw new Error("the Horizon profile token mint returned no token — Meta replied: " + JSON.stringify(hzData).slice(0, 300));

  const user_id = await frlUserId(frlToken);
  return { access_token_meta, access_token_horizon_profile, user_id };
}

/* ---------- the OS-updater token ----------
 * authenticate_application exchanges the FRL token for an app-scoped token for the
 * OSUpdater app (app id 1556285957737177), the one the headset's updater uses to ask
 * Meta for OS builds. POST (a GET is refused), verified live. */
const UPDATER_APP_ID = "1556285957737177";
export async function updaterToken(frl) {
  const token = (frl || loadSettings().frlToken || "").trim();
  if (!token) throw new Error("no FRL token — press Sign in with Meta in Settings first");
  const res = await fetch(route("https://graph.oculus.com/authenticate_application"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ access_token: token, app_id: UPDATER_APP_ID }).toString(),
  }).catch(() => null);
  const json = res ? await res.json().catch(() => null) : null;
  if (!json) throw new Error("could not reach graph.oculus.com through the relay");
  if (json.error) throw new Error(json.error.message || "the updater-token request was refused");
  if (!json.access_token) throw new Error("no updater token came back");
  return json.access_token;
}

/* ---------- OS-update (OTA) check ----------
 * The same request OSUpdater makes: graph.oculus.com/firmware_ota_update with the OTA
 * fields, the device type, the serial, and the current build number. Returns Meta's
 * JSON: { update_interval, ota?: {download_uri, target_version, base_version, size,
 * file_checksum, release_channel_name, formatted_build_number, semantic_version, …} }.
 * The ota object only appears when device_type + version form a real update path.
 * device_type is "ota.<flavor>.user" (flavor from ro.build.flavor, - and _ -> .). */
/* The headset catalog: the hmd_type enum, confirmed live against the RegisterHmd
   mutation (a valid type registers; an invalid one 400s). device_type for the OTA
   query is "ota.<flavor>.user" (ro.build.flavor, - and _ -> .) — for most that is the
   lowercase codename; MONTEREY ships as vr_monterey. The UI also has a free-text field
   for anything not listed. hmd_type is what owned_devices / RegisterHmd use. */
/* The Xbox edition of the Quest 3S has its own build flavor (xse_panther), so its own type,
   though the account reports it as a PANTHER like any 3S. hwm: the hwm_device_type codenames
   a headset reports when they differ from hmd — the Quest 1 is OCULUS_SANTA_CRUZ. */
/* In release order — Quest 1, 2, Pro, 3, 3S, 3S Xbox Edition, VR glasses — then the
   older and unreleased ones. Lists of headsets are sorted by this order. */
export const OTA_DEVICE_TYPES = [
  { hmd: "MONTEREY", hwm: ["SANTA_CRUZ"], label: "Oculus Quest", type: "ota.vr.monterey.user" },
  { hmd: "HOLLYWOOD", label: "Quest 2", type: "ota.hollywood.user" },
  { hmd: "SEACLIFF", label: "Quest Pro", type: "ota.seacliff.user" },
  { hmd: "EUREKA", label: "Quest 3", type: "ota.eureka.user" },
  { hmd: "PANTHER", label: "Quest 3S", type: "ota.panther.user" },
  { hmd: "XSE_PANTHER", label: "Quest 3S Xbox Edition", type: "ota.xse.panther.user" },
  { hmd: "LOMA", label: "VR glasses", type: "ota.loma.user" },
  { hmd: "PACIFIC", label: "Oculus Go", type: "ota.pacific.user" },
  { hmd: "GEARVR", label: "Gear VR", type: "ota.gearvr.user" },
  { hmd: "RIFT", label: "Oculus Rift (PC)", type: "ota.rift.user" },
  { hmd: "LAGUNA", label: "Laguna (unreleased)", type: "ota.laguna.user" },
  { hmd: "GEMINI", label: "Gemini (unreleased)", type: "ota.gemini.user" },
];

const OTA_SELECTION = "{download_uri,target_version,base_version,extra_install_options,file_checksum,release_channel_id,release_channel_name,creation_time,release_tag,formatted_build_number,build_number_display_name,controller_fw_version,semantic_version}";

/* OSUpdater's own fallback app token (OC_ACCESS_TOKEN in OSUpdateProvider): what the
   headset sends when Horizon hands it no user token. Lets a check run without
   signing in, if Meta answers it for the serial. */
export const OTA_PUBLIC_TOKEN = "OC|3733290306686872|";

/** The `fields` value of an OS check, built the way OSUpdateProvider builds it:
 *  ota[.sdk_version(N).security_patch_time(S)].show_all_paths(B)[.requested_version(N)]
 *  [.delay_in_days(N)][.minor_release_only(true)]{…}. The headset always sends the SDK
 *  pair (security patch "undefined" when it has none); here it is left out unless an
 *  SDK version is given. minor_release_only is defined in the app but never sent. */
export function otaFields(opts = {}) {
  let ota = "ota";
  if (opts.sdkVersion) ota += `.sdk_version(${opts.sdkVersion}).security_patch_time(${opts.securityPatch || "undefined"})`;
  ota += `.show_all_paths(${opts.showAllPaths ? "true" : "false"})`;
  if (opts.requestedVersion) ota += `.requested_version(${opts.requestedVersion})`;
  if (Number(opts.delayInDays) > 0) ota += `.delay_in_days(${opts.delayInDays})`;
  if (opts.minorReleaseOnly) ota += ".minor_release_only(true)";
  return `update_interval,${ota}${opts.selection || OTA_SELECTION}${opts.extraFields ? `,${opts.extraFields}` : ""}`;
}

export { OTA_SELECTION };

/** Any updater request, as the Updater screen builds it: a host, a path (the headset
 *  only ever uses graph.oculus.com/firmware_ota_update) and the query parameters,
 *  token left out. token: "" uses the saved updater token (minted when missing),
 *  "public" OSUpdater's own app token, anything else is sent as it is. Build numbers
 *  past 2^53 come back as strings so they survive being fed into the next check. */
export async function otaRequest({ host = "graph.oculus.com", path = "/firmware_ota_update", params = {}, token = "" } = {}) {
  const h = String(host).trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!/^[a-z0-9.-]+\.oculus\.com$/i.test(h)) throw new Error("the relay only forwards oculus.com hosts");
  const p = `/${String(path || "/firmware_ota_update").trim().replace(/^\/+/, "")}`;
  const t = String(token).trim();
  /* "frl" sends the saved FRL token itself — the token quest_ota_enum.py signs with. */
  const frl = t === "frl" ? (loadSettings().frlToken || "").trim() : "";
  if (t === "frl" && !frl) throw new Error("no FRL token saved — press Sign in with Meta in Settings first");
  const access = t === "public" ? OTA_PUBLIC_TOKEN : frl || t || (await otaToken({}));
  const qs = new URLSearchParams({ access_token: access, ...params });
  const res = await fetch(route(`https://${h}${p}?${qs}`), { headers: { Accept: "application/json" } }).catch(() => null);
  if (res?.status === 403 && !(res.headers.get("content-type") || "").includes("json")) {
    throw new Error(`the relay would not forward ${h}`);
  }
  const text = res ? await res.text().catch(() => "") : "";
  let json = null;
  try {
    json = JSON.parse(text.replace(/"(target_version|base_version)":\s*(-?\d{16,})/g, '"$1":"$2"'));
  } catch {}
  if (!json) throw Object.assign(new Error(`could not reach ${h} through the relay`), { status: res?.status });
  if (json.error) throw Object.assign(new Error(json.error.message || "Meta refused the request"), { code: json.error.code, status: res?.status });
  return json;
}

/** The query string of an OS check, token left out (for showing what will be sent). */
export function otaParams(opts) {
  return {
    fields: otaFields(opts),
    device_type: opts.deviceType || "",
    device_serial: opts.serial || "",
    version: String(opts.version ?? -1),
    device_managed_mode: String(opts.managedMode ?? 0),
    full_update_only: opts.fullUpdateOnly ? "true" : "false",
  };
}

/* The token an updater check goes out with: the public one when asked for, else the
   saved updater token (Settings → Updater token), minted and saved when there is none
   so later checks don't mint again. */
async function otaToken(opts) {
  if (opts.publicToken) return OTA_PUBLIC_TOKEN;
  let token = (opts.token || loadSettings().upToken || "").trim();
  if (!token) {
    token = await updaterToken();
    saveSettings({ upToken: token });
  }
  return token;
}

/** Pull an app ID out of a bare ID or a store URL. */
export function parseAppId(input) {
  const text = String(input).trim();
  if (/^\d{5,}$/.test(text)) return text;
  const m = text.match(/(\d{8,})/);
  return m ? m[1] : null;
}
