/*
 * Intercom Messenger for Mintlify — dual mode.
 *
 * Mintlify loads every .js file in the project as a custom script on every page, so this file
 * runs site-wide. It boots the Intercom Messenger in one of two modes:
 *
 *   • Logged-out visitor  -> anonymous / "lead" mode (no JWT). Anyone can ask general questions.
 *   • Signed-in user      -> secure mode, booted with a server-signed Intercom JWT.
 *
 * The secure JWT arrives one of two ways:
 *   1. Real Mintlify auth: window.mintlify.user.intercomUserJwt  (window.mintlify.user IS your JWT's
 *                          `content` object, so read the field directly — not user.content.*)
 *   2. Demo sign-in:       fetched from the messenger-jwt-worker /intercom-jwt endpoint (button below)
 *
 * IMPORTANT: when there is no JWT, we OMIT intercom_user_jwt entirely. Passing an empty/placeholder
 * value makes the Messenger refuse to load.
 *
 * Fill in the three CONFIG values below.
 */
(function () {
  "use strict";

  // ---- CONFIG -------------------------------------------------------------
  var INTERCOM_APP_ID = "bbm1bx4v"; // public; from Intercom workspace
  var API_BASE = "https://api-iam.intercom.io";
  var JWT_SERVER_URL = "https://messenger-jwt-worker.roycejames1130.workers.dev"; // the CF worker; demo sign-in only
  var DEMO_MODE = false; // real Mintlify auth drives it. Set true to also show a manual "Demo: sign in" button.
  // ------------------------------------------------------------------------

  if (!INTERCOM_APP_ID || INTERCOM_APP_ID.indexOf("REPLACE_") === 0) {
    console.warn("[intercom-messenger] Set INTERCOM_APP_ID in intercom-messenger.js");
    return;
  }

  // Standard Intercom loader: sets up the window.Intercom queue, then loads the widget script.
  (function () {
    var w = window;
    var ic = w.Intercom;
    if (typeof ic === "function") {
      ic("reattach_activator");
      ic("update", w.intercomSettings);
    } else {
      var d = document;
      var i = function () { i.c(arguments); };
      i.q = [];
      i.c = function (args) { i.q.push(args); };
      w.Intercom = i;
      var l = function () {
        var s = d.createElement("script");
        s.type = "text/javascript";
        s.async = true;
        s.src = "https://widget.intercom.io/widget/" + INTERCOM_APP_ID;
        var x = d.getElementsByTagName("script")[0];
        x.parentNode.insertBefore(s, x);
      };
      if (d.readyState === "complete") l();
      else w.addEventListener("load", l, false);
    }
  })();

  function boot(jwt) {
    var settings = { api_base: API_BASE, app_id: INTERCOM_APP_ID };
    if (jwt) settings.intercom_user_jwt = jwt; // only when we truly have one
    window.Intercom("boot", settings);
  }
  function rebootSecure(jwt) {
    if (window.Intercom) window.Intercom("shutdown"); // clear any prior session before re-identifying
    boot(jwt);
  }

  // 1) Boot with whatever identity exists right now (real Mintlify auth, if configured).
  var u = window.mintlify && window.mintlify.user;
  boot(u && u.intercomUserJwt);

  // 2) Re-boot whenever Mintlify auth resolves or changes. e.detail is the content object (or null).
  window.addEventListener("mintlify:user", function (e) {
    var user = e.detail;
    rebootSecure(user && user.intercomUserJwt);
  });

  // 3) Demo helpers (simulate sign-in without the full Mintlify auth handshake).
  window.demoIntercomSignIn = function (userId, email) {
    var uid = encodeURIComponent(userId || "demo-user-001");
    var em = encodeURIComponent(email || "demo@fullstory.com");
    return fetch(JWT_SERVER_URL + "/intercom-jwt?user_id=" + uid + "&email=" + em)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.jwt) throw new Error(data.error || "no jwt returned");
        rebootSecure(data.jwt);
        return data;
      });
  };
  window.demoIntercomSignOut = function () { rebootSecure(null); };

  // 4) Optional floating button for the demo.
  if (DEMO_MODE) {
    var addButton = function () {
      if (!document.body || document.getElementById("demo-intercom-signin")) return;
      var btn = document.createElement("button");
      btn.id = "demo-intercom-signin";
      btn.textContent = "Demo: sign in to Messenger";
      btn.style.cssText =
        "position:fixed;left:16px;bottom:16px;z-index:2147483000;padding:8px 12px;border-radius:8px;" +
        "border:1px solid rgba(127,127,127,.4);background:rgba(127,127,127,.12);color:inherit;" +
        "cursor:pointer;font:13px system-ui,-apple-system,sans-serif";
      btn.onclick = function () {
        btn.disabled = true;
        window.demoIntercomSignIn().then(function () {
          btn.textContent = "Signed in ✓ (sign out)";
          btn.disabled = false;
          btn.onclick = function () { window.demoIntercomSignOut(); btn.textContent = "Demo: sign in to Messenger"; };
        }).catch(function (err) {
          btn.textContent = "Sign-in failed — see console";
          btn.disabled = false;
          console.error("[intercom-messenger] demo sign-in failed:", err);
        });
      };
      document.body.appendChild(btn);
    };
    if (document.body) addButton();
    else window.addEventListener("DOMContentLoaded", addButton);
  }
})();
