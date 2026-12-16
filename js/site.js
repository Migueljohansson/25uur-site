/* 25uur — website-script (geen libraries, geen trackers) */

/* ---------- Instellingen (alleen hier aanpassen) ----------
   AFSPRAAK_URL  Adres van de eigen afsprakenplanner van 25uur, zonder / aan het eind. Twee vormen (vanzelf herkend):
                 1. De Google Apps Script-web-app (deploy/apps-script/): "https://script.google.com/macros/s/…/exec".
                    Dan: GET {URL}?pad=tijden&van=…&dagen=14 en POST {URL}?pad=boek met JSON als text/plain (geen
                    CORS-voorcontrole). Apps Script geeft altijd 200: { ok: false, fout: "bezet" } telt als 409.
                 2. De worker, bv. "https://worker.25uur.nl". De website gebruikt dan:
                   GET  {AFSPRAAK_URL}/afspraak/tijden?van=YYYY-MM-DD&dagen=14
                        → { tijden: [{ start, eind }], duur_min: 30, tijdzone: "Europe/Amsterdam" }
                   POST {AFSPRAAK_URL}/afspraak  (JSON: start, naam, bedrijf, email, telefoon?, doelgroep "zzp"|"personeel",
                        vak?, vraag?, lok (lokveld, leeg), t (ms invultijd))
                        → 201 { ok, start, ics_url, meet_url? } | 409 { fout: "bezet" } | 400/429 { fout }
                        (meet_url alleen als de Google Agenda van 25uur is gekoppeld: de link van het videogesprek)
                 Ingevuld = alle knoppen "Plan een kennismaking" gaan naar de planner onderaan (#gesprek).
                 Leeg = het aanvraagformulier ("we bellen je") als AANVRAAG_URL of CONTACT_MAIL is ingevuld,
                 en anders de planner met VOORBEELDtijden (duidelijk gelabeld; er wordt niets verstuurd).
   AANVRAAG_URL  Adres dat het aanvraagformulier ontvangt (POST, gewone formuliervelden:
                 naam, vak, contact, toestemming, pagina, plus website (lokval, leeg) en duur (ms)).
                 Leeg = het formulier opent een mail aan CONTACT_MAIL.
                 Eigen ingang van 25uur: "https://<WORKER_DOMEIN>/aanvraag" (worker/src/aanvraag.ts). Zet op de
                 worker AANVRAAG_HERKOMST op het adres van deze website (bv. "https://25uur.nl,https://www.25uur.nl").
                 De aanvraag komt dan in Beheer → "Aanvragen via de website", met een melding aan de beheerder.
                 Stappen: INSTALLATIE.md, deel A ("Aanvraagformulier van de website").
                 Is AFSPRAAK_URL ook ingevuld, dan is dit formulier de terugval als de agenda niet te laden is.
   CONTACT_MAIL  E-mailadres van 25uur, bv. "hallo@25uur.nl".
   TELLER_URL    Adres van een bezoekersteller zonder cookies (POST met een klein JSON-bericht:
                 pagina, verwijzende site, campagne). Leeg = er wordt niets geladen of verstuurd.
                 Kies een teller die geen cookies zet en geen IP-adressen bewaart (zie privacy.html).
   BEDRIJF       Gegevens van 25uur voor de voet en het slotblok, op ELKE pagina met dit script (één bron):
                 kvk, btw, adres, telefoon (bv. "06 12345678"). Leeg = dat stukje staat niet in beeld (geen "volgt").
                 Het e-mailadres is CONTACT_MAIL.
   Advies bij de installatie: vul AFSPRAAK_URL én AANVRAAG_URL in. Dan kiest de bezoeker een moment in de agenda,
   of laat hij zijn nummer achter ("Liever gebeld worden?"). Is niets ingevuld, dan staat er het formulier met
   bovenaan "Voorbeeld: dit formulier verstuurt nog niets" (geen verzonnen tijden). */
const AFSPRAAK_URL = "https://script.google.com/macros/s/AKfycbzDatyEtEtHZ0rTEdFjZXWVTtpxguwIzuuDz2PcRuPZTjxauAosstxP0FxU7BTMsc8o/exec"; // Apps Script-web-app "25uur agenda" (deploy/apps-script)
const AANVRAAG_URL = "";
const CONTACT_MAIL = "info@25uur.nl";
const TELLER_URL = "";
const BEDRIJF = { kvk: "83045961", btw: "", adres: "", telefoon: "" };

/* Adressen van de afsprakenplanner: worker (/afspraak/…) of Google Apps Script (?pad=…), vanzelf herkend.
   Tussen de merktekens: getest in app/lib/afspraak-url.test.ts. */
