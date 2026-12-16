/*
 * 25uur — kantoor-demo op de website ("Zie het team aan het werk").
 * Puur voorbeeld: een vast scenario in een lus, geen echte gegevens, geen externe scripts.
 * Zelfde beeldtaal als het levende kantoor in het dashboard (app/components/kantoor/IsoKantoor.tsx en
 * app/lib/kantoor-iso.ts): een isometrisch kantoor met afdelingen, schermen die oplichten en poppetjes met het
 * gezicht van de medewerker (img/team/<slug>-128.webp).
 * Kantoor v2 (10 dec 2026): rijkere kamers, zachte lichtbundels, een echte koffiekamer, het Brein als boekenwand,
 * serverkasten bij Kwaliteit. Kamers zoals in de app (app/lib/kantoor-iso.ts, HQ): rechtsvoor "Personeel en inkoop"
 * met Petra, Ivo en Wout; Kwaliteit met Waakhond Willem. Samantha zit bij Karel in Klantcontact. Lopen gaat met een natuurlijke gang: route om meubels heen (A* op een raster),
 * ronde bochten, optrekken en afremmen, wiegen per pas, beentjes en armen die meebewegen, kijkrichting, af en toe
 * even stilstaan. Alles met transform (één requestAnimationFrame-lus, alleen als er iets beweegt).
 * Respecteert prefers-reduced-motion (stil beeld), heeft een knop om de animaties uit te zetten en staat stil buiten beeld.
 * 16 dec 2026: "Jouw bureau" is de Spelletjeskamer geworden (pingpong met z'n tweeën, tafelvoetbal, arcadekasten, zitzakken);
 * het bord "Voor jou" (envelop en oranje kaartjes voor wat op jou wacht) staat nu in Kwaliteit, bij de bewaking en de mand van Willem.
 * Telefoon: kamer voor kamer met een vloeiende overgang (alleen transform), vegen volgt je vinger.
 */
