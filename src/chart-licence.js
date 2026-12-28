// The business licence of the exchanges.com price chart: an offline key that lets a financial business put its own brand
// on the chart, on its own domains, above the mark "Charts by Exchanges.com", which no key takes away (the owner's rule
// since 22 December 2026). Plain ES5 like src/chart-engine.js, which
// imports it; scripts/build.mjs puts this file into the same wrapper as the engine (public/chart.js, window.EXCH), so
// every build of the engine carries it. Nothing here touches window or document when the file is loaded, so node can
// import it for the tests (test/chart-licence.mjs). Every name starts ecLic or ecLicence (EC_LIC... for constants), so
// that it cannot collide with the engine's own names in the shared wrapper.
//
// What is decided and what is not (Dec 18 2026): the owner has not decided prices, terms or how the licence is sold.
// This file is only the technical check; it holds no price, no terms and no payment.
//
// Since 1.14.0 (29 December 2026) the check unlocks nothing: the library is open source, and a page's own name above the
// mark (options.brand) is free for everybody. The engine still checks a key that a page hands in and reports the answer
// (handle.licence(), the "licence" event), so that a page written for it goes on working. No key was ever issued.
//
// ---- the key ----
// A licence key is one line of text:
//   ECL1.<payload>.<signature>
// <payload> is the licence as JSON, in UTF-8, in base64url (RFC 4648, no padding):
//   { "v": 1, "licensee": "Example Broker Ltd", "domains": ["example.com", "*.example.com"],
//     "features": ["brand"], "expires": 1830297600 }
//   v         1 (another version is refused, so a later format cannot be misread as this one)
//   licensee  who holds it, up to 200 characters (shown nowhere; it is for the owner's records and for support)
//   domains   1 to 100 host names the chart may run on, in lower case (an international name in its xn-- form):
//             "example.com" is that host only; "*.example.com" is any host under it (a.example.com, a.b.example.com)
//             but not example.com itself; "localhost" lets the chart run on the machine's own addresses (localhost,
//             127.0.0.1, ::1 and *.localhost), for a business's testing, and nothing else does. A wildcard needs at
//             least two names after "*." ("*.com" and "*" are never matched).
//   features  what the licence allows: "brand" (the business's own name may stand in the corner: options.brand of the
//             engine). Unknown features are kept but mean nothing to this version, "no-attribution" of the first
//             drafts among them (no key was ever issued with it).
//   expires   the time it ends, in Unix seconds, or 0 for never.
// <signature> is the Ed25519 signature (64 bytes, base64url) of the ASCII text "ECL1.<payload>", the key's first two
// parts with their dot, made with the owner's private key by scripts/licence-key.mjs. It is checked here against the
// public key EC_LICENCE_PUBLIC_KEY with the browser's own WebCrypto (crypto.subtle), so the check needs no server and
// no network: a business can run the chart on an intranet.
//
// ---- what the check can and cannot do ----
// The key cannot be forged or changed (a new domain, a later end, another feature) without the private key, which never
// leaves the owner's machine. A copied key works only on the domains it names, because the chart reads the page's own
// host. Like every check that runs in the visitor's browser, it can be taken out by someone who edits the chart's code
// itself: the licence is what a business is entitled to, not a lock. The brand shows only when the check says so:
//   - until the check has finished (WebCrypto is asynchronous) there is no brand;
//   - where the browser has no crypto.subtle (an http:// page: WebCrypto needs a secure context) or no Ed25519 in it
//     (Chrome before 137, Safari before 17, Firefox before 129, older phones), there is none either;
//   - a key that is malformed, tampered with, expired, for another domain or without the feature gives none.
//
// ---- using it ----
//   ecLicenceVerify(key, host[, nowSec])     a Promise of the result (below); never rejects
//   ecLicenceAllows(key, host[, feature])    a Promise of true or false: whether the key allows the feature ("brand" when
//                                            none is named) on that host, now
//   ecLicenceCheck(key, host, callback)      for code that cannot wait (a synchronous hook): returns the result at once if
//                                            this page has checked the same key for the same host before, and calls
//                                            callback(result) then too; otherwise returns null and calls callback(result)
//                                            once the check finishes. callback is never called twice for one call, and an
//                                            error inside it is caught. Show no brand until callback says so.
//   ecLicenceCached(key, host)               the result of an earlier check on this page, or null
//   ecLicenceHas(result, feature[, nowSec])  whether a result allows the feature now (it looks at expires again)
//   ecLicenceDomainOk(domains, host)         whether host is one of domains (the rules above)
//   ecLicenceHost(host)                      a host as it is compared: lower case, no trailing dot, no IPv6 brackets
// A result is { ok, reason, licensee, domains, features, expires }. reason is "" when ok, else one of "format" (not a key
// of this form), "webcrypto" (no crypto.subtle here), "unsupported" (no Ed25519 in this browser), "signature" (not signed
// by the owner's key, or changed since), "payload" (signed, but not a licence this version understands), "expired" or
// "domain". features is [] unless ok.
//
// How the engine wires it (the block "Business licence" in src/chart-engine.js): ecCreate reads options.licence (the
// key) and the page's host (window.location.hostname), calls ecLicenceCheck, and on the answer shows options.brand
// ({ text, href }) in the corner, above the mark (src/chart-mark.js), and in toPNG(), when "brand" is allowed. The data
// credit (options.source: CoinGecko's line, a business's own data source) is never touched by a licence.
//
// ---- the public key ----
// TODO(owner): EC_LICENCE_PUBLIC_KEY below is a TEST key. Its private half was thrown away when it was made, so no
// licence anybody can make works with it: until it is replaced, every chart keeps its attribution. To start selling
// licences, run `node scripts/licence-key.mjs keygen --private <a path outside the repository>` on your own machine,
// keep the private key file safe (it is what lets anyone make licences), paste the public key it prints here, and set
// EC_LICENCE_KEY_IS_TEST to false. The public key is not a secret: it belongs in this file.
var EC_LICENCE_PUBLIC_KEY = "YZ-NsM10h5hrDFD68AmxVQzfpXX1sTzgOnoqJOyDpLk";
var EC_LICENCE_KEY_IS_TEST = true;