/* afspraak-url:begin */
function afspraakIsAppsScript(basis) { return /^https:\/\/script\.google\.com\/(?:a\/)?macros\//.test(basis); }
function afspraakUrl(basis, soort, van, dagen) {
  if (afspraakIsAppsScript(basis)) return basis + (soort === "tijden" ? "?pad=tijden&van=" + van + "&dagen=" + dagen : "?pad=boek");
  return soort === "tijden" ? basis + "/afspraak/tijden?van=" + van + "&dagen=" + dagen : basis + "/afspraak";
}
function afspraakPostKoppen(basis) {
  // Apps Script: text/plain, dan is er geen CORS-voorcontrole (die kan Apps Script niet beantwoorden).
  return afspraakIsAppsScript(basis) ? { "Content-Type": "text/plain;charset=utf-8" } : { "Content-Type": "application/json", Accept: "application/json" };
}
/* afspraak-url:eind */

(function () {
  "use strict";

  var doc = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var fmt = function (n) { return Math.round(n).toLocaleString("nl-NL"); };
  var esc = function (t) { var d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML; };

  /* ---------- Doelgroep: "Ik werk alleen" (zzp) of "Ik heb personeel" ----------
     De keuze staat in radio's (#doel-zzp / #doel-personeel); CSS toont met :has() het juiste blok, ook zonder JS.
     Hier: html[data-doelgroep] als terugval voor oudere browsers, en de keuze onthouden in deze sessie. */
  var doelLuisteraars = [];
  var doelgroep = "zzp";
  function zetDoel(v, stil) {
    doelgroep = v === "personeel" ? "personeel" : "zzp";
    doc.setAttribute("data-doelgroep", doelgroep);
    $$('input[name="doelgroep"]').forEach(function (r) { r.checked = r.value === doelgroep; });
    try { sessionStorage.setItem("25uur-doelgroep", doelgroep); } catch (e) { /* privémodus */ }
    if (!stil) doelLuisteraars.forEach(function (f) { f(doelgroep); });
  }
  (function () {
    var bewaard = null;
    try { bewaard = sessionStorage.getItem("25uur-doelgroep"); } catch (e) { /* privémodus */ }
    var gekozen = $('input[name="doelgroep"]:checked');
    zetDoel(bewaard || (gekozen ? gekozen.value : "zzp"), true);
    if (bewaard) doc.setAttribute("data-doel-gekozen", "1");
    $$('input[name="doelgroep"]').forEach(function (r) { r.addEventListener("change", function () { if (r.checked) zetDoel(r.value); }); });
    // Wisselen tussen "Ik werk alleen" en "Ik heb personeel" laat de pagina NOOIT verspringen: de knop die je
    // aanklikt blijft op dezelfde plek staan. Alleen de keuze bovenaan brengt je daarna naar jouw stuk.
    $$('label[for="doel-zzp"], label[for="doel-personeel"]').forEach(function (l) {
      l.addEventListener("click", function (ev) {
        ev.preventDefault();
        var v = l.getAttribute("for") === "doel-personeel" ? "personeel" : "zzp";
        var voor = l.getBoundingClientRect().top;
        // De kop bovenaan ("Jouw bedrijf krijgt er een kantoor bij") wordt met "Ik heb personeel" soms een regel langer.
        // Stond die kop volledig in beeld, dan blijft hij dat: nooit onder de vaste menubalk schuiven.
        var kop = l.closest(".hero") ? $("#hero-title") : null;
        var balk = $(".site-header");
        var onderBalk = function () { return balk ? balk.getBoundingClientRect().bottom : 0; };
        var kopInBeeld = !!kop && kop.getBoundingClientRect().top >= onderBalk() - 1;
        doc.setAttribute("data-doel-gekozen", "1");
        zetDoel(v);
        // Houd de aangeklikte knop op zijn plek, ook terwijl de inhoud erboven nog van hoogte verandert.
        if (!l.classList.contains("doel__optie")) {
          var tot = performance.now() + 900;
          (function vast() {
            var d = l.getBoundingClientRect().top - voor;
            if (kopInBeeld) d = Math.min(d, kop.getBoundingClientRect().top - onderBalk() - 8);
            if (d < 0 && kopInBeeld && window.scrollY <= 0) d = 0;
            if (Math.abs(d) > 0.5) window.scrollBy({ top: d, behavior: "instant" });
            if (performance.now() < tot) requestAnimationFrame(vast);
          })();
        }
        if (l.classList.contains("doel__optie")) {
          var doelEl = $("#probleem-title");
          if (doelEl) setTimeout(function () { doelEl.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); }, 60);
        }
      });
    });
  })();

  /* ---------- Afspraak-knoppen, planner en aanvraagformulier ---------- */
  var booking = $("[data-booking]");
  var aanvraag = booking ? $("[data-aanvraag]", booking) : null;
  var plannerEl = booking ? $("[data-planner]", booking) : null;
  var soonBox = booking ? $("[data-booking-binnenkort]", booking) : null;
  // Echt versturen kan met AANVRAAG_URL of CONTACT_MAIL (formulier) en met AFSPRAAK_URL (planner).
  var formulierEcht = !!(AANVRAAG_URL || CONTACT_MAIL) && !!aanvraag;
  var plannerModus = plannerEl && AFSPRAAK_URL ? "echt" : null;
  // Niets ingevuld: het formulier, met vooraf (niet pas na versturen) de melding dat het een voorbeeld is.
  var formulierVoorbeeld = !!aanvraag && !formulierEcht && !plannerModus;
  var formulierAan = formulierEcht || formulierVoorbeeld;
  function toonFormulier() {
    if (!formulierAan) return false;
    if (plannerEl) plannerEl.hidden = true;
    aanvraag.hidden = false;
    if (soonBox) soonBox.hidden = true;
    return true;
  }
  function toonPlanner() {
    if (!plannerModus) return;
    if (aanvraag) aanvraag.hidden = true;
    plannerEl.hidden = false;
    if (soonBox) soonBox.hidden = true;
  }
  // Welke tekst past: met agenda "Kies een moment", zonder agenda "we bellen je binnen één werkdag" (CSS: [data-boeking-toon]).
  doc.setAttribute("data-boeking", plannerModus ? "agenda" : "bellen");
  if (booking) {
    if (plannerModus) toonPlanner();
    else if (formulierAan) toonFormulier();
    if (formulierVoorbeeld) { var vb = $("[data-aanvraag-voorbeeld]", aanvraag); if (vb) vb.hidden = false; booking.classList.add("is-voorbeeld"); }
  }

  // Vaste, rustige knop onderin op de telefoon: verschijnt na de kop, verdwijnt bij de afspraakplek.
  var vasteKnop = null;
  if (booking && document.body.classList) {
    vasteKnop = document.createElement("a");
    vasteKnop.className = "vaste-knop";
    vasteKnop.href = "#gesprek";
    vasteKnop.setAttribute("data-cta", "");
    vasteKnop.innerHTML = ($("#doel-personeel") ? '<span data-doel="zzp">Plan een kennismaking</span><span data-doel="personeel">Plan een gesprek over je bedrijf</span>' : "Plan een kennismaking") + ' <svg width="18" height="18" aria-hidden="true"><use href="#i-arrow"/></svg>';
    document.body.appendChild(vasteKnop);
    // Op de telefoon staat de knop in de bovenbalk dan uit: er staat nooit meer dan één kennismakingsknop in beeld (CSS).
    doc.classList.add("heeft-vaste-knop");
  }

  $$("[data-cta]").forEach(function (a) {
    a.addEventListener("click", function () {
      if (!booking) return;
      booking.classList.remove("is-flash");
      setTimeout(function () {
        booking.classList.add("is-flash");
        var eerste = null;
        if (plannerModus && !plannerEl.hidden) eerste = $(".pl-dag:not([disabled])", plannerEl);
        else if (formulierAan && !aanvraag.hidden) eerste = $("input:not([type=hidden]):not([tabindex='-1'])", aanvraag);
        (eerste || booking).focus({ preventScroll: true });
      }, reduce ? 0 : 650);
    });
  });
  if (formulierAan) zetFormulierOp(aanvraag);

  function zetFormulierOp(form) {
    var velden = {
      naam: $("[name=naam]", form), vak: $("[name=vak]", form),
      contact: $("[name=contact]", form), toestemming: $("[name=toestemming]", form)
    };
    var lokval = $("[name=website]", form);
    var samenvatting = $("[data-aanvraag-fout]", form);
    var knop = $("button[type=submit]", form);
    var klaar = $("[data-aanvraag-klaar]", booking);
    var uitleg = $("[data-aanvraag-hoe]", form);
    var privacyHref = (form.getAttribute("data-privacy") || "privacy.html");
    var getoondOp = Date.now(); /* spamfilter zonder captcha: een mens doet er een paar seconden over */
    if (uitleg) {
      uitleg.textContent = AANVRAAG_URL
        ? "Je aanvraag gaat rechtstreeks naar 25uur. We gebruiken je gegevens alleen om contact met je op te nemen."
        : CONTACT_MAIL ? "Na het versturen opent je mailprogramma met je aanvraag erin. Die mail verstuur je zelf." : "";
      uitleg.hidden = !uitleg.textContent;
    }
    // Planner staat aan: "Liever een moment kiezen?" terug naar de agenda.
    if (plannerModus && !$("[data-naar-planner]", form)) {
      var terug = document.createElement("button");
      terug.type = "button"; terug.className = "booking__wissel"; terug.setAttribute("data-naar-planner", "");
      terug.textContent = "Liever zelf een moment kiezen?";
      terug.addEventListener("click", function () { toonPlanner(); var d = $(".pl-dag:not([disabled])", plannerEl); if (d) d.focus(); });
      form.appendChild(terug);
    }
    var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    function cijfers(t) { return (t.match(/\d/g) || []).length; }
    function controleer(naam) {
      var el = velden[naam], w = el.type === "checkbox" ? el.checked : el.value.trim(), fout = "";
      if (naam === "naam" && w.length < 2) fout = "Vul je naam in.";
      if (naam === "vak" && w.length < 2) fout = "Vul je vak in, bijvoorbeeld schilder.";
      if (naam === "contact") {
        if (!w) fout = "Vul je telefoonnummer in, zodat we je kunnen bellen.";
        else if (!(/^[+\d][\d\s().-]*$/.test(w) && cijfers(w) >= 10 && cijfers(w) <= 15)) fout = "Dit lijkt geen telefoonnummer. Kijk het even na.";
      }
      if (naam === "toestemming" && !w) fout = "Zet het vinkje. Anders mogen we geen contact met je opnemen.";
      var box = document.getElementById(el.id + "-fout");
      if (box) { box.textContent = fout; box.hidden = !fout; }
      if (fout) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
      return !fout;
    }
    Object.keys(velden).forEach(function (k) {
      var el = velden[k];
      el.addEventListener(el.type === "checkbox" ? "change" : "blur", function () { if (el.hasAttribute("aria-invalid") || (el.type !== "checkbox" && el.value.trim())) controleer(k); });
      el.addEventListener("input", function () { if (el.hasAttribute("aria-invalid")) controleer(k); });
    });
    function toonKlaar(html) {
      form.hidden = true;
      if (!klaar) return;
      klaar.innerHTML = html;
      klaar.hidden = false;
      klaar.focus({ preventScroll: true });
      booking.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
    function esc(t) { var d = document.createElement("div"); d.textContent = t; return d.innerHTML; }
    function mailLink() { return CONTACT_MAIL ? '<a href="mailto:' + esc(CONTACT_MAIL) + '">' + esc(CONTACT_MAIL) + "</a>" : ""; }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var fouten = Object.keys(velden).filter(function (k) { return !controleer(k); });
      if (fouten.length) {
        samenvatting.textContent = fouten.length === 1 ? "Eén veld is nog niet goed ingevuld. Kijk hieronder." : fouten.length + " velden zijn nog niet goed ingevuld. Kijk hieronder.";
        samenvatting.hidden = false;
        velden[fouten[0]].focus();
        return;
      }
      samenvatting.hidden = true;
      var d = { naam: velden.naam.value.trim(), vak: velden.vak.value.trim(), contact: velden.contact.value.trim() };
      if (lokval && lokval.value) { toonKlaar("<p><b>Dank je!</b> We nemen contact met je op.</p>"); return; }
      if (formulierVoorbeeld) { toonKlaar("<p><b>Voorbeeld:</b> er is niets verstuurd. Zodra de agenda is aangesloten, krijg je hier de bevestiging en bellen we je binnen één werkdag om een moment te kiezen.</p>"); return; }
      if (AANVRAAG_URL) {
        knop.disabled = true;
        var oud = knop.innerHTML; knop.textContent = "Bezig met versturen…";
        var body = new URLSearchParams({ naam: d.naam, vak: d.vak, contact: d.contact, toestemming: "ja", pagina: location.pathname, website: lokval ? lokval.value : "", duur: String(Date.now() - getoondOp) });
        fetch(AANVRAAG_URL, { method: "POST", body: body, credentials: "omit", headers: { Accept: "application/json" } })
          .then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
            toonKlaar("<p><b>Dank je, " + esc(d.naam) + "!</b> Je aanvraag is binnen. We bellen je binnen één werkdag via " + esc(d.contact) + " om een moment af te spreken.</p>");
          })
          .catch(function () {
            knop.disabled = false; knop.innerHTML = oud;
            samenvatting.innerHTML = "Versturen lukte niet. Probeer het zo nog eens" + (CONTACT_MAIL ? ", of mail ons op " + mailLink() : "") + ".";
            samenvatting.hidden = false;
            samenvatting.focus && samenvatting.focus();
          });
        return;
      }
      var onderwerp = "Aanvraag gratis gesprek: " + d.naam + " (" + d.vak + ")";
      var tekst = "Naam: " + d.naam + "\nVak: " + d.vak + "\nTelefoon: " + d.contact + "\nVia pagina: " + location.pathname +
        "\n\nIk vind het goed dat 25uur mijn gegevens gebruikt om contact met mij op te nemen over dit gesprek.";
      window.location.href = "mailto:" + CONTACT_MAIL + "?subject=" + encodeURIComponent(onderwerp) + "&body=" + encodeURIComponent(tekst);
      toonKlaar("<p><b>Je mailprogramma opent nu</b> met je aanvraag erin. Verstuur die mail, dan nemen we contact met je op.</p><p>Opent er niets? Mail dan naar " + mailLink() + ". Lees ook onze <a href=\"" + esc(privacyHref) + "\">privacyverklaring</a>.</p>");
    });
  }

  /* ---------- Gegevens van 25uur (KvK, btw, adres, contact): één bron, BEDRIJF en CONTACT_MAIL hierboven ----------
     Leeg = het element blijft verborgen. Nooit "volgt" in beeld. */
  (function () {
    var label = { kvk: "KvK ", btw: "Btw ", adres: "" };
    $$("[data-bedrijf]").forEach(function (e) {
      var k = e.getAttribute("data-bedrijf"), w = BEDRIJF[k];
      if (!w) { e.hidden = true; return; }
      e.textContent = (label[k] || "") + w; e.hidden = false;
    });
    var delen = [];
    if (CONTACT_MAIL) delen.push('<a href="mailto:' + esc(CONTACT_MAIL) + '">' + esc(CONTACT_MAIL) + "</a>");
    if (BEDRIJF.telefoon) delen.push('<a href="tel:' + esc(BEDRIJF.telefoon.replace(/[^\d+]/g, "")) + '">' + esc(BEDRIJF.telefoon) + "</a>");
    $$("[data-bedrijf-contact]").forEach(function (e) {
      if (!delen.length) { e.hidden = true; return; }
      e.innerHTML = (e.classList.contains("booking__contact") ? "Liever direct contact? " : "") + delen.join(" · ");
      e.hidden = false;
    });
  })();

  /* ---------- Bezoekersteller zonder cookies (alleen als TELLER_URL is ingevuld) ---------- */
  (function () {
    if (!TELLER_URL || !window.fetch) return;
    if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
    var q = new URLSearchParams(location.search);
    var van = "";
    try { var r = document.referrer ? new URL(document.referrer) : null; if (r && r.host !== location.host) van = r.host; } catch (e) { /* geen bron */ }
    var bericht = {
      pagina: location.pathname,
      van: van,
      bron: q.get("utm_source") || "",
      medium: q.get("utm_medium") || "",
      campagne: q.get("utm_campaign") || "",
      scherm: window.innerWidth < 700 ? "telefoon" : "groot"
    };
    try {
      fetch(TELLER_URL, { method: "POST", body: JSON.stringify(bericht), headers: { "Content-Type": "text/plain" }, keepalive: true, credentials: "omit", mode: "no-cors", referrerPolicy: "no-referrer" }).catch(function () {});
    } catch (e) { /* teller is niet belangrijk */ }
  })();

  /* ---------- Header, voortgang, menu ---------- */
  var header = $(".site-header");
  var bar = $(".progress span");
  var menuBtn = $(".menu-btn");
  var menu = $("#menu");

  function closeMenu() {
    if (!menu) return;
    menu.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", "Menu openen");
  }
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () {
      var open = !menu.classList.contains("is-open");
      menu.classList.toggle("is-open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.setAttribute("aria-label", open ? "Menu sluiten" : "Menu openen");
    });
    $$("a", menu).forEach(function (a) { a.addEventListener("click", closeMenu); });
    document.addEventListener("keydown", function (e) {
      if (!menu.classList.contains("is-open")) return;
      if (e.key === "Escape") { closeMenu(); menuBtn.focus(); return; }
      // Toetsenbord: het menu staat in de code vóór de knop. Tab vanaf de knop gaat dus het menu in,
      // en na de laatste link terug naar de knop (de focus blijft in het open menu).
      if (e.key !== "Tab") return;
      var links = $$("a", menu);
      if (!links.length) return;
      var eerste = links[0], laatste = links[links.length - 1];
      if (document.activeElement === menuBtn && !e.shiftKey) { e.preventDefault(); eerste.focus(); }
      else if (document.activeElement === laatste && !e.shiftKey) { e.preventDefault(); menuBtn.focus(); }
      else if (document.activeElement === eerste && e.shiftKey) { e.preventDefault(); menuBtn.focus(); }
    });
    // Tik naast het menu: dicht. Groter scherm (menu staat dan in de balk): ook dicht.
    document.addEventListener("click", function (e) {
      if (menu.classList.contains("is-open") && !menu.contains(e.target) && !menuBtn.contains(e.target)) closeMenu();
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 1040 && menu.classList.contains("is-open")) closeMenu();
    });
  }

  // Actieve sectie in het menu
  var navLinks = $$(".nav a");
  var navTargets = navLinks.map(function (a) {
    var h = a.getAttribute("href") || "";
    return h.charAt(0) === "#" && h.length > 1 ? document.getElementById(h.slice(1)) : null;
  });

  /* ---------- Scroll-effecten ---------- */
  var device = $("[data-tilt]");
  var hero = $(".hero");
  var steps3 = $("[data-steps3]");
  var ticking = false;

  function onScroll() {
    var y = window.scrollY;
    var vh = window.innerHeight;
    var max = document.documentElement.scrollHeight - vh;
    if (header) header.classList.toggle("is-scrolled", y > 10);
    if (bar) bar.style.setProperty("--p", max > 0 ? (y / max).toFixed(4) : 0);

    // 11 dec 2026: het dashboard staat altijd recht en op volle breedte (geen kanteling meer; eigenaar vond het half af ogen).
    if (steps3) {
      var s = steps3.getBoundingClientRect();
      var lp = Math.min(1, Math.max(0, (vh * 0.8 - s.top) / (s.height + vh * 0.3)));
      steps3.style.setProperty("--line-p", reduce ? 1 : lp.toFixed(3));
    }
    // actieve menulink
    var cur = -1;
    navTargets.forEach(function (t, i) {
      if (t && t.getBoundingClientRect().top < vh * 0.4) cur = i;
    });
    navLinks.forEach(function (a, i) {
      var on = i === cur && navTargets[i].getBoundingClientRect().bottom > vh * 0.4;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    updateStory();
    ticking = false;
  }
  function requestTick() {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }
  window.addEventListener("scroll", requestTick, { passive: true });
  window.addEventListener("resize", requestTick);

  /* ---------- Verschijnen bij scrollen ---------- */
  $$("[data-split]").forEach(function (el) {
    var i = 0;
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
            var w = document.createElement("span");
            w.className = "w";
            var inner = document.createElement("span");
            inner.textContent = part;
            inner.style.setProperty("--i", i++);
            w.appendChild(inner);
            frag.appendChild(w);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1) {
          walk(child);
        }
      });
    };
    walk(el);
  });

  var revealEls = $$("[data-reveal], [data-split]");
  // Alles in de hero staat meteen in beeld: niet wachten op de observer, zodat de kop binnen 1 seconde staat.
  var heroEls = revealEls.filter(function (el) { return el.closest(".hero"); });
  revealEls = revealEls.filter(function (el) { return !el.closest(".hero"); });
  requestAnimationFrame(function () { requestAnimationFrame(function () { heroEls.forEach(function (el) { el.classList.add("is-in"); }); }); });
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- Tellers ---------- */
  var counters = $$("[data-count-to]");
  function runCount(el) {
    var to = parseFloat(el.getAttribute("data-count-to"));
    if (reduce) { el.textContent = fmt(to); return; }
    var start = null, dur = 1400;
    function step(t) {
      if (!start) start = t;
      var k = Math.min(1, (t - start) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(to * e);
      if (k < 1) requestAnimationFrame(step);
    }
    el.textContent = "0";
    requestAnimationFrame(step);
  }
  if ("IntersectionObserver" in window) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { runCount(e.target); cio.unobserve(e.target); }
      });
    }, { threshold: 0.6 });
    counters.forEach(function (c) { cio.observe(c); });
  }

  /* ---------- Klok: jouw dag heeft nu 25 uur ---------- */
  var clocks = $$("[data-clock25]");
  var pill = $(".pill");
  var sec = 24 * 3600 + 59 * 60 + 50;
  var pad = function (n) { return String(n).padStart(2, "0"); };
  function renderClock() {
    var s = sec % (26 * 3600);
    var txt = pad(Math.floor(s / 3600)) + ":" + pad(Math.floor((s % 3600) / 60)) + ":" + pad(s % 60);
    clocks.forEach(function (c) { c.textContent = txt; });
    if (pill) pill.classList.toggle("is-25", s >= 25 * 3600 && s < 25 * 3600 + 6);
  }
  renderClock();
  setInterval(function () { sec++; if (sec >= 26 * 3600) sec = 24 * 3600 + 59 * 60 + 50; renderClock(); }, 1000);

  /* ---------- Wijzerplaat met 25 uur ---------- */
  $$("[data-dial]").forEach(function (host) {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 1000 1000");
    var defs = '<defs><linearGradient id="dg' + Math.random().toString(36).slice(2, 6) + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B7CFF"/><stop offset="1" stop-color="#7DD3FC"/></linearGradient></defs>';
    var g = '<g class="dial__spin">';
    g += '<circle cx="500" cy="500" r="470" fill="none" stroke="rgba(185,176,255,.10)" stroke-width="1"/>';
    g += '<circle cx="500" cy="500" r="400" fill="none" stroke="rgba(185,176,255,.07)" stroke-width="1"/>';
    for (var i = 0; i < 25; i++) {
      var a = (i / 25) * Math.PI * 2 - Math.PI / 2;
      var last = i === 24;
      var r1 = last ? 420 : 438, r2 = 470;
      var x1 = 500 + Math.cos(a) * r1, y1 = 500 + Math.sin(a) * r1;
      var x2 = 500 + Math.cos(a) * r2, y2 = 500 + Math.sin(a) * r2;
      g += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + (last ? "#7DD3FC" : "rgba(185,176,255,.32)") + '" stroke-width="' + (last ? 4 : 1.5) + '" stroke-linecap="round"/>';
      for (var m = 1; m < 4; m++) {
        var b = ((i + m / 4) / 25) * Math.PI * 2 - Math.PI / 2;
        g += '<line x1="' + (500 + Math.cos(b) * 456).toFixed(1) + '" y1="' + (500 + Math.sin(b) * 456).toFixed(1) + '" x2="' + (500 + Math.cos(b) * 470).toFixed(1) + '" y2="' + (500 + Math.sin(b) * 470).toFixed(1) + '" stroke="rgba(185,176,255,.14)" stroke-width="1"/>';
      }
    }
    // het 25e uur: oplichtende boog
    var a0 = (24 / 25) * Math.PI * 2 - Math.PI / 2, a1 = Math.PI * 1.5;
    g += '<path d="M' + (500 + Math.cos(a0) * 470).toFixed(1) + " " + (500 + Math.sin(a0) * 470).toFixed(1) + " A470 470 0 0 1 " + (500 + Math.cos(a1) * 470).toFixed(1) + " " + (500 + Math.sin(a1) * 470).toFixed(1) + '" fill="none" stroke="#7DD3FC" stroke-width="3" stroke-linecap="round" style="filter:drop-shadow(0 0 10px #7DD3FC)"/>';
    g += "</g>";
    g += '<g class="dial__hand"><line x1="500" y1="500" x2="500" y2="90" stroke="rgba(125,211,252,.35)" stroke-width="1.2"/><circle cx="500" cy="90" r="4" fill="#7DD3FC"/></g>';
    svg.innerHTML = defs + g;
    host.appendChild(svg);
    // Buiten beeld staat de klok stil: een draaiende svg-groep kost elk beeld een layout (merkbaar op zwakke telefoons).
    if ("IntersectionObserver" in window) new IntersectionObserver(function (en) { host.classList.toggle("is-stil", !en[0].isIntersecting); }).observe(host);
  });

  /* ---------- Sterren/tijdsdeeltjes in de hero ---------- */
  var canvas = $(".hero__canvas");
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext("2d");
    var dots = [], W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), running = true, raf;
    function sizeCanvas() {
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(130, (W * H) / 9000));
      dots = [];
      for (var i = 0; i < n; i++) {
        dots.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.3 + 0.3, v: Math.random() * 0.25 + 0.05, t: Math.random() * Math.PI * 2, c: Math.random() < 0.25 ? "125,211,252" : (Math.random() < 0.5 ? "185,176,255" : "255,255,255") });
      }
      draw(0);
    }
    function draw(dt) {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        if (!reduce) { d.y -= d.v * dt * 0.06; d.t += dt * 0.0012; if (d.y < -4) { d.y = H + 4; d.x = Math.random() * W; } }
        var a = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(d.t));
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(" + d.c + "," + a.toFixed(3) + ")";
        ctx.fill();
      }
    }
    var last = 0;
    function loop(t) {
      var dt = last ? Math.min(50, t - last) : 16; last = t;
      draw(dt);
      if (running) raf = requestAnimationFrame(loop);
    }
    sizeCanvas();
    window.addEventListener("resize", function () { clearTimeout(canvas._t); canvas._t = setTimeout(sizeCanvas, 150); });
    if (!reduce && "IntersectionObserver" in window) {
      new IntersectionObserver(function (en) {
        running = en[0].isIntersecting;
        if (running) { last = 0; raf = requestAnimationFrame(loop); } else cancelAnimationFrame(raf);
      }).observe(hero);
    }
  }

  /* ---------- Het levende kantoor (voorbeeld-dashboard) ---------- */
  var desks = $$("[data-desk]");
  var tasks = [
    [["Antwoordt Lisa", "typt"], ["Vraagt een foto", "typt"], ["Vraag over planning", "typt"], ["Vraag naar Mark", "klaar"]],
    [["Offerte woonkamer", "rekent"], ["Offerte kozijnen klaar", "klaar"], ["Offerte trappenhuis", "rekent"]],
    [["Herinnert De Boer", "klaar"], ["Volgt Smit op", "schrijft"], ["Peters zegt ja", "klaar"]],
    [["Factuur Jansen klaar", "wacht op jou"], ["Factuur uit spraak", "schrijft"], ["Factuur Bakker weg", "klaar"]],
    [["Opname do 10:00", "plant"], ["Herinnering morgen", "klaar"], ["Verzet De Groot", "plant"]],
    [["Vraagt Bakker na", "schrijft"], ["Reviewlink Visser", "klaar"], ["Klacht naar Mark", "klaar"]]
  ];
  var idx = desks.map(function () { return 0; });
  var feedEl = $("[data-feed]");
  var feedPool = [
    ["Karel", "Nieuwe aanvraag beantwoord"], ["Olivia", "Offerte klaargezet voor jou"], ["Henk", "Herinnering verstuurd, dag 7"],
    ["Pieter", "Opname ingepland"], ["Karel", "Foto ontvangen van klant"], ["Rosa", "Reviewverzoek verstuurd"],
    ["Anne", "Factuur klaar voor jou"], ["Karel", "Vraag doorgezet naar Mark"]
  ];
  var feedI = 0;
  var clockNow = $("[data-clocknow]");
  var simMin = 21 * 60 + 47;
  var req = $("[data-kpi-req]");
  var approve = $("[data-approve]");
  var approveCount = $("[data-approve-count]");
  var waitKpi = $("[data-kpi-wait]");
  var simTick = 0, simRunning = true;

  function tickOffice() {
    if (!simRunning) return;
    simTick++;
    var d = Math.floor(Math.random() * desks.length);
    if (desks[d] && getComputedStyle(desks[d]).display !== "none") {
      idx[d] = (idx[d] + 1) % tasks[d].length;
      var t = tasks[d][idx[d]];
      var el = desks[d];
      var taskEl = $(".desk__task", el);
      taskEl.style.opacity = 0;
      setTimeout(function () {
        taskEl.textContent = t[0];
        $(".desk__state", el).textContent = t[1];
        taskEl.style.opacity = 1;
        var busy = t[1] !== "klaar" && t[1] !== "wacht op jou";
        el.classList.toggle("is-busy", busy);
        $(".desk__bar i", el).style.width = busy ? (25 + Math.random() * 55).toFixed(0) + "%" : "100%";
      }, 300);
    }
    // tijd loopt door
    simMin += 1;
    if (clockNow) clockNow.textContent = pad(Math.floor(simMin / 60) % 24) + ":" + pad(simMin % 60);
    // feed
    if (feedEl && simTick % 2 === 0) {
      var f = feedPool[feedI++ % feedPool.length];
      var li = document.createElement("li");
      li.innerHTML = "<time>" + pad(Math.floor(simMin / 60) % 24) + ":" + pad(simMin % 60) + "</time><b></b><span></span>";
      li.querySelector("b").textContent = f[0];
      li.querySelector("span").textContent = f[1];
      feedEl.insertBefore(li, feedEl.firstChild);
      while (feedEl.children.length > 4) feedEl.removeChild(feedEl.lastChild);
      if (req && f[1].indexOf("aanvraag") > -1) {
        req.textContent = String(parseInt(req.textContent, 10) + 1);
        req.classList.add("is-bump"); setTimeout(function () { req.classList.remove("is-bump"); }, 900);
      }
    }
    // goedkeuring: na een paar tikken keurt "Mark" de offerte goed, daarna komt er een nieuwe
    if (approve && simTick % 9 === 5) {
      approve.classList.add("is-done");
      if (approveCount) approveCount.textContent = "0";
      if (waitKpi) waitKpi.textContent = "0";
    } else if (approve && simTick % 9 === 0) {
      approve.classList.remove("is-done");
      if (approveCount) approveCount.textContent = "1";
      if (waitKpi) waitKpi.textContent = "1";
    }
  }
  desks.forEach(function (el, i) { var s = tasks[i][0][1]; el.classList.toggle("is-busy", s !== "klaar" && s !== "wacht op jou"); });
  if (!reduce && device) {
    var officeTimer = setInterval(tickOffice, 2200);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { simRunning = en[0].isIntersecting; }).observe(device);
    }
  }

  /* ---------- Een avond met je team: telefoon + vijf stappen (één scherm, geen lange scroll) ----------
     Tik op een stap: de telefoon toont dat moment. Zonder tikken loopt het vanzelf door zolang het in beeld is,
     maar niet bij "minder beweging"; na één tik blijft het staan waar jij het zet. */
  var story = $("[data-story]");
  var stepEls = $$(".how__step", story || document);
  var screens = $$("[data-screen]", story || document);
  var phoneTime = $("[data-phone-time]", story || document);
  var curScene = 1;
  function updateStory() { /* niet meer aan het scrollen gekoppeld */ }
  function setScene(n) {
    curScene = n;
    stepEls.forEach(function (s) {
      var aan = parseInt(s.getAttribute("data-step"), 10) === n;
      s.classList.toggle("is-on", aan);
      var b = $(".how__knop", s);
      if (b) b.setAttribute("aria-pressed", String(aan));
    });
    screens.forEach(function (s) { s.classList.toggle("is-on", parseInt(s.getAttribute("data-screen"), 10) === n); });
    var st = $('.how__step[data-step="' + n + '"]', story);
    if (phoneTime && st) phoneTime.textContent = st.getAttribute(doelgroep === "personeel" && st.hasAttribute("data-time-p") ? "data-time-p" : "data-time");
  }
  /* Elk telefoonscherm past: eerst alles tonen; past het niet, dan berichten met data-kan-weg weglaten (laagste
     nummer eerst). Het eerste bericht heeft nooit data-kan-weg, dus dat staat altijd heel in beeld. */
  function pasChatsIn() {
    $$(".phone .chat").forEach(function (chat) {
      if (!chat.offsetParent && getComputedStyle(chat.closest(".screen") || chat).display === "none") return; // verborgen doelgroep
      var kids = $$(":scope > *", chat);
      $$(".is-weg", chat).forEach(function (k) { k.classList.remove("is-weg"); });
      var cs = getComputedStyle(chat);
      var ruimte = chat.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      var gat = parseFloat(cs.rowGap) || 0;
      var hoog = function () {
        var z = kids.filter(function (k) { return !k.classList.contains("is-weg"); });
        return z.reduce(function (t, k) { return t + k.offsetHeight; }, 0) + Math.max(0, z.length - 1) * gat;
      };
      var weg = $$("[data-kan-weg]", chat)
        .sort(function (a, b) { return parseInt(a.getAttribute("data-kan-weg"), 10) - parseInt(b.getAttribute("data-kan-weg"), 10); });
      while (hoog() > ruimte + 0.5 && weg.length) weg.shift().classList.add("is-weg");
    });
  }
  pasChatsIn();
  window.addEventListener("resize", pasChatsIn);
  // Andere doelgroep: andere schermen op de telefoon (ander bedrijf). Tijd en inpassen opnieuw.
  doelLuisteraars.push(function () { if (stepEls.length) setScene(curScene); pasChatsIn(); });
  if (stepEls.length) setScene(curScene);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(pasChatsIn);

  if (story && stepEls.length) {
    var storyTimer = null, storyZelf = false;
    var storyStop = function () { clearInterval(storyTimer); storyTimer = null; };
    stepEls.forEach(function (s) {
      // Het hele blok is aanklikbaar (niet alleen de titel); toetsenbord via de knop erin.
      s.addEventListener("click", function (e) { if (e.target.closest("a")) return; storyZelf = true; storyStop(); setScene(parseInt(s.getAttribute("data-step"), 10)); });
    });
    if (!reduce && "IntersectionObserver" in window) {
      new IntersectionObserver(function (en) {
        if (en[0].isIntersecting && !storyZelf && !storyTimer) storyTimer = setInterval(function () { setScene(curScene % stepEls.length + 1); }, 6500);
        else if (!en[0].isIntersecting) storyStop();
      }, { threshold: 0.45 }).observe(story);
    }
  }

  /* ---------- Team per pakket ---------- */
  var tierBtns = $$("[data-tier-switch] button");
  var mates = $$("[data-crew] .mate");
  var tierStatus = $("[data-tier-status]");
  var tierText = {
    1: "In Solo werken 4 assistenten voor je.",
    2: "In Plus werken 8 assistenten voor je.",
    3: "In Pro werken 12 assistenten voor je.",
    4: "In HQ werken alle 16 assistenten voor je, en je maakt je eigen assistent erbij."
  };
  function setTier(t) {
    tierBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-tier") === String(t))); });
    mates.forEach(function (m) { m.classList.toggle("is-off", parseInt(m.getAttribute("data-tier"), 10) > t); });
    if (tierStatus) tierStatus.textContent = tierText[t];
  }
  tierBtns.forEach(function (b) { b.addEventListener("click", function () { setTier(parseInt(b.getAttribute("data-tier"), 10)); }); });
  if (tierBtns.length) setTier(2);

  /* ---------- Tabs (overzicht + vak-kiezer) ---------- */
  $$("[data-tabs]").forEach(function (box) {
    var tabs = $$('[role="tab"]', box);
    var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute("aria-controls")); });
    function select(i, focus) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        if (on) { panels[j].hidden = false; panels[j].classList.remove("is-entering"); void panels[j].offsetWidth; panels[j].classList.add("is-entering", "is-shown"); }
        else { panels[j].hidden = true; panels[j].classList.remove("is-shown"); }
      });
      if (focus) {
        tabs[i].focus();
        if (tabs[i].scrollIntoView) tabs[i].scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
      }
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { select(i, false); });
      t.addEventListener("keydown", function (e) {
        var n = null;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % tabs.length;
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + tabs.length) % tabs.length;
        if (e.key === "Home") n = 0;
        if (e.key === "End") n = tabs.length - 1;
        if (n !== null) { e.preventDefault(); select(n, true); }
      });
    });
    select(0, false);
    // grafiekjes pas laten groeien als het onderdeel in beeld komt
    panels.forEach(function (p) { p.classList.remove("is-shown"); });
    if ("IntersectionObserver" in window) {
      var o = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { panels.forEach(function (p) { if (!p.hidden) p.classList.add("is-shown"); }); o.disconnect(); }
      }, { threshold: 0.3 });
      o.observe(box);
    } else { panels.forEach(function (p) { p.classList.add("is-shown"); }); }
  });

  /* ---------- Proefperiode-demo ---------- */
  var trialDots = $$("[data-trial-dots] i");
  var trialOut = $("[data-trial-out]");
  $$('input[name="trial"]').forEach(function (r) {
    r.addEventListener("change", function () {
      var pct = parseInt(r.value, 10);
      var self = Math.round(pct / 10);
      trialDots.forEach(function (d, i) {
        setTimeout(function () { d.classList.toggle("is-self", i < self); }, reduce ? 0 : i * 45);
      });
      if (trialOut) {
        trialOut.textContent = pct === 100
          ? "Bij 100% beantwoordt Karel alles zelf. Of offertes en facturen eerst langs jou gaan, kies je apart."
          : "Bij " + pct + "% zet Karel " + (10 - self) + " van de 10 antwoorden eerst voor jou klaar.";
      }
    });
  });

  /* ---------- Rekenhulp, per doelgroep (indicatie, geen belofte) ----------
     Alleen (zzp):   uren per maand = aanvragen per week × minuten × 4,3 / 60 (afgerond); avonden = uren / 2 (naar beneden).
     Met personeel:  besparing per maand = uren per week × 4,3 × kosten per uur − maandbedrag Pro (€99);
                     eerste jaar = besparing per maand × 12 − installatie Pro (€1.997).
     Standaard kosten per uur: €45, CBS, loonkosten per gewerkt uur 2024 (bron 4 op de homepage). */
  var calc = $("[data-calc]");
  if (calc) {
    var rA = $("#r-a"), rM = $("#r-m"), rU = $("#r-u"), rK = $("#r-k");
    var outA = $("[data-out-a]"), outM = $("[data-out-m]"), outU = $("[data-out-u]"), outK = $("[data-out-k]");
    var oH = $("[data-hours]"), oAv = $("[data-avonden]"), oMo = $("[data-money]"), oJaar = $("[data-jaar]");
    var PRO = { eenmalig: 1997, maand: 99 };
    function fill(input) {
      var p = (input.value - input.min) / (input.max - input.min) * 100;
      input.style.setProperty("--p", p + "%");
    }
    function compute() {
      var a = +rA.value, m = +rM.value;
      // Realistisch houden: een maand heeft hoogstens 30 avonden (van 2 uur), dus hoogstens 60 uur terug per maand.
      var hours = Math.min(60, Math.round(a * m * 4.3 / 60));
      var avonden = Math.min(30, Math.floor(hours / 2));
      outA.textContent = a; outM.textContent = m + " min";
      oH.textContent = fmt(hours);
      oAv.textContent = avonden < 1 ? "Minder dan één avond per maand. Reken het samen met ons na in de kennismaking." : avonden >= 30 ? "Dat zijn al je avonden van de maand: elke avond vrij." : "Dat zijn ± " + avonden + " " + (avonden === 1 ? "avond" : "avonden") + " vrij per maand.";
      var u = +rU.value, k = +rK.value;
      var perMaand = Math.round(u * 4.3 * k - PRO.maand);
      var jaar = perMaand * 12 - PRO.eenmalig;
      outU.textContent = u + " uur"; outK.textContent = "€" + k;
      oMo.textContent = fmt(Math.max(0, perMaand));
      if (perMaand <= 0) oJaar.textContent = "Bij deze aantallen bespaar je minder dan het maandbedrag. Dan past Pro (nog) niet. Reken het samen met ons na.";
      else if (jaar <= 0) oJaar.textContent = "Het eerste jaar gaat de installatie (€1.997) er nog af; daarna ± €" + fmt(perMaand * 12) + " per jaar.";
      else oJaar.textContent = "Eerste jaar, ook na de installatie (€1.997): ± €" + fmt(jaar) + ".";
      [rA, rM, rU, rK].forEach(fill);
      // De weekkaart en de geldkaart bovenin (probleem-blok) volgen de rekenhulp: zelfde getallen, zelfde uitleg.
      var wk = Math.min(14, Math.round(a * m / 60 * 2) / 2);
      $$("[data-week-uren]").forEach(function (e) { e.textContent = wk < 1 ? "minder dan 1" : String(wk).replace(".", ","); });
      $$("[data-week-uitleg]").forEach(function (e) { e.textContent = a + " aanvragen van " + m + " minuten"; });
      $$("[data-maand-geld]").forEach(function (e) { e.textContent = fmt(Math.max(0, perMaand)); });
      $$("[data-geld-uitleg]").forEach(function (e) { e.textContent = u + " uur per week à €" + k; });
      $$("[data-maand-kosten]").forEach(function (e) { e.textContent = fmt(Math.round(u * 4.3 * k)); });
    }
    [rA, rM, rU, rK].forEach(function (i) { i.addEventListener("input", compute); });
    compute();
    window.__25uurCalc = { compute: compute }; // voor de tests
  }

  /* ---------- Vakken: zoeken op je vak (zonder JS staat de hele lijst er) ---------- */
  var vz = $("[data-vakzoek]"), vzIn = $("[data-vakzoek-in]"), vAlle = $("[data-vakken-alle]"), vChips = $("[data-vakchips]"), vLeeg = $("[data-vakzoek-leeg]");
  if (vz && vzIn && vAlle) {
    vz.hidden = false; vAlle.hidden = true;
    var norm = function (t) { return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); };
    vzIn.addEventListener("input", function () {
      var q = norm(vzIn.value.trim()), n = 0;
      if (!q) { vAlle.hidden = true; if (vChips) vChips.hidden = false; if (vLeeg) vLeeg.hidden = true; return; }
      $$(".vakken__groep", vAlle).forEach(function (g) {
        var zicht = 0;
        $$("li", g).forEach(function (li) { var ok = norm(li.textContent).indexOf(q) !== -1; li.hidden = !ok; if (ok) zicht++; });
        g.hidden = zicht === 0; n += zicht;
      });
      vAlle.hidden = n === 0; if (vChips) vChips.hidden = true; if (vLeeg) vLeeg.hidden = n !== 0;
    });
  }

  /* ---------- "Zo kan het ook": de melding "Offerte verstuurd" komt binnen als het beeld in beeld komt ---------- */
  $$(".emo__pop").forEach(function (pop) {
    if (reduce || !("IntersectionObserver" in window)) { pop.classList.add("is-in"); return; }
    var popIo = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { setTimeout(function () { pop.classList.add("is-in"); }, 500); popIo.disconnect(); } }, { threshold: 0.5 });
    popIo.observe(pop.parentElement);
  });

  /* ---------- Je team: per pakket markeren, tik = "zo klinkt hij" ---------- */
  var teamRij = $("[data-team]");
  if (teamRij) {
    var teamKaarten = $$(".tk", teamRij);
    var teamKnoppen = $$("[data-team-filter] button");
    var teamStatus = $("[data-team-status]");
    var teamTekst = {
      0: "Het hele team. Kies een pakket en zie wie er voor je werkt.",
      1: "In Solo werken 4 assistenten voor je: Karel, Olivia, Henk en Anne.",
      2: "In Plus werken 8 assistenten voor je: die van Solo, plus Pieter, Rosa, Mila en Samantha.",
      3: "In Pro werken 12 assistenten voor je: die van Plus, plus Petra, Cees, Bob en Ivo.",
      4: "In HQ werken alle 16 voor je: ook Vera, Wout, Willem en Bram als bedrijfsleider. En je maakt je eigen assistent erbij."
    };
    var zetTeam = function (t) {
      teamKnoppen.forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-tier") === t)); });
      var eersteAan = null;
      teamKaarten.forEach(function (k) {
        var uit = t > 0 && +k.getAttribute("data-tier") > t;
        k.classList.toggle("is-uit", uit);
        k.classList.toggle("is-aan", t > 0 && !uit);
        if (!uit && !eersteAan) eersteAan = k;
      });
      if (teamStatus) teamStatus.textContent = teamTekst[t];
    };
    teamKnoppen.forEach(function (b) { b.addEventListener("click", function () { zetTeam(+b.getAttribute("data-tier")); }); });
    var sluitAlle = function (behalve) {
      $$(".tk__knop[aria-expanded=true]", teamRij).forEach(function (k) { if (k !== behalve) { k.setAttribute("aria-expanded", "false"); k.parentElement.classList.remove("is-open"); } });
    };
    $$(".tk__knop", teamRij).forEach(function (knop) {
      knop.addEventListener("click", function () {
        var open = knop.getAttribute("aria-expanded") !== "true";
        sluitAlle(knop);
        knop.setAttribute("aria-expanded", String(open));
        knop.parentElement.classList.toggle("is-open", open);
      });
      // Aanwijzen met de muis: ook even laten horen (alleen bij een echte muis).
      knop.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") knop.parentElement.classList.add("is-hover"); });
      knop.addEventListener("pointerleave", function () { knop.parentElement.classList.remove("is-hover"); });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") sluitAlle(null); });
    // Zachte ademhaling alleen als het team in beeld is (scheelt batterij).
    if (!reduce && "IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { teamRij.classList.toggle("is-zichtbaar", en[0].isIntersecting); }).observe(teamRij);
    }
  }

  /* Pakketten: geen aanrader meer (besluit eigenaar 11 dec 2026): de bezoeker kiest vrij uit vier pakketten. */

  /* ---------- Telefoon: nooit twee knoppen "Plan een kennismaking" tegelijk in beeld ----------
     De knop in de bovenbalk gaat weg zodra er een andere kennismakingsknop in beeld is (of als er een vaste knop is).
     De vaste knop onderin verschijnt alleen als er geen andere in beeld is. */
  var andereKnoppen = $$("a[data-cta], button[data-cta]").filter(function (a) { return !a.classList.contains("site-header__cta") && !a.classList.contains("vaste-knop") && /Plan een/.test(a.textContent); });
  function inBeeld(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight; }
  function knoppenBijwerken() {
    var ander = andereKnoppen.some(inBeeld);
    doc.classList.toggle("kop-knop-weg", ander);
    return ander;
  }
  window.addEventListener("scroll", knoppenBijwerken, { passive: true });
  knoppenBijwerken();

  /* ---------- Vaste knop onderin (telefoon): na de kop zichtbaar, weg bij de afspraakplek ---------- */
  if (vasteKnop) {
    var heroEl = $(".hero__ctas, .vk-hero__ctas, .hero, .vk-hero, .info-hero");
    var slotEl = $("#plan") || booking;
    var toonVast = function () {
      var vh = window.innerHeight;
      // Pas als de knop in de kop (hero) uit beeld is; weg zodra het afspraakblok in beeld komt.
      var naKop = heroEl ? heroEl.getBoundingClientRect().bottom < 60 : window.scrollY > vh;
      var bijSlot = slotEl ? slotEl.getBoundingClientRect().top < vh * 0.9 : false;
      // Nooit over een invoerveld: weg zolang een veld focus heeft of het Probeer-Karel-veld in beeld is.
      var actief = document.activeElement;
      var typt = !!actief && /^(INPUT|TEXTAREA|SELECT)$/.test(actief.tagName) && actief.type !== "radio" && actief.type !== "checkbox";
      var invoerInBeeld = !!tryVeld && inBeeld(tryVeld);
      vasteKnop.classList.toggle("is-zichtbaar", naKop && !bijSlot && !typt && !invoerInBeeld && !knoppenBijwerken());
    };
    var tryVeld = $("[data-try-form]");
    document.addEventListener("focusin", toonVast);
    document.addEventListener("focusout", function () { setTimeout(toonVast, 0); });
    window.addEventListener("scroll", toonVast, { passive: true });
    window.addEventListener("resize", toonVast);
    toonVast();
  }

  /* ---------- Afsprakenplanner (eigen, in huisstijl) ----------
     Alleen als AFSPRAAK_URL is ingevuld: echte vrije tijden en boeken via de worker. Nooit verzonnen tijden. */
  if (plannerModus) startPlanner(plannerEl, plannerModus);

  function startPlanner(root, modus) {
    var TZ = "Europe/Amsterdam";
    var vakVoorIn = root.getAttribute("data-vak") || "";
    var dagFmt = new Intl.DateTimeFormat("nl-NL", { timeZone: TZ, weekday: "short" });
    var nrFmt = new Intl.DateTimeFormat("nl-NL", { timeZone: TZ, day: "numeric" });
    var mndFmt = new Intl.DateTimeFormat("nl-NL", { timeZone: TZ, month: "short" });
    var langFmt = new Intl.DateTimeFormat("nl-NL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
    var tijdFmt = new Intl.DateTimeFormat("nl-NL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
    var sleutelFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
    var dagSleutel = function (d) { return sleutelFmt.format(d); };
    var duur = 30, dagen = [], gekozenDag = null, gekozen = null, getoondOp = 0;

    root.innerHTML =
      '<div class="planner__kop"><p class="booking__title"><svg width="18" height="18" aria-hidden="true"><use href="#i-spark"/></svg>Kies een moment voor je kennismaking</p>' +
 "</div>" +
      '<p class="planner__sub">' + "30 minuten, gratis. Alle tijden in Nederlandse tijd." + "</p>" +
      '<div class="planner__stap" data-pl-stap="dag"><p class="planner__h" id="pl-dag-h"><span>1</span>Kies een dag</p>' +
      '<div class="planner__dagen" role="group" aria-labelledby="pl-dag-h" data-pl-dagen><p class="planner__laden">Agenda laden…</p></div><p class="planner__veeg" aria-hidden="true">Veeg voor meer dagen →</p></div>' +
      '<div class="planner__stap" data-pl-stap="tijd" hidden><p class="planner__h" id="pl-tijd-h"><span>2</span>Kies een tijd <small data-pl-dagnaam></small></p>' +
      '<div class="planner__tijden" role="group" aria-labelledby="pl-tijd-h" data-pl-tijden></div></div>' +
      '<form class="planner__form" data-pl-form novalidate hidden aria-labelledby="pl-form-h">' +
      '<p class="planner__h" id="pl-form-h"><span>3</span>Je gegevens</p>' +
      '<p class="planner__gekozen"><svg width="18" height="18" aria-hidden="true"><use href="#i-check"/></svg><b data-pl-gekozen></b><button type="button" class="planner__wijzig" data-pl-wijzig>Wijzig</button></p>' +
      '<p class="aanvraag__fout" data-pl-fout role="alert" tabindex="-1" hidden></p>' +
      '<div class="planner__velden">' +
      veld("pl-naam", "naam", "Je naam", 'type="text" autocomplete="name" autocapitalize="words" enterkeyhint="next" required') +
      veld("pl-bedrijf", "bedrijf", "Naam van je bedrijf", 'type="text" autocomplete="organization" autocapitalize="words" enterkeyhint="next" required') +
      veld("pl-email", "email", "E-mailadres", 'type="email" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email" enterkeyhint="next" required') +
      veld("pl-tel", "telefoon", "Telefoonnummer", 'type="tel" autocomplete="tel" inputmode="tel" enterkeyhint="send" required') +
      "</div>" +
      '<fieldset class="planner__doel"><legend>Wat past bij jou?</legend>' +
      '<input type="radio" name="pl-doel" id="pl-doel-zzp" value="zzp"><label for="pl-doel-zzp">Ik werk alleen</label>' +
      '<input type="radio" name="pl-doel" id="pl-doel-personeel" value="personeel"><label for="pl-doel-personeel">Ik heb personeel</label></fieldset>' +
      '<div class="aanvraag__lokval" aria-hidden="true"><label for="pl-lok">Laat dit veld leeg</label><input id="pl-lok" name="lok" type="text" tabindex="-1" autocomplete="off"></div>' +
      '<button class="btn btn--light planner__knop" type="submit">' + "Bevestig je afspraak" + ' <svg width="18" height="18" aria-hidden="true"><use href="#i-arrow"/></svg></button>' +
      '<p class="aanvraag__klein">We gebruiken je gegevens alleen voor deze kennismaking. Meer in de <a href="' + esc((root.closest("[data-booking]").querySelector("[data-aanvraag]") || { getAttribute: function () { return "privacy.html"; } }).getAttribute("data-privacy") || "privacy.html") + '">privacyverklaring</a>.</p>' +
      "</form>" +
      '<div class="planner__klaar" data-pl-klaar role="status" tabindex="-1" hidden></div>';

    function veld(id, naam, label, attr) {
      return '<div class="veld"><label for="' + id + '">' + label + '</label><input id="' + id + '" name="' + naam + '" ' + attr + ' aria-describedby="' + id + '-fout"><p class="veld__fout" id="' + id + '-fout" hidden></p></div>';
    }
    var elDagen = $("[data-pl-dagen]", root), elTijden = $("[data-pl-tijden]", root);
    var stapTijd = $('[data-pl-stap="tijd"]', root), form = $("[data-pl-form]", root), klaar = $("[data-pl-klaar]", root);
    var fout = $("[data-pl-fout]", form), knop = $(".planner__knop", form);

    function zetPlDoel(d) { $$('input[name="pl-doel"]', form).forEach(function (r) { r.checked = r.value === d; }); }
    zetPlDoel(doelgroep);
    doelLuisteraars.push(zetPlDoel);

    // Werkdagen vanaf morgen (Amsterdamse kalender).
    function werkdagen(n) {
      var uit = [], d = new Date(); d.setHours(12, 0, 0, 0);
      while (uit.length < n) { d = new Date(d.getTime() + 864e5); var k = dagSleutel(d), wd = new Date(k + "T12:00:00Z").getUTCDay(); if (wd !== 0 && wd !== 6) uit.push(k); }
      return uit;
    }
    // "2026-12-15" + "10:00" in Amsterdamse tijd → Date
    function amsterdam(datum, hhmm) {
      var gok = new Date(datum + "T" + hhmm + ":00Z");
      var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(gok).forEach(function (x) { p[x.type] = x.value; });
      var alsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
      return new Date(gok.getTime() - (alsUtc - gok.getTime()));
    }
    function verwerk(tijden) {
      var perDag = {};
      (tijden || []).forEach(function (t) { var s = new Date(t.start); if (isNaN(s) || s < new Date()) return; (perDag[dagSleutel(s)] = perDag[dagSleutel(s)] || []).push(t); });
      dagen = werkdagen(14).map(function (k) { return { k: k, tijden: (perDag[k] || []).sort(function (a, b) { return new Date(a.start) - new Date(b.start); }) }; });
      tekenDagen();
    }
    function laad() {
      var van = werkdagen(1)[0];
      fetch(afspraakUrl(AFSPRAAK_URL, "tijden", van, 14), { credentials: "omit", headers: { Accept: "application/json" } })
        .then(function (r) { if (!r.ok) throw new Error("status " + r.status); return r.json(); })
        .then(function (j) { if (!j || !Array.isArray(j.tijden)) throw new Error("geen tijden"); if (j.duur_min) duur = +j.duur_min; verwerk(j.tijden); })
        .catch(function () {
          if (toonFormulier()) return;
          elDagen.innerHTML = '<p class="planner__laden">De agenda is nu niet te laden. Probeer het over een paar minuten opnieuw.</p>';
        });
    }
    function tekenDagen() {
      var eersteVrij = null;
      elDagen.innerHTML = dagen.map(function (d, i) {
        var dt = new Date(d.k + "T12:00:00Z"), vrij = d.tijden.length;
        if (vrij && eersteVrij === null) eersteVrij = i;
        return '<button type="button" class="pl-dag" data-i="' + i + '" aria-pressed="false"' + (vrij ? "" : " disabled") +
          ' aria-label="' + esc(langFmt.format(dt)) + (vrij ? ", " + vrij + (vrij === 1 ? " tijd vrij" : " tijden vrij") : ", vol") + '">' +
          "<small>" + esc(dagFmt.format(dt).replace(".", "")) + "</small><b>" + esc(nrFmt.format(dt)) + "</b><small>" + esc(mndFmt.format(dt).replace(".", "")) + "</small></button>";
      }).join("");
      $$(".pl-dag", elDagen).forEach(function (b) { b.addEventListener("click", function () { kiesDag(+b.getAttribute("data-i"), true); }); });
      elDagen.addEventListener("keydown", pijltjes);
      if (eersteVrij === null) elDagen.insertAdjacentHTML("beforeend", '<p class="planner__laden">Er zijn de komende weken geen tijden vrij. Kom later terug.</p>');
      else kiesDag(eersteVrij, false);
    }
    function pijltjes(e) {
      if (["ArrowRight", "ArrowLeft"].indexOf(e.key) < 0) return;
      var knoppen = $$(".pl-dag:not([disabled])", elDagen), i = knoppen.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var n = knoppen[(i + (e.key === "ArrowRight" ? 1 : -1) + knoppen.length) % knoppen.length];
      n.focus(); n.click();
    }
    function kiesDag(i, focusTijd) {
      gekozenDag = dagen[i];
      $$(".pl-dag", elDagen).forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-i") === i)); });
      $("[data-pl-dagnaam]", root).textContent = "op " + langFmt.format(new Date(gekozenDag.k + "T12:00:00Z"));
      elTijden.innerHTML = gekozenDag.tijden.map(function (t, j) {
        return '<button type="button" class="pl-tijd" data-j="' + j + '">' + esc(tijdFmt.format(new Date(t.start))) + "</button>";
      }).join("");
      $$(".pl-tijd", elTijden).forEach(function (b) { b.addEventListener("click", function () { kiesTijd(gekozenDag.tijden[+b.getAttribute("data-j")]); }); });
      stapTijd.hidden = false;
      var gekozenKnop = $(".pl-dag[aria-pressed=true]", elDagen);
      if (gekozenKnop && gekozenKnop.scrollIntoView && elDagen.scrollWidth > elDagen.clientWidth) elDagen.scrollTo({ left: gekozenKnop.offsetLeft - elDagen.offsetLeft - 8, behavior: reduce ? "auto" : "smooth" });
      if (focusTijd) { var eerste = $(".pl-tijd", elTijden); if (eerste) eerste.focus({ preventScroll: true }); }
    }
    function tekstMoment(t) {
      var s = new Date(t.start), e = t.eind ? new Date(t.eind) : new Date(s.getTime() + duur * 6e4);
      return langFmt.format(s) + ", " + tijdFmt.format(s) + " – " + tijdFmt.format(e);
    }
    function kiesTijd(t) {
      gekozen = t;
      $$(".pl-tijd", elTijden).forEach(function (b) { b.classList.toggle("is-gekozen", gekozenDag.tijden[+b.getAttribute("data-j")] === t); b.setAttribute("aria-pressed", String(gekozenDag.tijden[+b.getAttribute("data-j")] === t)); });
      $("[data-pl-gekozen]", form).textContent = tekstMoment(t);
      form.hidden = false;
      root.classList.add("is-formulier");
      getoondOp = Date.now();
      var naam = $("#pl-naam", form);
      naam.focus({ preventScroll: true });
      form.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    }
    $("[data-pl-wijzig]", form).addEventListener("click", function () {
      form.hidden = true; root.classList.remove("is-formulier");
      var b = $(".pl-tijd.is-gekozen", elTijden) || $(".pl-tijd", elTijden);
      if (b) b.focus();
    });

    var velden = { naam: $("#pl-naam", form), bedrijf: $("#pl-bedrijf", form), email: $("#pl-email", form), telefoon: $("#pl-tel", form) };
    function controleer(k) {
      var el = velden[k], v = el.value.trim(), f = "";
      if (k === "naam" && v.length < 2) f = "Vul je naam in.";
      if (k === "bedrijf" && v.length < 2) f = "Vul de naam van je bedrijf in. Werk je alleen? Dan mag je eigen naam ook.";
      if (k === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) f = v ? "Dit lijkt geen e-mailadres. Kijk het even na." : "Vul je e-mailadres in.";
      if (k === "telefoon") { var c = (v.match(/\d/g) || []).length; f = !v ? "Vul je telefoonnummer in." : (c < 10 || c > 15 || !/^[+\d][\d\s().-]*$/.test(v)) ? "Dit lijkt geen telefoonnummer. Kijk het even na." : ""; }
      var p = $("#" + el.id + "-fout", form);
      p.textContent = f; p.hidden = !f;
      if (f) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
      return !f;
    }
    Object.keys(velden).forEach(function (k) {
      velden[k].addEventListener("blur", function () { if (velden[k].hasAttribute("aria-invalid") || velden[k].value.trim()) controleer(k); });
      velden[k].addEventListener("input", function () { if (velden[k].hasAttribute("aria-invalid")) controleer(k); });
    });
    function icsLink(t, naam) {
      var z = function (d) { return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
      var s = new Date(t.start), e = t.eind ? new Date(t.eind) : new Date(s.getTime() + duur * 6e4);
      var ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//25uur//kennismaking//NL", "BEGIN:VEVENT", "UID:" + z(s) + "-" + Math.random().toString(36).slice(2) + "@25uur.nl",
        "DTSTAMP:" + z(new Date()), "DTSTART:" + z(s), "DTEND:" + z(e), "SUMMARY:Kennismaking met 25uur", "DESCRIPTION:Gratis kennismaking van 30 minuten met 25uur" + (naam ? " (" + naam.replace(/[\r\n,;]/g, " ") + ")" : "") + ".", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      return URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    }
    function toonKlaar(t, icsUrl, naam, meetUrl) {
      var link = icsUrl && /^(https:\/\/|\/)/.test(icsUrl) ? icsUrl : icsLink(t, naam);
      var meet = meetUrl && /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(meetUrl) ? meetUrl : "";
      form.hidden = true; root.classList.remove("is-formulier");
      $$('[data-pl-stap]', root).forEach(function (s) { s.hidden = true; });
      klaar.innerHTML =
        '<p class="planner__klaar-kop"><svg width="22" height="22" aria-hidden="true"><use href="#i-check"/></svg>' + "Je kennismaking staat vast" + "</p>" +
        '<p class="planner__moment">' + esc(tekstMoment(t)) + "</p>" +
        (meet ? '<p>Videogesprek: <a href="' + esc(meet) + '" target="_blank" rel="noopener noreferrer">' + esc(meet) + "</a><br>De link staat ook in je mail.</p>" : "") +
        '<a class="btn btn--light planner__ics" href="' + esc(link) + '" download="kennismaking-25uur.ics">Zet in je agenda <svg width="18" height="18" aria-hidden="true"><use href="#i-arrow"/></svg></a>' +
        '<p class="planner__h planner__h--klein">Wat gebeurt er nu?</p>' +
        '<ol class="planner__nu"><li>We bereiden het gesprek voor op jouw bedrijf.</li><li>' + (meet ? "Op het afgesproken moment open je de link van het videogesprek." : "Op het afgesproken moment nemen we contact met je op.") + '</li><li>Samen kijken we waar je tijd naartoe gaat en welk pakket past. Je zit nergens aan vast.</li></ol>';
      klaar.hidden = false;
      klaar.focus({ preventScroll: true });
      klaar.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var fouten = Object.keys(velden).filter(function (k) { return !controleer(k); });
      if (fouten.length) {
        fout.textContent = fouten.length === 1 ? "Eén veld is nog niet goed ingevuld. Kijk hieronder." : fouten.length + " velden zijn nog niet goed ingevuld. Kijk hieronder.";
        fout.hidden = false; velden[fouten[0]].focus(); return;
      }
      fout.hidden = true;
      var doelR = $('input[name="pl-doel"]:checked', form);
      var d = { start: gekozen.start, naam: velden.naam.value.trim(), bedrijf: velden.bedrijf.value.trim(), email: velden.email.value.trim(),
        doelgroep: doelR ? doelR.value : doelgroep, lok: $("#pl-lok", form).value, t: Date.now() - getoondOp };
      d.telefoon = velden.telefoon.value.trim();
      if (vakVoorIn) d.vak = vakVoorIn;
      if (d.lok) { toonKlaar(gekozen, null, d.naam); return; }
      knop.disabled = true; var oud = knop.innerHTML; knop.textContent = "Bezig met vastleggen…";
      fetch(afspraakUrl(AFSPRAAK_URL, "boek"), { method: "POST", credentials: "omit", headers: afspraakPostKoppen(AFSPRAAK_URL), body: JSON.stringify(d) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j || {} }; }); })
        .then(function (x) {
          knop.disabled = false; knop.innerHTML = oud;
          if ((x.status === 200 || x.status === 201) && x.j.ok) { toonKlaar({ start: x.j.start || gekozen.start, eind: gekozen.eind }, x.j.ics_url, d.naam, x.j.meet_url); return; }
          if (x.status === 409 || x.j.fout === "bezet") {
            fout.textContent = "Dit moment is net door iemand anders gekozen. Kies een ander moment."; fout.hidden = false;
            form.hidden = true; root.classList.remove("is-formulier"); laad(); return;
          }
          fout.textContent = x.status === 429 || x.j.fout === "druk" ? "Te veel pogingen achter elkaar. Probeer het over een paar minuten opnieuw." : "Dat lukte niet. Kijk je gegevens na en probeer het opnieuw.";
          fout.hidden = false; fout.focus();
        })
        .catch(function () {
          knop.disabled = false; knop.innerHTML = oud;
          fout.textContent = "Versturen lukte niet. Controleer je internet en probeer het opnieuw."; fout.hidden = false; fout.focus();
        });
    });
    var wissel = $("[data-naar-formulier]", root);
    if (wissel) wissel.addEventListener("click", function () { toonFormulier(); var i = $("#a-naam"); if (i) i.focus(); });
    laad();
    window.__25uurPlanner = { modus: modus, dagen: function () { return dagen; } }; // voor de tests
  }

  /* ---------- FAQ: zacht open/dicht ---------- */
  $$("[data-faq] details").forEach(function (d) {
    var sum = $("summary", d), body = $(".faq__a", d);
    if (!sum || !body || reduce || !body.animate) return;
    sum.addEventListener("click", function (e) {
      e.preventDefault();
      if (d.open) {
        var h = body.offsetHeight;
        body.animate([{ height: h + "px", opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 280, easing: "ease" }).onfinish = function () { d.open = false; };
      } else {
        d.open = true;
        var h2 = body.offsetHeight;
        body.animate([{ height: "0px", opacity: 0 }, { height: h2 + "px", opacity: 1 }], { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    });
  });

  /* ---------- Licht dat de muis volgt + magnetische knoppen ---------- */
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && !reduce) {
    $$(".spot").forEach(function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (e.clientX - r.left) + "px");
        el.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
    $$("[data-magnet]").forEach(function (b) {
      b.addEventListener("pointermove", function (e) {
        var r = b.getBoundingClientRect();
        var x = (e.clientX - r.left - r.width / 2) * 0.18, y = (e.clientY - r.top - r.height / 2) * 0.3;
        b.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
      });
      b.addEventListener("pointerleave", function () { b.style.transform = ""; });
    });
  }

  /* ---------- Bronnen in de voet: op de computer open, op de telefoon achter één tik (een voetnoot opent ze) ---------- */
  $$("[data-bronnen], [data-open-groot]").forEach(function (d) { if (window.matchMedia("(min-width: 900px)").matches) d.open = true; });

  /* ---------- Uitklappers openen bij een link (#team, #reken, …) ---------- */
  function openVoor(hash) {
    if (!hash || hash.length < 2) return;
    var el;
    try { el = document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) { return; }
    if (!el) return;
    var d = el.tagName === "DETAILS" ? el : el.closest("details");
    while (d) { d.open = true; d = d.parentElement ? d.parentElement.closest("details") : null; }
    // Een blok met een uitklapper erin (bv. #vakken): die uitklapper ook openen.
    $$("details[data-open-bij-link]", el).forEach(function (x) { x.open = true; });
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a) openVoor(a.getAttribute("href"));
  });
  window.addEventListener("hashchange", function () { openVoor(location.hash); });
  if (location.hash) {
    openVoor(location.hash);
    var doel = document.getElementById(location.hash.slice(1));
    if (doel && doel.scrollIntoView) doel.scrollIntoView();
  }

  /* ---------- Foto van Miguel (placeholder zolang data-foto leeg is) ---------- */
  $$("[data-foto]").forEach(function (fig) {
    var src = fig.getAttribute("data-foto");
    if (!src) return;
    var img = new Image();
    img.alt = fig.getAttribute("data-foto-alt") || "";
    img.width = 320; img.height = 400;
    img.decoding = "async";
    img.onload = function () { fig.appendChild(img); fig.classList.add("has-foto"); };
    img.src = src;
  });

  /* ---------- Probeer Karel zelf (voorbeeld, alles lokaal, geen netwerk) ----------
     Vooraf geschreven antwoorden per vak + eenvoudige trefwoorden.
     Regels: nooit een bedrag noemen; de AI-zin alleen in het eerste antwoord (het is een chat);
     een datum nooit zelf beloven; klacht, korting of "mens?" altijd naar de eigenaar. */
  var VAKKEN = {
    schilder: {
      naamMv: "schilders en stukadoors", naam: "schilder en stukadoor", bedrijf: "Schildersbedrijf De Kwast", eig: "Mark", wat: "schilderwerk en stucwerk", fit: "Solo",
      vragen: ["Wat kost het om mijn woonkamer te laten schilderen?", "Kunnen jullie ook mijn plafond stucen?", "Ben jij een echt mens?"],
      prijs: "Een prijs noem ik pas als ik weet wat er moet gebeuren, anders is hij niet eerlijk. Gaat het om de wanden, het plafond of allebei? Hoeveel m² is het ongeveer? Stuur gerust een foto, dan zet ik de offerte voor je klaar.",
      planning: "Een datum beloof ik niet zelf: die stemt Mark af met zijn planning. Ik zet je vraag voor hem klaar, dan krijg je een voorstel. Om wat voor klus gaat het?",
      extra: [
        { k: /stuc|plafond|structuur|sauswerk|spachtel/, a: "Ja, stucwerk doen we ook. Is het plafond nu glad, of zit er structuur op? En hoeveel m² is het ongeveer? Stuur gerust een foto, dan zet ik de offerte voor je klaar.", vervolg: true },
        { k: /buiten|gevel|kozijn|houtwerk|voordeur/, a: "Buitenschilderwerk doen we graag. Gaat het om kozijnen, deuren of de hele gevel? En weet je ongeveer wanneer het voor het laatst is geschilderd? Met een paar foto’s zet ik de offerte voor je klaar.", vervolg: true }
      ],
      standaard: "Goede vraag. Ik wil je geen verkeerd antwoord geven, dus ik vraag het even na bij Mark. Kun je kort vertellen om welke klus het gaat?",
      vervolg: ["Olivia Offerte zet de offerte klaar met de prijzen van De Kwast.", "Mark keurt hem goed met één tik, of past hem eerst aan.", "De klant krijgt de offerte per mail. Geen reactie? Op dag 3, 7 en 14 een herinnering."],
      daarna: ["De offerte staat klaar met jouw m²-prijs. Jij keurt goed met één tik.", "Geen reactie? Op dag 3, 7 en 14 een vriendelijke herinnering."]
    },
    hovenier: {
      naamMv: "hoveniers", naam: "hovenier en stratenmaker", bedrijf: "Hoveniersbedrijf Groenwerk", eig: "Joost", wat: "tuinaanleg, bestrating en onderhoud", fit: "Solo",
      vragen: ["Wat kost het om mijn oprit opnieuw te bestraten?", "Kunnen jullie in maart beginnen?", "Doen jullie ook tuinonderhoud?"],
      prijs: "Dat hangt af van de ondergrond, de steen en hoeveel m² het is. Daarom gok ik niet. Wat ligt er nu: tegels, grind of gras? Hoeveel m² is het ongeveer? En weet je al welke steen je wilt? Is het lastig in te schatten, dan komt Joost even kijken.",
      planning: "Het voorjaar is druk, dus vroeg plannen is slim. Een datum beloof ik niet zelf: Joost kijkt in de planning en je krijgt een voorstel. Om wat voor klus gaat het?",
      extra: [
        { k: /onderhoud|snoei|heg|gras|maaien|bijhouden|onkruid/, a: "Ja, tuinonderhoud doen we ook, eenmalig of vast. Hoe groot is de tuin ongeveer, en hoe vaak wil je dat we komen?" }
      ],
      standaard: "Goede vraag. Die zet ik even door naar Joost, zodat je een goed antwoord krijgt. Gaat het om aanleg, bestrating of onderhoud?",
      vervolg: ["Is er genoeg informatie, dan zet Olivia Offerte de offerte klaar. Anders komt Joost eerst even kijken.", "Joost keurt de offerte goed met één tik.", "De klant krijgt hem per mail, met een herinnering op dag 3, 7 en 14."],
      daarna: ["Te weinig informatie voor een eerlijke prijs? Dan gokt je assistent niet. Jij krijgt de taak: even komen kijken.", "De klant krijgt een vriendelijk bericht dat je langskomt."]
    },
    verhuizer: {
      naamMv: "verhuizers", naam: "verhuizer", bedrijf: "Verhuisbedrijf Mol", eig: "Peter", wat: "verhuizingen, inpakken en opslag", fit: "Plus",
      vragen: ["Wat kost een verhuizing van Zwolle naar Deventer?", "Kunnen jullie op 14 juni?", "Pakken jullie ook in?"],
      prijs: "De prijs hangt af van de afstand, hoeveel spullen er mee gaan en of er een lift is. Van welke plaats naar welke plaats ga je? Hoeveel kamers gaan er mee? En is er een lift of een trap? Dan zet ik de offerte voor je klaar.",
      planning: "Ik kijk de planning voor je na, maar een datum beloof ik niet zelf. Ik zet je datum als optie klaar en Peter bevestigt hem. Hoeveel kamers gaan er mee, en is er een lift of een trap?",
      extra: [
        { k: /inpak|in te pakken|pakken jullie|dozen|uitpak/, a: "Ja, inpakken kan, en we nemen dan ook de dozen mee. Wil je dat we alles inpakken, of alleen breekbare spullen zoals servies? Dan neem ik het mee in de offerte.", vervolg: true },
        { k: /opslag|opslaan|bewaren|stallen/, a: "Spullen tijdelijk bewaren kan. Om hoeveel spullen gaat het ongeveer, en voor hoe lang? Dan vraag ik het na bij Peter." }
      ],
      standaard: "Goede vraag. Ik vraag het even na bij Peter. Wanneer wil je verhuizen, en van waar naar waar?",
      vervolg: ["Olivia Offerte zet de offerte klaar. De datum staat als optie in de agenda.", "Peter bevestigt de datum en keurt de offerte goed met één tik.", "Na de verhuizing vraagt Rosa Review hoe het ging."],
      daarna: ["Je assistent belooft nooit zelf een datum. Hij zet een optie klaar en jij bevestigt.", "Na de verhuizing vraagt Rosa Review hoe het ging. Tevreden? Dan vraagt ze om een review."]
    },
    schoonmaak: {
      naamMv: "schoonmaakbedrijven", naam: "schoonmaak", bedrijf: "Glans Schoonmaak", eig: "Fatima", wat: "schoonmaak van kantoren en huizen", fit: "Plus",
      vragen: ["Wat kost kantoorschoonmaak, twee keer per week?", "Doen jullie ook glazenwassen?", "Ben jij een echt mens?"],
      prijs: "Dat hangt af van de grootte en hoe vaak we komen. Hoe groot is de ruimte ongeveer, en op welke dagen wil je het laten doen? Dan plannen we een korte kennismaking en krijg je daarna een offerte.",
      planning: "Ik kijk welke dagen er plek is. Een vaste dag spreekt Fatima met je af na een korte kennismaking. Welke dagen hebben je voorkeur?",
      extra: [
        { k: /glas|ramen|glazen/, a: "Ja, glazenwassen doen we ook, binnen en buiten. Om hoeveel ramen gaat het ongeveer, en op welke verdieping?" }
      ],
      standaard: "Goede vraag. Die zet ik even door naar Fatima. Gaat het om een kantoor of om een woning?",
      vervolg: ["Pieter Planning stelt een paar momenten voor een kennismaking voor.", "Na de kennismaking zet Olivia Offerte de offerte klaar.", "Fatima keurt hem goed met één tik."],
      daarna: ["Pieter Planning stelt een paar momenten voor een kennismaking voor en legt de afspraak vast.", "Mail, Instagram en Messenger komen samen in één inbox."]
    },
    installateur: {
      naamMv: "installateurs", naam: "installateur", bedrijf: "Installatiebedrijf Warmer", eig: "Kees", wat: "cv-ketels, warmtepompen en sanitair", fit: "Plus",
      vragen: ["Is een warmtepomp iets voor ons huis uit 1985?", "Mijn cv-ketel lekt. Kunnen jullie komen?", "Wat kost een nieuwe cv-ketel?"],
      prijs: "Een eerlijke prijs kan ik pas geven als we weten hoe je huis in elkaar zit. Gaat het om een cv-ketel, een warmtepomp of iets anders? En weet je het bouwjaar en het energielabel? Vaak plannen we eerst een adviesbezoek. Daarna krijg je de offerte.",
      planning: "Ik zoek twee vrije momenten voor een adviesbezoek en leg ze aan je voor. Kees bevestigt de afspraak. Waar gaat het om?",
      extra: [
        { k: /lek|storing|kapot|doet het niet|geen warm|geen verwarming|druk/, eerst: true, a: "Vervelend! Ik zet je melding meteen door naar Kees, zodat hij je zo snel mogelijk belt. Wat is je adres, en op welk nummer kan hij je bereiken?" },
        { k: /warmtepomp|energielabel|isolatie|bouwjaar|19\d\d/, a: "Dat hangt vooral af van de isolatie. Weet je welk energielabel je huis heeft? En heb je nu een cv-ketel op gas? Vaak is een adviesbezoek de beste volgende stap.", vervolg: true }
      ],
      standaard: "Goede vraag. Ik vraag het even na bij Kees. Gaat het om je cv-ketel, een warmtepomp of iets anders?",
      vervolg: ["Pieter Planning plant een adviesbezoek op een vrij moment.", "Na het bezoek zet Olivia Offerte de offerte klaar.", "Kees keurt hem goed met één tik."],
      daarna: ["Is een adviesbezoek nodig? Dan stelt Pieter Planning de klant een paar vrije momenten voor.", "Storing of lekkage? Die zet je assistent meteen met spoed door naar jou."]
    },
    coach: {
      naamMv: "coaches", naam: "coach", bedrijf: "Coaching Sara", eig: "Sara", wat: "coaching en trainingen", fit: "Plus",
      vragen: ["Hoe werkt je traject precies?", "Wat kost een traject?", "Kan ik een kennismaking plannen?"],
      prijs: "Dat hangt af van wat je nodig hebt en hoeveel sessies daarbij passen. Daarom begint het altijd met een kennismaking. Daarna krijg je een voorstel op maat. Zal ik een moment voor je zoeken?",
      planning: "Ik kijk in de agenda van Sara en stel je twee momenten voor. Past de ochtend of de middag je beter?",
      extra: [
        { k: /traject|hoe werkt|werkwijze|sessie/, a: "Een traject begint met een kennismaking. Daarin kijkt Sara wat je wilt bereiken en hoeveel sessies daarbij passen. Waar wil je vooral aan werken?" },
        { k: /kennismak|plannen|inplannen/, a: "Graag! Ik kijk in de agenda van Sara en stel je twee momenten voor. Past de ochtend of de middag je beter?", vervolg: true }
      ],
      standaard: "Goede vraag. Die stel je het best aan Sara zelf. Zal ik een kennismaking voor je plannen? Waar wil je vooral aan werken?",
      vervolg: ["Pieter Planning plant de kennismaking in de agenda van Sara.", "Sara krijgt een seintje met wat de klant wil bereiken.", "Een dag vooraf krijgt de klant een herinnering."],
      daarna: ["Pieter Planning plant de kennismaking meteen in.", "Je ziet welke kanalen en bronnen je klanten opleveren."]
    },
    webshop: {
      naamMv: "webshops", naam: "webshop", bedrijf: "Studio Lino", eig: "Lina", wat: "bestellingen, retouren en producten", fit: "Pro",
      vragen: ["Waar blijft mijn bestelling?", "Hoe stuur ik iets retour?", "Ik wil mijn geld terug."],
      prijs: "De prijs staat bij elk product, en de verzendkosten zie je in je winkelmand voordat je betaalt. Zoek je iets specifieks? Dan help ik je zoeken.",
      planning: "Wanneer je pakket komt, zie je in je track-and-trace. Wat is je ordernummer? Dan kijk ik het voor je na.",
      extra: [
        { k: /geld terug|terugbetal|annuleer|annuleren|adres wijzigen|ander adres/, eerst: true, a: "Terugbetalen, annuleren of een adres wijzigen doet bij ons altijd een mens. Ik zet je vraag meteen door naar Lina. Wat is je ordernummer?" },
        { k: /retour|terugsturen|terug sturen|ruilen|past niet/, a: "Dat kan. Wat is je ordernummer, en welk product wil je terugsturen? Dan stuur ik je de stappen." },
        { k: /bestelling|pakket|order|track|bezorg|waar blijft|verzonden/, a: "Ik zoek het graag voor je op. Wat is je ordernummer? Dan zie ik waar je pakket is." }
      ],
      standaard: "Goede vraag. Ik vraag het even na bij Lina, dan hoor je het snel. Gaat het over een bestelling of over een product?",
      vervolg: null,
      daarna: ["Vragen over de bestelstatus zet je assistent netjes door, met alles wat de klant al vertelde.", "Terugbetalen, annuleren of een adres wijzigen? Dat zet je assistent altijd door naar een mens."]
    },
    salon: {
      naamMv: "salons", naam: "salon", bedrijf: "Salon Mooi", eig: "Esra", wat: "knippen, kleuren en behandelingen", fit: "Plus",
      vragen: ["Heb je zaterdag nog plek voor knippen?", "Wat kost balayage?", "Ik moet mijn afspraak verzetten."],
      prijs: "De prijzen staan in onze prijslijst. Bij kleuren hangt het af van de lengte van je haar en wat je wilt. Daarom geeft Esra je eerst een kort advies. Zal ik daar een moment voor plannen?",
      planning: "Ik kijk in de agenda en stel je twee vrije momenten voor. Gaat het om knippen, kleuren of allebei? Dan weet ik hoeveel tijd ik vrij moet houden.",
      extra: [
        { k: /verzet|afzeg|annuleer|andere tijd|kan niet/, a: "Geen probleem. Op welke dag en tijd staat je afspraak nu? Dan zoek ik een nieuw moment voor je." }
      ],
      standaard: "Goede vraag. Die zet ik even door naar Esra. Wil je intussen een afspraak maken?",
      vervolg: ["Pieter Planning legt de afspraak vast in de agenda.", "Een dag vooraf krijgt de klant een herinnering.", "Afzeggen of verzetten? Dat regelt Pieter, en Esra ziet het in het avondbericht."],
      daarna: ["Pieter Planning legt de afspraak vast en stuurt een dag vooraf een herinnering.", "Afzeggen of verzetten? Dat regelt Pieter, en jij ziet het in je avondbericht."]
    },
    dakdekker: {
      naamMv: "dakdekkers", naam: "dakdekker", bedrijf: "Dakwerken Hoog", eig: "Rik", wat: "platte daken, dakgoten en reparaties", fit: "Plus",
      vragen: ["Het lekt bij ons door het plafond!", "Wat kost een nieuw plat dak van 18 m²?", "Kunnen jullie mijn dakgoten schoonmaken?"],
      prijs: "Dat hangt af van wat er nu op ligt, hoe oud het dak is en hoe goed we erbij kunnen. Daarom gok ik niet. Is het een plat dak of een pannendak, en hoeveel m² ongeveer? Stuur gerust een paar foto’s, dan zet ik de offerte voor je klaar. Gaat het om een lekkage, pannen of asbest? Dan komt Rik eerst kijken.",
      planning: "Een datum beloof ik niet zelf: Rik kijkt in de planning en je krijgt een voorstel. Om wat voor klus gaat het?",
      extra: [
        { k: /lek|druppel|nat plafond|storm|waait/, eerst: true, a: "Vervelend! Ik zet dit meteen met spoed door naar Rik. Zet intussen een emmer neer en haal spullen onder de plek weg. Ga zelf niet het dak op. Wat is je adres, en is het een plat dak of een pannendak?" },
        { k: /asbest|golfplaat|leien/, eerst: true, a: "Bij golfplaten of leien van voor 1994 kan er asbest in zitten. Daar noem ik nooit zelf een prijs: Rik komt eerst kijken. Wat is je adres?" },
        { k: /goot|goten/, a: "Ja, dakgoten schoonmaken en repareren doen we ook. Om hoeveel meter goot gaat het ongeveer, en op welke verdieping? Een foto helpt.", vervolg: true }
      ],
      standaard: "Goede vraag. Die zet ik even door naar Rik. Gaat het om een plat dak, pannen, dakgoten of een lekkage?",
      vervolg: ["Plat dak met maten en foto’s? Dan zet Olivia Offerte de offerte klaar.", "Lekkage, pannen of asbest? Dan plant Pieter Planning eerst een inspectie.", "Rik keurt de offerte goed met één tik."],
      daarna: ["Lekkage? Je assistent zet het meteen met spoed door naar jou, zonder een bedrag te noemen.", "Pieter Planning plant inspecties en opnames. Spoed alleen als jij akkoord geeft."]
    }
  };

  var tryBox = $("[data-try]");
  if (tryBox) {
    tryBox.classList.add("is-live");
    var tLog = $("[data-try-log]", tryBox), tHint = $("[data-try-hint]", tryBox);
    var tEx = $("[data-try-examples]", tryBox), tForm = $("[data-try-form]", tryBox), tIn = $("[data-try-input]", tryBox);
    var tBedrijf = $("[data-try-bedrijf]", tryBox), tNext = $("[data-try-next]");
    var tFit = $("[data-try-fit]"), tVakNaam = $("[data-try-vaknaam]");
    var stat = $(".try__static", tryBox);
    if (stat) stat.parentNode.removeChild(stat);
    var vak = "schilder", eersteGehad = false, vervolgGehad = false, gesteld = {}, rij = [], bezig = false, sessie = 0;

    var R = {
      mens: /\b(mens|robot|bot|ai|chatbot|computer)\b|echt(e)? persoon|echt mens|met wie (praat|spreek)/,
      klacht: /klacht|boos|ontevreden|niet tevreden|slecht|schade|teleurgesteld|fout gegaan|kapotgemaakt/,
      korting: /korting|goedkoper|aanbieding|afdingen|onderhandel|minder betalen/,
      prijs: /prijs|kost|tarief|offerte|wat betaal|hoeveel betaal|hoe duur|euro|€|budget/,
      planning: /wanneer|planning|datum|beginnen|starten|beschikbaar|plek|afspraak|morgen|volgende week|weekend|zaterdag|zondag|maandag|dinsdag|woensdag|donderdag|vrijdag|januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december/,
      foto: /foto|plaatje|afbeelding/,
      dank: /^(dank|bedankt|thanks|top|super|prima|oké|ok|helder|duidelijk)\b/,
      groet: /^(hoi|hallo|hey|hai|hee|goedemorgen|goedemiddag|goedenavond|dag|goeiedag)[\s!.,]*$/
    };

    function antwoordOp(tekst) {
      var v = VAKKEN[vak], t = tekst.toLowerCase().trim(), u = !!v.u, i;
      var je = u ? "u" : "je", jouw = u ? "uw" : "je";
      if (R.mens.test(t)) return { mens: true, a: "Ik ben een AI-assistent, geen mens. Ik help " + je + " graag verder, maar wil" + (u ? "t u" : " je") + " liever iemand spreken? Dan vraag ik " + v.eig + " om contact met " + je + " op te nemen. Laat " + (u ? "u uw" : "je je") + " telefoonnummer of mailadres maar achter." };
      if (R.klacht.test(t)) return { a: "Wat vervelend. Ik zet " + jouw + " bericht meteen door naar " + v.eig + ". Dit wil " + je + " met een mens bespreken, dus " + v.eig + " neemt zelf contact met " + je + " op." };
      for (i = 0; i < v.extra.length; i++) if (v.extra[i].eerst && v.extra[i].k.test(t)) return v.extra[i];
      if (R.korting.test(t)) return { a: "Over korting of een andere prijs beslist " + v.eig + " zelf. Ik leg " + jouw + " vraag aan " + v.eig + " voor, dan hoor" + (u ? "t u" : " je") + " het snel." };
      if (R.prijs.test(t)) return { a: v.prijs, vervolg: true };
      for (i = 0; i < v.extra.length; i++) if (!v.extra[i].eerst && v.extra[i].k.test(t)) return v.extra[i];
      if (R.planning.test(t)) return { a: v.planning };
      if (R.foto.test(t)) return { a: "Graag! Een foto helpt om het goed in te schatten. In het echt stuur" + (u ? "t u" : " je") + " hem gewoon in dit gesprek mee." };
      if (R.dank.test(t)) return { a: "Graag gedaan! Heb" + (u ? "t u" : " je") + " nog een vraag, stel hem gerust." };
      if (R.groet.test(t)) return { a: "Waarmee kan ik " + je + " helpen? " + (u ? "U kunt" : "Je kunt") + " me alles vragen over " + v.wat + "." };
      return { a: v.standaard };
    }

    function aiZin() {
      var v = VAKKEN[vak];
      return (v.u ? "Goedendag" : "Hoi") + ", ik ben Karel, de AI-assistent van " + v.bedrijf + ".";
    }
    function scrollLog() { tLog.scrollTop = tLog.scrollHeight; }
    function bel(cls, tekst, tijd) {
      var p = document.createElement("p");
      p.className = "bubble " + cls;
      if (tekst) p.appendChild(document.createTextNode(tekst));
      if (tijd) { var tm = document.createElement("time"); tm.textContent = tijd; p.appendChild(tm); }
      return p;
    }
    function toonVoorbeelden() {
      tEx.innerHTML = "";
      VAKKEN[vak].vragen.forEach(function (q) {
        if (gesteld[q]) return;
        var b = document.createElement("button");
        b.type = "button"; b.className = "try__q"; b.textContent = q;
        b.addEventListener("click", function () { stuur(q); tIn.focus({ preventScroll: true }); });
        tEx.appendChild(b);
      });
      tEx.hidden = !tEx.children.length;
    }
    function zetVak(nieuw) {
      vak = nieuw; sessie++; rij = []; bezig = false;
      eersteGehad = false; vervolgGehad = false; gesteld = {};
      var v = VAKKEN[vak];
      $$(".bubble, .try__flow, .try__typing", tLog).forEach(function (n) { n.parentNode.removeChild(n); });
      if (tHint) tHint.hidden = false;
      tBedrijf.textContent = "AI-assistent van " + v.bedrijf;
      if (tVakNaam) tVakNaam.textContent = v.naam;
      if (tFit) tFit.textContent = v.fit;
      var tFitLink = $("[data-try-fitlink]");
      if (tFitLink) { tFitLink.href = "vak/" + vak + ".html"; tFitLink.textContent = "Zo werkt het voor " + (v.naamMv || v.naam); }
      if (tNext) {
        tNext.innerHTML = "";
        v.daarna.forEach(function (x) { var li = document.createElement("li"); li.textContent = x; tNext.appendChild(li); });
      }
      tIn.placeholder = v.u ? "Typ uw vraag…" : "Typ je vraag…";
      toonVoorbeelden();
    }
    function verwerk() {
      if (bezig || !rij.length) return;
      bezig = true;
      var vraag = rij.shift(), mijn = sessie;
      var start = Date.now();
      var typing = document.createElement("p");
      typing.className = "bubble bubble--out try__typing";
      typing.setAttribute("aria-hidden", "true");
      typing.innerHTML = "<i></i><i></i><i></i>";
      tLog.appendChild(typing); scrollLog();
      var wacht = 450 + Math.round(Math.random() * 350); // binnen ± 1 seconde
      setTimeout(function () {
        if (mijn !== sessie) return;
        if (typing.parentNode) typing.parentNode.removeChild(typing);
        var r = antwoordOp(vraag);
        var sec = ((Date.now() - start) / 1000).toFixed(1).replace(".", ",");
        var p = bel("bubble--out", "", "na " + sec + " sec");
        if (!eersteGehad) {
          var note = document.createElement("span");
          note.className = "ai-note"; note.textContent = aiZin();
          p.insertBefore(note, p.firstChild);
          eersteGehad = true;
        }
        // Na de AI-zin niet nog eens "Ik ben een AI-assistent" zeggen.
        var tekstA = (r.mens && p.querySelector(".ai-note")) ? r.a.replace(/^Ik ben een AI-assistent, geen mens\./, "Nee, ik ben geen mens.") : r.a;
        p.insertBefore(document.createTextNode(tekstA), p.lastChild);
        tLog.appendChild(p);
        var v = VAKKEN[vak];
        if (r.vervolg && v.vervolg && !vervolgGehad) {
          vervolgGehad = true;
          var f = document.createElement("div");
          f.className = "try__flow";
          var h = document.createElement("p"); h.className = "try__flow-h"; h.textContent = "Zo gaat het verder (dit ziet de klant niet)";
          var ol = document.createElement("ol");
          v.vervolg.forEach(function (x) { var li = document.createElement("li"); li.textContent = x; ol.appendChild(li); });
          f.appendChild(h); f.appendChild(ol);
          tLog.appendChild(f);
        }
        scrollLog();
        bezig = false;
        verwerk();
      }, wacht);
    }
    function stuur(tekst) {
      tekst = (tekst || "").replace(/\s+/g, " ").trim();
      if (!tekst) return;
      if (tHint) tHint.hidden = true;
      gesteld[tekst] = true;
      tLog.appendChild(bel("bubble--in", tekst));
      scrollLog();
      toonVoorbeelden();
      rij.push(tekst);
      verwerk();
    }
    tForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var x = tIn.value; tIn.value = "";
      stuur(x);
    });
    $$('input[name="try-vak"]', tryBox).forEach(function (r) {
      r.addEventListener("change", function () { if (r.checked) zetVak(r.value); });
    });
    var reset = $("[data-try-reset]", tryBox);
    if (reset) reset.addEventListener("click", function () { zetVak(vak); tIn.focus({ preventScroll: true }); });
    var gekozen = $('input[name="try-vak"]:checked', tryBox);
    zetVak(gekozen ? gekozen.value : "schilder");
    window.__25uurProbeer = { antwoordOp: function (vk, t) { var o = vak; vak = vk; var r = antwoordOp(t); vak = o; return r; }, vakken: VAKKEN }; // voor de tests
  }

  /* ---------- Licht thema: het ochtendbeeld (07:30) in plaats van de avond (21:47) ----------
     De lichte versies staan klaar in data-licht-src, data-licht-srcset en data-licht-alt. Volgt de telefoon,
     ook als die tijdens het kijken wisselt. */
  var lichtMq = null; // altijd donker (keuze Miguel, 11 dec 2026); het lichte thema staat uit
  var zetDagdeel = function () {
    var licht = !!(lichtMq && lichtMq.matches);
    $$("[data-licht-srcset],[data-licht-src],[data-licht-alt]").forEach(function (el) {
      ["srcset", "src", "alt"].forEach(function (at) {
        var l = el.getAttribute("data-licht-" + at);
        if (l === null) return;
        if (el.getAttribute("data-donker-" + at) === null) el.setAttribute("data-donker-" + at, el.getAttribute(at) || "");
        el.setAttribute(at, licht ? l : el.getAttribute("data-donker-" + at));
      });
    });
    var mt = $('meta[name="theme-color"]');
    if (mt) mt.setAttribute("content", licht ? "#F5F5F9" : "#05060A");
  };
  zetDagdeel();
  if (lichtMq && lichtMq.addEventListener) lichtMq.addEventListener("change", zetDagdeel);

  onScroll();
})();