(function () {
  "use strict";
  var root = document.querySelector("[data-kantoor]");
  if (!root) return;
  var podium = root.querySelector("[data-kd-podium]");
  var logEl = root.querySelector("[data-kd-log]");
  var lijstEl = root.querySelector("[data-kd-lijst]");
  var tellingEl = root.querySelector("[data-kd-telling]");
  var knop = root.querySelector("[data-kd-pauze]");
  var klaarEl = root.querySelector("[data-kd-klaar]");
  var wachtEl = root.querySelector("[data-kd-wachtteller]");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── Wereld en projectie (zelfde maten als app/lib/kantoor-iso.ts) ──
  var T = 40, HOOG = 0.92, KAMER = 6, GANG = 0.8, RAND = 0.8;
  var b0 = function (i) { return i * (KAMER + GANG); };
  var KAMERS = [
    { id: "leiding", naam: "Bureau van Bram", i: 0, j: 0 },
    { id: "verkoop", naam: "Verkoop", i: 1, j: 0 },
    { id: "kwaliteit", naam: "Kwaliteit", i: 2, j: 0 },
    { id: "klantcontact", naam: "Klantcontact", i: 0, j: 1 },
    { id: "koffie", naam: "Koffiekamer", i: 1, j: 1 },
    { id: "jij", naam: "Spelletjeskamer", i: 2, j: 1 },
    { id: "administratie", naam: "Administratie", i: 0, j: 2 },
    { id: "brein", naam: "Brein", i: 1, j: 2 },
    { id: "personeel", naam: "Personeel en inkoop", i: 2, j: 2 }
  ].map(function (k) { return { id: k.id, naam: k.naam, x0: b0(k.i), y0: b0(k.j), x1: b0(k.i) + KAMER, y1: b0(k.j) + KAMER, links: k.i === 0, rechts: k.j === 0 }; });
  var K = {}; KAMERS.forEach(function (k) { K[k.id] = k; });
  var VLOER = { x0: -RAND, y0: -RAND, x1: b0(2) + KAMER + RAND, y1: b0(2) + KAMER + RAND };
  var GANG_X = [-RAND / 2, b0(0) + KAMER + GANG / 2, b0(1) + KAMER + GANG / 2, b0(2) + KAMER + RAND / 2];
  var VB = (function () {
    // Links en rechts snijden we bij de buitenste kamerhoeken af (de punten van de vloer vallen net buiten beeld): groter beeld.
    var links = (b0(0) - (b0(2) + KAMER)) * T, rechts = (b0(2) + KAMER - b0(0)) * T;
    var boven = ((VLOER.x0 + VLOER.y0) * T) / 2 - 3.1 * T, onder = ((VLOER.x1 + VLOER.y1) * T) / 2 + 0.8 * T, m = 0.5 * T;
    return { b: Math.round(rechts - links + 2 * m), h: Math.round(onder - boven), ox: Math.round(-links + m), oy: Math.round(-boven) };
  })();
  function P(x, y, z) { return [VB.ox + (x - y) * T, VB.oy + ((x + y) * T) / 2 - (z || 0) * T * HOOG]; }
  function pts(l) { return l.map(function (p) { var q = P(p[0], p[1], p[2]); return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" "); }
  function doos(x, y, z, b, d, h, kl) {
    kl = kl || ["kd-m-top", "kd-m-l", "kd-m-r"];
    return '<polygon class="' + kl[1] + '" points="' + pts([[x, y + d, z], [x + b, y + d, z], [x + b, y + d, z + h], [x, y + d, z + h]]) + '"/>' +
      '<polygon class="' + kl[2] + '" points="' + pts([[x + b, y, z], [x + b, y + d, z], [x + b, y + d, z + h], [x + b, y, z + h]]) + '"/>' +
      '<polygon class="' + kl[0] + '" points="' + pts([[x, y, z + h], [x + b, y, z + h], [x + b, y + d, z + h], [x, y + d, z + h]]) + '"/>';
  }
  function rond(x, y, z, r, extra) { var c = P(x, y, z); return '<ellipse ' + (extra || "") + ' cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" rx="' + (r * Math.SQRT2 * T).toFixed(1) + '" ry="' + ((r * T) / Math.SQRT2).toFixed(1) + '"/>'; }
  function vlak(x, y, z, b, d, kl) { return '<polygon class="' + kl + '" points="' + pts([[x, y, z], [x + b, y, z], [x + b, y + d, z], [x, y + d, z]]) + '"/>'; }

  // ── Raster om te lopen: meubels en glaswanden zijn bezet, deuren en gangen vrij ──
  var G = 0.25, NX = Math.ceil((VLOER.x1 - VLOER.x0) / G), NY = Math.ceil((VLOER.y1 - VLOER.y0) / G);
  var VRIJ = new Uint8Array(NX * NY); VRIJ.fill(1);
  function blok(x, y, b, d, m) {
    m = m == null ? 0.2 : m;
    var i0 = Math.max(0, Math.ceil((x - m - VLOER.x0) / G - 0.5)), i1 = Math.min(NX - 1, Math.floor((x + b + m - VLOER.x0) / G - 0.5));
    var j0 = Math.max(0, Math.ceil((y - m - VLOER.y0) / G - 0.5)), j1 = Math.min(NY - 1, Math.floor((y + d + m - VLOER.y0) / G - 0.5));
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) VRIJ[j * NX + i] = 0;
  }
  blok(VLOER.x0, VLOER.y0, 0.05, VLOER.y1 - VLOER.y0, 0.2); blok(VLOER.x0, VLOER.y0, VLOER.x1 - VLOER.x0, 0.05, 0.2);
  blok(VLOER.x1 - 0.05, VLOER.y0, 0.05, VLOER.y1 - VLOER.y0, 0.2); blok(VLOER.x0, VLOER.y1 - 0.05, VLOER.x1 - VLOER.x0, 0.05, 0.2);

  // ── Het team ──
  var team = [
    { id: "karel", rol: "Beantwoordt elke aanvraag, meestal binnen een paar minuten, ook ’s avonds.", pak: "solo", naam: "Karel", vol: "Karel Klantenservice", slug: "karel-klantenservice", kamer: "klantcontact", kleur: "#0F766E", staat: "bezig", wat: "beantwoordt een bericht", kort: "Antwoord typen" },
    { id: "pieter", rol: "Plant afspraken binnen jouw werktijden en herinnert de klant.", pak: "plus", naam: "Pieter", vol: "Pieter Planning", slug: "pieter-planning", kamer: "klantcontact", kleur: "#6B4E71", staat: "bezig", wat: "plant een afspraak", kort: "Afspraak plannen" },
    { id: "rosa", rol: "Vraagt na de klus hoe het ging, en om een review als de klant blij is.", pak: "plus", naam: "Rosa", vol: "Rosa Review", slug: "rosa-review", kamer: "klantcontact", kleur: "#9A6B6B", staat: "pauze", wat: "staat op pauze", kort: "Pauze" },
    { id: "samantha", rol: "Reageert op comments onder je posts en beantwoordt de berichten op Instagram en Messenger.", pak: "plus", naam: "Samantha", vol: "Samantha Social Media", slug: "samantha-social-media", kamer: "klantcontact", kleur: "#A34D7A", staat: "bezig", wat: "beantwoordt een comment onder je laatste post", kort: "Comment beantwoorden" },
    { id: "olivia", rol: "Rekent met jouw prijzen en zet de offerte voor je klaar.", pak: "solo", naam: "Olivia", vol: "Olivia Offerte", slug: "olivia-offerte", kamer: "verkoop", kleur: "#3D5A80", staat: "wacht", wat: "offerte wacht op jouw goedkeuring", kort: "Wacht op jou" },
    { id: "henk", rol: "Volgt offertes op, op dag 3, 7 en 14. Stopt zodra de klant antwoordt.", pak: "solo", naam: "Henk", vol: "Henk Herinnering", slug: "henk-herinnering", kamer: "verkoop", kleur: "#5F7A61", staat: "bezig", wat: "volgt een offerte op", kort: "Opvolgen" },
    { id: "anne", rol: "Maakt van jouw spraakbericht een nette factuur.", pak: "solo", naam: "Anne", vol: "Anne Administratie", slug: "anne-administratie", kamer: "administratie", kleur: "#B5654A", staat: "wacht", wat: "factuur wacht op jouw goedkeuring", kort: "Wacht op jou" },
    { id: "cees", rol: "Zet je cijfers op een rij en schrijft je ochtendbrief.", pak: "pro", naam: "Cees", vol: "Cees Cijfers", slug: "cees-cijfers", kamer: "administratie", kleur: "#A68A64", staat: "bezig", wat: "schrijft een overzicht", kort: "Overzicht maken" },
    { id: "bram", rol: "Verdeelt het werk en praat met jou. Over geld en mensen beslis jij.", pak: "hq", naam: "Bram", vol: "Bram Bedrijfsleider", slug: "bram-bedrijfsleider", kamer: "leiding", kleur: "#5A6170", staat: "bezig", wat: "verdeelt het werk", kort: "Werk verdelen" },
    { id: "willem", rol: "De waakhond: blaft bij nepfacturen, phishing en nepklanten. Kijkt ook of alles draait en test je team als nepklant.", pak: "hq", naam: "Willem", vol: "Waakhond Willem", slug: "waakhond-willem", kamer: "kwaliteit", kleur: "#5A6170", staat: "ronde", wat: "snuffelt na of alles draait", kort: "Snuffelt alles na" },
    { id: "bob", rol: "Verwerkt je bonnetjes, zet het btw-overzicht klaar en ziet wat betaald is.", pak: "pro", naam: "Bob", vol: "Bob Boekhouder", slug: "bob-boekhouder", kamer: "administratie", kleur: "#3D4F7A", staat: "bezig", wat: "verwerkt een bonnetje", kort: "Bon verwerken" },
    { id: "mila", rol: "Maakt posts van je klussen en zet antwoorden op reviews klaar.", pak: "plus", naam: "Mila", vol: "Mila Marketing", slug: "mila-marketing", kamer: "verkoop", kleur: "#B08A3A", staat: "bezig", wat: "maakt een post van de badkamerklus", kort: "Post maken" },
    { id: "ivo", rol: "Zet het materiaal per klus klaar en vergelijkt je leveranciers.", pak: "pro", naam: "Ivo", vol: "Ivo Inkoop", slug: "ivo-inkoop", kamer: "personeel", kleur: "#4E6B3A", staat: "bezig", wat: "zet de bestelling voor de badkamer klaar", kort: "Bestelling klaarzetten" },
    { id: "petra", rol: "Maakt roosters, regelt verlofaanvragen en houdt de uren bij.", pak: "pro", naam: "Petra", vol: "Petra Personeel", slug: "petra-personeel", kamer: "personeel", kleur: "#2F6B6B", staat: "klaar", wat: "heeft het rooster van volgende week klaar", kort: "Klaar" },
    { id: "vera", rol: "Benadert nieuwe klanten uit jouw lijst, na jouw akkoord.", pak: "hq", naam: "Vera", vol: "Vera Verkoop", slug: "vera-verkoop", kamer: "verkoop", kleur: "#0E6E6E", staat: "bezig", wat: "zet een bericht klaar voor jouw akkoord", kort: "Nieuwe klant benaderen" },
    { id: "wout", rol: "Maakt per klus een werkbriefje: wat, wie er staat ingepland en welk materiaal er is of mist. Hij bestelt en plant niet zelf.", pak: "hq", naam: "Wout", vol: "Wout Werkvoorbereiding", slug: "wout-werkvoorbereiding", kamer: "personeel", kleur: "#C2702E", staat: "bezig", wat: "maakt het werkbriefje voor dinsdag", kort: "Werkbriefje maken" }
  ];
  var start = JSON.parse(JSON.stringify(team));

  // Bureaus: per kamer op een rij, gecentreerd (zoals in de app). Hoogstens 4 per kamer (dan smallere bureaus); Willem heeft geen bureau.
  var BUREAU = {};
  ["klantcontact", "verkoop", "administratie", "kwaliteit", "personeel"].forEach(function (kid) {
    var k = K[kid], hier = team.filter(function (t) { return t.kamer === kid && t.id !== "willem"; });
    var b = hier.length >= 4 ? 1.22 : 1.6, tus = hier.length >= 4 ? 0.2 : hier.length === 3 ? 0.35 : 1.1, breed = hier.length * b + (hier.length - 1) * tus, x = k.x0 + (KAMER - breed) / 2;
    hier.forEach(function (t, n) { var bx = x + n * (b + tus); BUREAU[t.id] = { x: bx, y: k.y0 + 1.5, b: b, d: 0.85, stoel: [bx + b / 2, k.y0 + 1.5 + 1.45], schermen: 1 }; });
  });
  BUREAU.bram = { x: K.leiding.x0 + 1.7, y: K.leiding.y0 + 1.5, b: 2.6, d: 1, stoel: [K.leiding.x0 + 3, K.leiding.y0 + 3.15], schermen: 2 };
  var kk = K.koffie, kw = K.kwaliteit, sp = K.jij;
  // Kwaliteit: het bord waar het werk "voor jou" op landt, de bewakingstafel en de mand van Willem.
  var BORD = { x0: kw.x0 + 0.45, x1: kw.x0 + 3.45, y: kw.y0 + 1.0 };
  var MAND = [kw.x0 + 3.3, kw.y0 + 5.5];
  // Spelletjeskamer (was "Jouw bureau"): pingpongtafel, tafelvoetbal, arcadekasten en zitzakken.
  var PINGPONG = { x: sp.x0 + 3.0, y: sp.y0 + 2.6, b: 2.4, d: 1.3 };
  var VOETBAL = { x: sp.x0 + 2.0, y: sp.y0 + 4.3 };
  var ZITZAK = [[sp.x0 + 4.35, sp.y0 + 4.95, "kd-zak1"], [sp.x0 + 5.3, sp.y0 + 4.45, "kd-zak2"], [sp.x0 + 5.25, sp.y0 + 5.5, "kd-zak3"]];
  // Vaste plekken (k = sleutel, h = houding, kijk = waar je naar kijkt, ballon = wat je zegt). Wie klaar is of pauze heeft,
  // gaat naar de koffiekamer of soms naar de Spelletjeskamer.
  function plekken(g, l) { return l.map(function (p, n) { return { g: g, k: g + n, p: [p[0], p[1]], h: p[2], kijk: p[3], ballon: p[4] }; }); }
  var PLEK = {
    bord: plekken("bord", [[BORD.x0 + 0.75, kw.y0 + 2.9, "staat", [BORD.x0 + 0.75, BORD.y]], [BORD.x0 + 2.0, kw.y0 + 2.9, "staat", [BORD.x0 + 2.0, BORD.y]], [BORD.x0 + 1.4, kw.y0 + 3.75, "staat", [BORD.x0 + 1.4, BORD.y]]]),
    jarvis: plekken("jarvis", [[K.leiding.x0 + 1.15, K.leiding.y0 + 3.55, "staat"], [K.leiding.x0 + 4.85, K.leiding.y0 + 3.55, "staat"], [K.leiding.x0 + 1.6, K.leiding.y0 + 4.85, "staat"]]),
    koffie: plekken("koffie", [
      [kk.x0 + 1.75, kk.y0 + 1.6, "zit"], [kk.x0 + 2.65, kk.y0 + 1.6, "zit"], [kk.x0 + 3.55, kk.y0 + 1.6, "staat"],
      [kk.x0 + 5.1, kk.y0 + 3.0, "zit"], [kk.x0 + 4.35, kk.y0 + 3.75, "staat"],
      [kk.x0 + 2.85, kk.y0 + 4.75, "zit"], [kk.x0 + 3.95, kk.y0 + 5.35, "staat"],
      [kk.x0 + 0.85, kk.y0 + 3.0, "rust"], [kk.x0 + 0.85, kk.y0 + 4.15, "rust"]
    ]),
    // De eerste twee zijn de pingpongplekken (altijd met z'n tweeën), dan tafelvoetbal en de zitzakken.
    spel: plekken("spel", [
      [PINGPONG.x - PINGPONG.b / 2 - 0.5, PINGPONG.y, "staat", [PINGPONG.x, PINGPONG.y], "Pingpong 🏓"],
      [PINGPONG.x + PINGPONG.b / 2 + 0.5, PINGPONG.y, "staat", [PINGPONG.x, PINGPONG.y], "Pingpong 🏓"],
      [VOETBAL.x - 0.85, VOETBAL.y, "staat", [VOETBAL.x, VOETBAL.y], "Tafelvoetbal ⚽"],
      [VOETBAL.x + 0.85, VOETBAL.y, "staat", [VOETBAL.x, VOETBAL.y], "Tafelvoetbal ⚽"],
      [ZITZAK[0][0], ZITZAK[0][1], "rust", [PINGPONG.x, PINGPONG.y], "Even bijkomen"],
      [ZITZAK[1][0], ZITZAK[1][1], "rust", [PINGPONG.x, PINGPONG.y], "Even bijkomen"],
      [ZITZAK[2][0], ZITZAK[2][1], "rust", [PINGPONG.x, PINGPONG.y], "Even bijkomen"]
    ])
  };
  var BORDTEKST = ["Stukken voor jou", "Op het bord voor jou", "Briefje voor jou", "Klaar voor jou"];
  // Willem snuffelt rond: zijn mand, gangen, de serverkasten van Kwaliteit, de bar, de Spelletjeskamer.
  var RONDJE = [MAND, [GANG_X[2], 3], [GANG_X[1], 10.2], [10.2, GANG_X[2]], [kk.x0 + 5.45, kk.y0 + 1.7], [17, GANG_X[2]],
    [K.personeel.x0 + 3, K.personeel.y0 + 4.4], [K.brein.x0 + 4.6, K.brein.y1 - 0.7], [GANG_X[2], 16.5], [kw.x0 + 2.7, kw.y0 + 4.2], [3.2, GANG_X[1]], [sp.x0 + 3.0, sp.y0 + 4.3]];
  var WILLEM_STIL = MAND;

  // ── Decor (één keer tekenen) ──
  // Hoge dingen (arcadekasten, serverkasten) komen in een eigen svg tussen de mensen, met een diepte zoals de mensen
  // (100 + (x + y) * 10): wie erachter loopt, verdwijnt er netjes achter in plaats van eroverheen te lopen.
  var VOORGROND = [];
  function plant(x, y, groot) {
    // Kamerplant: pot met een waaier van spitse bladeren (geen bollen).
    var h = groot ? 0.55 : 0.42, b = P(x, y, h), uit = "";
    blok(x - 0.22, y - 0.22, 0.44, 0.44, 0.12);
    var hoeken = groot ? [-160, -138, -116, -95, -74, -52, -28] : [-150, -122, -95, -68, -38];
    hoeken.forEach(function (g, n) {
      var a = g * Math.PI / 180, len = T * (groot ? 0.62 : 0.48) * (0.78 + 0.22 * Math.sin(n * 1.7 + 1)), w = 0.22;
      var dx = Math.cos(a) * len, dy = Math.sin(a) * len * 1.15, mx = b[0] + dx / 2, my = b[1] + dy / 2;
      var cls = n % 3 === 0 ? "kd-plant" : n % 3 === 1 ? "kd-plant2" : "kd-plant3";
      uit += '<path class="' + cls + '" d="M' + b[0].toFixed(1) + " " + b[1].toFixed(1) + "Q" + (mx - dy * w).toFixed(1) + " " + (my + dx * w).toFixed(1) + " " + (b[0] + dx).toFixed(1) + " " + (b[1] + dy).toFixed(1) +
        "Q" + (mx + dy * w).toFixed(1) + " " + (my - dx * w).toFixed(1) + " " + b[0].toFixed(1) + " " + b[1].toFixed(1) + 'Z"/>';
    });
    return rond(x, y, 0, 0.34, 'class="kd-schaduw"') + doos(x - 0.2, y - 0.2, 0, 0.4, 0.4, h, ["kd-pot-top", "kd-pot-l", "kd-pot-r"]) + uit;
  }
  function stoel(x, y) {
    return rond(x, y, 0, 0.3, 'class="kd-schaduw"') + doos(x - 0.04, y - 0.04, 0, 0.08, 0.08, 0.34) +
      doos(x - 0.27, y - 0.27, 0.34, 0.54, 0.54, 0.08, ["kd-zit-top", "kd-zit-l", "kd-zit-r"]) +
      doos(x - 0.27, y + 0.2, 0.42, 0.54, 0.08, 0.48, ["kd-zit-top", "kd-zit-l", "kd-zit-r"]);
  }
  function kruk(x, y, h) { h = h || 0.55; return rond(x, y, 0, 0.22, 'class="kd-schaduw"') + doos(x - 0.03, y - 0.03, 0, 0.06, 0.06, h) + rond(x, y, h, 0.2, 'class="kd-kruk"'); }
  function bureauSvg(id) {
    var b = BUREAU[id], H = 0.72, my = b.y + 0.2;
    blok(b.x, b.y, b.b, b.d, 0.16);
    var xs = b.schermen === 2 ? [b.x + 0.3, b.x + b.b - 1.25] : [b.x + (b.b - 0.95) / 2];
    var s = rond(b.x + b.b / 2, b.y + 1.3, 0, 1.5, 'fill="url(#kd-poel)" class="kd-poel" data-kd-poel="' + id + '"');
    s += rond(b.x + b.b / 2, b.y + b.d / 2, 0, 1.25, 'fill="url(#kd-warm)" class="kd-lamp" data-kd-lamp="' + id + '"');
    s += rond(b.x + b.b / 2, b.y + b.d / 2, 0, b.b / 2 + 0.2, 'class="kd-schaduw kd-schaduw--zacht"');
    s += doos(b.x + 0.06, b.y + 0.08, 0, 0.09, b.d - 0.16, H - 0.07) + doos(b.x + b.b - 0.15, b.y + 0.08, 0, 0.09, b.d - 0.16, H - 0.07);
    s += doos(b.x + 0.15, b.y + 0.1, 0.3, b.b - 0.3, 0.05, H - 0.37);
    s += doos(b.x, b.y, H - 0.07, b.b, b.d, 0.07, ["kd-blad-top", "kd-blad-l", "kd-blad-r"]);
    s += vlak(b.x + b.b / 2 - 0.35, b.y + 0.5, H + 0.01, 0.7, 0.22, "kd-toets");
    s += vlak(b.x + 0.12, b.y + 0.45, H + 0.01, 0.34, 0.26, "kd-papier");
    s += doos(b.x + b.b - 0.32, b.y + 0.52, H, 0.12, 0.12, 0.13, ["kd-mok-top", "kd-mok-l", "kd-mok-r"]);
    xs.forEach(function (x) {
      var c = P(x + 0.47, my, H + 0.46);
      s += '<circle class="kd-halo" fill="url(#kd-poel)" data-kd-halo="' + id + '" cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="' + (T * 0.95).toFixed(1) + '"/>';
      s += doos(x + 0.42, my - 0.04, H, 0.1, 0.06, 0.16);
      s += doos(x - 0.03, my - 0.08, H + 0.12, 1.01, 0.07, 0.66);
      s += '<polygon class="kd-scherm" data-kd-scherm="' + id + '" points="' + pts([[x + 0.03, my, H + 0.17], [x + 0.95, my, H + 0.17], [x + 0.95, my, H + 0.74], [x + 0.03, my, H + 0.74]]) + '"/>';
      [0, 1, 2].forEach(function (i) {
        var l = [0.62, 0.48, 0.55][i], z = H + 0.62 - i * 0.13;
        s += '<polygon class="kd-regel" data-kd-regel="' + id + '" points="' + pts([[x + 0.12, my + 0.005, z], [x + 0.12 + l, my + 0.005, z], [x + 0.12 + l, my + 0.005, z + 0.04], [x + 0.12, my + 0.005, z + 0.04]]) + '"/>';
      });
    });
    return s + stoel(b.stoel[0], b.stoel[1]);
  }
  // Boekenkast met oplichtende ruggen; langs = "y" (tegen de linker achterwand) of "x" (tegen de rechter achterwand).
  function kast(x, y, b, d, langs, hoog, planken) {
    hoog = hoog || 1.7; planken = planken || 3;
    blok(x, y, b, d, 0.15);
    var s = doos(x, y, 0, b, d, hoog, ["kd-kast-top", "kd-kast-l", "kd-kast-r"]), lang = langs === "y" ? d : b, n = Math.max(4, Math.round((lang - 0.4) / 0.27));
    var vak = (hoog - 0.25) / planken;
    for (var r = 0; r < planken; r++) for (var i = 0; i < n; i++) {
      if ((i * 7 + r * 3) % 6 === 0) continue;
      var z0 = 0.15 + r * vak, t = vak * (0.55 + ((i * 13 + r * 5) % 4) * 0.08), m = (i * 5 + r * 7) % 9;
      var kl = m === 0 ? "kd-boek kd-boek-aan" : m === 4 ? "kd-boek kd-boek-ijs" : m === 7 ? "kd-boek kd-boek-warm" : "kd-boek";
      if (langs === "y") { var yy = y + 0.2 + i * ((d - 0.4) / n); s += '<polygon class="' + kl + '" points="' + pts([[x + b + 0.005, yy, z0], [x + b + 0.005, yy + 0.2, z0], [x + b + 0.005, yy + 0.2, z0 + t], [x + b + 0.005, yy, z0 + t]]) + '"/>'; }
      else { var xx = x + 0.2 + i * ((b - 0.4) / n); s += '<polygon class="' + kl + '" points="' + pts([[xx, y + d + 0.005, z0], [xx + 0.2, y + d + 0.005, z0], [xx + 0.2, y + d + 0.005, z0 + t], [xx, y + d + 0.005, z0 + t]]) + '"/>'; }
    }
    return s;
  }
  // Serverkast met groene lampjes (Kwaliteit / bewaking van Willem).
  function rek(x, y) {
    var b = 0.75, d = 0.7, h = 1.6, s = "";
    blok(x, y, b, d, 0.15);
    s += doos(x, y, 0, b, d, h, ["kd-rek-top", "kd-rek-l", "kd-rek-r"]);
    for (var r = 0; r < 6; r++) {
      var z = 0.22 + r * 0.22;
      s += '<polygon class="kd-rekla" points="' + pts([[x + 0.08, y + d + 0.005, z], [x + b - 0.08, y + d + 0.005, z], [x + b - 0.08, y + d + 0.005, z + 0.14], [x + 0.08, y + d + 0.005, z + 0.14]]) + '"/>';
      for (var i = 0; i < 3; i++) {
        var c = P(x + 0.18 + i * 0.12, y + d + 0.01, z + 0.07), kl = (r * 3 + i) % 5 === 1 ? "kd-led kd-led--knip" : (r + i) % 4 === 3 ? "kd-led kd-led--uit" : "kd-led";
        s += '<circle class="' + kl + '" style="animation-delay:' + ((r * 3 + i) * 0.37 % 1.6).toFixed(2) + 's" cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="2.2"/>';
      }
    }
    // De kast zelf staat in de voorgrond (diepte zoals de mensen); de schaduw blijft op de vloer.
    VOORGROND.push({ z: x + b / 2 + y + d / 2, svg: s });
    return rond(x + b / 2, y + d / 2, 0, 0.6, 'class="kd-schaduw"');
  }
  // Glazen tussenwand met een lage rand en stijlen; de deuropening blijft vrij.
  function glaswand(x, y, lang, langs) {
    var H = 0.95, R = 0.14, s = "";
    if (langs === "y") {
      blok(x - 0.04, y, 0.08, lang, 0.18);
      s += doos(x - 0.05, y, 0, 0.1, lang, R, ["kd-rand-top", "kd-rand-l", "kd-rand-r"]);
      s += '<polygon class="kd-glas" points="' + pts([[x, y, R], [x, y + lang, R], [x, y + lang, H], [x, y, H]]) + '"/>';
      for (var a = 0; a <= lang + 0.01; a += lang / Math.max(1, Math.round(lang / 1.5))) s += '<polyline class="kd-stijl" points="' + pts([[x, y + a, R], [x, y + a, H]]) + '"/>';
      s += '<polyline class="kd-glasrand" points="' + pts([[x, y, H], [x, y + lang, H]]) + '"/>';
    } else {
      blok(x, y - 0.04, lang, 0.08, 0.18);
      s += doos(x, y - 0.05, 0, lang, 0.1, R, ["kd-rand-top", "kd-rand-l", "kd-rand-r"]);
      s += '<polygon class="kd-glas" points="' + pts([[x, y, R], [x + lang, y, R], [x + lang, y, H], [x, y, H]]) + '"/>';
      for (var c = 0; c <= lang + 0.01; c += lang / Math.max(1, Math.round(lang / 1.5))) s += '<polyline class="kd-stijl" points="' + pts([[x + c, y, R], [x + c, y, H]]) + '"/>';
      s += '<polyline class="kd-glasrand" points="' + pts([[x, y, H], [x + lang, y, H]]) + '"/>';
    }
    return s;
  }
  function kleed(x, y, b, d, kl) { return '<polygon class="' + (kl || "kd-kleed") + '" points="' + pts([[x, y, 0.01], [x + b, y, 0.01], [x + b, y + d, 0.01], [x, y + d, 0.01]]) + '"/>'; }
  function dressoir(x, y, b, d, printer) {
    blok(x, y, b, d, 0.15);
    var s = doos(x, y, 0, b, d, 0.85, ["kd-kast-top", "kd-kast-l", "kd-kast-r"]);
    if (!printer) return s + doos(x + 0.08, y + 0.15, 0.85, 0.3, 0.5, 0.32, ["kd-map-top", "kd-map-l", "kd-map-r"]);
    var l = P(x + 0.47, y + 1.05, 1.08);
    return s + doos(x + 0.04, y + 0.45, 0.85, 0.44, 0.75, 0.24, ["kd-printer-top", "kd-printer-l", "kd-printer-r"]) + vlak(x + 0.12, y + 0.55, 1.1, 0.26, 0.55, "kd-papier") +
      '<circle class="kd-printerlampje" cx="' + l[0].toFixed(1) + '" cy="' + l[1].toFixed(1) + '" r="2"/>';
  }
  // Bij het dressoir in elke werkkamer kun je even iets pakken; in Verkoop en Administratie staat er een printer op.
  var DRESSOIR = {};
  ["klantcontact", "verkoop", "administratie", "personeel"].forEach(function (id) { var k = K[id]; DRESSOIR[id] = { p: [k.x0 + 1.1, k.y0 + 4.6], printer: id === "verkoop" || id === "administratie" }; });

  function koffiekamer(k) {
    var x = k.x0, y = k.y0, s = "";
    s += kleed(x + 2.2, y + 2.3, 3.4, 3.4, "kd-kleed kd-kleed--warm");
    s += plant(x + 0.55, y + 0.6, true);
    // De bar: lange toonbank met warm ledlicht en een koffiemachine.
    [1.6, 2.7, 3.8, 4.7].forEach(function (dx) { s += rond(x + dx, y + 1.55, 0, 0.95, 'fill="url(#kd-warm)" class="kd-ledgloed"'); });
    blok(x + 1.0, y + 0.35, 4.3, 0.75, 0.18);
    s += doos(x + 1.0, y + 0.35, 0, 4.3, 0.75, 0.95, ["kd-bar-top", "kd-bar-l", "kd-bar-r"]);
    s += '<polyline class="kd-ledstrip" points="' + pts([[x + 1.02, y + 1.11, 0.9], [x + 5.28, y + 1.11, 0.9]]) + '"/>';
    s += '<polyline class="kd-ledstrip kd-ledstrip--laag" points="' + pts([[x + 1.02, y + 1.11, 0.06], [x + 5.28, y + 1.11, 0.06]]) + '"/>';
    s += doos(x + 4.2, y + 0.42, 0.95, 0.7, 0.55, 0.62, ["kd-machine-top", "kd-machine-l", "kd-machine-r"]);
    s += doos(x + 4.42, y + 0.97, 1.12, 0.26, 0.06, 0.16, ["kd-m-top", "kd-m-l", "kd-m-r"]);
    var lampje = P(x + 4.98, y + 0.97, 1.42); s += '<circle class="kd-machinelampje" cx="' + lampje[0].toFixed(1) + '" cy="' + lampje[1].toFixed(1) + '" r="2.4"/>';
    [1.5, 1.75, 2.6, 3.3].forEach(function (dx, n) { s += doos(x + dx, y + 0.6 + (n % 2) * 0.15, 0.95, 0.12, 0.12, 0.14, ["kd-mok-top", "kd-mok-l", "kd-mok-r"]); });
    s += kruk(x + 1.75, y + 1.6, 0.6) + kruk(x + 2.65, y + 1.6, 0.6);
    // Bank tegen de linkerwand.
    blok(x + 0.2, y + 2.3, 0.85, 2.6, 0.15);
    s += rond(x + 0.6, y + 3.6, 0, 1.2, 'class="kd-schaduw kd-schaduw--zacht"');
    s += doos(x + 0.2, y + 2.3, 0, 0.28, 2.6, 0.95, ["kd-bank-top", "kd-bank-l", "kd-bank-r"]);
    s += doos(x + 0.48, y + 2.3, 0, 0.6, 2.6, 0.42, ["kd-bank-top", "kd-bank-l", "kd-bank-r"]);
    s += doos(x + 0.5, y + 2.4, 0.42, 0.55, 1.15, 0.08, ["kd-kussen-top", "kd-kussen-l", "kd-kussen-r"]) + doos(x + 0.5, y + 3.6, 0.42, 0.55, 1.15, 0.08, ["kd-kussen-top", "kd-kussen-l", "kd-kussen-r"]);
    s += doos(x + 0.2, y + 2.3, 0, 0.88, 0.22, 0.62, ["kd-bank-top", "kd-bank-l", "kd-bank-r"]) + doos(x + 0.2, y + 4.68, 0, 0.88, 0.22, 0.62, ["kd-bank-top", "kd-bank-l", "kd-bank-r"]);
    // Ronde tafeltjes met krukken.
    [[4.35, 3.0, [[5.1, 3.0]]], [3.35, 4.75, [[2.85, 4.75]]]].forEach(function (t) {
      var tx = x + t[0], ty = y + t[1];
      blok(tx - 0.42, ty - 0.42, 0.84, 0.84, 0.12);
      t[2].forEach(function (k2) { s += kruk(x + k2[0], y + k2[1], 0.5); });
      s += rond(tx, ty, 0, 0.5, 'class="kd-schaduw"') + rond(tx, ty, 0.02, 0.26, 'class="kd-tafelvoet"') + doos(tx - 0.04, ty - 0.04, 0, 0.08, 0.08, 0.72) + rond(tx, ty, 0.72, 0.45, 'class="kd-tafelblad"');
      s += doos(tx - 0.05, ty - 0.1, 0.72, 0.11, 0.11, 0.13, ["kd-mok-top", "kd-mok-l", "kd-mok-r"]);
    });
    return s;
  }

  // Het bord waar het werk "voor jou" op landt (in Kwaliteit): kopje "Voor jou", oranje kaartjes voor wat wacht.
  function bordSvg() {
    var s = rond((BORD.x0 + BORD.x1) / 2, BORD.y + 1.6, 0, 2, 'fill="url(#kd-bordpoel)" class="kd-bordpoel" data-kd-bordpoel');
    blok(BORD.x0 + 0.2, BORD.y - 0.1, BORD.x1 - BORD.x0 - 0.4, 0.2, 0.15);
    s += rond((BORD.x0 + BORD.x1) / 2, BORD.y, 0, 1.2, 'class="kd-schaduw kd-schaduw--zacht"');
    s += doos(BORD.x0 + 0.25, BORD.y - 0.05, 0, 0.1, 0.1, 0.5) + doos(BORD.x1 - 0.35, BORD.y - 0.05, 0, 0.1, 0.1, 0.5);
    s += '<polygon class="kd-bord" data-kd-bord points="' + pts([[BORD.x0, BORD.y, 0.45], [BORD.x1, BORD.y, 0.45], [BORD.x1, BORD.y, 1.75], [BORD.x0, BORD.y, 1.75]]) + '"/>';
    s += '<polygon class="kd-bordband" points="' + pts([[BORD.x0 + 0.06, BORD.y + 0.004, 1.24], [BORD.x1 - 0.06, BORD.y + 0.004, 1.24], [BORD.x1 - 0.06, BORD.y + 0.004, 1.7], [BORD.x0 + 0.06, BORD.y + 0.004, 1.7]]) + '"/>';
    var stip = P(BORD.x0 + 0.26, BORD.y + 0.005, 1.47), tekst = P(BORD.x0 + 0.46, BORD.y + 0.005, 1.31);
    s += '<circle class="kd-bordstip" cx="' + stip[0].toFixed(1) + '" cy="' + stip[1].toFixed(1) + '" r="3.6"/>';
    // Tekst op het vlak van het bord: x langs de wereld-x, omlaag langs de hoogte.
    s += '<text class="kd-bordkop" transform="matrix(1,0.5,0,' + HOOG + "," + tekst[0].toFixed(1) + "," + tekst[1].toFixed(1) + ')">Voor jou</text>';
    return s + '<g data-kd-bordkaarten></g>';
  }
  // Kwaliteit: het bord "Voor jou", de bewakingstafel met drie schermen, serverkasten, de mand van Willem en een zitje.
  function kwaliteitSvg(k) {
    var x = k.x0, y = k.y0, s = "";
    s += rond(x + 4.7, y + 1.9, 0, 1.3, 'fill="url(#kd-groen)" class="kd-rekgloed"');
    s += rond(x + 4.45, y + 4.7, 0, 1.6, 'fill="url(#kd-groen)" class="kd-rekgloed"');
    s += bordSvg();
    // Bewakingstafel: drie schermen met de grafieken van Willem (stil beeld, geen animatie).
    blok(x + 3.75, y + 0.95, 1.9, 0.75, 0.16);
    s += rond(x + 4.7, y + 1.32, 0, 1.15, 'class="kd-schaduw kd-schaduw--zacht"');
    s += doos(x + 3.82, y + 1.0, 0, 0.07, 0.65, 0.66) + doos(x + 5.51, y + 1.0, 0, 0.07, 0.65, 0.66);
    s += doos(x + 3.75, y + 0.95, 0.66, 1.9, 0.75, 0.06, ["kd-blad-top", "kd-blad-l", "kd-blad-r"]);
    s += vlak(x + 4.37, y + 1.38, 0.725, 0.66, 0.2, "kd-toets");
    s += doos(x + 5.28, y + 1.42, 0.72, 0.12, 0.12, 0.13, ["kd-mok-top", "kd-mok-l", "kd-mok-r"]);
    [0, 1, 2].forEach(function (i) {
      var sx = x + 4.07 + i * 0.63, vy = y + 1.066, z0 = 0.92, z1 = 1.28;
      s += doos(sx - 0.04, y + 1.08, 0.72, 0.08, 0.05, 0.2);
      s += doos(sx - 0.3, y + 1.02, 0.88, 0.6, 0.04, 0.44);
      s += '<polygon class="kd-bew" points="' + pts([[sx - 0.27, vy, z0], [sx + 0.27, vy, z0], [sx + 0.27, vy, z1], [sx - 0.27, vy, z1]]) + '"/>';
      if (i === 1) {
        [0.12, 0.2, 0.15, 0.26, 0.22].forEach(function (h, n) { var bx = sx - 0.21 + n * 0.09; s += '<polygon class="kd-bewbalk" points="' + pts([[bx, vy + 0.001, z0 + 0.04], [bx + 0.055, vy + 0.001, z0 + 0.04], [bx + 0.055, vy + 0.001, z0 + 0.04 + h], [bx, vy + 0.001, z0 + 0.04 + h]]) + '"/>'; });
      } else {
        var lijn = (i === 0 ? [0.06, 0.13, 0.09, 0.19, 0.15, 0.24, 0.21] : [0.2, 0.17, 0.22, 0.12, 0.16, 0.1, 0.14]).map(function (h, n) { return [sx - 0.23 + n * 0.077, vy + 0.001, z0 + 0.04 + h]; });
        s += '<polyline class="kd-bewlijn" points="' + pts(lijn) + '"/>';
        var c = P(sx + 0.2, vy + 0.001, z1 - 0.06); s += '<circle class="kd-bewstip" cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="1.8"/>';
      }
    });
    blok(x + 4.43, y + 2.08, 0.54, 0.54, 0.08);
    s += stoel(x + 4.7, y + 2.35);
    s += plant(x + 5.45, y + 3.15, true);
    // Zitje: twee fauteuils en een bijzettafel.
    function fauteuil(fx) {
      var fy = y + 4.8, f = ["kd-bank-top", "kd-bank-l", "kd-bank-r"], kus = ["kd-kussen-top", "kd-kussen-l", "kd-kussen-r"];
      blok(fx - 0.33, fy, 0.66, 0.62, 0.1);
      return rond(fx, fy + 0.31, 0, 0.45, 'class="kd-schaduw kd-schaduw--zacht"') + doos(fx - 0.31, fy + 0.02, 0.28, 0.62, 0.16, 0.42, f) +
        doos(fx - 0.33, fy + 0.06, 0, 0.11, 0.56, 0.46, f) + doos(fx - 0.22, fy + 0.06, 0, 0.44, 0.54, 0.28, f) +
        doos(fx - 0.2, fy + 0.18, 0.28, 0.4, 0.4, 0.07, kus) + doos(fx + 0.22, fy + 0.06, 0, 0.11, 0.56, 0.46, f);
    }
    s += fauteuil(x + 1.0);
    var tx = x + 1.62, ty = y + 5.55;
    blok(tx - 0.24, ty - 0.24, 0.48, 0.48, 0.06);
    s += rond(tx, ty, 0, 0.3, 'class="kd-schaduw"') + rond(tx, ty, 0.02, 0.14, 'class="kd-tafelvoet"') + doos(tx - 0.03, ty - 0.03, 0, 0.06, 0.06, 0.5) + rond(tx, ty, 0.5, 0.24, 'class="kd-tafelblad"');
    s += doos(tx - 0.06, ty - 0.08, 0.5, 0.11, 0.11, 0.13, ["kd-mok-top", "kd-mok-l", "kd-mok-r"]);
    s += fauteuil(x + 2.25);
    s += rek(x + 3.6, y + 4.2) + rek(x + 4.45, y + 4.2);
    // De mand van Willem, met kussen.
    blok(MAND[0] - 0.45, MAND[1] - 0.4, 0.9, 0.8, 0.02);
    s += rond(MAND[0], MAND[1], 0, 0.52, 'class="kd-schaduw"') + rond(MAND[0], MAND[1], 0, 0.44, 'class="kd-mand-r"') + rond(MAND[0], MAND[1], 0.14, 0.44, 'class="kd-mand"') + rond(MAND[0], MAND[1], 0.12, 0.31, 'class="kd-mandkussen"');
    return s;
  }
  // Spelletjeskamer: pingpongtafel, tafelvoetbal, twee arcadekasten en zitzakken (van achter naar voren getekend).
  function spelletjeskamer(k) {
    var x = k.x0, y = k.y0, s = "", PP = PINGPONG, V = VOETBAL;
    s += kleed(x + 0.6, y + 1.2, 4.8, 2.8);
    s += rond(PP.x, PP.y, 0, 1.9, 'fill="url(#kd-ijsgloed)" class="kd-ppgloed"');
    var kast = "";
    [x + 0.35, x + 1.2].forEach(function (ax, i) {
      var warm = i === 1, fy = y + 0.825, s = "";
      blok(ax, y + 0.2, 0.72, 0.62, 0.12);
      kast += rond(ax + 0.36, y + 1.3, 0, 0.9, 'fill="url(#' + (warm ? "kd-warm" : "kd-ijsgloed") + ')" class="kd-ppgloed"');
      kast += rond(ax + 0.36, y + 0.5, 0, 0.55, 'class="kd-schaduw"');
      s += doos(ax, y + 0.2, 0, 0.72, 0.62, 1.75, warm ? ["kd-arc2-top", "kd-arc2-l", "kd-arc2-r"] : ["kd-arc1-top", "kd-arc1-l", "kd-arc1-r"]);
      s += '<polygon class="kd-arcmarq' + (warm ? " kd-arcmarq--warm" : "") + '" points="' + pts([[ax + 0.06, fy, 1.52], [ax + 0.66, fy, 1.52], [ax + 0.66, fy, 1.66], [ax + 0.06, fy, 1.66]]) + '"/>';
      s += '<polygon fill="url(#' + (warm ? "kd-arcwarm" : "kd-arcijs") + ')" class="kd-arcscherm" points="' + pts([[ax + 0.1, fy, 1.0], [ax + 0.62, fy, 1.0], [ax + 0.62, fy, 1.42], [ax + 0.1, fy, 1.42]]) + '"/>';
      // Een paar blokjes van het spel op het scherm.
      [[0.2, 1.08, 0.06], [0.34, 1.2, 0.05], [0.47, 1.12, 0.07], [0.28, 1.3, 0.04]].forEach(function (b) { s += '<polygon class="kd-arcpix" points="' + pts([[ax + b[0], fy + 0.001, b[1]], [ax + b[0] + b[2], fy + 0.001, b[1]], [ax + b[0] + b[2], fy + 0.001, b[1] + b[2]], [ax + b[0], fy + 0.001, b[1] + b[2]]]) + '"/>'; });
      s += doos(ax + 0.04, fy, 0.86, 0.64, 0.18, 0.08);
      [[0.2, "kd-knopje"], [0.36, "kd-knopje kd-knopje--groen"], [0.5, "kd-knopje"]].forEach(function (b) { var c = P(ax + b[0], fy + 0.09, 0.95); s += '<circle class="' + b[1] + '" cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="2.1"/>'; });
      // De kasten staan tegen de gang: wie daar loopt, moet áchter de kast langs (anders lijkt hij erover te lopen).
      VOORGROND.push({ z: ax + 0.36 + y + 0.51, svg: s });
    });
    s += kast;
    s += plant(k.x1 - 0.5, y + 0.6, true);
    // Pingpongtafel met net.
    blok(PP.x - PP.b / 2, PP.y - PP.d / 2, PP.b, PP.d, 0.12);
    s += rond(PP.x, PP.y, 0, 1.45, 'class="kd-schaduw kd-schaduw--zacht"');
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (h) { s += doos(PP.x + h[0] * (PP.b / 2 - 0.25) - 0.03, PP.y + h[1] * (PP.d / 2 - 0.18) - 0.03, 0, 0.06, 0.06, 0.7); });
    s += doos(PP.x - PP.b / 2, PP.y - PP.d / 2, 0.7, PP.b, PP.d, 0.045, ["kd-pp-top", "kd-pp-l", "kd-pp-r"]);
    var zt = 0.746, ix = PP.x - PP.b / 2 + 0.04, ax2 = PP.x + PP.b / 2 - 0.04, iy = PP.y - PP.d / 2 + 0.04, ay = PP.y + PP.d / 2 - 0.04;
    s += '<polygon class="kd-pplijn" points="' + pts([[ix, iy, zt], [ax2, iy, zt], [ax2, ay, zt], [ix, ay, zt]]) + '"/>';
    s += '<polyline class="kd-pplijn" points="' + pts([[ix, PP.y, zt], [ax2, PP.y, zt]]) + '"/>';
    s += '<polygon class="kd-net" points="' + pts([[PP.x, PP.y - PP.d / 2 - 0.06, 0.745], [PP.x, PP.y + PP.d / 2 + 0.06, 0.745], [PP.x, PP.y + PP.d / 2 + 0.06, 0.9], [PP.x, PP.y - PP.d / 2 - 0.06, 0.9]]) + '"/>';
    s += '<polyline class="kd-netrand" points="' + pts([[PP.x, PP.y - PP.d / 2 - 0.06, 0.9], [PP.x, PP.y + PP.d / 2 + 0.06, 0.9]]) + '"/>';
    // Tafelvoetbal: de stangen lopen van links naar rechts, de spelers staan aan de korte kanten (niet onder een kamernaam).
    blok(V.x - 0.38, V.y - 0.62, 0.76, 1.24, 0.08);
    s += rond(V.x, V.y, 0, 0.85, 'class="kd-schaduw kd-schaduw--zacht"');
    [[-0.32, -0.55], [0.26, -0.55], [-0.32, 0.49], [0.26, 0.49]].forEach(function (h) { s += doos(V.x + h[0], V.y + h[1], 0, 0.07, 0.07, 0.5, ["kd-vb-top", "kd-vb-l", "kd-vb-r"]); });
    s += doos(V.x - 0.38, V.y - 0.62, 0.5, 0.76, 1.24, 0.32, ["kd-vb-top", "kd-vb-l", "kd-vb-r"]);
    s += vlak(V.x - 0.31, V.y - 0.55, 0.821, 0.62, 1.1, "kd-veld");
    s += '<polyline class="kd-veldlijn" points="' + pts([[V.x - 0.31, V.y, 0.822], [V.x + 0.31, V.y, 0.822]]) + '"/>';
    [-0.4, -0.13, 0.13, 0.4].forEach(function (dy, i) {
      s += doos(V.x - 0.66, V.y + dy - 0.03, 0.86, 0.08, 0.06, 0.08, ["kd-greep", "kd-greep", "kd-greep"]);
      s += '<polyline class="kd-stang" points="' + pts([[V.x - 0.6, V.y + dy, 0.9], [V.x + 0.6, V.y + dy, 0.9]]) + '"/>';
      [-0.18, 0.18].forEach(function (dx) { s += doos(V.x + dx - 0.03, V.y + dy - 0.025, 0.8, 0.06, 0.05, 0.13, i % 2 ? ["kd-vbrood-top", "kd-vbrood-l", "kd-vbrood-r"] : ["kd-vbblauw-top", "kd-vbblauw-l", "kd-vbblauw-r"]); });
      s += doos(V.x + 0.58, V.y + dy - 0.03, 0.86, 0.08, 0.06, 0.08, ["kd-greep", "kd-greep", "kd-greep"]);
    });
    // Zitzakken.
    ZITZAK.forEach(function (z) {
      blok(z[0] - 0.35, z[1] - 0.35, 0.7, 0.7, 0.02);
      var a = P(z[0], z[1], 0.15), b = P(z[0] - 0.1, z[1] - 0.12, 0.34);
      s += rond(z[0], z[1], 0, 0.48, 'class="kd-schaduw"');
      s += '<ellipse class="' + z[2] + '" cx="' + a[0].toFixed(1) + '" cy="' + a[1].toFixed(1) + '" rx="' + (0.4 * Math.SQRT2 * T * 0.92).toFixed(1) + '" ry="' + (0.33 * T).toFixed(1) + '"/>';
      s += '<ellipse class="' + z[2] + 'b" cx="' + b[0].toFixed(1) + '" cy="' + b[1].toFixed(1) + '" rx="' + (0.27 * Math.SQRT2 * T * 0.9).toFixed(1) + '" ry="' + (0.2 * T).toFixed(1) + '"/>';
      s += '<ellipse class="kd-zakglans" cx="' + (b[0] - 0.12 * T).toFixed(1) + '" cy="' + (b[1] - 0.06 * T).toFixed(1) + '" rx="' + (0.1 * T).toFixed(1) + '" ry="' + (0.045 * T).toFixed(1) + '"/>';
    });
    return s;
  }

  function decor() {
    var v = VLOER, s = "";
    s += '<defs><radialGradient id="kd-gloed"><stop offset="0" stop-color="#8B7CFF" stop-opacity=".5"/><stop offset=".55" stop-color="#8B7CFF" stop-opacity=".14"/><stop offset="1" stop-color="#8B7CFF" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="kd-poel"><stop offset="0" stop-color="#8B7CFF" stop-opacity=".5"/><stop offset="1" stop-color="#8B7CFF" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="kd-warm"><stop offset="0" stop-color="#F6C27A" stop-opacity=".5"/><stop offset=".5" stop-color="#F2B36B" stop-opacity=".18"/><stop offset="1" stop-color="#F2B36B" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="kd-bordpoel"><stop offset="0" stop-color="#F2B36B" stop-opacity=".32"/><stop offset="1" stop-color="#F2B36B" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="kd-groen"><stop offset="0" stop-color="#4ADE80" stop-opacity=".28"/><stop offset="1" stop-color="#4ADE80" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="kd-ijsgloed"><stop offset="0" stop-color="#7DD3FC" stop-opacity=".3"/><stop offset="1" stop-color="#7DD3FC" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="kd-arcijs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7DD3FC"/><stop offset="1" stop-color="#3B4FD8"/></linearGradient>' +
      '<linearGradient id="kd-arcwarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6C27A"/><stop offset="1" stop-color="#B4532A"/></linearGradient>' +
      '<linearGradient id="kd-schermaan" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#CFC9FF"/><stop offset="1" stop-color="#8B7CFF"/></linearGradient>' +
      '<linearGradient id="kd-raam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7DD3FC" stop-opacity=".9"/><stop offset="1" stop-color="#7DD3FC" stop-opacity=".12"/></linearGradient></defs>';
    s += doos(v.x0, v.y0, -0.45, v.x1 - v.x0, v.y1 - v.y0, 0.45, ["kd-vloer-top", "kd-vloer-l", "kd-vloer-r"]);
    s += doos(v.x0 - 0.22, v.y0 - 0.22, 0, 0.22, v.y1 - v.y0 + 0.22, 2.3, ["kd-muur-top", "kd-muur-l", "kd-muur-r"]);
    s += doos(v.x0, v.y0 - 0.22, 0, v.x1 - v.x0, 0.22, 2.3, ["kd-muur-top", "kd-muur-l", "kd-muur-r"]);
    KAMERS.forEach(function (k) {
      if (k.links) [k.y0 + 0.9, k.y0 + 3.4].forEach(function (y) { s += '<polygon class="kd-raam" points="' + pts([[v.x0, y, 0.85], [v.x0, y + 1.7, 0.85], [v.x0, y + 1.7, 1.95], [v.x0, y, 1.95]]) + '"/>'; });
      if (k.rechts) [k.x0 + 0.9, k.x0 + 3.4].forEach(function (x) { s += '<polygon class="kd-raam" points="' + pts([[x, v.y0, 0.85], [x + 1.7, v.y0, 0.85], [x + 1.7, v.y0, 1.95], [x, v.y0, 1.95]]) + '"/>'; });
    });
    var volg = KAMERS.slice().sort(function (a, b) { return a.x0 + a.y0 - (b.x0 + b.y0) || a.x0 - b.x0; });
    volg.forEach(function (k) {
      s += '<polygon class="kd-kamer' + (k.id === "koffie" ? " kd-kamer--koffie" : "") + '" points="' + pts([[k.x0, k.y0, 0], [k.x1, k.y0, 0], [k.x1, k.y1, 0], [k.x0, k.y1, 0]]) + '"/>';
      if (["leiding", "verkoop", "kwaliteit", "klantcontact", "administratie", "personeel"].indexOf(k.id) >= 0) s += rond((k.x0 + k.x1) / 2, k.y0 + 2.8, 0, 3.1, 'fill="url(#kd-gloed)" class="kd-gloed" data-kd-gloed="' + k.id + '"');
      if (k.id === "koffie") s += rond((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, 0, 2.8, 'fill="url(#kd-warm)" class="kd-gloed kd-gloed--warm"');
    });
    volg.forEach(function (k) {
      if (!k.links) s += glaswand(k.x0, k.y0, KAMER - 1.4, "y");
      if (!k.rechts) s += glaswand(k.x0, k.y0, KAMER - 1.4, "x");
      // Meubels per kamer (van achter naar voren)
      if (k.id === "leiding") {
        s += kleed(k.x0 + 0.9, k.y0 + 1.0, 4.2, 3.4) + kast(k.x0 + 1.2, k.y0 + 0.12, 3.6, 0.45, "x", 1.15, 2) + plant(k.x0 + 0.55, k.y0 + 0.55, true) + bureauSvg("bram");
      }
      if (["verkoop", "kwaliteit", "klantcontact", "administratie", "personeel"].indexOf(k.id) >= 0) {
        s += kleed(k.x0 + 0.3, k.y0 + 1.1, KAMER - 0.6, 2.55);
        if (k.id === "kwaliteit") s += kwaliteitSvg(k);
        else s += dressoir(k.x0 + 0.15, k.y0 + 3.75, 0.5, 1.7, k.id === "verkoop" || k.id === "administratie");
        Object.keys(BUREAU).forEach(function (id) { var b = BUREAU[id]; if (id !== "bram" && b.x >= k.x0 && b.x < k.x1 && b.y >= k.y0 && b.y < k.y1) s += bureauSvg(id); });
      }
      if (k.id === "jij") s += spelletjeskamer(k);
      if (k.id === "koffie") s += koffiekamer(k);
      if (k.id === "brein") {
        s += kast(k.x0 + 0.15, k.y0 + 0.3, 0.6, 4.9, "y", 1.95, 4) + kast(k.x0 + 1.0, k.y0 + 0.15, 4.85, 0.6, "x", 1.95, 4);
        s += kleed(k.x0 + 1.6, k.y0 + 1.9, 3.4, 2.8, "kd-kleed kd-kleed--warm");
        blok(k.x0 + 2.4, k.y0 + 2.75, 1.6, 1.0, 0.15);
        s += rond(k.x0 + 3.2, k.y0 + 3.25, 0, 1.2, 'fill="url(#kd-warm)" class="kd-ledgloed"');
        s += doos(k.x0 + 2.4, k.y0 + 2.75, 0, 1.6, 1.0, 0.6, ["kd-blad-top", "kd-blad-l", "kd-blad-r"]) + doos(k.x0 + 2.6, k.y0 + 2.95, 0.6, 0.45, 0.3, 0.08, ["kd-boekdicht-top", "kd-boekdicht-l", "kd-boekdicht-r"]);
        s += plant(k.x1 - 0.6, k.y1 - 0.6, true);
      }
      if (k.id === "personeel") s += plant(k.x1 - 0.6, k.y1 - 0.6, true);
    });
    return s;
  }
  // Zachte lichtbundels van boven, in een eigen laag (alleen opacity animeert, geen filters).
  function stralen() {
    var s = '<defs><linearGradient id="kd-straal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ECEAFF" stop-opacity="0"/><stop offset=".4" stop-color="#ECEAFF" stop-opacity=".075"/><stop offset="1" stop-color="#ECEAFF" stop-opacity=".13"/></linearGradient>' +
      '<radialGradient id="kd-straalpoel"><stop offset="0" stop-color="#ECEAFF" stop-opacity=".13"/><stop offset="1" stop-color="#ECEAFF" stop-opacity="0"/></radialGradient></defs>';
    [["leiding", 3, 3.2], ["verkoop", 2.4, 2.6], ["verkoop", 4.6, 3.4], ["kwaliteit", 3, 2.8], ["klantcontact", 3.6, 2.6], ["koffie", 3.0, 2.4], ["koffie", 4.4, 4.4], ["jij", 3.0, 2.6], ["administratie", 2.6, 3.0], ["brein", 3.4, 3.4], ["personeel", 3, 2.8]].forEach(function (r, n) {
      var k = K[r[0]], x = k.x0 + r[1], y = k.y0 + r[2], vl = P(x, y, 0), sch = (n % 3 - 1) * 0.35 * T, top = Math.max(0, vl[1] - 9 * T);
      var bt = 0.28 * T, bo = (0.95 + (n % 2) * 0.25) * T;
      s += '<polygon class="kd-straal" points="' + (vl[0] + sch - bt).toFixed(1) + "," + top.toFixed(1) + " " + (vl[0] + sch + bt).toFixed(1) + "," + top.toFixed(1) + " " + (vl[0] + bo).toFixed(1) + "," + vl[1].toFixed(1) + " " + (vl[0] - bo).toFixed(1) + "," + vl[1].toFixed(1) + '"/>';
      s += rond(x, y, 0, bo / T * 0.95, 'class="kd-straalpoel"');
    });
    return s;
  }

  // ── Opbouw van het podium ──
  var cq = function (v) { return ((v / VB.b) * 100).toFixed(3) + "cqw"; };
  var naar = function (p) { var q = P(p[0], p[1], 0); return "translate(" + cq(q[0]) + "," + cq(q[1]) + ")"; };
  podium.style.setProperty("--t", ((T / VB.b) * 100).toFixed(3) + "cqw");
  // Figuren iets kleiner dan één tegel-eenheid, zodat bureaus en meubels zichtbaar blijven.
  var FIG = 0.84;
  podium.style.setProperty("--tf", ((T * FIG / VB.b) * 100).toFixed(3) + "cqw");
  podium.innerHTML = '<svg class="kd-svg" viewBox="0 0 ' + VB.b + " " + VB.h + '" aria-hidden="true" focusable="false">' + decor() + "</svg>" +
    '<svg class="kd-stralen" viewBox="0 0 ' + VB.b + " " + VB.h + '" aria-hidden="true" focusable="false">' + stralen() + "</svg>" +
    '<div class="kd-laag" data-kd-laag></div>';
  var laag = podium.querySelector("[data-kd-laag]");
  VOORGROND.forEach(function (v) {
    var d = document.createElement("div");
    d.className = "kd-voorgrond"; d.style.zIndex = 100 + Math.round(v.z * 10);
    d.innerHTML = '<svg viewBox="0 0 ' + VB.b + " " + VB.h + '" aria-hidden="true" focusable="false">' + v.svg + "</svg>";
    laag.appendChild(d);
  });
  function label(tekst, x, y, z, extra) { var q = P(x, y, z); var e = document.createElement("span"); e.className = "kd-label" + (extra ? " " + extra : ""); e.style.left = ((q[0] / VB.b) * 100).toFixed(2) + "%"; e.style.top = ((q[1] / VB.h) * 100).toFixed(2) + "%"; e.innerHTML = tekst; laag.appendChild(e); return e; }
  var kamerLabels = {};
  // "Personeel en inkoop" staat op het brede scherm iets naar links (css), vrij van de tafelvoetbaltafel erboven.
  KAMERS.forEach(function (k) { if (k.naam) kamerLabels[k.id] = label(k.naam, k.x0 + 0.1, k.y0 + 0.1, k.links || k.rechts ? 2.75 : k.id === "brein" ? 2.2 : k.id === "jij" ? 2.15 : k.id === "koffie" ? 1.9 : 1.05, k.id === "personeel" ? "kd-label--pi" : ""); });

  // Benen en armen zijn gewone html-blokjes (geen svg): die laten bewegen kost de browser geen layout per beeld.
  var LIJF = '<span class="kd-lijf" aria-hidden="true"><i class="kd-been"></i><i class="kd-been kd-been--r"></i><span class="kd-romp"><i class="kd-arm"></i><i class="kd-arm kd-arm--r"></i>' +
    '<svg viewBox="0 0 40 36" focusable="false"><path class="kd-torso" d="M8 24V10Q8 2 20 2Q32 2 32 10V24Q32 26 30 26H10Q8 26 8 24Z"/><path d="M14 3.5Q20 9 26 3.5" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.6" stroke-linecap="round"/></svg></span></span>';
  // Waakhond Willem is een hond: een kleine hond op vier poten met een kwispelende staart (geen mensfiguur).
  // Staart en poten zijn html (kwispelen en draven zonder layout); lijf en kop zijn één svg.
  var HOND = '<span class="kd-hond" aria-hidden="true">' +
    '<span class="kd-staart"><svg viewBox="1.5 2.5 14 19" focusable="false"><path d="M13 19 Q4 14 6 5" fill="none" stroke="#C08A5B" stroke-width="4.5" stroke-linecap="round"/></svg></span>' +
    '<i class="kd-poot kd-poot--a" style="left:25%"></i><i class="kd-poot kd-poot--b" style="left:34.4%"></i><i class="kd-poot kd-poot--b" style="left:59.4%"></i><i class="kd-poot kd-poot--a" style="left:68.8%"></i>' +
    '<svg class="kd-hondsvg" viewBox="0 0 64 44" focusable="false">' +
    '<ellipse class="kd-hondlijf" cx="31" cy="22" rx="19" ry="10"/><path d="M20 15 Q31 9 43 15" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="2" stroke-linecap="round"/>' +
    '<rect x="44" y="12" width="9" height="3.4" rx="1.7" fill="#8B7CFF"/>' +
    '<g class="kd-hondkop"><ellipse cx="53" cy="10" rx="9" ry="8" fill="#D39A68"/><ellipse cx="60" cy="13" rx="5" ry="3.8" fill="#E8C29C"/><circle cx="63.5" cy="12" r="1.9" fill="#1c1d2b"/>' +
    '<circle cx="55" cy="8" r="1.5" fill="#1c1d2b"/><path d="M47 3 Q43 9 46 15 Q50 12 49.5 4 Z" fill="#8F5F3A"/></g></svg></span>';
  var el = {};
  function zaad(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997; return h / 997; }
  team.forEach(function (t) {
    var fig = document.createElement("div");
    fig.className = "kd-anker";
    if (t.id === "willem") fig.innerHTML = '<span class="kd-pop kd-pop--hond" style="--rol:' + t.kleur + '"><span class="kd-voet"></span><span class="kd-gang">' + HOND + '</span><span class="kd-letop">1</span></span>';
    else fig.innerHTML = '<span class="kd-pop" style="--rol:' + t.kleur + '"><span class="kd-voet"></span><span class="kd-gang">' + LIJF + '<span class="kd-batje"></span><span class="kd-hoofd" style="background-image:url(img/team/' + t.slug + '-128.webp)"></span></span><span class="kd-letop">1</span></span>';
    var kaart = document.createElement("div");
    kaart.className = "kd-anker kd-kaartje";
    kaart.innerHTML = '<span class="kd-naam">' + t.naam + "</span>";
    var bal = document.createElement("div");
    bal.className = "kd-anker kd-ballonanker";
    bal.innerHTML = '<span class="kd-ballon"><span></span></span>';
    var tik = document.createElement("button");
    tik.type = "button"; tik.className = "kd-tik"; tik.tabIndex = -1; tik.setAttribute("data-kd-wie", t.id);
    tik.setAttribute("aria-label", t.vol);
    fig.appendChild(tik);
    laag.appendChild(fig); laag.appendChild(kaart); laag.appendChild(bal);
    var hond = t.id === "willem", z = zaad(t.id);
    el[t.id] = {
      id: t.id, fig: fig, pop: fig.firstChild, kaart: kaart, naamEl: kaart.firstChild, gang: fig.querySelector(".kd-gang"), hond: hond,
      benen: fig.querySelectorAll(hond ? ".kd-poot--a" : ".kd-been"), benen2: hond ? fig.querySelectorAll(".kd-poot--b") : null, armen: hond ? [] : fig.querySelectorAll(".kd-arm"),
      // Iedereen loopt net iets anders: rustig tempo, eigen paslengte.
      vmax: hond ? 1.75 : 1.15 + z * 0.3, acc: hond ? 2.6 : 1.5 + z * 0.4, pas: hond ? 0.34 : 0.46 + z * 0.08,
      bal: bal, balTekst: bal.firstChild.firstChild, ballonTot: 0, ballonNr: 0, taak: null,
      p: null, doel: null, loop: null, dir: 1, z: -1, optie: 0
    };
  });
  el.willem.kaart.hidden = true;

  // ── Routes: A* over het raster, daarna rechttrekken en ronde bochten ──
  function cel(p) { return [Math.min(NX - 1, Math.max(0, Math.floor((p[0] - VLOER.x0) / G))), Math.min(NY - 1, Math.max(0, Math.floor((p[1] - VLOER.y0) / G)))]; }
  function vrijCel(i, j) { return i >= 0 && j >= 0 && i < NX && j < NY && VRIJ[j * NX + i] === 1; }
  function wereld(n) { return [VLOER.x0 + ((n % NX) + 0.5) * G, VLOER.y0 + (Math.floor(n / NX) + 0.5) * G]; }
  function dichtbij(c) {
    if (vrijCel(c[0], c[1])) return c;
    for (var r = 1; r < 14; r++) { var best = null, bd = 1e9; for (var dj = -r; dj <= r; dj++) for (var di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !vrijCel(c[0] + di, c[1] + dj)) continue; var d = di * di + dj * dj; if (d < bd) { bd = d; best = [c[0] + di, c[1] + dj]; } } if (best) return best; }
    return c;
  }
  var gK = new Float32Array(NX * NY), vanK = new Int32Array(NX * NY), dichtK = new Uint8Array(NX * NY), heap = [], fK = new Float32Array(NX * NY);
  function zoek(a, b) {
    var s = dichtbij(cel(a)), d = dichtbij(cel(b)), st = s[1] * NX + s[0], dl = d[1] * NX + d[0];
    gK.fill(1e9); vanK.fill(-1); dichtK.fill(0); heap.length = 0;
    var h = function (n) { var dx = Math.abs((n % NX) - d[0]), dy = Math.abs(Math.floor(n / NX) - d[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    var duw = function (n) { heap.push(n); var i = heap.length - 1; while (i > 0) { var o = (i - 1) >> 1; if (fK[heap[o]] <= fK[n]) break; heap[i] = heap[o]; i = o; } heap[i] = n; };
    var pak = function () { var top = heap[0], last = heap.pop(); if (heap.length) { var i = 0, n = heap.length; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; var fm = fK[last]; if (l < n && fK[heap[l]] < fm) { m = l; fm = fK[heap[l]]; } if (r < n && fK[heap[r]] < fm) m = r; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
    gK[st] = 0; fK[st] = h(st); duw(st);
    var buren = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length) {
      var n = pak(); if (n === dl) break; if (dichtK[n]) continue; dichtK[n] = 1;
      var ci = n % NX, cj = Math.floor(n / NX);
      for (var k = 0; k < 8; k++) {
        var ni = ci + buren[k][0], nj = cj + buren[k][1];
        if (!vrijCel(ni, nj)) continue;
        if (buren[k][2] > 1 && (!vrijCel(ci + buren[k][0], cj) || !vrijCel(ci, cj + buren[k][1]))) continue;
        var m = nj * NX + ni, ng = gK[n] + buren[k][2];
        if (ng < gK[m]) { gK[m] = ng; vanK[m] = n; fK[m] = ng + h(m); duw(m); }
      }
    }
    var rij = [];
    for (var c = dl; c !== -1 && rij.length < NX * NY; c = vanK[c]) { rij.push(wereld(c)); if (c === st) break; }
    rij.reverse();
    if (!rij.length || vanK[dl] === -1 && dl !== st) rij = [];
    return [a].concat(rij.slice(1, -1)).concat([b]);
  }
  function zicht(p, q) { var dx = q[0] - p[0], dy = q[1] - p[1], n = Math.ceil(Math.hypot(dx, dy) / (G * 0.5)); for (var k = 1; k < n; k++) { var c = cel([p[0] + (dx * k) / n, p[1] + (dy * k) / n]); if (!vrijCel(c[0], c[1])) return false; } return true; }
  function maakPad(a, b) {
    var ruw = zoek(a, b), kort = [ruw[0]], i = 0;
    while (i < ruw.length - 1) { var j = ruw.length - 1; while (j > i + 1 && !zicht(ruw[i], ruw[j])) j--; kort.push(ruw[j]); i = j; }
    // Ronde bochten: elke hoek wordt een zachte boog (kwadratische bezier).
    var p = [kort[0]];
    for (var k = 1; k < kort.length - 1; k++) {
      var A = kort[k - 1], B = kort[k], C = kort[k + 1], l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1]);
      var r = Math.min(0.9, l1 / 2, l2 / 2); if (r < 0.02) { p.push(B); continue; }
      var u = [B[0] + ((A[0] - B[0]) * r) / l1, B[1] + ((A[1] - B[1]) * r) / l1], w = [B[0] + ((C[0] - B[0]) * r) / l2, B[1] + ((C[1] - B[1]) * r) / l2];
      for (var q = 0; q <= 8; q++) { var t = q / 8, a1 = (1 - t) * (1 - t), b1 = 2 * (1 - t) * t, c1 = t * t; p.push([a1 * u[0] + b1 * B[0] + c1 * w[0], a1 * u[1] + b1 * B[1] + c1 * w[1]]); }
    }
    p.push(kort[kort.length - 1]);
    var cum = [0];
    for (var m = 1; m < p.length; m++) cum.push(cum[m - 1] + Math.hypot(p[m][0] - p[m - 1][0], p[m][1] - p[m - 1][1]));
    return { p: p, cum: cum, L: cum[cum.length - 1] };
  }
  // Snelheid: optrekken, rustig doorlopen, afremmen.
  function profiel(L, v, a) {
    var ta = v / a, da = (v * ta) / 2;
    if (2 * da > L) { ta = Math.sqrt(L / a); v = a * ta; da = L / 2; }
    var tc = (L - 2 * da) / v, tot = 2 * ta + tc;
    return {
      tot: tot,
      s: function (t) { if (t <= 0) return 0; if (t < ta) return (a * t * t) / 2; if (t < ta + tc) return da + v * (t - ta); if (t < tot) { var r = tot - t; return L - (a * r * r) / 2; } return L; },
      v: function (t) { if (t <= 0 || t >= tot) return 0; if (t < ta) return a * t; if (t < ta + tc) return v; return a * (tot - t); }
    };
  }
  function puntOp(pad, s, e) {
    var c = pad.cum, i = Math.min(e.idx || 1, c.length - 1);
    while (i < c.length - 1 && c[i] < s) i++;
    while (i > 1 && c[i - 1] > s) i--;
    e.idx = i;
    var a = pad.p[i - 1], b = pad.p[i], l = c[i] - c[i - 1] || 1, f = Math.max(0, Math.min(1, (s - c[i - 1]) / l));
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, b[0] - a[0], b[1] - a[1]];
  }

  // ── Houding en positie ──
  function zetPlek(e, p) {
    var q = P(p[0], p[1], 0);
    e.fig.style.transform = "translate(" + cq(q[0]) + "," + cq(q[1]) + ")";
    var z = 100 + Math.round((p[0] + p[1]) * 10);
    if (z !== e.z) { e.z = z; e.fig.style.zIndex = z; }
  }
  function pose(e, bob, been, lean) {
    e.gang.style.transform = "translateY(" + (-bob).toFixed(2) + "%) rotate(" + (lean * e.dir).toFixed(2) + "deg) scaleX(" + e.dir + ")";
    var i;
    if (e.hond) {
      for (i = 0; i < e.benen.length; i++) e.benen[i].style.transform = "rotate(" + been.toFixed(1) + "deg)";
      for (i = 0; i < e.benen2.length; i++) e.benen2[i].style.transform = "rotate(" + (-been).toFixed(1) + "deg)";
      return;
    }
    if (e.benen[0]) { e.benen[0].style.transform = "rotate(" + been.toFixed(1) + "deg)"; e.benen[1].style.transform = "rotate(" + (-been).toFixed(1) + "deg)"; }
    if (e.armen[0]) { e.armen[0].style.transform = "rotate(" + (-been * 0.75).toFixed(1) + "deg)"; e.armen[1].style.transform = "rotate(" + (been * 0.75).toFixed(1) + "deg)"; }
  }
  function rustPose(e) {
    e.gang.style.transform = e.dir < 0 ? "scaleX(-1)" : "";
    var lijst = [].slice.call(e.benen).concat([].slice.call(e.armen)).concat(e.benen2 ? [].slice.call(e.benen2) : []);
    lijst.forEach(function (n) { n.style.transform = ""; });
  }
  function klasse(e, h, extra) { e.pop.className = "kd-pop" + (e.hond ? " kd-pop--hond" : "") + (h ? " " + h : "") + (extra || ""); }

  // ── Lopen: één requestAnimationFrame-lus, alleen als er iets beweegt ──
  var aan = false, raf = 0, vorige = 0, klok = 0;
  function loopNaar(e, doel, klaar) {
    var pad = maakPad(e.p, doel);
    if (pad.L < 0.05) { e.p = doel; e.loop = null; klaar(); return; }
    var delen = [], L = pad.L;
    // Af en toe blijft iemand halverwege even staan (en kijkt om zich heen).
    if (!e.hond && L > 7 && Math.random() < 0.2) { var sp = L * (0.4 + Math.random() * 0.2); delen.push({ s0: 0, s1: sp, prof: profiel(sp, e.vmax, e.acc) }, { s0: sp, s1: L, prof: profiel(L - sp, e.vmax, e.acc), wacht: 0.7 + Math.random() * 0.8 }); }
    else delen.push({ s0: 0, s1: L, prof: profiel(L, e.vmax * (e.hond ? 0.85 + Math.random() * 0.3 : 1), e.acc) });
    e.loop = { pad: pad, delen: delen, i: 0, t: 0, wacht: 0, klaar: klaar, keek: false };
    e.idx = 1;
    klasse(e, "gaat");
    e.kaart.classList.add("is-weg");
    e.bal.classList.remove("is-zicht");
    if (e.hond) labelDruk();
    zetTeller();
    wek();
  }
  function stap(e, dt) {
    var L = e.loop, d = L.delen[L.i];
    if (L.wacht > 0) {
      L.wacht -= dt;
      if (!L.keek && L.wacht < 0.45) { L.keek = true; e.dir = -e.dir; }
      else if (L.keek && L.wacht <= 0) e.dir = -e.dir;
      pose(e, 0, 0, 0);
      return;
    }
    L.t += dt;
    var s = d.s0 + d.prof.s(L.t), v = d.prof.v(L.t), q = puntOp(L.pad, s, e);
    var sx = q[2] - q[3];
    if (Math.abs(sx) > 0.05 * Math.hypot(q[2], q[3])) e.dir = sx > 0 ? 1 : -1;
    zetPlek(e, [q[0], q[1]]);
    e.p = [q[0], q[1]];
    var sf = Math.min(1, v / e.vmax), fase = (s / e.pas) * Math.PI;
    if (e.hond) pose(e, Math.abs(Math.sin(fase)) * 4 * sf, Math.sin(fase) * 26 * sf, 2 * sf);
    else pose(e, Math.abs(Math.sin(fase)) * 4.5 * sf, Math.sin(fase) * 24 * sf, 3.5 * sf);
    if (L.t >= d.prof.tot) {
      if (L.i < L.delen.length - 1) { L.i++; L.t = 0; L.wacht = L.delen[L.i].wacht || 0; L.keek = Math.random() < 0.5; }
      else { var k = L.klaar; e.loop = null; e.p = L.pad.p[L.pad.p.length - 1]; zetPlek(e, e.p); k(); }
    }
  }
  function tik(nu) {
    raf = 0;
    if (!aan || lopenStil) return;
    var dt = Math.min(0.05, Math.max(0, (nu - vorige) / 1000)); vorige = nu;
    klok += dt;
    team.forEach(function (t) { var e = el[t.id]; if (e.loop) stap(e, dt); });
    willemTik(dt);
    boodschappenTik();
    raf = requestAnimationFrame(tik);
  }
  function wek() { if (!raf && aan && !reduce && !lopenStil) { vorige = performance.now(); raf = requestAnimationFrame(tik); } }

  // Willem: draaft zijn ronde van plek naar plek, blijft staan om te snuffelen of even te zitten, en gaat weer verder.
  var willem = { rust: 0, vorige: 0 };
  function willemTik(dt) {
    var e = el.willem;
    if (reduce || e.loop) return;
    willem.rust -= dt;
    if (willem.rust > 0) return;
    var n; do { n = Math.floor(Math.random() * RONDJE.length); } while (n === willem.vorige);
    willem.vorige = n;
    loopNaar(e, RONDJE[n], function () {
      // In zijn mand gaat hij altijd even liggen.
      var r = Math.random(), wat = n === 0 ? "zit-hond" : r < 0.45 ? "snuffelt" : r < 0.7 ? "zit-hond" : "";
      rustPose(e); klasse(e, wat);
      e.bal.style.transform = naar(e.p);
      labelDruk(); zetTeller();
      willem.rust = n === 0 ? 4.5 : wat === "zit-hond" ? 2.6 : wat === "snuffelt" ? 1.8 : 0.9;
      laterOntwarren();
    });
  }

  // ── Thuis = je eigen bureau (wie pauze heeft: de bank in de koffiekamer). Daar zit je stil. ──
  var bezet = {};
  function lid(id) { return team.filter(function (x) { return x.id === id; })[0]; }
  function thuis(t) {
    var e = el[t.id];
    if (t.staat === "pauze") {
      if (!e.bank) { e.bank = PLEK.koffie.filter(function (s) { return s.h === "rust" && !bezet[s.k]; })[0]; bezet[e.bank.k] = t.id; }
      return e.bank.p;
    }
    if (e.bank) { delete bezet[e.bank.k]; e.bank = null; }
    return BUREAU[t.id].stoel;
  }
  function thuisHouding(t) { return t.staat === "pauze" ? "rust" : t.id === "bram" || t.staat === "bezig" ? "typt" : "zit"; }
  function isThuis(e) { return !e.loop && !e.taak; }
  function huisKlasse(t) { var e = el[t.id]; if (isThuis(e)) klasse(e, thuisHouding(t), t.staat === "wacht" ? " is-wacht" : ""); }

  // Schermen en lampen per bureau (één keer opgezocht) en de gloed per kamer; alleen wat verandert wordt aangepast.
  var lichtEls = {}, gloedEls = null, gloedNu = {};
  function lichten() {
    var gloed = {};
    team.forEach(function (t) {
      if (!BUREAU[t.id]) return;
      var e = el[t.id], licht = t.staat === "bezig" && isThuis(e) && t.staat !== "pauze";
      if (e.licht !== licht) {
        e.licht = licht;
        (lichtEls[t.id] = lichtEls[t.id] || podium.querySelectorAll('[data-kd-scherm="' + t.id + '"],[data-kd-halo="' + t.id + '"],[data-kd-poel="' + t.id + '"],[data-kd-regel="' + t.id + '"],[data-kd-lamp="' + t.id + '"]')).forEach(function (n) { n.classList.toggle("is-aan", licht); });
      }
      if (licht) gloed[t.kamer] = true;
    });
    gloedNu = gloed;
    (gloedEls = gloedEls || podium.querySelectorAll("[data-kd-gloed]")).forEach(function (n) { n.classList.toggle("is-druk", !!gloed[n.getAttribute("data-kd-gloed")]); });
    labelDruk();
  }
  // Stipje bij de kamernaam: er wordt gewerkt, Willem is in Kwaliteit, of er wordt gespeeld in de Spelletjeskamer.
  function willemThuis() { var w = el.willem; return !!(w && w.p && !w.loop && kamerBij(w.p) === "kwaliteit"); }
  function labelDruk() {
    var druk = { kwaliteit: willemThuis(), jij: PLEK.spel.some(function (x) { var w = bezet[x.k]; return w && el[w] && !el[w].loop; }) };
    Object.keys(kamerLabels).forEach(function (id) { kamerLabels[id].classList.toggle("is-druk", !!(gloedNu[id] || druk[id])); });
  }
  var ontwarT = 0;
  function laterOntwarren() { clearTimeout(ontwarT); ontwarT = setTimeout(ontwar, 40); }
  function aankomst(id, houding, kijk) {
    var e = el[id], t = lid(id);
    // Kijk naar waar je bent (het bord, de tafel); op het scherm is dat links of rechts.
    if (kijk && e.p) { var sx = (kijk[0] - e.p[0]) - (kijk[1] - e.p[1]); if (Math.abs(sx) > 0.05) e.dir = sx > 0 ? 1 : -1; }
    rustPose(e);
    klasse(e, houding, t.staat === "wacht" ? " is-wacht" : "");
    e.kaart.style.transform = e.bal.style.transform = naar(e.p);
    e.kaart.style.zIndex = laatste.indexOf(id) >= 0 ? 2600 : 2400;
    lichten();
    zetTeller();
    laterOntwarren();
    setTimeout(function () { if (!e.loop) e.kaart.classList.remove("is-weg"); }, 60);
  }

  // ── Loopjes: naar een collega, naar Bram, koffie halen, iets op het bord "Voor jou" in Kwaliteit leggen, printen,
  //    of (wie klaar is of pauze heeft) even naar de Spelletjeskamer. Daarna terug. ──
  function vrij(k) { return !bezet[k]; }
  // Pingpong is altijd met z'n tweeën: wie aan tafel staat of erheen loopt, heeft een maat.
  function speeltPotje(e) { return !!(e.taak && e.taak.maat); }
  function annuleer(e) {
    if (!e.taak) return;
    var taak = e.taak, spel = taak.sleutel && taak.sleutel.indexOf("spel") === 0;
    if (taak.sleutel && bezet[taak.sleutel] === e.id) delete bezet[taak.sleutel];
    e.taak = null;
    var m = taak.maat && el[taak.maat];
    if (m) {
      // Stopt de een, dan stopt de ander ook: nooit één persoon alleen aan de pingpong- of voetbaltafel.
      if (taak.soort === "pp") balletje(false);
      if (m.taak && m.taak.maat === e.id) {
        m.taak.maat = null;
        if (m.taak.fase === "daar") { m.taak.tot = Math.min(m.taak.tot, klok); klasse(m, "staat"); }
        else naarHuis(lid(m.id), true);
      }
    }
    if (spel) lichten();
  }
  function stuur(t, doel, houding, ballon, blijf, sleutel, plek) {
    var e = el[t.id];
    if (speeltPotje(e)) return null;
    annuleer(e);
    if (sleutel) bezet[sleutel] = t.id;
    var taak = e.taak = { sleutel: sleutel, fase: "heen" };
    e.laatsteLoop = klok;
    e.wilNaarHuis = false;
    if (!e.ballonWacht) e.ballonTot = 0;
    loopNaar(e, doel, function () {
      if (e.taak !== taak) return;
      taak.fase = "daar"; taak.tot = klok + blijf;
      aankomst(t.id, houding, plek && plek.kijk);
      if (ballon) zeg(t.id, ballon);
      if (taak.maat) {
        // Samen spelen: het potje begint pas als ze er allebei staan.
        var m = el[taak.maat];
        if (m.taak && m.taak.maat === t.id && m.taak.fase === "daar") {
          taak.tot = m.taak.tot = klok + 11 + Math.random() * 5;
          if (taak.soort === "pp") { klasse(e, "staat speelt"); klasse(m, "staat speelt"); balletje(true); }
        } else taak.tot = klok + 25;
      }
    });
    return taak;
  }
  function naarHuis(t, dwing) {
    var e = el[t.id];
    // Een potje pingpong maak je eerst af; daarna ga je terug.
    if (!dwing && speeltPotje(e)) { e.wilNaarHuis = true; return; }
    annuleer(e);
    e.wilNaarHuis = false;
    if (!e.ballonWacht) e.ballonTot = 0;
    var p = thuis(t), id = t.id;
    if (!e.p || (Math.abs(e.p[0] - p[0]) < 0.01 && Math.abs(e.p[1] - p[1]) < 0.01 && !e.loop)) { e.p = p; zetPlek(e, p); aankomst(id, thuisHouding(t)); return; }
    loopNaar(e, p, function () { aankomst(id, thuisHouding(lid(id))); });
  }
  function koffieHalen(t, blijf) {
    var s = PLEK.koffie.filter(function (x) { return x.h !== "rust" && vrij(x.k); });
    if (!s.length) return false;
    s = s[Math.floor(Math.random() * s.length)];
    return !!stuur(t, s.p, s.h, "Koffie ☕", blijf || 5 + Math.random() * 4, s.k);
  }
  function langsCollega(t) {
    var anderen = team.filter(function (x) { return x.id !== t.id && x.id !== "willem" && BUREAU[x.id] && isThuis(el[x.id]) && x.staat !== "pauze" && vrij("col-" + x.id); });
    if (!anderen.length) return false;
    var zelfde = anderen.filter(function (x) { return x.kamer === t.kamer; }), bron = zelfde.length && Math.random() < 0.6 ? zelfde : anderen;
    var c = bron[Math.floor(Math.random() * bron.length)];
    var st = BUREAU[c.id].stoel, doel = null;
    [[0.85, 0.3], [-0.85, 0.3], [0, 0.95]].some(function (o) { var q = [st[0] + o[0], st[1] + o[1]], k = cel(q); if (vrijCel(k[0], k[1])) { doel = q; return true; } return false; });
    if (!doel) return false;
    return !!stuur(t, doel, "staat", "Vraag aan " + c.naam, 2.5 + Math.random() * 2, "col-" + c.id, { kijk: st });
  }
  function plekUit(groep, t, ballon, blijf) {
    var s = PLEK[groep].filter(function (x) { return vrij(x.k); });
    if (!s.length) return false;
    return !!stuur(t, s[0].p, s[0].h, ballon, blijf, s[0].k, s[0]);
  }
  function naarDressoir(t) {
    var d = DRESSOIR[t.kamer];
    if (!d || !vrij("dr-" + t.kamer)) return false;
    return !!stuur(t, d.p, "staat", d.printer ? "Printen" : "Map pakken", 2 + Math.random() * 1.5, "dr-" + t.kamer);
  }
  // Spelletjeskamer: tafelvoetbal of even op een zitzak. Pingpong plant boodschappenTik zelf (zo'n 10% van de tijd).
  function spelen(t) {
    var s = PLEK.spel.slice(4).filter(function (x) { return vrij(x.k); });
    if (!s.length) return false;
    s = s[Math.floor(Math.random() * s.length)];
    return !!stuur(t, s.p, s.h, s.ballon, 7 + Math.random() * 4, s.k, s);
  }
  // Resterende looptijd (stilstaan meegeteld), om samen bij de tafel aan te komen.
  function rest(e) {
    var L = e.loop, d = L.delen[L.i], r = Math.max(0, L.wacht) + Math.max(0, d.prof.tot - L.t);
    for (var j = L.i + 1; j < L.delen.length; j++) r += L.delen[j].prof.tot + (L.delen[j].wacht || 0);
    return r;
  }
  // Pingpong ("pp", plekken 0 en 1) en tafelvoetbal ("vb", plekken 2 en 3): altijd met z'n tweeën.
  function samen(a, b, soort) {
    var n0 = soort === "pp" ? 0 : 2, pp = PLEK.spel.slice(n0, n0 + 2), ea = el[a.id], eb = el[b.id];
    if (!vrij(pp[0].k) || !vrij(pp[1].k)) return false;
    var links = ea.p[0] <= eb.p[0], pa = links ? pp[0] : pp[1], pb = links ? pp[1] : pp[0];
    var ta = stuur(a, pa.p, pa.h, soort === "pp" ? "Potje pingpong? 🏓" : "Potje tafelvoetbal? ⚽", Infinity, pa.k, pa);
    var tb = ta && stuur(b, pb.p, pb.h, "Ik doe mee!", Infinity, pb.k, pb);
    if (!ta || !tb) { if (ta) naarHuis(a, true); return false; }
    ta.maat = b.id; tb.maat = a.id; ta.soort = tb.soort = soort;
    // Tegelijk aankomen: wie eerder zou zijn, wacht eerst even.
    if (ea.loop && eb.loop) { var da = rest(ea), db = rest(eb); if (da < db) ea.loop.wacht = db - da; else eb.loop.wacht = da - db; ea.loop.keek = eb.loop.keek = true; }
    return true;
  }
  function vrijeMaat(t) {
    var kan = team.filter(function (x) { return x.id !== t.id && x.id !== "bram" && x.id !== "willem" && x.staat !== "pauze" && x.staat !== "wacht" && isThuis(el[x.id]) && el[x.id].p; });
    if (!kan.length) return null;
    var af = function (x) { var p = el[x.id].p, q = el[t.id].p; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
    kan.sort(function (a, b) { return (b.staat === "klaar") - (a.staat === "klaar") || af(a) - af(b); });
    return kan[0];
  }
  // Het balletje stuitert heen en weer zolang er twee spelers aan tafel staan (één animatie op de compositor).
  var balEl = null, balAnim = null;
  function balletje(aanzetten) {
    if (!aanzetten) { if (balAnim) { balAnim.cancel(); balAnim = null; } if (balEl) balEl.hidden = true; return; }
    if (reduce || !laag.animate) return;
    var a = el[bezet[PLEK.spel[0].k]], b = el[bezet[PLEK.spel[1].k]];
    if (!a || !b || !a.p || !b.p) return;
    if (!balEl) { balEl = document.createElement("span"); balEl.className = "kd-anker kd-ppbal"; balEl.innerHTML = "<i></i>"; laag.appendChild(balEl); }
    balEl.hidden = false;
    balEl.style.zIndex = 100 + Math.round((PINGPONG.x + PINGPONG.y) * 10);
    var xa = a.p[0] + 0.5, xb = b.p[0] - 0.5, stappen = [];
    [[xa, xb, PINGPONG.y - 0.12, PINGPONG.y + 0.1], [xb, xa, PINGPONG.y + 0.1, PINGPONG.y - 0.12]].forEach(function (h, n) {
      for (var i = n ? 1 : 0; i <= 8; i++) {
        var u = i / 8, st = 0.62, z = u < st ? 1.0 + (0.76 - 1.0) * (u / st) + Math.sin((u / st) * Math.PI) * 0.3 : 0.76 + (1.0 - 0.76) * ((u - st) / (1 - st)) + Math.sin(((u - st) / (1 - st)) * Math.PI) * 0.18;
        var q = P(h[0] + (h[1] - h[0]) * u, h[2] + (h[3] - h[2]) * u, z);
        stappen.push({ transform: "translate(" + cq(q[0]) + "," + cq(q[1]) + ")" });
      }
    });
    if (balAnim) balAnim.cancel();
    balAnim = balEl.animate(stappen, { duration: 2300, iterations: Infinity });
    if (!aan) balAnim.pause();
  }
  var volgendeLoop = 0, volgendeZeg = 0, volgendeBel = 6, volgendPotje = 10, volgendVoetbal = 50;
  function boodschappenTik() {
    team.forEach(function (t) {
      var e = el[t.id];
      if (e.taak && e.taak.fase === "daar" && klok >= e.taak.tot) naarHuis(t, true);
      else if (e.wilNaarHuis && !e.loop && !speeltPotje(e)) naarHuis(t);
    });
    // Ballonnen die verlopen, verdwijnen; nieuwe krijgen een plekje.
    if (klok >= ontwarOm) { ontwarOm = klok + 1.2; ontwar(); }
    if (klok >= volgendeBel && isThuis(el.karel) && lid("karel").staat === "bezig") { volgendeBel = klok + 14 + Math.random() * 8; bel(); zeg("karel", "Nieuw bericht"); }
    if (klok >= volgendeZeg) {
      volgendeZeg = klok + 4 + Math.random() * 3;
      var zitters = team.filter(function (t) { return t.staat === "bezig" && t.id !== "willem" && isThuis(el[t.id]) && el[t.id].ballonTot < klok; });
      if (zitters.length) { var z = zitters[Math.floor(Math.random() * zitters.length)]; zeg(z.id, z.kort); }
    }
    if (klok < volgendeLoop) return;
    var lopend = team.filter(function (t) { return el[t.id].loop && !el[t.id].hond; }).length;
    if (lopend >= 3) { volgendeLoop = klok + 1; return; }
    var kan = team.filter(function (t) { var e = el[t.id]; return t.id !== "bram" && t.id !== "willem" && t.staat !== "pauze" && isThuis(e) && klok - (e.laatsteLoop || -99) > 14; });
    if (!kan.length) { volgendeLoop = klok + 1; return; }
    // Pingpong: zo vaak dat er in elke 4 minuten minstens twee potjes zijn (ruim 10% van de tijd); tafelvoetbal af en toe.
    // Alleen als er plek is voor twee lopers.
    var soort = klok >= volgendPotje ? "pp" : klok >= volgendVoetbal ? "vb" : null;
    // Is er een potje aan de beurt maar lopen er nog meer dan één? Dan geen nieuw loopje plannen, maar even wachten
    // tot er plek is voor de twee spelers (anders komt een potje bijna nooit aan bod).
    if (soort && lopend > 1) return;
    if (soort && lopend <= 1 && vrij(PLEK.spel[soort === "pp" ? 0 : 2].k) && vrij(PLEK.spel[soort === "pp" ? 1 : 3].k)) {
      var spelers = kan.filter(function (x) { return x.staat !== "wacht"; }), klaarRij = spelers.filter(function (x) { return x.staat === "klaar"; }), bron = klaarRij.length ? klaarRij : spelers;
      // Liefst iemand die dichtbij de Spelletjeskamer zit (korter lopen), uit de drie dichtstbijzijnden.
      var tafel = soort === "pp" ? [PINGPONG.x, PINGPONG.y] : [VOETBAL.x, VOETBAL.y], af = function (x) { var p = el[x.id].p || tafel; return Math.hypot(p[0] - tafel[0], p[1] - tafel[1]); };
      bron = bron.slice().sort(function (a, b) { return af(a) - af(b); }).slice(0, 3);
      var t1 = bron[Math.floor(Math.random() * bron.length)], m = t1 && vrijeMaat(t1);
      if (m && samen(t1, m, soort)) {
        if (soort === "pp") volgendPotje = klok + 70 + Math.random() * 15; else volgendVoetbal = klok + 75 + Math.random() * 30;
        volgendeLoop = klok + 4; return;
      }
      if (soort === "pp") volgendPotje = klok + 6; else volgendVoetbal = klok + 6;
    }
    var t = kan[Math.floor(Math.random() * kan.length)], r = Math.random(), gelukt;
    if (r < 0.28) gelukt = koffieHalen(t);
    else if (r < 0.5) gelukt = langsCollega(t);
    else if (r < 0.64) gelukt = plekUit("jarvis", t, "Overleg met Bram", 2.5 + Math.random() * 1.5);
    else if (r < 0.8) gelukt = plekUit("bord", t, BORDTEKST[Math.floor(Math.random() * BORDTEKST.length)], 1.8);
    else if (r < 0.9) gelukt = naarDressoir(t);
    else {
      // Wie klaar is of pauze heeft, gaat even naar de Spelletjeskamer (tafelvoetbal of een zitzak).
      var rustig = team.filter(function (x) { var e = el[x.id]; return (x.staat === "klaar" || x.staat === "pauze") && x.id !== "bram" && x.id !== "willem" && isThuis(e) && klok - (e.laatsteLoop || -99) > 14; });
      gelukt = rustig.length ? spelen(rustig[Math.floor(Math.random() * rustig.length)]) : naarDressoir(t);
    }
    if (!gelukt) gelukt = langsCollega(t) || koffieHalen(t);
    volgendeLoop = klok + (lopend < 1 ? 1 : lopend < 2 ? 2.5 : 4.5 + Math.random() * 3);
  }

  // ── Tekstballonnetjes: wat iemand nu doet. Hoogstens 3 tegelijk (de nieuwste), nooit over elkaar of een kamernaam. ──
  var ballonNr = 0, ontwarOm = 0;
  function zeg(id, tekst, wacht) {
    var e = el[id], t = lid(id);
    if (!tekst) return;
    wacht = wacht || t.staat === "wacht" && /wacht op jou/i.test(tekst);
    e.balTekst.textContent = tekst;
    e.bal.firstChild.classList.toggle("is-wacht", !!wacht);
    e.ballonWacht = !!wacht;
    e.ballonNr = ++ballonNr;
    e.ballonTot = klok + (wacht ? 12 : 8);
    if (isThuis(e) || !e.loop) e.bal.style.transform = naar(e.p);
    laterOntwarren();
  }

  // ── Extra's: een envelop vliegt naar het bord "Voor jou" in Kwaliteit, Karel krijgt een belletje, +1 bij Klaar ──
  var belEl = (function () {
    var b = BUREAU.karel, q = P(b.x + b.b / 2, b.y + 0.2, 1.75), s = document.createElement("span");
    s.className = "kd-bel"; s.style.left = ((q[0] / VB.b) * 100).toFixed(2) + "%"; s.style.top = ((q[1] / VB.h) * 100).toFixed(2) + "%";
    s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 16h15.4L18 12.6V9a6 6 0 0 0-6-6z" fill="#F6C27A"/><circle cx="12" cy="19" r="2.2" fill="#F6C27A"/></svg>';
    laag.appendChild(s); return s;
  })();
  // Opnieuw laten rinkelen zonder layout op te vragen: klasse eraf, twee beelden later er weer op.
  function bel() { if (!aan || reduce) return; belEl.classList.remove("is-aan"); requestAnimationFrame(function () { requestAnimationFrame(function () { belEl.classList.add("is-aan"); }); }); }
  function envelop(id) {
    var e = el[id];
    if (!aan || reduce || !e.p || !laag.animate) return;
    var a = P(e.p[0], e.p[1], 1.9), b = P((BORD.x0 + BORD.x1) / 2, BORD.y, 1.35), env = document.createElement("span");
    env.className = "kd-post";
    env.innerHTML = '<svg viewBox="0 0 24 18" aria-hidden="true" focusable="false"><rect x="1" y="1" width="22" height="16" rx="2.5" fill="#F6D2A6" stroke="#F2B36B" stroke-width="1.2"/><path d="M2 2.5l10 7 10-7" fill="none" stroke="#B8813F" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    laag.appendChild(env);
    var stappen = [];
    for (var i = 0; i <= 6; i++) { var f = i / 6, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f - Math.sin(f * Math.PI) * 2.2 * T; stappen.push({ transform: "translate(" + cq(x) + "," + cq(y) + ") rotate(" + ((f - 0.5) * 16).toFixed(1) + "deg)", opacity: i === 0 || i === 6 ? 0 : 1 }); }
    var anim = env.animate(stappen, { duration: 1700, easing: "ease-in-out" });
    anim.onfinish = function () { env.remove(); };
  }
  function plusEen() {
    if (!aan || reduce) return;
    var pil = klaarEl.parentNode, p = document.createElement("span");
    p.className = "kd-plus"; p.textContent = "+1"; p.setAttribute("aria-hidden", "true");
    pil.appendChild(p); setTimeout(function () { p.remove(); }, 1300);
  }

  // ── "Wie doet wat": één knop per assistent (ook met het toetsenbord). Tik op een knop of een poppetje = kaartje. ──
  var PAK = { solo: "In elk pakket, vanaf Solo", plus: "Vanaf Plus", pro: "Vanaf Pro", hq: "Alleen in HQ" };
  function nuTekst(t) {
    return t.staat === "pauze" ? "op pauze" : t.staat === "klaar" ? "klaar, " + t.wat : t.staat === "wacht" ? "wacht op jou: " + t.wat : t.staat === "inleveren" ? "levert werk in bij Bram" : t.staat === "ronde" ? "loopt zijn rondje: " + t.wat : "aan het werk: " + t.wat;
  }
  var wieKnop = {}, gekozenId = null, terugFocus = null;
  lijstEl.innerHTML = "";
  team.forEach(function (t) {
    var li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.className = "kd-wie"; b.setAttribute("data-kd-wie", t.id); b.setAttribute("aria-haspopup", "dialog");
    b.innerHTML = '<span class="kd-gezicht" style="background-image:url(img/team/' + t.slug + '-128.webp)"></span><span class="kd-wie__naam">' + t.naam + "</span>";
    li.appendChild(b); lijstEl.appendChild(li); wieKnop[t.id] = b;
  });
  var kaartEl = root.querySelector(".kd-kaart");
  var info = document.createElement("div");
  info.className = "kd-info"; info.hidden = true;
  info.setAttribute("role", "dialog"); info.setAttribute("aria-labelledby", "kd-info-naam");
  info.innerHTML = '<button type="button" class="kd-info__dicht" data-kd-info-dicht aria-label="Sluiten"><span aria-hidden="true">×</span></button>' +
    '<div class="kd-info__kop"><span class="kd-gezicht kd-info__gezicht"></span><div><p class="kd-info__naam" id="kd-info-naam"></p><p class="kd-info__pak"></p></div></div>' +
    '<p class="kd-info__rol"></p><p class="kd-info__nu" aria-live="polite"></p>';
  kaartEl.appendChild(info);
  function vulInfo(t) {
    info.querySelector(".kd-info__gezicht").style.backgroundImage = "url(img/team/" + t.slug + "-128.webp)";
    info.querySelector(".kd-info__naam").textContent = t.vol;
    info.querySelector(".kd-info__pak").textContent = PAK[t.pak] || "";
    info.querySelector(".kd-info__rol").textContent = t.rol;
    var nu = info.querySelector(".kd-info__nu"), tekst = "Nu: " + nuTekst(t);
    if (nu.textContent !== tekst) nu.textContent = tekst;
    info.className = "kd-info is-" + t.staat;
  }
  function openInfo(id, vanKnop) {
    var t = lid(id); if (!t) return;
    gekozenId = id; terugFocus = vanKnop || null;
    vulInfo(t); info.hidden = false;
    team.forEach(function (x) { el[x.id].pop.classList.toggle("is-gekozen", x.id === id); if (wieKnop[x.id]) wieKnop[x.id].classList.toggle("is-gekozen", x.id === id); });
    if (mobiel()) naarKamer(KAMER_VOLG.indexOf(t.id === "willem" && el.willem.p ? kamerBij(el.willem.p) : t.kamer), true);
    if (vanKnop) info.querySelector("[data-kd-info-dicht]").focus({ preventScroll: true });
  }
  function sluitInfo() {
    if (info.hidden) return;
    info.hidden = true; gekozenId = null;
    team.forEach(function (x) { el[x.id].pop.classList.remove("is-gekozen"); if (wieKnop[x.id]) wieKnop[x.id].classList.remove("is-gekozen"); });
    if (terugFocus) terugFocus.focus({ preventScroll: true });
    terugFocus = null;
  }
  root.addEventListener("click", function (e) {
    var w = e.target.closest && e.target.closest("[data-kd-wie]");
    if (w) { var id = w.getAttribute("data-kd-wie"); if (gekozenId === id) sluitInfo(); else openInfo(id, w.classList.contains("kd-wie") ? w : null); return; }
    if (e.target.closest && e.target.closest("[data-kd-info-dicht]")) sluitInfo();
  });
  root.addEventListener("keydown", function (e) { if (e.key === "Escape") sluitInfo(); });

  // ── Telefoon: het kantoor uitvergroot, kamer voor kamer (vegen of de pijltjes), met namen erbij ──
  // De overgang is één transform op het podium (alleen tijdens het glijden een eigen laag); de lopende mensen staan zolang
  // even stil, zodat de telefoon alleen het glijden hoeft te doen. Namen worden vooraf voor de nieuwe kamer geplaatst, dus
  // tijdens het glijden verspringt of knippert er niets. Vegen volgt je vinger; omhoog of omlaag vegen scrolt de pagina.
  var venster = root.querySelector("[data-kd-venster]");
  var kamerNav = root.querySelector("[data-kd-kamers]");
  var naamEl = kamerNav && kamerNav.querySelector(".kd-kamers__naam");
  var kamerNaamEl = kamerNav && kamerNav.querySelector("[data-kd-kamernaam]");
  var kamerNrEl = kamerNav && kamerNav.querySelector("[data-kd-kamernr]");
  var KAMER_VOLG = ["klantcontact", "verkoop", "administratie", "kwaliteit", "personeel", "leiding", "koffie", "jij", "brein"];
  var ZOOM = 3, kamerNr = 0, DUUR = 340;
  var mq = window.matchMedia("(max-width: 719.98px)");
  function mobiel() { return mq.matches; }
  function kamerBij(p) { for (var i = 0; i < KAMERS.length; i++) { var k = KAMERS[i]; if (p[0] >= k.x0 - 0.4 && p[0] <= k.x1 + 0.4 && p[1] >= k.y0 - 0.4 && p[1] <= k.y1 + 0.4) return k.id; } return "koffie"; }
  function inDeKamer(p, k) { return !!p && p[0] >= k.x0 - 0.1 && p[0] <= k.x1 + 0.1 && p[1] >= k.y0 - 0.1 && p[1] <= k.y1 + 0.1; }
  // podXY: waar het podium staat of naartoe glijdt (px); vanXY: waar het vandaan kwam (alleen tijdens een overgang);
  // sleepXY: waar je vinger het podium had gelaten. raam: de maten van het venster (alleen bij het wisselen opgemeten).
  var podXY = null, vanXY = null, sleepXY = null, podB = 0, overgangT = 0, ontwarRaf = 0, glijdtTot = 0, lopenStil = false;
  var raam = { ox: 0, oy: 0, w: 0, h: 0 };
  function doelVoor(n) {
    // De Spelletjeskamer staat iets lager in beeld (minder lege vloer onderin).
    var k = K[KAMER_VOLG[n]], c = P((k.x0 + k.x1) / 2, (k.y0 + k.y1) / 2, k.id === "jij" ? 1.8 : 0.9);
    // offsetLeft/-Top: waar het podium in het venster ligt zonder transform (de bovenrand heeft margin-top: -4%).
    var W = venster.clientWidth, Hv = venster.clientHeight, breed = W * ZOOM, hoog = breed * VB.h / VB.b, ox = podium.offsetLeft, oy = podium.offsetTop;
    raam = { ox: ox, oy: oy, w: W, h: Hv };
    var x = W / 2 - (c[0] / VB.b) * breed - ox, y = Hv / 2 - (c[1] / VB.b) * breed - oy;
    return { xy: [Math.round(Math.min(-ox, Math.max(W - breed - ox, x))), Math.round(Math.min(-oy, Math.max(Hv - hoog - oy, y)))], breed: breed };
  }
  function tr(xy) { return "translate3d(" + xy[0] + "px," + xy[1] + "px,0)"; }
  function zetPodium(xy, glij) {
    podium.classList.toggle("is-glijdt", !!glij);
    podium.style.transform = tr(xy);
  }
  function huidigXY() {
    // Alleen tijdens het glijden staat het podium ergens tussenin; anders is het gewoon podXY (geen stijl opvragen).
    if (podXY && performance.now() > glijdtTot && !wisselAnim) return podXY.slice();
    var m = getComputedStyle(podium).transform;
    if (!m || m === "none") return podXY ? podXY.slice() : [0, 0];
    var v = m.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number);
    return v.length === 6 ? [v[4], v[5]] : [v[12], v[13]];
  }
  // Tijdens glijden en slepen staan de lopers even stil (de klok loopt niet door), daarna gaat alles verder.
  function pauzeLopen() { lopenStil = true; cancelAnimationFrame(raf); raf = 0; }
  function hervatLopen() { if (!lopenStil) return; lopenStil = false; wek(); }
  // Ligt de nieuwe kamer aan de "verkeerde" kant (je veegt naar links, maar de kamer ligt rechts), dan schuift het beeld
  // eerst mee met je vinger en vervaagt, en komt de nieuwe kamer van de andere kant binnen. Alleen transform en opacity.
  var wisselAnim = null;
  function wissel(van, doel, r) {
    var W = raam.w, uit = [van[0] - r * W * 0.22, van[1]], bin = [doel[0] + r * W * 0.22, doel[1]];
    podium.classList.remove("is-glijdt");
    podium.classList.add("is-wisselt");
    podium.style.transform = tr(doel);
    wisselAnim = podium.animate([
      { offset: 0, transform: tr(van), opacity: 1, easing: "cubic-bezier(.4,0,1,1)" },
      { offset: 0.4, transform: tr(uit), opacity: 0 },
      { offset: 0.4, transform: tr(bin), opacity: 0, easing: "cubic-bezier(0,0,.2,1)" },
      { offset: 1, transform: tr(doel), opacity: 1 }
    ], { duration: DUUR + 20 });
    wisselAnim.onfinish = function () { wisselAnim = null; podium.classList.remove("is-wisselt"); };
  }
  // Wie is er nu in deze kamer (stilstaand, ook bezoekers en Willem)? Kwaliteit zonder Willem: "Willem op ronde".
  function inKamer(k) { return team.filter(function (t) { var e = el[t.id]; return !e.loop && inDeKamer(e.p, k); }).length; }
  var tellerTekst = "";
  function zetTeller() {
    if (!kamerNrEl || !podXY || !mobiel()) return;
    var k = K[KAMER_VOLG[kamerNr]], hier = inKamer(k);
    var t = (k.id === "kwaliteit" && !willemThuis() ? "Willem op ronde · " : hier ? hier + (hier === 1 ? " assistent · " : " assistenten · ") : "") + (kamerNr + 1) + " van " + KAMER_VOLG.length;
    if (t !== tellerTekst) { tellerTekst = t; kamerNrEl.textContent = t; }
  }
  function naarKamer(n, vloeiend) {
    if (!venster || !mobiel()) return;
    var richting = n > kamerNr ? 1 : n < kamerNr ? -1 : 0;
    kamerNr = (n + KAMER_VOLG.length) % KAMER_VOLG.length;
    var k = K[KAMER_VOLG[kamerNr]];
    if (podB !== venster.clientWidth * ZOOM) { podB = venster.clientWidth * ZOOM; podium.style.width = podB + "px"; }
    var d = doelVoor(kamerNr);
    var glij = !!(vloeiend && !reduce && podXY && podium.animate);
    var van = glij ? (sleepXY || huidigXY()) : null;
    sleepXY = null;
    if (wisselAnim) { wisselAnim.cancel(); wisselAnim = null; podium.classList.remove("is-wisselt"); }
    podium.classList.remove("is-sleept");
    podXY = d.xy;
    // Volgende = het beeld schuift naar links (zoals bladeren). Klopt de ligging niet, dan de wissel hierboven.
    if (glij && richting && (podXY[0] - van[0]) * richting > 24) { vanXY = null; wissel(van, podXY, richting); }
    else { vanXY = glij ? van : null; zetPodium(podXY, glij); }
    glijdtTot = glij ? performance.now() + DUUR + 40 : 0;
    if (kamerNav) {
      kamerNaamEl.textContent = k.naam;
      zetTeller();
      if (glij && naamEl.animate) naamEl.animate([{ opacity: 0.3, transform: "translateX(" + (richting * 14) + "px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.22,.8,.24,1)" });
    }
    clearTimeout(overgangT);
    cancelAnimationFrame(ontwarRaf);
    if (glij) {
      pauzeLopen();
      // Namen pas plaatsen als het glijden al loopt (dan hapert de overgang niet); klaar = nog één keer voor alleen de nieuwe kamer.
      ontwarRaf = requestAnimationFrame(function () { ontwarRaf = requestAnimationFrame(ontwar); });
      overgangT = setTimeout(eindeOvergang, DUUR + 80);
    } else { ontwar(); hervatLopen(); }
  }
  function eindeOvergang() {
    clearTimeout(overgangT);
    podium.classList.remove("is-glijdt");
    vanXY = null;
    ontwar();
    hervatLopen();
  }
  function zetWeergave() {
    if (!venster) return;
    if (mobiel()) naarKamer(kamerNr);
    else { podXY = vanXY = sleepXY = null; podB = 0; podium.classList.remove("is-glijdt", "is-sleept", "is-wisselt"); podium.style.width = ""; podium.style.transform = ""; hervatLopen(); }
    laterOntwarren();
  }
  if (kamerNav) {
    kamerNav.querySelector("[data-kd-vorige]").addEventListener("click", function () { naarKamer(kamerNr - 1, true); });
    kamerNav.querySelector("[data-kd-volgende]").addEventListener("click", function () { naarKamer(kamerNr + 1, true); });
  }
  if (venster) {
    // Vegen: na 8 px weten we of het zijwaarts is (kamer wisselen) of omhoog/omlaag (de pagina scrolt, wij doen niets).
    var vx0 = null, vy0 = null, vt0 = 0, zijwaarts = null, vegDx = 0, vegRaf = 0, vegBasis = null;
    var vegPlek = function (dx) { var w = raam.w || venster.clientWidth; return [Math.round(vegBasis[0] + Math.max(-w * 0.3, Math.min(w * 0.3, dx * 0.5))), vegBasis[1]]; };
    var vegFrame = function () { vegRaf = 0; if (!vegBasis) return; sleepXY = vegPlek(vegDx); zetPodium(sleepXY, false); };
    var vegStop = function () { vx0 = null; cancelAnimationFrame(vegRaf); vegRaf = 0; };
    venster.addEventListener("touchstart", function (e) {
      if (!mobiel() || e.touches.length !== 1) { vegStop(); return; }
      var t = e.touches[0]; vx0 = t.clientX; vy0 = t.clientY; vt0 = e.timeStamp; zijwaarts = null; vegDx = 0; vegBasis = null; sleepXY = null;
    }, { passive: true });
    venster.addEventListener("touchmove", function (e) {
      if (vx0 === null) return;
      if (e.touches.length !== 1) { var was = zijwaarts && vegBasis; vegStop(); if (was) naarKamer(kamerNr, true); return; }
      var t = e.touches[0], dx = t.clientX - vx0, dy = t.clientY - vy0;
      if (zijwaarts === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        zijwaarts = Math.abs(dx) > Math.abs(dy);
        if (!zijwaarts) { vegStop(); return; }
        if (!reduce && podXY) {
          vegBasis = huidigXY();
          if (wisselAnim) { wisselAnim.cancel(); wisselAnim = null; podium.classList.remove("is-wisselt"); }
          glijdtTot = 0; clearTimeout(overgangT); vanXY = null;
          podium.classList.add("is-sleept");
          pauzeLopen();
        }
      }
      vegDx = dx;
      if (vegBasis && !vegRaf) vegRaf = requestAnimationFrame(vegFrame);
    }, { passive: true });
    venster.addEventListener("touchend", function (e) {
      if (vx0 === null) return;
      var t = e.changedTouches[0], dx = t.clientX - vx0, dy = t.clientY - vy0, snel = Math.abs(dx) / Math.max(1, e.timeStamp - vt0) > 0.3;
      var was = zijwaarts; vegStop();
      if (!was) return;
      // Het glijden begint precies waar het podium nu staat (de laatst getekende sleepstand): geen sprong bij loslaten.
      if (vegBasis && !sleepXY) sleepXY = vegBasis.slice();
      if ((Math.abs(dx) > 50 || (snel && Math.abs(dx) > 24)) && Math.abs(dx) > Math.abs(dy)) naarKamer(kamerNr + (dx < 0 ? 1 : -1), true);
      else if (vegBasis) naarKamer(kamerNr, true);
      vegBasis = null;
    }, { passive: true });
    venster.addEventListener("touchcancel", function () { var was = zijwaarts && vegBasis; vegStop(); if (was) naarKamer(kamerNr, true); vegBasis = null; }, { passive: true });
  }
  if (mq.addEventListener) mq.addEventListener("change", zetWeergave);
  podium.addEventListener("transitionend", function (e) { if (e.target === podium && e.propertyName === "transform" && vanXY) eindeOvergang(); });
  var laatsteB = window.innerWidth;
  window.addEventListener("resize", function () { if (window.innerWidth === laatsteB) return; laatsteB = window.innerWidth; if (mobiel()) naarKamer(kamerNr); });

  var laatste = [];
  function bijwerken() {
    var wacht = team.filter(function (t) { return t.staat === "wacht"; }).length;
    team.forEach(function (t) { var e = el[t.id]; e.kaart.classList.toggle("is-net", laatste.indexOf(t.id) >= 0); e.kaart.style.zIndex = laatste.indexOf(t.id) >= 0 ? 2600 : 2400; if (t.id !== "willem") huisKlasse(t); });
    lichten();
    podium.querySelector("[data-kd-bord]").classList.toggle("is-aan", wacht > 0);
    podium.querySelector("[data-kd-bordpoel]").classList.toggle("is-aan", wacht > 0);
    var kaarten = "";
    for (var i = 0; i < wacht; i++) { var x = BORD.x0 + 0.3 + i * 0.85; kaarten += '<polygon class="kd-bordkaart" points="' + pts([[x, BORD.y + 0.01, 0.6], [x + 0.62, BORD.y + 0.01, 0.6], [x + 0.62, BORD.y + 0.01, 1.12], [x, BORD.y + 0.01, 1.12]]) + '"/>'; }
    podium.querySelector("[data-kd-bordkaarten]").innerHTML = kaarten;
    laterOntwarren();
    wachtEl.textContent = String(wacht);
    var bezig = team.filter(function (t) { return t.staat === "bezig" || t.staat === "ronde" || t.staat === "inleveren"; }).length;
    var pauze = team.filter(function (t) { return t.staat === "pauze"; }).length;
    var klaarN = team.filter(function (t) { return t.staat === "klaar"; }).length;
    // Telt altijd op tot 14: aan het werk + wachten + klaar + pauze.
    tellingEl.textContent = team.length + " assistenten: " + bezig + " aan het werk · " + wacht + (wacht === 1 ? " wacht" : " wachten") + " op jou · " + klaarN + " klaar · " + pauze + " op pauze";
    team.forEach(function (t) {
      var b = wieKnop[t.id]; if (!b) return;
      b.className = "kd-wie is-" + t.staat + (gekozenId === t.id ? " is-gekozen" : "");
      b.setAttribute("aria-label", t.vol + ", " + nuTekst(t));
    });
    if (gekozenId) vulInfo(lid(gekozenId));
  }
  // Beginbeeld: iedereen aan zijn bureau, Rosa op de bank, Petra even aan de koffie (ook het stille beeld).
  function begin() {
    team.forEach(function (t) {
      var e = el[t.id];
      if (t.id === "willem") { e.p = reduce ? WILLEM_STIL : RONDJE[0]; zetPlek(e, e.p); klasse(e, reduce ? "zit-hond" : ""); e.bal.style.transform = naar(e.p); return; }
      e.p = thuis(t); zetPlek(e, e.p); aankomst(t.id, thuisHouding(t)); e.kaart.classList.remove("is-weg");
    });
    [["petra", 4, 11]].forEach(function (r) {
      var e = el[r[0]], s = PLEK.koffie[r[1]];
      bezet[s.k] = r[0]; e.taak = { sleutel: s.k, fase: "daar", tot: r[2] }; e.laatsteLoop = 0;
      e.p = s.p; zetPlek(e, e.p); aankomst(r[0], s.h); e.kaart.classList.remove("is-weg");
    });
    zeg("karel", "Mail beantwoorden"); zeg("bob", "Bon verwerken"); zeg("mila", "Post maken"); zeg("petra", "Koffie ☕"); zeg("olivia", "Wacht op jou", true);
    bijwerken();
  }

  // Naamkaartjes en ballonnen: nooit over elkaar en nooit over een kamernaam. Per kaartje een paar plekken proberen;
  // het vorige plekje heeft voorrang, zodat niets verspringt. Een ballon die nergens past, wacht even.
  // Eerst alles opmeten, dan rekenen, dan pas schrijven: zo kost dit hooguit één layout (nooit heen en weer).
  function maatVan(n) { var t = n.textContent, c = n.__m; if (!c || c[2] !== t || c[3] !== mq.matches) c = n.__m = [n.offsetWidth, n.offsetHeight, t, mq.matches]; return c; }
  function zetTf(n, tf) { if (n.__tf !== tf) { n.__tf = tf; n.style.transform = tf; } }
  function ontwar() {
    // 1. Lezen
    var pr = podium.getBoundingClientRect();
    if (!pr.width) return;
    var tel = !!(mobiel() && venster && podXY), kamer = tel ? K[KAMER_VOLG[kamerNr]] : null;
    var lab = Object.keys(kamerLabels).map(function (id) { var r = kamerLabels[id].getBoundingClientRect(); return { id: id, r: { left: r.left - pr.left, top: r.top - pr.top, right: r.right - pr.left, bottom: r.bottom - pr.top, width: r.width } }; });
    var kaartjesAan = getComputedStyle(el.karel.kaart).display !== "none";
    var namen = kaartjesAan ? team.filter(function (t) { var e = el[t.id]; return !e.kaart.hidden && !e.loop && e.p; }) : [];
    var maxB = tel ? 2 : 3;
    var kandidaten = team.filter(function (t) { var e = el[t.id]; return e.ballonTot > klok && !e.loop && e.p; }).sort(function (a, b) { return el[b.id].ballonNr - el[a.id].ballonNr; }).slice(0, maxB + 2);
    var mN = {}, mB = {};
    namen.forEach(function (t) { mN[t.id] = maatVan(el[t.id].naamEl); });
    kandidaten.forEach(function (t) { mB[t.id] = maatVan(el[t.id].bal.firstChild); });

    // 2. Rekenen (alles in px ten opzichte van het podium)
    var schaal = pr.width / VB.b, tpx = T * FIG * schaal;
    var plek = function (p) { var q = P(p[0], p[1], 0); return { left: q[0] * schaal, top: q[1] * schaal }; };
    // Op de telefoon zie je één kamer: alleen wie daar is krijgt een naam, en alleen de naam van die kamer staat erbij.
    var venst = function (xy) { var l = -(raam.ox + xy[0]), t = -(raam.oy + xy[1]); return { left: Math.max(0, l), top: Math.max(0, t), right: Math.min(pr.width, l + raam.w), bottom: Math.min(pr.height, t + raam.h) }; };
    var pod = tel ? venst(podXY) : { left: 0, top: 0, right: pr.width, bottom: pr.height }, vis = pod;
    if (tel && vanXY) { var v2 = venst(vanXY); vis = { left: Math.min(pod.left, v2.left), top: Math.min(pod.top, v2.top), right: Math.max(pod.right, v2.right), bottom: Math.max(pod.bottom, v2.bottom) }; }
    var past = function (r, w) { return r.left >= w.left + 2 && r.right <= w.right - 2 && r.top >= w.top + 2 && r.bottom <= w.bottom - 2; };
    var hoofdIn = function (a) { return past({ left: a.left - 0.72 * tpx, right: a.left + 0.72 * tpx, top: a.top - 2.42 * tpx, bottom: a.top - 0.96 * tpx }, pod); };
    var hier = function (e) { return !tel || (inDeKamer(e.p, kamer) && hoofdIn(plek(e.p))); };
    var labUit = {};
    lab.forEach(function (l) { labUit[l.id] = tel && (l.id !== kamer.id || !past(l.r, vis)); });
    var vast = lab.filter(function (l) { return !labUit[l.id] && l.r.width > 0; }).map(function (l) { return l.r; });
    var raakt = function (a, b) { return a.left < b.right + 2 && b.left < a.right + 2 && a.top < b.bottom + 2 && b.top < a.bottom + 2; };
    var overlap = function (a, b) { return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); };
    var gezet = [], doen = [];
    function kies(n, a, maat, opties, voorkeur, moet) {
      var w = maat[0], h = maat[1], lijst = opties(w, h), alles = vast.concat(gezet);
      var volgorde = [voorkeur].concat(lijst.map(function (_, i) { return i; }).filter(function (i) { return i !== voorkeur; }));
      var beste = null, minst = 1e12, reserve = null;
      for (var k = 0; k < volgorde.length; k++) {
        var o = lijst[volgorde[k]], r = { left: a.left + o[0], top: a.top + o[1], right: a.left + o[0] + w, bottom: a.top + o[1] + h };
        var binnen = past(r, pod), botst = alles.some(function (b) { return raakt(r, b); });
        if (binnen && !botst) { beste = { i: volgorde[k], r: r, o: o }; break; }
        // Tijdens een overgang houdt wie al stond zijn plekje (geen sprong terwijl het glijdt).
        if (!reserve && vis !== pod && !botst && past(r, vis)) reserve = { i: volgorde[k], r: r, o: o };
        if (!moet) continue;
        var m = alles.reduce(function (s2, b) { return s2 + overlap(r, b); }, 0) + (binnen ? 0 : 1e6);
        if (m < minst) { minst = m; beste = { i: volgorde[k], r: r, o: o }; }
      }
      if (reserve && (!beste || !past(beste.r, pod))) beste = reserve;
      if (!beste) return null;
      var zicht = !tel || past(beste.r, vis);
      doen.push([n, "translate(" + beste.o[0].toFixed(1) + "px," + beste.o[1].toFixed(1) + "px)", !zicht]);
      if (zicht) gezet.push(beste.r);
      return beste.i;
    }
    var naamUit = [];
    namen.forEach(function (t) {
      var e = el[t.id];
      if (!hier(e)) { naamUit.push(e.naamEl); return; }
      e.optie = kies(e.naamEl, plek(e.p), mN[t.id], function (w, h) { return [[-w / 2, 0.1 * tpx], [-w / 2, -2.9 * tpx - h], [0.5 * tpx, -0.35 * tpx], [-w - 0.5 * tpx, -0.35 * tpx], [-w / 2, 0.1 * tpx + h + 3], [0.8 * tpx, -1.7 * tpx - h / 2], [-w - 0.8 * tpx, -1.7 * tpx - h / 2], [-w / 2, 0.1 * tpx + 2 * (h + 3)]]; }, e.optie, true);
    });
    // Ballonnen: alleen wie stilstaat (op de telefoon: wie in deze kamer is); de nieuwste eerst.
    var zichtB = 0, toon = {};
    kandidaten.forEach(function (t) {
      var e = el[t.id];
      if (zichtB >= maxB || !hier(e)) return;
      var hoog = e.hond ? 1.6 : 2.75;
      var i = kies(e.bal.firstChild, plek(e.p), mB[t.id], function (w, h) { var y0 = -hoog * tpx - h - 6, y1 = y0 - h - 6; return [[-w / 2, y0], [-w * 0.2, y0 + 4], [-w * 0.8, y0 + 4], [-w / 2, y1], [-w * 0.1, y1], [-w * 0.9, y1], [0.55 * tpx, -1.9 * tpx - h / 2], [-w - 0.55 * tpx, -1.9 * tpx - h / 2]]; }, e.balOptie || 0, false);
      if (i !== null) { e.balOptie = i; toon[t.id] = true; zichtB++; }
    });

    // 3. Schrijven
    lab.forEach(function (l) { kamerLabels[l.id].classList.toggle("is-buiten", labUit[l.id]); });
    naamUit.forEach(function (n) { n.classList.add("is-buiten"); });
    doen.forEach(function (d) { zetTf(d[0], d[1]); d[0].classList.toggle("is-buiten", d[2]); });
    team.forEach(function (t) { var e = el[t.id]; if (toon[t.id]) e.bal.firstChild.classList.toggle("is-staart", e.balOptie === 0); e.bal.classList.toggle("is-zicht", !!toon[t.id]); });
  }
  var rT = 0;
  var rB = window.innerWidth;
  window.addEventListener("resize", function () { if (window.innerWidth === rB) return; rB = window.innerWidth; clearTimeout(rT); rT = setTimeout(ontwar, 150); });

  // Bram zegt iets: de zin verschijnt woord voor woord.
  var bramEl = root.querySelector("[data-kd-bram]");
  var bramTekst = root.querySelector("[data-kd-bram-tekst]");
  var typTimer = null;
  function zegBram(zin) {
    clearInterval(typTimer);
    var woorden = zin.split(" "), i = 0;
    bramEl.classList.add("is-praat");
    bramTekst.textContent = "";
    typTimer = setInterval(function () {
      bramTekst.textContent = woorden.slice(0, ++i).join(" ");
      if (i >= woorden.length) { clearInterval(typTimer); setTimeout(function () { bramEl.classList.remove("is-praat"); }, 600); }
    }, 110);
  }

  // Het scenario: [wie, nieuwe staat, wat, ballon (kort), regel voor "Nu gebeurt er", (optioneel) wat Bram zegt]
  var SCENARIO = [
    ["bram", "bezig", "verdeelt het werk", "Werk verdelen", "Bram wijst een nieuwe e-mail toe aan Karel", "Nieuwe aanvraag via e-mail. Karel pakt hem op."],
    ["karel", "klaar", "wacht op nieuw werk", "Klaar", "Karel heeft een bericht beantwoord"],
    ["olivia", "bezig", "maakt een offerte", "Offerte voor Lisa", "Olivia begint aan een nieuwe offerte"],
    ["karel", "bezig", "beantwoordt een bericht", "Mail beantwoorden", "Karel beantwoordt een e-mail"],
    ["henk", "klaar", "wacht op nieuw werk", "Klaar", "Henk heeft een offerte opgevolgd"],
    ["anne", "bezig", "maakt een factuur", "Factuur voor Jan", "Anne maakt een factuur"],
    ["pieter", "klaar", "wacht op nieuw werk", "Klaar", "Pieter heeft een afspraak gepland", "Pieter heeft de afspraak van morgen vastgezet."],
    ["olivia", "inleveren", "levert werk in", "Offerte naar Bram", "Olivia levert de offerte in bij Bram"],
    ["cees", "klaar", "wacht op nieuw werk", "Klaar", "Cees heeft een overzicht klaargezet"],
    ["olivia", "wacht", "offerte wacht op jouw goedkeuring", "Wacht op jou", "Olivia: offerte wacht op jouw goedkeuring", "De offerte van Olivia ligt klaar. Wil jij er even naar kijken?"],
    ["henk", "bezig", "volgt een offerte op", "Offerte opvolgen", "Henk volgt een offerte op"],
    ["anne", "inleveren", "levert werk in", "Factuur naar Bram", "Anne levert de factuur in bij Bram"],
    ["pieter", "bezig", "plant een afspraak", "Afspraak plannen", "Pieter plant een afspraak via Messenger"],
    ["anne", "wacht", "factuur wacht op jouw goedkeuring", "Wacht op jou", "Anne: factuur wacht op jouw goedkeuring", "Er wachten 2 dingen op jou: een offerte en een factuur."],
    ["karel", "bezig", "beantwoordt een bericht", "Instagram-bericht", "Karel beantwoordt een bericht via Instagram"],
    ["cees", "bezig", "schrijft een overzicht", "Overzicht maken", "Cees schrijft een overzicht"],
    ["bob", "klaar", "wacht op nieuw werk", "Klaar", "Bob heeft 3 bonnetjes verwerkt"],
    ["samantha", "bezig", "beantwoordt een comment onder je laatste post", "Comment beantwoorden", "Samantha beantwoordt een comment onder je laatste post"],
    ["mila", "wacht", "post wacht op jouw goedkeuring", "Wacht op jou", "Mila: post over de badkamer wacht op jouw akkoord"],
    ["samantha", "klaar", "wacht op nieuw werk", "Klaar", "Samantha stuurt een privébericht met de details naar iemand die reageerde"],
    ["ivo", "klaar", "wacht op nieuw werk", "Klaar", "Ivo: tegels besteld na jouw akkoord, levering donderdag"],
    ["wout", "klaar", "wacht op nieuw werk", "Klaar", "Wout: werkbriefje voor dinsdag klaar, alleen de kitspuit mist nog"],
    ["petra", "bezig", "verwerkt een verlofaanvraag", "Verlof regelen", "Petra zet het verlof van Kim in het rooster"],
    ["willem", "ronde", "controleert of alles draait", "Alles draait", "Willem heeft alle kanalen nagelopen: alles werkt", "Alles draait. Willem heeft net alle kanalen gecontroleerd."]
  ];
  function feedRegel(t, tekst, staat) {
    var li = document.createElement("li");
    li.className = "kd-feed__rij is-" + staat;
    var rest = tekst.indexOf(t.naam) === 0 ? tekst.slice(t.naam.length) : " " + tekst;
    li.innerHTML = '<span class="kd-gezicht" style="background-image:url(img/team/' + t.slug + '-128.webp)"></span><span class="kd-feed__t"><b>' + t.naam + "</b>" + rest + '</span><time>nu</time>';
    return li;
  }
  // Begin: de regels uit de HTML krijgen hetzelfde uiterlijk.
  (function () {
    var b = [["karel", "Karel beantwoordt een bericht via Instagram", "bezig"], ["olivia", "Olivia: offerte wacht op jouw goedkeuring", "wacht"], ["henk", "Henk geeft een afspraakvraag door aan Pieter", "bezig"]];
    logEl.innerHTML = "";
    b.forEach(function (r, n) { var t = lid(r[0]); var li = feedRegel(t, r[1], r[2]); li.querySelector("time").textContent = n === 0 ? "nu" : (n * 2) + " min"; logEl.appendChild(li); });
  })();
  var klaar = 23, stapNr = 0, timer = null;
  function volgende() {
    var s = SCENARIO[stapNr % SCENARIO.length];
    stapNr++;
    if (stapNr % SCENARIO.length === 0) { var oud = team; team = JSON.parse(JSON.stringify(start)); team.forEach(function (t, i) { if (oud[i].staat === "pauze" || t.staat === "pauze") naarHuis(t); }); }
    var t = lid(s[0]), e = el[t.id];
    var was = t.staat;
    t.staat = s[1]; t.wat = s[2]; if (s[1] === "bezig") t.kort = s[3];
    laatste = [s[0]].concat(laatste.filter(function (x) { return x !== s[0]; })).slice(0, 2);
    logEl.insertBefore(feedRegel(t, s[4], s[1]), logEl.firstChild);
    while (logEl.children.length > 4) logEl.removeChild(logEl.lastChild);
    Array.prototype.forEach.call(logEl.querySelectorAll("time"), function (tm, n) { tm.textContent = n === 0 ? "nu" : n + " min"; });
    if (s[5] && bramEl) zegBram(s[5]);
    if (t.id === "willem") zeg("willem", s[3]);
    else if (t.id === "bram") zeg("bram", s[3]);
    else if (s[1] === "klaar") { klaarEl.textContent = String(++klaar); plusEen(); if (!speeltPotje(e) && !(Math.random() < 0.3 && spelen(t)) && !koffieHalen(t)) naarHuis(t); }
    else if (s[1] === "inleveren") { if (!plekUit("jarvis", t, s[3], 2.5)) naarHuis(t); }
    else if (s[1] === "wacht") {
      envelop(t.id); zeg(t.id, "Wacht op jou", true);
      // Er wacht iets op jou: een potje wordt netjes afgemaakt (beide spelers stoppen zo), daarna terug naar het bureau.
      if (speeltPotje(e) && e.taak.fase === "daar") e.taak.tot = Math.min(e.taak.tot, klok + 1.5);
      if (e.taak && e.taak.fase !== "heen") naarHuis(t);
    }
    else if (s[1] === "bezig") {
      if (!isThuis(e) || was === "pauze") naarHuis(t);
      if (!speeltPotje(e)) zeg(t.id, s[3]);
      if (t.id === "karel") bel();
    }
    bijwerken();
  }
  function speel(nu) {
    aan = nu;
    clearInterval(timer);
    timer = nu ? setInterval(volgende, 3400) : null;
    podium.classList.toggle("kd-stil", !nu);
    // Wie halverwege stilstaat, krijgt zijn naamkaartje terug; bij verder spelen verdwijnt het weer tot hij er is.
    team.forEach(function (t) {
      var e = el[t.id]; if (!e.loop || e.hond) return;
      if (nu) e.kaart.classList.add("is-weg");
      else { e.kaart.style.transform = naar(e.p); e.kaart.classList.remove("is-weg"); }
    });
    if (balAnim) { if (nu) balAnim.play(); else balAnim.pause(); }
    if (nu) wek(); else { cancelAnimationFrame(raf); raf = 0; ontwarStil(); }
    knop.setAttribute("aria-pressed", nu ? "false" : "true");
    knop.textContent = nu ? "Animaties uit" : "Animaties aan";
  }
  // Stilgezet: ook wie onderweg was telt mee bij het ontwarren.
  function ontwarStil() {
    var lopers = team.filter(function (t) { return el[t.id].loop && !el[t.id].hond; });
    var bewaar = lopers.map(function (t) { var l = el[t.id].loop; el[t.id].loop = null; return l; });
    ontwar();
    lopers.forEach(function (t, i) { el[t.id].loop = bewaar[i]; });
  }
  var handmatigStil = false;
  knop.addEventListener("click", function () { handmatigStil = aan; speel(!aan); });

  begin();
  zetWeergave();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ontwar);
  // Minder beweging gevraagd: stil beeld, en dan ook geen knop die animaties belooft.
  if (reduce) { speel(false); knop.hidden = true; knop.style.display = "none"; return; }
  if ("IntersectionObserver" in window) {
    speel(false);
    new IntersectionObserver(function (e) {
      if (handmatigStil) return;
      speel(e[0].isIntersecting);
    }, { threshold: 0.2 }).observe(podium.parentNode);
  } else {
    speel(true);
  }
})();