var EC_LIC_PREFIX = "ECL1";
// The longest key looked at (a key with 100 long domains is about 9,000 characters); anything longer is refused at once.
var EC_LIC_MAX = 16384;
var EC_LIC_LOOPBACK = { "localhost": 1, "127.0.0.1": 1, "::1": 1 };
var ecLicHasOwn = Object.prototype.hasOwnProperty;
var ecLicResults = {};
var ecLicWaiting = {};
var ecLicKeyPromise = null;

// ---- base64url and UTF-8 (no atob, no TextDecoder needed) ----
var EC_LIC_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
// The bytes of a base64url text without padding, or null if it is not one (a stray character, or a length no encoder
// writes, or spare bits that are not zero: each key has exactly one spelling, so an altered spelling is refused here).
function ecLicB64(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  var out = new Uint8Array(Math.floor(s.length * 3 / 4)), acc = 0, bits = 0, j = 0;
  for (var i = 0; i < s.length; i++) {
    acc = (acc << 6) | EC_LIC_B64.indexOf(s.charAt(i));
    bits += 6;
    if (bits >= 8) { bits -= 8; out[j++] = (acc >> bits) & 255; acc &= (1 << bits) - 1; }
  }
  if (bits && (acc & ((1 << bits) - 1))) return null;
  return out;
}
// The text of UTF-8 bytes, or null where they are not valid UTF-8.
function ecLicUtf8(b) {
  var s = "", i = 0;
  while (i < b.length) {
    var c = b[i++], n = 0, cp;
    if (c < 0x80) { s += String.fromCharCode(c); continue; }
    if (c >= 0xc2 && c <= 0xdf) { n = 1; cp = c & 0x1f; }
    else if (c >= 0xe0 && c <= 0xef) { n = 2; cp = c & 0x0f; }
    else if (c >= 0xf0 && c <= 0xf4) { n = 3; cp = c & 0x07; }
    else return null;
    if (i + n > b.length) return null;
    for (var k = 0; k < n; k++) { var d = b[i++]; if ((d & 0xc0) !== 0x80) return null; cp = (cp << 6) | (d & 0x3f); }
    if ((n === 2 && cp < 0x800) || (n === 3 && cp < 0x10000) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
    if (cp >= 0x10000) { cp -= 0x10000; s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)); }
    else s += String.fromCharCode(cp);
  }
  return s;
}
function ecLicAscii(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 127; return b; }

