/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "7b52e4900654f48a5be281942b3661ad"
  }, {
    "url": "pwa-512x512.png",
    "revision": "f8f5b45c271f568ee082887673b2a7d6"
  }, {
    "url": "pwa-192x192.png",
    "revision": "84d4d5e1dff14c9ef6ddf5de0e0bba2f"
  }, {
    "url": "index.html",
    "revision": "924a92edb88a4d7e7ca8809127b0eac4"
  }, {
    "url": "icon.svg",
    "revision": "d5e87b26ac935871c9d5b9feeccec8e7"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "076e7f4c74057806b11fd3ab43c679e9"
  }, {
    "url": "assets/web-BhQOa0nv.js",
    "revision": null
  }, {
    "url": "assets/index-DiumM-lW.js",
    "revision": null
  }, {
    "url": "assets/index-CAe_9Nck.css",
    "revision": null
  }, {
    "url": "assets/aistudio/screenshot_1_c4e48ef4.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_49259c8c.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "076e7f4c74057806b11fd3ab43c679e9"
  }, {
    "url": "icon.svg",
    "revision": "d5e87b26ac935871c9d5b9feeccec8e7"
  }, {
    "url": "pwa-192x192.png",
    "revision": "84d4d5e1dff14c9ef6ddf5de0e0bba2f"
  }, {
    "url": "pwa-512x512.png",
    "revision": "f8f5b45c271f568ee082887673b2a7d6"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "7b52e4900654f48a5be281942b3661ad"
  }, {
    "url": "manifest.webmanifest",
    "revision": "e8271373257b5e21e4f183724b30c8f6"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/app-ads\.txt$/, /firebaseapp\.com/, /googleapis\.com/]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
