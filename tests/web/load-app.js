/**
 * Loads web/index.html in jsdom the way a browser would (same script order,
 * /web/... URLs served from the repository) with a scriptable fake API.
 * Used by the smoke tests; needs jsdom.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, ResourceLoader, VirtualConsole } = require("jsdom");

const WEB_ROOT = path.join(__dirname, "../../web");

class RepoLoader extends ResourceLoader {
  fetch(url) {
    const { pathname } = new URL(url);
    if (!pathname.startsWith("/web/")) return null; // fonts etc.: not loaded
    const file = path.join(WEB_ROOT, pathname.slice("/web/".length));
    return Promise.resolve(fs.readFileSync(file));
  }
}

/**
 * @param routes  map "METHOD /path" -> (request) => body | {status, body}
 * @param options.htmlFile  alternative HTML file (to compare with the original)
 */
async function loadApp(routes = {}, options = {}) {
  const errors = [];
  const requests = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.detail || error));
  virtualConsole.on("error", (...args) => errors.push(args.join(" ")));

  const html = fs.readFileSync(options.htmlFile || path.join(WEB_ROOT, "index.html"), "utf8");

  const dom = new JSDOM(html, {
    url: "http://localhost/",
    runScripts: "dangerously",
    resources: new RepoLoader(),
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      if (options.beforeParse) options.beforeParse(window);
      window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
      window.scrollTo = () => {};
      window.Element.prototype.scrollIntoView = () => {};
      window.fetch = async (input, init = {}) => {
        const url = new URL(typeof input === "string" ? input : input.url, "http://localhost");
        const method = (init.method || "GET").toUpperCase();
        let body;
        try {
          body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body;
        } catch (error) {
          body = init.body;
        }
        // Static files are served from the repository, like the real /web mount.
        if (url.pathname.startsWith("/web/") && method === "GET") {
          const text = fs.readFileSync(path.join(WEB_ROOT, url.pathname.slice("/web/".length)), "utf8");
          return { ok: true, status: 200, headers: { get: () => "text/plain" }, text: async () => text };
        }
        requests.push({ method, path: url.pathname, query: url.search, body });
        const handler = routes[`${method} ${url.pathname}`] || routes[`* ${url.pathname}`];
        if (!handler) return jsonResponse(404, { detail: `no fake route for ${method} ${url.pathname}` });
        const result = await handler({ url, method, body, headers: init.headers || {} });
        if (result && typeof result === "object" && "status" in result && "body" in result) {
          return jsonResponse(result.status, result.body);
        }
        return jsonResponse(200, result === undefined ? {} : result);
      };
    },
  });

  await new Promise((resolve) => {
    if (dom.window.document.readyState === "complete") resolve();
    else dom.window.addEventListener("load", resolve);
  });
  return { dom, window: dom.window, document: dom.window.document, errors, requests };
}

function jsonResponse(status, body) {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => JSON.parse(text),
    text: async () => text,
    blob: async () => ({}),
  };
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = { loadApp, tick, WEB_ROOT, jsonResponse };