// ---- hosts and domains ----
function ecLicenceHost(host) {
  var h = String(host == null ? "" : host).toLowerCase();
  if (h.charAt(0) === "[" && h.charAt(h.length - 1) === "]") h = h.slice(1, -1);
  if (h.length > 1 && h.charAt(h.length - 1) === ".") h = h.slice(0, -1);
  return h;
}
function ecLicLoopback(h) { return ecLicHasOwn.call(EC_LIC_LOOPBACK, h) || /\.localhost$/.test(h); }
// One host name's form: labels of letters, digits and inner hyphens, 1 to 63 characters each, 253 in all.
function ecLicName(d) {
  if (typeof d !== "string" || !d || d.length > 253) return false;
  var parts = d.split(".");
  for (var i = 0; i < parts.length; i++) if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(parts[i])) return false;
  return true;
}
function ecLicenceDomainOk(domains, host) {
  var h = ecLicenceHost(host);
  if (!h || !domains || typeof domains.length !== "number") return false;
  var loop = ecLicLoopback(h);
  for (var i = 0; i < domains.length; i++) {
    var d = typeof domains[i] === "string" ? domains[i] : "";
    // The machine's own addresses only by "localhost", and "localhost" nothing else.
    if (d === "localhost") { if (loop) return true; continue; }
    if (loop) continue;
    if (d.slice(0, 2) === "*.") {
      var base = d.slice(2);
      if (!ecLicName(base) || base.indexOf(".") < 0) continue;
      if (h.length > base.length + 1 && h.slice(h.length - base.length - 1) === "." + base) return true;
    } else if (ecLicName(d) && d === h) return true;
  }
  return false;
}

