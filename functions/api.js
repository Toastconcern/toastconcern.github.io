/* Cloudflare Pages Function — the relay, served from the site's own origin.
 *
 * With this deployed there is no relay to configure: the page calls /api?url=…
 * on its own domain, so no cross-origin rule applies and the browser never has
 * to be talked round. It only exists because graph.oculus.com answers with
 * `Access-Control-Allow-Origin: https://facebook.com`, which no token changes.
 *
 * Put this file at functions/api.js in a Cloudflare Pages project. GitHub Pages
 * serves static files only and cannot run it — there, a separate relay URL in
 * Settings is still needed.
 */

/* Every request goes out as the headset's own app manager (OCMS) sends it: its
   User-Agent (carrying the OCMS version), the OS build header, and the language
   replies are written in. Two sets, shared with tools/relay.mjs and the site (and
   through it the headset app): data/ocms-headers.json, set by hand and used by
   default, and data/ocms-headers-latest.json, the newest OCMS seen on a headset,
   used only for a request signed with a person's own token (tools/ocms-pick.mjs).
   `User-Agent` is a forbidden header name in a browser, which is the other reason
   downloads come through here rather than going straight to the CDN. */
import OCMS_FIXED from "../data/ocms-headers.json";
import OCMS_LATEST from "../data/ocms-headers-latest.json";
import { pickHeaders, tokenOf } from "../tools/ocms-pick.mjs";

/* Some builds are only served to the headset they were made for: the CDN reads
   the device out of the User-Agent and refuses the rest. Build records do not say
   which headset that is, so a refused download is asked again as each headset in
   data/ocms-devices.json in turn — the same User-Agent with the device swapped in. */
import OCMS_DEVICES from "../data/ocms-devices.json";
const asDevice = (ua, device) =>
  ua.replace(/(; )[^;]+?( Build\/)/, `$1${device}$2`).replace(/FBDV\/[^;]*/, `FBDV/${device}`);

/* Only these hosts are forwarded. Without the check this is an open proxy that
   anyone who finds the address can fetch arbitrary sites through. */
const ALLOWED = /^((graph|securecdn(-[a-z0-9-]+)?|realitylabs-graph)\.oculus\.com|meta\.graph\.meta\.com)$/;

/* Headers worth carrying back. Content-Disposition is what makes the browser
   save an APK under its own name instead of showing it as "api".

   Content-Length is deliberately absent. `fetch` asks for gzip and unpacks the
   reply before handing it over, so upstream's length counts bytes that are no
   longer there — passing it on makes the browser stop reading early and
   truncate the body. It is set below, only where it still holds. */
const PASS = ["Content-Type", "Content-Disposition"];

export async function onRequest({ request, env }) {
  const target = new URL(request.url).searchParams.get("url");
  if (!target) return new Response("no url", { status: 400 });

  let host;
  try {
    host = new URL(target).hostname;
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (!ALLOWED.test(host)) {
    return new Response("host not allowed", { status: 403 });
  }

  const download = host.startsWith("securecdn");
  const isPost = request.method === "POST";
  /* pc=1: a Rift (PC) manifest or segment. A PC build is not a headset's, so none of
     the headset's headers go with it — no User-Agent, no OCMS headers, nothing added at
     all — and it is not asked for again as other headsets. */
  const pc = download && new URL(request.url).searchParams.get("pc") === "1";

  /* Store queries go through the US relay when it is bound (workers/relay-us):
     Meta prices by where a request comes from, and this function runs wherever
     Cloudflare serves the site — often Europe on the free plan. Downloads are not
     priced, so they stay direct. Unbound, or if the relay fails, it is direct too. */
  const viaUs = !download && host === "graph.oculus.com" && env?.US_RELAY;
  /* Form bodies are tiny, so read the text rather than streaming — simpler, and
     avoids the duplex-stream requirement. Read first: the token in it picks the headers. */
  const body = isPost ? await request.text() : undefined;
  const OCMS_HEADERS = pickHeaders(OCMS_FIXED, OCMS_LATEST, tokenOf(target, body));
  const init = {
    method: isPost ? "POST" : "GET",
    headers: pc ? {} : {
      ...OCMS_HEADERS,
      ...(download
        ? { Accept: "*/*" }
        : isPost
          ? {
              "Content-Type":
                request.headers.get("content-type") || "application/x-www-form-urlencoded",
              Accept: "application/json",
            }
          : { Accept: "application/json" }),
    },
    body,
  };
  let upstream = null;
  let route = "direct";
  if (viaUs) {
    try {
      const r = await env.US_RELAY.fetch(target, init);
      /* Keep the US reply only when it is usable: Meta's own answer, even an
         error, is JSON and passes through. A Durable Object that threw comes
         back as Cloudflare's HTML error page — unusable as a store reply, and
         the page would read it as "could not reach the relay" — so drop it and
         let the direct path below answer instead (right data, wrong currency
         beats no data). */
      const ct = (r.headers.get("Content-Type") || "").toLowerCase();
      if (r.ok || ct.includes("json")) {
        upstream = r;
        route = "us";
      } else {
        await r.body?.cancel();
      }
    } catch {
      upstream = null;
    }
  }
  if (!upstream) {
    /* Unreachable upstream: answer with a marked 502 rather than letting the
       throw become Cloudflare's own HTML error page. */
    try {
      upstream = await fetch(target, init);
      if (download && !pc) {
        const tried = new Set([OCMS_HEADERS["User-Agent"]]);
        for (const device of OCMS_DEVICES) {
          if (upstream.ok) break;
          const ua = asDevice(OCMS_HEADERS["User-Agent"], device);
          if (tried.has(ua)) continue;
          tried.add(ua);
          await upstream.body?.cancel();
          upstream = await fetch(target, { ...init, headers: { ...init.headers, "User-Agent": ua } });
        }
      }
    } catch (err) {
      return new Response(JSON.stringify({ error: { message: String(err?.message ?? err) } }), {
        status: 502,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-MetaDB-Relay": route },
      });
    }
  }

  const headers = new Headers({
    /* Same origin as the page, so this is belt and braces. */
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
    /* Which way the reply came: "us" through the US relay, "direct" from here. */
    "X-MetaDB-Relay": route,
  });
  for (const name of PASS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", download ? "application/octet-stream" : "application/json");
  }

  /* An untouched body still has the length it arrived with, and a download
     wants it — it is what turns the browser's progress into a percentage
     rather than a rising byte count. Anything encoded goes out chunked. */
  const encoding = upstream.headers.get("Content-Encoding");
  const length = upstream.headers.get("Content-Length");
  if (length && (!encoding || encoding === "identity")) {
    headers.set("Content-Length", length);
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}
