/* Lion Alpha email signup and report-download gate.
   Signups go to the Lion Alpha Beehiiv publication (lionnordicalpha.beehiiv.com).
   No API key is used: the form posts straight to Beehiiv's public subscribe endpoint,
   with Beehiiv's own subscribe page loaded in a frame as a fallback. */
(function () {
  "use strict";

  var BEEHIIV = "https://lionnordicalpha.beehiiv.com";
  var STORE_KEY = "lionAlphaSignup";
  var CONSENT_TEXT = "Yes, send me Lion Alpha research and occasional updates. Unsubscribe anytime.";

  function readStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (e) { return null; }
  }
  function writeStore(obj) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(obj)); } catch (e) {}
  }

  function safePdf(raw) {
    if (!raw) return null;
    var p = raw;
    try { p = decodeURIComponent(raw); } catch (e) {}
    if (p.indexOf("https://lion-alpha.com/") === 0) p = p.slice("https://lion-alpha.com".length);
    if (p.charAt(0) !== "/") p = "/" + p;
    if (p.indexOf("..") !== -1 || p.indexOf("//") !== -1 || p.indexOf("\\") !== -1) return null;
    if (!/^\/assets\/[A-Za-z0-9._\-\/]+\.pdf$/.test(p)) return null;
    return p;
  }

  function slugify(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  }

  function reportSlugFromPdf(p) {
    var m = /^\/assets\/posts\/([^\/]+)\//.exec(p || "");
    return m ? m[1] : slugify((p || "").split("/").pop().replace(/\.pdf$/i, ""));
  }

  function currentPostSlug() {
    var m = /^\/p\/([^\/]+)\//.exec(location.pathname);
    return m ? m[1] : "";
  }

  /* Source tag recorded with the signup (utm_medium = placement type, utm_campaign = placement). */
  function sourceFor(box) {
    var kind = box.getAttribute("data-la-signup") || "page";
    if (kind === "gate") {
      var pdf = safePdf(new URLSearchParams(location.search).get("pdf"));
      return { medium: "report-download", campaign: "report-" + (pdf ? reportSlugFromPdf(pdf) : "unknown") };
    }
    if (kind === "post") {
      var slug = box.getAttribute("data-source") || currentPostSlug() || "unknown";
      return { medium: "post-signup", campaign: "post-" + slugify(slug) };
    }
    if (kind === "home") return { medium: "homepage-signup", campaign: "homepage" };
    if (kind === "subscribe") return { medium: "subscribe-page", campaign: "subscribe-page" };
    return { medium: "site-signup", campaign: kind };
  }

  function attribution(src) {
    var q = new URLSearchParams(location.search);
    var out = {
      utm_source: q.get("utm_source") || "lion-alpha.com",
      utm_medium: src.medium,
      utm_campaign: src.campaign,
      utm_content: location.pathname
    };
    if (q.get("utm_source")) out.utm_content = location.pathname + " (incoming utm_medium=" + (q.get("utm_medium") || "") + ")";
    return out;
  }

  var uid = 0;
  function el(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function formMarkup(opts) {
    uid += 1;
    var id = "la-email-" + uid;
    var cid = "la-consent-" + uid;
    return (
      '<form class="la-form" novalidate>' +
        '<div class="la-row">' +
          '<label class="la-sr" for="' + id + '">Email address</label>' +
          '<input class="la-email" id="' + id + '" type="email" name="email" autocomplete="email" inputmode="email" placeholder="Your email address" required>' +
          '<button class="la-btn" type="submit">' + esc(opts.button) + '</button>' +
        '</div>' +
        '<label class="la-consent" for="' + cid + '">' +
          '<input type="checkbox" id="' + cid + '" name="consent" required>' +
          '<span>' + esc(CONSENT_TEXT) + '</span>' +
        '</label>' +
        '<p class="la-privacy">We store your email with our newsletter service, Beehiiv, and use it for Lion Alpha emails. See our <a href="/privacy-policy/">Privacy Policy</a>.</p>' +
        '<p class="la-error" role="alert" hidden></p>' +
      '</form>'
    );
  }

  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  }

  /* Submit to Beehiiv. Resolves "ok", "challenge" or "error". */
  function submitToBeehiiv(email, attr) {
    var fd = new FormData();
    fd.set("email", email);
    fd.set("sent_from_orchid", "true");
    fd.set("double_opt", "false");
    fd.set("is_js_enabled", "true");
    fd.set("subscribe_success_message", "Subscribed!");
    fd.set("subscribe_error_message", "Oops, something went wrong.");
    Object.keys(attr).forEach(function (k) { fd.set(k, attr[k]); });
    var qs = new URLSearchParams(attr).toString();
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    return fetch(BEEHIIV + "/create?" + qs, {
      method: "POST",
      body: fd,
      headers: { "Accept": "application/json" },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      if (r.status === 403 || r.status === 429) return "challenge";
      if (!r.ok) return "error";
      return r.text().then(function (t) {
        try {
          var j = JSON.parse(t);
          if (j && (j.toast && j.toast.status === "error")) return "error";
          if (j && j.errors) return "error";
        } catch (e) {}
        return "ok";
      });
    }).catch(function () {
      clearTimeout(timer);
      return "challenge";
    });
  }

  function beehiivFrame(email, attr) {
    var q = new URLSearchParams(attr);
    if (email) q.set("email", email);
    var f = document.createElement("iframe");
    f.className = "la-bh-frame";
    f.title = "Lion Alpha signup form";
    f.src = BEEHIIV + "/subscribe?" + q.toString();
    f.loading = "lazy";
    return f;
  }

  function setupBox(box) {
    var kind = box.getAttribute("data-la-signup") || "page";
    var isGate = kind === "gate";
    var src = sourceFor(box);
    var attr = attribution(src);
    var pdf = null;
    var reportTitle = "";

    if (isGate) {
      var params = new URLSearchParams(location.search);
      pdf = safePdf(params.get("pdf"));
      reportTitle = params.get("title") || "";
    }

    var heading, sub, button;
    if (isGate) {
      heading = "Get the full report (PDF)";
      sub = "Enter your email to open the download. You will also receive Lion Alpha research if you tick the box below.";
      button = "Get the report";
    } else if (kind === "post") {
      heading = "Get Lion Alpha research in your inbox";
      sub = "The global-macro morning brief, built like a bank research note. Free.";
      button = "Subscribe";
    } else {
      heading = "Get Lion Alpha research in your inbox";
      sub = "The global-macro morning brief: rates, the Fed, volatility, credit, valuation and liquidity. Free.";
      button = "Subscribe";
    }

    box.classList.add("la-box", "la-box-" + kind);
    box.innerHTML =
      '<div class="la-inner">' +
        (isGate && pdf ? '<div class="la-kicker">LION ALPHA RESEARCH &middot; REPORT DOWNLOAD</div>' : '<div class="la-kicker">LION ALPHA RESEARCH</div>') +
        '<h2 class="la-heading">' + esc(heading) + '</h2>' +
        (isGate && pdf ? '<p class="la-report">' + esc(reportTitle || reportSlugFromPdf(pdf).replace(/-/g, " ")) + '</p>' : '') +
        '<p class="la-sub">' + esc(sub) + '</p>' +
        '<div class="la-body"></div>' +
      '</div>';
    var body = box.querySelector(".la-body");

    if (isGate && !pdf) {
      body.innerHTML = '<p class="la-error">This download link is not valid. Please open the report from its article on <a href="/archive/">lion-alpha.com</a>.</p>';
      return;
    }

    function downloadMarkup() {
      if (!isGate) return "";
      return '<a class="la-btn la-download" href="' + esc(pdf) + '" target="_blank" rel="noopener">Download the report (PDF)</a>';
    }

    function showDone(already) {
      if (isGate) {
        body.innerHTML =
          '<p class="la-success">' + (already ? "You are signed up. Your report is ready." : "Thank you. Your report is ready.") + '</p>' +
          '<p>' + downloadMarkup() + '</p>';
        var a = body.querySelector(".la-download");
        if (a && !already) { try { a.focus(); } catch (e) {} }
      } else {
        body.innerHTML = '<p class="la-success">Thank you for subscribing to Lion Alpha research.</p>';
      }
    }

    var stored = readStore();
    if (stored && stored.ok) {
      showDone(true);
      return;
    }

    body.innerHTML = formMarkup({ button: button });
    var form = body.querySelector("form");
    var emailInput = form.querySelector(".la-email");
    var consent = form.querySelector('input[name="consent"]');
    var err = form.querySelector(".la-error");
    var btn = form.querySelector(".la-btn");

    function showError(msg) {
      err.textContent = msg;
      err.hidden = false;
    }

    function showFallback(email) {
      var wrap = el('<div class="la-fallback"></div>');
      wrap.innerHTML =
        '<p class="la-fallback-text">One more step: if a verification check appears below, complete it to finish your signup' +
        (isGate ? ', then open your report.' : '.') + '</p>';
      var frameName = "la-bh-target-" + (++uid);
      var holder = document.createElement("div");
      wrap.appendChild(holder);
      var f = document.createElement("iframe");
      f.className = "la-bh-frame";
      f.title = "Lion Alpha signup confirmation";
      f.name = frameName;
      holder.appendChild(f);

      var pf = document.createElement("form");
      pf.method = "post";
      pf.action = BEEHIIV + "/create?" + new URLSearchParams(attr).toString();
      pf.target = frameName;
      pf.style.display = "none";
      var fields = {
        email: email,
        sent_from_orchid: "true",
        double_opt: "false",
        subscribe_success_message: "Subscribed!",
        subscribe_error_message: "Oops, something went wrong."
      };
      Object.keys(attr).forEach(function (k) { fields[k] = attr[k]; });
      Object.keys(fields).forEach(function (k) {
        var i = document.createElement("input");
        i.type = "hidden";
        i.name = k;
        i.value = fields[k];
        pf.appendChild(i);
      });
      wrap.appendChild(pf);

      var label = isGate ? "Continue to the report" : "Finish";
      var cont = el('<p class="la-continue"><button type="button" class="la-btn">' + label + '</button></p>');
      wrap.appendChild(cont);
      var note = el('<p class="la-privacy">Press this once the form above shows that you are subscribed, or after completing any verification check.</p>');
      wrap.appendChild(note);
      cont.querySelector("button").addEventListener("click", function () {
        writeStore({ ok: true, at: new Date().toISOString(), source: src.campaign, via: "beehiiv-form" });
        showDone(false);
      });
      body.innerHTML = "";
      body.appendChild(wrap);
      pf.submit();
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      err.hidden = true;
      var email = (emailInput.value || "").trim();
      if (!validEmail(email)) { showError("Please enter a valid email address."); emailInput.focus(); return; }
      if (!consent.checked) { showError("Please tick the box to agree to receive Lion Alpha emails."); consent.focus(); return; }
      btn.disabled = true;
      btn.textContent = "Sending...";
      submitToBeehiiv(email, attr).then(function (result) {
        if (result === "ok") {
          writeStore({ ok: true, at: new Date().toISOString(), source: src.campaign, via: "form" });
          showDone(false);
        } else if (result === "challenge") {
          showFallback(email);
        } else {
          btn.disabled = false;
          btn.textContent = button;
          showError("We could not complete the signup. Please check the email address and try again.");
        }
      });
    });
  }

  /* Point every report PDF link on the site to the download gate. */
  function gateLinks() {
    var links = document.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var href = a.getAttribute("href") || "";
      var path = href;
      if (path.indexOf("https://lion-alpha.com/") === 0) path = path.slice("https://lion-alpha.com".length);
      if (!/^\/?assets\/posts\/[^?#]+\.pdf([?#].*)?$/i.test(path)) continue;
      if (a.closest && a.closest(".la-box")) continue;
      var pdf = safePdf(path.split(/[?#]/)[0]);
      if (!pdf) continue;
      var slug = reportSlugFromPdf(pdf);
      a.setAttribute("href", "/download/?pdf=" + encodeURIComponent(pdf) + "&report=" + encodeURIComponent(slug));
      a.removeAttribute("target");
      a.setAttribute("data-la-gated", "true");
    }
  }

  function init() {
    gateLinks();
    var boxes = document.querySelectorAll("[data-la-signup]");
    for (var i = 0; i < boxes.length; i++) setupBox(boxes[i]);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