// ---- the licence itself ----
function ecLicResult(ok, reason, lic) {
  return {
    ok: ok, reason: reason, licensee: lic ? lic.licensee : "", domains: lic ? lic.domains.slice() : [],
    features: ok && lic ? lic.features.slice() : [], expires: lic ? lic.expires : 0
  };
}
// The checked licence of a signed payload's text, or null when it is not a licence of version 1.
function ecLicPayload(text) {
  var x;
  try { x = JSON.parse(text); } catch (e) { return null; }
  if (!x || typeof x !== "object" || x.v !== 1) return null;
  if (typeof x.licensee !== "string" || !x.licensee || x.licensee.length > 200) return null;
  if (!x.domains || Object.prototype.toString.call(x.domains) !== "[object Array]" || x.domains.length < 1 || x.domains.length > 100) return null;
  if (!x.features || Object.prototype.toString.call(x.features) !== "[object Array]" || x.features.length > 20) return null;
  if (typeof x.expires !== "number" || !(x.expires >= 0) || Math.floor(x.expires) !== x.expires) return null;
  var doms = [], feats = [], i;
  for (i = 0; i < x.domains.length; i++) { if (typeof x.domains[i] !== "string" || x.domains[i].length > 255) return null; doms.push(x.domains[i]); }
  for (i = 0; i < x.features.length; i++) { if (typeof x.features[i] !== "string" || x.features[i].length > 40) return null; feats.push(x.features[i]); }
  return { licensee: x.licensee, domains: doms, features: feats, expires: x.expires };
}
function ecLicNow(nowSec) { return typeof nowSec === "number" && isFinite(nowSec) ? nowSec : Math.floor(new Date().getTime() / 1000); }
function ecLicenceHas(result, feature, nowSec) {
  if (!result || !result.ok || !result.features) return false;
  if (result.expires && ecLicNow(nowSec) >= result.expires) return false;
  for (var i = 0; i < result.features.length; i++) if (result.features[i] === feature) return true;
  return false;
}
// The browser's WebCrypto, or null (none, or not in a secure context).
function ecLicSubtle() {
  var c = typeof crypto !== "undefined" ? crypto : null;
  return c && c.subtle && typeof c.subtle.verify === "function" && typeof c.subtle.importKey === "function" ? c.subtle : null;
}
// The owner's public key as a CryptoKey, imported once; a Promise that rejects where Ed25519 is missing.
function ecLicPublic(subtle) {
  if (!ecLicKeyPromise) {
    try { ecLicKeyPromise = Promise.resolve(subtle.importKey("raw", ecLicB64(EC_LICENCE_PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"])); }
    catch (e) { ecLicKeyPromise = Promise.reject(e); }
    // A failure is not kept: a later call tries again (it costs nothing, and a page may have been given a polyfill).
    ecLicKeyPromise.then(null, function () { ecLicKeyPromise = null; });
  }
  return ecLicKeyPromise;
}
function ecLicDone(v) { return { then: function (f) { return ecLicDone(typeof f === "function" ? f(v) : v); } }; }
function ecLicenceVerify(key, host, nowSec) {
  // A browser without Promise has no WebCrypto either: the answer comes at once, through a stand-in with then().
  if (typeof Promise === "undefined") return ecLicDone(ecLicResult(false, "webcrypto", null));
  return new Promise(function (resolve) {
    var k = typeof key === "string" ? key.trim() : "";
    var parts = k && k.length <= EC_LIC_MAX ? k.split(".") : [];
    var sig = parts.length === 3 && parts[0] === EC_LIC_PREFIX && parts[1] ? ecLicB64(parts[2]) : null;
    var body = sig && sig.length === 64 ? ecLicB64(parts[1]) : null;
    if (!body) { resolve(ecLicResult(false, "format", null)); return; }
    var subtle = ecLicSubtle();
    if (!subtle) { resolve(ecLicResult(false, "webcrypto", null)); return; }
    ecLicPublic(subtle).then(function (pub) {
      var v;
      try { v = subtle.verify({ name: "Ed25519" }, pub, sig, ecLicAscii(parts[0] + "." + parts[1])); }
      catch (e) { resolve(ecLicResult(false, "unsupported", null)); return; }
      Promise.resolve(v).then(function (good) {
        if (good !== true) { resolve(ecLicResult(false, "signature", null)); return; }
        var text = ecLicUtf8(body), lic = text === null ? null : ecLicPayload(text);
        if (!lic) { resolve(ecLicResult(false, "payload", null)); return; }
        if (lic.expires && ecLicNow(nowSec) >= lic.expires) { resolve(ecLicResult(false, "expired", lic)); return; }
        if (!ecLicenceDomainOk(lic.domains, host)) { resolve(ecLicResult(false, "domain", lic)); return; }
        resolve(ecLicResult(true, "", lic));
      }, function () { resolve(ecLicResult(false, "unsupported", null)); });
    }, function () { resolve(ecLicResult(false, "unsupported", null)); });
  });
}
function ecLicenceAllows(key, host, feature) {
  return ecLicenceVerify(key, host).then(function (r) { return ecLicenceHas(r, feature || "brand"); });
}

// ---- checked once a page ----
function ecLicSlot(key, host) { return String(key == null ? "" : key).trim() + "\n" + ecLicenceHost(host); }
function ecLicenceCached(key, host) {
  var s = ecLicSlot(key, host);
  return ecLicHasOwn.call(ecLicResults, s) ? ecLicResults[s] : null;
}
function ecLicCall(fn, r) { if (typeof fn === "function") { try { fn(r); } catch (e) { /* the page's error is its own */ } } }
function ecLicenceCheck(key, host, callback) {
  var s = ecLicSlot(key, host);
  if (ecLicHasOwn.call(ecLicResults, s)) { ecLicCall(callback, ecLicResults[s]); return ecLicResults[s]; }
  if (ecLicHasOwn.call(ecLicWaiting, s)) { ecLicWaiting[s].push(callback); return null; }
  ecLicWaiting[s] = [callback];
  ecLicenceVerify(key, host).then(function (r) {
    // A result that depends on this browser (no WebCrypto, no Ed25519) is not kept: a later chart tries again.
    if (r.reason !== "webcrypto" && r.reason !== "unsupported") ecLicResults[s] = r;
    var list = ecLicWaiting[s] || [];
    delete ecLicWaiting[s];
    for (var i = 0; i < list.length; i++) ecLicCall(list[i], r);
  });
  return null;
}

export { EC_LICENCE_PUBLIC_KEY, EC_LICENCE_KEY_IS_TEST, ecLicenceVerify, ecLicenceAllows, ecLicenceCheck, ecLicenceCached, ecLicenceHas, ecLicenceDomainOk, ecLicenceHost };
