"use strict";
const $ = id => document.getElementById(id);
const LARGE = matchMedia("(min-width: 900px)"), CALME = matchMedia("(prefers-reduced-motion: reduce)"), NUIT = matchMedia("(prefers-color-scheme: dark)");
const INSTALLEE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const SUIVI = ["go", "demande envoyée", "réponse reçue", "visite prévue"], RETIREES = ["refusée", "plus en ligne", "sans suite"];
const VUES = { trier: ["À trier", a => a.statut === "proposée"], suivi: ["Retenus", a => SUIVI.includes(a.statut)], tout: ["Tous", a => !RETIREES.includes(a.statut)], retirees: ["Retirés", a => RETIREES.includes(a.statut)] };
const garder = { lire(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* mémoire pleine : l'appli marche quand même */ } } };
let TG = null, cle = garder.lire("cle", ""), version = "", enCours = 0;
let donnees = { annonces: [], lieux: [], echanges: [], analyses: [] }, vue = garder.lire("vue", "trier"), choisi = null, affichee = null, ouvert = null, analysee = null;
const brouillons = {}, vus = new Set(garder.lire("vus", [])), lues = new Set(garder.lire("analyses-lues", []));
if (!VUES[vue]) vue = "trier";

// Les textes viennent d'e-mails et de sites : ils sont toujours insérés comme du texte, jamais comme du HTML.
function el(tag, attrs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...enfants.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ""));
  return n;
}
function icone(nom) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  u.setAttribute("href", "#i-" + nom); s.append(u); s.setAttribute("aria-hidden", "true");
  return s;
}
const bouton = (texte, cls, clic, ic) => el("button", { type: "button", className: cls, onclick: clic }, ic && icone(ic), texte);
const rond = (ic, nom, clic) => el("button", { type: "button", className: "rond", ariaLabel: nom, onclick: clic }, icone(ic));

const euros = p => p ? p.toLocaleString("fr-FR") + " €" : "Prix ?";
const m2 = a => a.surface ? a.surface.toLocaleString("fr-FR") + " m²" : "";
const parId = id => donnees.annonces.find(a => a.id === id);
const photosDe = a => a.photos && a.photos.length ? a.photos : a.image ? [a.image] : [];
const flou = a => a.precision === "quartier" || a.precision.startsWith("centre");
const estNeuve = a => a.statut === "proposée" && !vus.has(a.id);
const couleur = a => a.statut === "go" ? "go" : a.statut === "demande envoyée" ? "envoye" : SUIVI.includes(a.statut) ? "repondu" : RETIREES.includes(a.statut) ? "fini" : estNeuve(a) ? "neuve" : "vue";
const jour = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}${d.length > 10 ? " à " + d.slice(11, 16) : ""}` : "";
const etiquette = a => el("span", { className: "statut " + couleur(a) }, a.statut === "go" ? "À envoyer" : a.statut === "proposée" ? "Nouveau" : a.statut[0].toUpperCase() + a.statut.slice(1));

function visibles() {
  const prix = +$("prix").value, surface = +$("surface").value;
  const rang = { score: a => -a.score, recent: a => -a.id, prix: a => a.prix || 9999, surface: a => -(a.surface || 0), trajet: a => a.trajets[0].min }[$("tri").value];
  return donnees.annonces.filter(a => VUES[vue][1](a) && (!a.prix || a.prix <= prix) && (!a.surface || a.surface >= surface)).sort((a, b) => rang(a) - rang(b) || b.id - a.id);
}

// ---------- photos ----------
function image(url, paresseux = true) {
  return el("img", { src: url, alt: "", loading: paresseux ? "lazy" : "eager", decoding: "async", referrerPolicy: "no-referrer", draggable: false });
}
const sansPhoto = () => el("div", { className: "sans" }, icone("maison"));
/** Galerie à faire glisser. Une photo qui ne charge plus disparaît, sans laisser de trou. */
function galerie(a, clic, depart = 0) {
  const liste = photosDe(a), piste = el("div", { className: "piste" }), compte = el("span", { className: "compte" }), boite = el("div", { className: "galerie" }, piste, compte);
  const rang = () => Math.round(piste.scrollLeft / (piste.clientWidth || 1)), noter = () => { const n = piste.childElementCount; compte.textContent = n > 1 ? `${Math.min(rang() + 1, n)} / ${n}` : ""; };
  const aller = d => piste.scrollTo({ left: (rang() + d) * piste.clientWidth, behavior: CALME.matches ? "auto" : "smooth" });
  liste.forEach((u, i) => {
    const im = image(u, i > depart + 1);
    im.addEventListener("error", () => { im.remove(); if (!piste.childElementCount) piste.append(sansPhoto()); noter(); });
    if (clic) im.addEventListener("click", () => clic(rang()));
    piste.append(im);
  });
  if (!liste.length) piste.append(sansPhoto());
  piste.addEventListener("scroll", noter, { passive: true });
  if (liste.length > 1) boite.append(el("div", { className: "fleches" }, rond("gauche", "Photo précédente", () => aller(-1)), rond("droite", "Photo suivante", () => aller(1))));
  requestAnimationFrame(() => { if (depart) piste.scrollLeft = depart * piste.clientWidth; noter(); });
  noter();
  return boite;
}
function plein(a, i) {
  $("visio").replaceChildren(galerie(a, null, i), rond("fermer", "Fermer les photos", () => history.back()));
  ouvrirVolet("visio", () => {});
}

// ---------- volets : le geste « retour » du téléphone ferme celui du dessus ----------
const pile = [];
let numero = 0;
history.replaceState({ n: 0 }, "");
function ouvrirVolet(id, apres) {
  if (pile.some(p => p.id === id)) return;
  pile.push({ n: ++numero, id, apres });
  history.pushState({ n: numero }, "");
  $(id).inert = false;
  $(id).style.transform = "";
  $(id).getBoundingClientRect();
  $(id).classList.add("ouvert");
  if (id === "fiche") document.body.classList.add("fiche-ouverte");
}
function fermerVolet(id) {
  const i = pile.findIndex(p => p.id === id);
  if (i < 0) return;
  const p = pile.splice(i, 1)[0];
  $(id).classList.remove("ouvert");
  if (id === "fiche") document.body.classList.remove("fiche-ouverte");
  $(id).style.transform = "";
  $(id).inert = true;
  p.apres();
}
addEventListener("popstate", e => { const n = (e.state && e.state.n) || 0; while (pile.length && pile[pile.length - 1].n > n) fermerVolet(pile[pile.length - 1].id); });
/** Tirer le volet vers le bas le ferme, comme dans les applis de l'iPhone. */
function tirable(id, zone) {
  const v = $(id);
  let y = 0, x = 0, d = 0, actif = null;
  v.addEventListener("touchstart", e => { const z = v.querySelector(zone); actif = e.touches.length === 1 && z && z.scrollTop <= 0 && !e.target.closest("textarea,select,input") ? undefined : null; y = e.touches[0].clientY; x = e.touches[0].clientX; d = 0; }, { passive: true });
  v.addEventListener("touchmove", e => {
    if (actif === null) return;
    d = e.touches[0].clientY - y;
    if (actif === undefined) { const h = Math.abs(e.touches[0].clientX - x); if (Math.max(h, Math.abs(d)) < 8) return; actif = d > h ? true : null; if (!actif) return; v.style.transition = "none"; }
    e.preventDefault();
    v.style.transform = `translateY(${Math.max(0, d)}px)`;
  }, { passive: false });
  const fin = () => { v.style.transition = ""; if (actif === true) { if (d > 110) history.back(); else v.style.transform = ""; } actif = null; };
  v.addEventListener("touchend", fin);
  v.addEventListener("touchcancel", fin);
}

// ---------- carte ----------
maplibregl.setWorkerUrl("carte/maplibre-gl-csp-worker.js");
const styleCarte = () => `https://tiles.openfreemap.org/styles/${NUIT.matches ? "dark" : "positron"}`;
let carte = null, marques = [], cadree = false, lieuxPoses = false;
try {
  carte = new maplibregl.Map({ container: "carte", style: styleCarte(), center: [2.323, 48.836], zoom: 12.2, minZoom: 9, maxZoom: 18, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, fadeDuration: 120 });
  carte.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
  setTimeout(() => document.querySelectorAll(".maplibregl-compact-show").forEach(n => { n.classList.remove("maplibregl-compact-show"); n.removeAttribute("open"); }), 6000);
  carte.touchZoomRotate.disableRotation();
  carte.keyboard.disableRotation();
  carte.on("style.load", habiller);
  carte.on("zoomend", () => poser());
  carte.on("click", () => choisir(null));
  NUIT.addEventListener("change", () => carte.setStyle(styleCarte()));
} catch { $("carte").append(el("p", { className: "vide" }, "La carte ne peut pas s'afficher ici. Les annonces restent dans l'onglet Annonces.")); }

function habiller() {
  const nom = ["coalesce", ["get", "name:fr"], ["get", "name"]];
  for (const c of carte.getStyle().layers) if (c.type === "symbol" && /name/.test(JSON.stringify(c.layout["text-field"] || ""))) carte.setLayoutProperty(c.id, "text-field", nom);
  carte.addSource("zone", { type: "geojson", data: zone(parId(choisi)) });
  carte.addLayer({ id: "zone", type: "fill", source: "zone", paint: { "fill-color": "#2f62d9", "fill-opacity": .12 } });
  carte.addLayer({ id: "zone-bord", type: "line", source: "zone", paint: { "line-color": "#2f62d9", "line-width": 1.5, "line-dasharray": [3, 2] } });
  carte.addLayer({ id: "metro", type: "symbol", source: "openmaptiles", "source-layer": "poi", minzoom: 13, filter: ["all", ["==", ["get", "class"], "railway"], ["in", ["get", "subclass"], ["literal", ["subway", "station", "tram_stop"]]]],
    layout: { "text-field": nom, "text-font": ["Noto Sans Bold"], "text-size": 11, "text-max-width": 8, "text-padding": 6 },
    paint: { "text-color": NUIT.matches ? "#8fd3b6" : "#1f6b4f", "text-halo-color": NUIT.matches ? "#14171c" : "#fff", "text-halo-width": 1.5 } });
}
function zone(a) {
  if (!a || !flou(a)) return { type: "FeatureCollection", features: [] };
  const r = (a.precision === "quartier" ? 400 : 900) / 111320, k = Math.cos(a.lat * Math.PI / 180), t = Array.from({ length: 49 }, (_, i) => i / 24 * Math.PI);
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [t.map(x => [a.lon + r / k * Math.cos(x), a.lat + r * Math.sin(x)])] } };
}

/** Une étiquette par logement. Celles qui se toucheraient sont réunies ; assez près, elles se rangent côte à côte. */
function poser() {
  if (!carte) return;
  const z = carte.getZoom(), blocs = [];
  for (const a of visibles()) {
    const p = carte.project([a.lon, a.lat]), b = blocs.find(b => Math.abs(b.p.x - p.x) < 68 && Math.abs(b.p.y - p.y) < 34);
    if (b) b.g.push(a); else blocs.push({ p, g: [a] });
  }
  const neuves = [];
  for (const { g } of blocs) {
    const memeLieu = g.every(a => Math.abs(a.lat - g[0].lat) + Math.abs(a.lon - g[0].lon) < 1e-4);
    if (g.length === 1 || z >= 16 || (memeLieu && z >= 13.8)) {
      const n = Math.min(3, Math.ceil(Math.sqrt(g.length)));
      g.forEach((a, i) => neuves.push({ k: `${a.id}|${couleur(a)}|${euros(a.prix)}`, a, id: a.id, lieu: [a.lon, a.lat], p: carte.project([a.lon, a.lat]), dec: g.length === 1 ? [0, 0] : [((i % n) - (Math.min(n, g.length) - 1) / 2) * 76, (Math.floor(i / n) - (Math.ceil(g.length / n) - 1) / 2) * 38] }));
    } else {
      const lat = g.reduce((s, a) => s + a.lat, 0) / g.length, lon = g.reduce((s, a) => s + a.lon, 0) / g.length, neuf = g.some(estNeuve);
      neuves.push({ k: `g${g.map(a => a.id).join()}|${neuf}`, g, neuf, lieu: [lon, lat], p: carte.project([lon, lat]), dec: [0, 0] });
    }
  }
  ecarter(neuves);
  const anciennes = new Map(marques.map(m => [m.k, m]));
  marques = neuves.map(m => {
    const v = anciennes.get(m.k);
    if (v) { anciennes.delete(m.k); v.m.setLngLat(m.lieu).setOffset(m.dec); return Object.assign(v, m); }
    const puce = m.g ? el("button", { type: "button", className: "puce groupe" + (m.neuf ? " neuve" : ""), ariaLabel: `${m.g.length} logements ici, rapprocher` }, String(m.g.length))
      : el("button", { type: "button", className: "puce " + couleur(m.a), ariaLabel: `${euros(m.a.prix)}, ${m.a.lieu}` }, euros(m.a.prix));
    const o = { ...m, puce };
    puce.addEventListener("click", e => { e.stopPropagation(); o.g ? rapprocher(o.g) : o.id === choisi ? fiche(o.id) : choisir(o.id, true); });
    o.m = new maplibregl.Marker({ element: el("div", { className: "ancre" }, puce), offset: m.dec }).setLngLat(m.lieu).addTo(carte);
    return o;
  });
  anciennes.forEach(m => m.m.remove());
  surligner();
}
/** Écarte doucement les étiquettes qui se recouvrent encore, pour que chacune reste facile à toucher. */
function ecarter(l) {
  for (let tour = 0, bouge = true; tour < 40 && bouge; tour++) {
    bouge = false;
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j], dx = b.p.x + b.dec[0] - a.p.x - a.dec[0], dy = b.p.y + b.dec[1] - a.p.y - a.dec[1], x = 74 - Math.abs(dx), y = 37 - Math.abs(dy);
      if (x <= .5 || y <= .5) continue;
      bouge = true;
      if (y * 1.6 < x) { const d = (dy < 0 ? -y : y) / 2; a.dec[1] -= d; b.dec[1] += d; } else { const d = (dx < 0 ? -x : x) / 2; a.dec[0] -= d; b.dec[0] += d; }
    }
  }
}
function surligner() {
  for (const m of marques) {
    const actif = m.id ? m.id === choisi : m.g.some(a => a.id === choisi);
    m.puce.classList.toggle("actif", actif);
    m.m.getElement().style.zIndex = actif ? 5 : m.g ? 2 : m.puce.classList.contains("neuve") ? 3 : 1;
  }
}
const marges = () => LARGE.matches ? { top: 60, bottom: 60, left: 60, right: 60 } : { top: 90, bottom: 250, left: 40, right: 40 };
function cadrer(liste, zoom) {
  if (!carte || !liste.length) return;
  const b = new maplibregl.LngLatBounds();
  liste.forEach(a => b.extend([a.lon, a.lat]));
  carte.fitBounds(b, { padding: marges(), maxZoom: zoom || 15, duration: CALME.matches ? 0 : 550 });
}
function rapprocher(g) { cadrer(g, Math.min(17, Math.max(14.2, carte.getZoom() + 2))); }

/** Choisit un logement : l'étiquette grossit, la carte glisse dessus et le bandeau se cale. */
function choisir(id, defiler, zoomer) {
  choisi = id;
  const a = parId(id);
  if (a) marquerVu(a);
  surligner();
  if (!carte) return;
  const s = carte.getSource("zone");
  if (s) s.setData(zone(a));
  if (!a) return;
  if (defiler) { const c = $("rail").querySelector(`[data-id="${id}"]`); if (c) { silence = Date.now() + 700; $("rail").scrollTo({ left: c.offsetLeft - 16, behavior: CALME.matches ? "auto" : "smooth" }); } }
  const m = marques.find(x => x.id === id);
  carte.easeTo({ center: [a.lon, a.lat], zoom: Math.max(carte.getZoom(), zoomer || !m ? 14 : 0), padding: marges(), offset: m ? [-m.dec[0], -m.dec[1]] : [0, 0], duration: CALME.matches ? 0 : 450 });
}
function marquerVu(a) {
  if (vus.has(a.id)) return;
  vus.add(a.id);
  garder.ecrire("vus", [...vus].slice(-800));
  const m = marques.find(x => x.id === a.id);
  if (m) { m.puce.className = "puce " + couleur(a) + (a.id === choisi ? " actif" : ""); m.k = `${a.id}|${couleur(a)}|${euros(a.prix)}`; }
}

// ---------- bandeau de cartes ----------
let silence = 0, calme;
$("rail").addEventListener("scroll", () => {
  clearTimeout(calme);
  calme = setTimeout(() => {
    if (Date.now() < silence) return;
    const r = $("rail"), cartes = [...r.children], c = cartes.reduce((m, x) => Math.abs(x.offsetLeft - 16 - r.scrollLeft) < Math.abs(m.offsetLeft - 16 - r.scrollLeft) ? x : m, cartes[0]);
    if (c && +c.dataset.id && +c.dataset.id !== choisi) choisir(+c.dataset.id);
  }, 110);
}, { passive: true });
const infos = a => [el("b", {}, euros(a.prix), el("span", {}, [m2(a), a.details.pieces > 1 && a.details.pieces + " pièces"].filter(Boolean).map(t => " · " + t).join(""))), el("span", { className: "lieu" }, a.lieu),
  el("span", { className: "trajet" }, `${a.trajets[0].min} min de ${a.trajets[0].nom.split(" ")[0]}`, el("i", {}, ` · note ${a.score}`))];

let empreinteListes = "";
function lister() {
  const liste = visibles(), cle = JSON.stringify([vue, $("tri").value, liste.map(a => [a.id, a.statut, a.prix, a.photos.length, a.image])]);
  $("vues").replaceChildren(...Object.entries(VUES).map(([k, [nom, garde]]) => el("button", { type: "button", ariaPressed: String(k === vue), onclick: () => { vue = k; garder.ecrire("vue", k); choisi = null; afficher(); $("p-liste").scrollTop = 0; $("rail").scrollLeft = 0; cadrer(visibles()); } }, nom, el("span", {}, " " + donnees.annonces.filter(garde).length))));
  if (cle === empreinteListes) return;
  empreinteListes = cle;
  const vide = () => el("p", { className: "vide" }, !donnees.annonces.length ? "Chargement des logements…" : vue === "trier" ? "Tout est trié. Les nouvelles annonces arriveront ici." : "Aucun logement avec ces filtres.");
  const x = $("rail").scrollLeft;
  $("rail").replaceChildren(...(liste.length ? liste.map(a => el("article", { "data-id": a.id, onclick: () => { choisi = a.id; fiche(a.id); } },
    el("div", { className: "vignette" }, photosDe(a)[0] ? image(photosDe(a)[0]) : sansPhoto(), photosDe(a).length > 1 && el("span", { className: "compte" }, icone("photos"), String(photosDe(a).length))),
    el("div", { className: "infos" }, infos(a), SUIVI.includes(a.statut) && etiquette(a)))) : [vide()]));
  $("rail").querySelectorAll("img").forEach(im => im.addEventListener("error", () => im.replaceWith(sansPhoto())));
  $("rail").scrollLeft = x;
  $("resume").textContent = liste.length > 1 ? `${liste.length} logements` : liste.length ? "1 logement" : "";
  $("liste").replaceChildren(...(liste.length ? liste.map(a => el("article", { className: "annonce", "data-id": a.id },
    galerie(a, () => fiche(a.id)), estNeuve(a) || a.statut !== "proposée" ? etiquette(a) : null,
    el("div", { className: "infos", onclick: () => fiche(a.id) }, infos(a)),
    a.statut === "proposée" && el("div", { className: "choix" }, bouton("Retirer", "bouton nan", () => agir("non", a.id), "fermer"), bouton("Go", "bouton oui", () => { fiche(a.id); agir("go", a.id); }, "oui")))) : [vide()]));
}

// ---------- fiche d'un logement ----------
function fiche(id) {
  const a = parId(id);
  if (!a) return;
  affichee = id;
  marquerVu(a);
  peindre(true);
  if (LARGE.matches) choisir(id, false, true);
  ouvrirVolet("fiche", () => { const b = parId(affichee); affichee = null; if (b && document.body.dataset.vue === "carte" && VUES[vue][1](b)) choisir(b.id, true); });
}
function voisin(d) {
  const l = visibles(), i = l.findIndex(a => a.id === affichee), b = l[(i + d + l.length) % l.length];
  if (b) { affichee = b.id; marquerVu(b); peindre(true); }
}
function peindre(entier) {
  const a = parId(affichee), f = $("fiche");
  if (!a) return;
  const ancien = f.querySelector(".defile"), haut = !entier && ancien ? ancien.scrollTop : 0, l = visibles(), rang = l.findIndex(b => b.id === a.id), D = a.details, ferme = !["Jinka", "Bien'ici"].includes(a.site) && !D.aussi;
  const lien = (texte, url, cls = "bouton") => el("a", { href: url, target: "_blank", rel: "noopener noreferrer", className: cls }, texte);
  const garderGalerie = !entier && f.dataset.cle === `${a.id}|${photosDe(a).length}` && f.querySelector(".galerie");
  f.dataset.cle = `${a.id}|${photosDe(a).length}`;

  const faits = [m2(a), a.prix && a.surface && Math.round(a.prix / a.surface) + " €/m²", D.pieces && (D.pieces > 1 ? D.pieces + " pièces" : "1 pièce"), typeof D.etage === "number" && (D.etage ? `Étage ${D.etage}` : "Rez-de-chaussée"), D.ascenseur && "Ascenseur", D.dpe && "Énergie " + D.dpe];
  const corps = el("div", { className: "corps" },
    el("div", { className: "prix" }, el("strong", {}, euros(a.prix)), el("span", { className: "note" }, `Note ${a.score}/100`), a.statut !== "proposée" && etiquette(a)),
    el("h2", {}, a.titre), el("p", { className: "lieu" }, a.lieu),
    el("ul", { className: "faits" }, faits.filter(Boolean).map(t => el("li", {}, t))),
    ferme && a.url && a.statut === "proposée" && lien(`Voir toutes les photos sur ${a.site}`, a.url, "bouton photos"));
  const an = donnees.analyses.find(x => x.annonce === a.id);
  if (an) corps.append(el("button", { type: "button", className: "renvoi " + an.avis.ton, onclick: () => ouvrirAnalyse(an.id) }, el("span", {}, el("b", {}, "Analyse complète"), an.avis.titre), icone("droite")));
  if (a.statut === "go") corps.append(envoi(a, lien));
  a.alertes.forEach(t => corps.append(el("p", { className: "alerte" }, t)));
  corps.append(el("section", { className: "trajets" }, el("h3", {}, "Trajets"), a.trajets.map(t => el("a", { href: t.url, target: "_blank", rel: "noopener noreferrer" }, el("span", {}, t.nom, el("b", {}, `${t.min} min`)), el("meter", { min: 0, max: Math.max(t.max, t.min), value: t.min, className: t.min <= t.max ? "" : "long" }), el("small", {}, `Estimation, ${t.km.toLocaleString("fr-FR")} km. Limite fixée : ${t.max} min.`))),
    D.metro && D.metro.length ? el("p", { className: "doux" }, "Stations proches : " + D.metro.join(", ")) : null));
  if (D.texte) {
    const t = el("p", { className: "texte" }, D.texte);
    corps.append(el("section", {}, el("h3", {}, "Description"), t, D.texte.length > 260 && bouton("Lire la suite", "suite", e => { t.classList.add("tout"); e.currentTarget.remove(); })));
  }
  corps.append(el("section", {}, el("h3", {}, "Emplacement"), el("p", { className: "doux" }, a.precision === "quartier" ? "Position approximative, dans ce quartier." : flou(a) ? "L'annonce ne donne que l'arrondissement." : "Position donnée par l'annonce."),
    el("div", { className: "duo" }, bouton("Voir sur la carte", "bouton", () => { const id = a.id; toutFermer(); if (!VUES[vue][1](a)) vue = "tout"; aller("carte"); afficher(); choisir(id, true, true); }, "carte"), a.url && lien("Ouvrir l'annonce", a.url)),
    D.aussi && lien("Même logement sur Jinka", D.aussi, "suite"), el("p", { className: "doux" }, [`${a.site}${D.source && D.source !== a.site ? ` (${D.source})` : ""}`, `reçue le ${jour(a.recue)}`].join(", ") + "."),
    a.statut === "proposée" && bouton("L'annonce n'est plus en ligne", "suite", () => agir("perdue", a.id))));

  const pied = el("div", { className: "pied" });
  if (a.statut === "proposée") pied.append(bouton("Retirer", "bouton nan", () => agir("non", a.id), "fermer"), bouton("Go", "bouton oui", () => agir("go", a.id), "oui"));
  else if (a.statut === "go") pied.append(bouton("Retirer", "bouton nan", () => agir("non", a.id)), bouton("C'est envoyé", "bouton oui", () => agir("envoyee", a.id), "oui"));
  else if (RETIREES.includes(a.statut)) pied.append(bouton("Remettre sur la carte", "bouton", () => agir("remettre", a.id)));
  else pied.append(bouton("Messages et suivi", "bouton oui", () => { const id = a.id; toutFermer(); ouvrirFil(id); }, "message"));

  const defile = el("div", { className: "defile" }, garderGalerie || galerie(a, i => plein(a, i)), corps);
  f.replaceChildren(el("div", { className: "barre" }, rond("fermer", "Fermer", () => history.back()), l.length > 1 && rang >= 0 && el("span", { className: "rang" }, rond("gauche", "Logement précédent", () => voisin(-1)), `${rang + 1} sur ${l.length}`, rond("droite", "Logement suivant", () => voisin(1)))), defile, pied);
  defile.scrollTop = haut;
}
function envoi(a, lien) {
  const zone = el("textarea", { value: a.message || "Préparation du message…", readOnly: true, rows: 9, ariaLabel: "Message de demande" });
  const adresse = el("input", { type: "email", placeholder: "E-mail de l'agence, si tu l'as", value: brouillons["m" + a.id] ?? (a.contact || ""), ariaLabel: "E-mail de l'agence", oninput: e => { brouillons["m" + a.id] = e.target.value; } });
  return el("section", { className: "envoi" }, el("h3", {}, "Envoyer ta demande"), zone,
    bouton("Copier et ouvrir l'annonce", "bouton plein", async () => {
      if (!a.message) return toast("Le message arrive dans un instant.");
      try { await navigator.clipboard.writeText(a.message); toast("Message copié : colle-le dans le formulaire de l'annonce."); } catch { zone.select(); toast("Copie le texte sélectionné."); }
      if (a.url) sortir(a.url);
    }),
    el("form", { onsubmit: e => { e.preventDefault(); adresse.value.trim() ? agir("mail", a.id, { contact: adresse.value.trim() }) : toast("Indique d'abord l'adresse e-mail."); } }, adresse, el("button", { className: "bouton" }, "Envoyer")));
}
function toutFermer() { while (pile.length) fermerVolet(pile[pile.length - 1].id); }
function sortir(url) { TG ? TG.openLink(url) : window.open(url, "_blank", "noopener"); }

// ---------- service ----------
let minuteur;
function toast(texte, annuler) {
  clearTimeout(minuteur);
  $("toast").replaceChildren(el("span", {}, texte), annuler ? bouton("Annuler", "", () => { $("toast").hidden = true; annuler(); }) : "");
  $("toast").hidden = false;
  minuteur = setTimeout(() => { $("toast").hidden = true; }, 6000);
}
async function appeler(corps) {
  let r;
  try { r = await fetch(API, { method: "POST", body: JSON.stringify({ ...(TG ? { telegram: TG.initData } : { appareil: cle }), ...corps }) }); }
  catch { throw new Error("Pas de connexion, nouvel essai dans un instant."); }
  const d = await r.json().catch(() => ({ erreur: "Le service ne répond pas, nouvel essai dans un instant." }));
  if (d.erreur === "acces") {
    if (TG) throw new Error("Session expirée : ferme la page et rouvre-la depuis Telegram.");
    deconnecter();
    throw new Error("Cet appareil n'est plus connecté.");
  }
  if (d.erreur) throw new Error(d.erreur);
  return d;
}
/** Applique tout de suite le choix à l'écran ; l'envoi au service se fait derrière, dans l'ordre. */
const EFFET = { go: "go", non: "refusée", perdue: "plus en ligne", remettre: "proposée", fin: "sans suite", envoyee: "demande envoyée" };
let file = Promise.resolve();
function agir(action, id, plus = {}) {
  const a = parId(id), l = visibles(), i = l.findIndex(b => b.id === id), avant = a && a.statut;
  if (a && EFFET[action]) {
    a.statut = action === "remettre" && a.demandee ? "demande envoyée" : EFFET[action];
    if (["non", "perdue", "fin"].includes(action)) {
      toast(action === "non" ? "Logement retiré" : "C'est noté", () => agir(avant === "go" ? "go" : "remettre", id));
      if (choisi === id) choisi = null;
      if (affichee === id) { const s = l.filter(b => b.id !== id)[Math.min(i, l.length - 2)]; if (s && i >= 0) { affichee = s.id; marquerVu(s); peindre(true); } else history.back(); }
    }
    afficher();
    if (action === "go" && affichee === id) $("fiche").querySelector(".envoi").scrollIntoView({ block: "center", behavior: CALME.matches ? "auto" : "smooth" });
  }
  enCours++;
  const suite = file.then(() => appeler({ action, id, ...plus })).then(d => { enCours--; if (!enCours) recevoir(d); if (d.retour && !["non", "perdue", "fin", "go", "remettre"].includes(action)) toast(d.retour); return true; },
    e => { enCours--; if (a && EFFET[action]) a.statut = avant; version = ""; toast(e.message); afficher(); return false; });
  file = suite;
  return suite;
}
function recevoir(d) {
  if (d.lu !== undefined) $("etat").textContent = d.lu ? `Alertes lues à ${d.lu}, toutes les 5 minutes.` : "Connecté.";
  version = d.v || "";
  if (d.inchange) return;
  donnees = { analyses: [], ...d };
  if (d.pause) $("etat").textContent = "En pause : envoie /reprendre à ton bot.";
  garder.ecrire("cache", { annonces: d.annonces, lieux: d.lieux, echanges: d.echanges, analyses: donnees.analyses });
  afficher();
}
function afficher() {
  $("v-prix").value = euros(+$("prix").value);
  $("v-surface").value = $("surface").value + " m²";
  lister();
  poser();
  if (carte && !lieuxPoses && donnees.lieux.length) { lieuxPoses = true; donnees.lieux.forEach(l => new maplibregl.Marker({ element: el("div", { className: "ancre" }, el("span", { className: "repere" }, l.nom)) }).setLngLat([l.lon, l.lat]).addTo(carte)); }
  if (!cadree && carte && donnees.annonces.length) { cadree = true; const p = visibles().filter(a => a.lat > 48.81 && a.lat < 48.86); cadrer(p.length ? p : visibles(), 13.5); }
  const n = donnees.echanges.filter(e => !e.lu).length;
  $("n-lus").hidden = !n;
  $("n-lus").textContent = n;
  demandes();
  listerAnalyses();
  if (affichee && !$("fiche").contains(document.activeElement?.closest?.("input,textarea"))) peindre();
  if (ouvert && !$("fil").contains(document.activeElement?.closest?.("input,textarea"))) fil();
}
async function actualiser(action) {
  if (enCours || !(TG || cle)) return;
  try {
    const debut = version, ids = new Set(donnees.annonces.map(a => a.id)), ans = new Set(donnees.analyses.map(a => a.id)), gids = new Set(donnees.echanges.map(e => e.gid)), d = await appeler({ ...(action ? { action } : {}), v: version });
    if (enCours) return;
    recevoir(d);
    if (d.inchange || !debut) return;
    const neuves = d.annonces.filter(a => !ids.has(a.id) && a.statut === "proposée").length;
    if (d.echanges.some(e => !gids.has(e.gid) && e.sens === "reçu")) toast("Nouvelle réponse dans Demandes");
    else if (donnees.analyses.some(a => !ans.has(a.id))) toast("Nouvelle analyse disponible");
    else if (neuves) toast(neuves > 1 ? `${neuves} nouveaux logements` : "Un nouveau logement");
  } catch (e) { $("etat").textContent = e.message; if (!donnees.annonces.length || action) toast(e.message); }
}

// ---------- demandes et conversations ----------
const messagesDe = id => donnees.echanges.filter(e => typeof id === "number" ? e.annonce === id : e.gid === id).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
function demandes() {
  const suivis = donnees.annonces.filter(a => SUIVI.includes(a.statut) || (a.demandee && RETIREES.includes(a.statut)))
    .map(a => ({ a, m: messagesDe(a.id) })).map(x => ({ ...x, date: x.m.length ? x.m[x.m.length - 1].date : x.a.demandee || x.a.recue, neuf: x.m.some(e => !e.lu) }))
    .sort((x, y) => y.neuf - x.neuf || (x.date < y.date ? 1 : -1));
  const seuls = donnees.echanges.filter(e => !e.annonce && e.sens === "reçu").sort((x, y) => x.date < y.date ? 1 : -1);
  const bloc = (titre, lignes) => lignes.length ? [el("h2", {}, titre), el("ul", {}, lignes)] : [];
  const ligne = (clic, vignette, titre, sous, dernier, date, neuf, statut) => el("li", {}, el("button", { type: "button", onclick: clic }, vignette, el("span", { className: "min" }, el("span", { className: "tete" }, el("b", {}, titre), statut), el("small", {}, sous), el("small", { className: neuf ? "neuf" : "" }, dernier), el("small", {}, jour(date)))));
  const deLogement = ({ a, m, date, neuf }) => { const d = m[m.length - 1]; return ligne(() => ouvrirFil(a.id), el("span", { className: "vignette" }, photosDe(a)[0] ? image(photosDe(a)[0]) : sansPhoto()), `${euros(a.prix)} · ${m2(a)}`, [a.lieu, a.agence].filter(Boolean).join(", "),
    a.visite && a.statut === "visite prévue" ? `Visite le ${jour(a.visite)}` : d ? (d.sens === "reçu" ? "" : "Moi : ") + d.texte.replace(/\n/g, " ").slice(0, 80) : "Message prêt à envoyer", date, neuf, etiquette(a)); };
  const est = (...s) => suivis.filter(x => s.includes(x.a.statut)).map(deLogement);
  const contenu = [...bloc("Messages à rattacher", seuls.map(e => ligne(() => ouvrirFil(e.gid), el("span", { className: "vignette lettre" }, (e.qui[0] || "?").toUpperCase()), e.qui, e.sujet, e.texte.replace(/\n/g, " ").slice(0, 80), e.date, !e.lu))),
    ...bloc("Réponses et visites", est("réponse reçue", "visite prévue")), ...bloc("En attente de réponse", est("demande envoyée")), ...bloc("À envoyer", est("go")), ...bloc("Terminées", est(...RETIREES))];
  $("demandes").replaceChildren(...(contenu.length ? contenu : [el("p", { className: "vide" }, "Aucune demande pour l'instant. Fais « Go » sur un logement pour commencer.")]));
}
function ouvrirFil(id) {
  const a = parId(id);
  if (a && a.statut === "go") return fiche(id); // le message n'est pas encore parti
  ouvert = id;
  if (document.body.dataset.vue !== "demandes") aller("demandes");
  fil(true);
  ouvrirVolet("fil", () => { ouvert = null; });
  const neufs = messagesDe(id).filter(e => !e.lu);
  if (typeof id === "number" && neufs.length) { neufs.forEach(e => { e.lu = true; }); afficher(); agir("lu", id); }
}
function fil(bas) {
  const f = $("fil"), id = ouvert, m = messagesDe(id), a = typeof id === "number" ? parId(id) : null;
  if (!a && !m.length) return history.back();
  const retour = [...m].reverse().find(e => e.sens === "reçu" && e.adresse), hauteur = f.querySelector(".messages") ? f.querySelector(".messages").scrollTop : 0;
  const tel = [...new Set(m.filter(e => e.sens === "reçu").flatMap(e => e.texte.match(/(?:\+33|\b0)[ .]?[1-9](?:[ .-]?\d{2}){4}\b/g) || []).map(t => t.replace(/[ .-]/g, "")))][0];
  const externe = (texte, url) => el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texte);
  const outils = el("div", { className: "outils" }, tel && el("a", { href: "tel:" + tel }, "Appeler"), a && bouton("Voir le logement", "", () => fiche(a.id)), a && a.url && externe("Annonce", a.url));
  const bulles = m.map(e => el("article", { className: e.sens === "reçu" ? "recu" : "moi" }, el("header", {}, el("b", {}, e.qui), ` · ${jour(e.date)}`), el("p", { className: "objet" }, e.sujet), e.avis.map(t => el("p", { className: "alerte" }, t)), el("p", { className: "dit" }, e.texte),
    e.liens.length ? el("div", { className: "outils" }, e.liens.map(l => externe(l.t, l.u))) : null));
  if (!m.length) bulles.push(el("p", { className: "vide" }, "Aucun message pour l'instant."));

  const pied = el("div", { className: "pied colonne" });
  if (!a) {
    const choix = el("select", { ariaLabel: "Logement concerné" }, el("option", { value: "" }, "Ce message parle de quel logement ?"), donnees.annonces.filter(x => !RETIREES.includes(x.statut)).sort((x, y) => SUIVI.includes(y.statut) - SUIVI.includes(x.statut)).map(x => el("option", { value: x.id }, `${euros(x.prix)} · ${x.surface || "?"} m² · ${x.lieu}`)));
    choix.addEventListener("change", async () => { const n = +choix.value; if (n && await agir("rattacher", n, { gid: id })) { ouvert = n; fil(true); } });
    pied.append(el("div", { className: "ligne" }, choix, bouton("Classer", "bouton", async () => { if (await agir("ignorer", 0, { gid: id })) history.back(); })));
  }
  if (retour) {
    const zone = el("textarea", { value: brouillons[id] || "", rows: 3, placeholder: `Répondre à ${retour.qui}`, ariaLabel: "Ta réponse", oninput: e => { brouillons[id] = e.target.value; } });
    const modele = (nom, t) => bouton(nom, "", () => { zone.value = brouillons[id] = t; zone.focus(); });
    const partir = bouton("Envoyer la réponse", "bouton plein", async () => {
      const texte = zone.value.trim();
      if (!texte) return toast("Écris d'abord ta réponse.");
      if (texte.includes("…")) return toast("Complète les « … » avant d'envoyer.");
      partir.disabled = true;
      zone.blur();
      if (await agir("repondre", a ? a.id : 0, { gid: retour.gid, texte })) { delete brouillons[id]; if (ouvert === id) fil(true); } else partir.disabled = false;
    });
    pied.append(el("div", { className: "outils modeles" }, modele("Mes disponibilités", "Bonjour,\n\nMerci pour votre retour. Je suis disponible pour une visite le … ou le …, plutôt en fin de journée.\n\nCordialement,"),
      modele("Électricité comprise ?", "Bonjour,\n\nMerci pour votre retour. Pouvez-vous me dire si l'électricité est comprise dans les charges ?\n\nCordialement,"),
      modele("Confirmer la visite", "Bonjour,\n\nJe vous confirme ma présence à la visite. Pouvez-vous me rappeler l'adresse exacte et le nom de la personne à contacter ?\n\nCordialement,")), zone, partir);
  } else if (m.some(e => e.sens === "reçu")) pied.append(el("p", { className: "doux" }, "Cet expéditeur n'accepte pas de réponse par e-mail : utilise les liens du message."));
  if (a && SUIVI.includes(a.statut)) {
    const quand = el("input", { type: "datetime-local", value: a.visite ? a.visite.replace(" ", "T") : "", ariaLabel: "Date de la visite" });
    pied.append(el("details", {}, el("summary", {}, "Noter une visite ou une réponse"), el("div", { className: "suivi" }, quand, bouton("Noter la visite", "bouton", () => quand.value ? agir("visite", a.id, { date: quand.value }) : toast("Choisis d'abord la date de la visite.")),
      bouton("Réponse reçue", "bouton", () => agir("reponse", a.id)), bouton("Sans suite", "bouton nan", () => agir("fin", a.id)))));
  } else if (a) pied.append(bouton("Reprendre cette demande", "bouton", () => agir("remettre", a.id)));

  f.replaceChildren(el("div", { className: "entete" }, rond("gauche", "Fermer la conversation", () => history.back()), el("div", { className: "min" }, el("span", { className: "tete" }, el("b", {}, a ? `${euros(a.prix)} · ${m2(a)}` : m[0].qui), a && etiquette(a)), el("small", {}, a ? [a.lieu, a.agence, a.visite && `visite le ${jour(a.visite)}`].filter(Boolean).join(", ") : m[0].sujet)), outils), el("div", { className: "messages" }, bulles), pied);
  const v = f.querySelector(".messages");
  v.scrollTop = bas ? v.lastElementChild.offsetTop - v.offsetTop - 10 : hauteur;
}

// ---------- analyses ----------
const TONS = { bon: "Bon point", moyen: "Moyen", mauvais: "Point faible" };
const entre = (v, suite = "") => v ? (v[0] === v[1] ? euros(v[0]) : `${v[0].toLocaleString("fr-FR")} à ${euros(v[1])}`) + suite : "";
const jourLong = d => new Date(d + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const ruban = (ton, texte) => el("span", { className: "ton " + ton }, texte || TONS[ton]);
function listerAnalyses() {
  const l = [...donnees.analyses].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id), neuves = l.filter(a => !lues.has(a.id)).length;
  $("n-analyses").hidden = !neuves;
  $("n-analyses").textContent = neuves;
  $("analyses").replaceChildren(...(l.length ? l.map(a => {
    const b = parId(a.annonce), photo = b && photosDe(b)[0], c = a.couts;
    return el("button", { type: "button", className: "fiche-analyse " + a.avis.ton, onclick: () => ouvrirAnalyse(a.id) },
      photo && el("span", { className: "vignette" }, image(photo)),
      el("span", { className: "infos" }, el("span", { className: "tete" }, ruban(a.avis.ton, a.avis.titre), !lues.has(a.id) && el("span", { className: "statut neuve" }, "Nouveau")),
        el("b", {}, a.adresse.replace(/ (\d{5}) .*$/, ", $1")), el("small", {}, [a.titre, m2(a), a.loyer_cc && euros(a.loyer_cc) + " charges comprises"].filter(Boolean).join(" · ")),
        c && c.total_moyenne && el("small", {}, "Coût réel : ", el("strong", {}, entre(c.total_moyenne, " par mois")))));
  }) : [el("p", { className: "vide" }, "Aucune analyse pour l'instant. Donne à Claude le lien d'une annonce et demande-lui de l'analyser : le résultat arrivera ici.")]));
}
function ouvrirAnalyse(id) {
  const a = donnees.analyses.find(x => x.id === id);
  if (!a) return;
  analysee = id;
  if (!lues.has(id)) { lues.add(id); garder.ecrire("analyses-lues", [...lues]); listerAnalyses(); }
  peindreAnalyse(a);
  ouvrirVolet("analyse", () => { analysee = null; });
}
function peindreAnalyse(a) {
  const c = a.couts, b = parId(a.annonce), externe = (t, u, cls) => el("a", { href: u, target: "_blank", rel: "noopener noreferrer", className: cls }, t);
  const bloc = (titre, ...x) => el("section", {}, el("h3", {}, titre), ...x);
  const puces = l => el("ul", { className: "puces" }, l.map(t => el("li", {}, t)));
  const saison = (nom, total, energie) => el("div", {}, el("span", {}, nom), el("b", {}, entre(total || energie)), el("small", {}, total ? `dont ${entre(energie)} d'énergie` : "d'énergie"));
  const depasse = c && c.budget && c.total_moyenne ? c.total_moyenne[0] - c.budget : 0;
  const corps = el("div", { className: "corps" },
    el("div", { className: "verdict " + a.avis.ton }, el("h2", {}, a.avis.titre), el("p", {}, a.avis.texte)),
    el("ul", { className: "faits" }, [m2(a), a.loyer_cc && euros(a.loyer_cc) + " charges comprises", a.etage !== null && (a.etage ? `Étage ${a.etage}` : "Rez-de-chaussée"), a.dpe && "Énergie " + a.dpe, a.ges && "Climat " + a.ges].filter(Boolean).map(t => el("li", {}, t))),
    c && bloc("Ce que tu paierais par mois", el("div", { className: "saisons" }, saison("Hiver", c.total_hiver, c.hiver), saison("Été", c.total_ete, c.ete), saison("Moyenne", c.total_moyenne, c.moyenne)),
      depasse > 0 ? el("p", { className: "alerte" }, `Au moins ${euros(depasse)} de plus par mois que ton maximum de ${euros(c.budget)} tout compris.`) : null,
      c.clim_ete && el("p", { className: "doux" }, `Avec une clim mobile l'été : environ ${entre(c.clim_ete)} d'électricité en plus sur la saison.`),
      c.details.length ? el("details", {}, el("summary", {}, "Comment c'est calculé"), puces(c.details)) : null),
    ...a.points.map(p => el("section", { className: "point" }, el("div", { className: "tete" }, el("h3", {}, p.nom), ruban(p.ton)), el("p", {}, p.resume), p.details.length ? puces(p.details) : null)),
    a.pertes.length ? bloc("Par où part la chaleur", el("div", { className: "pertes" }, a.pertes.map(p => el("div", {}, el("span", {}, p.nom, el("b", {}, p.part + " %")), el("meter", { min: 0, max: 100, value: p.part }))))) : null,
    a.questions.length ? bloc("Questions à poser", puces(a.questions), bouton("Copier les questions", "bouton", async () => { try { await navigator.clipboard.writeText(a.questions.map(q => "- " + q).join("\n")); toast("Questions copiées"); } catch { toast("La copie n'a pas marché, sélectionne le texte."); } })) : null,
    a.visite.length ? bloc("À vérifier pendant la visite", puces(a.visite)) : null,
    a.sources.length ? bloc("Sources", el("ul", { className: "puces" }, a.sources.map(s => el("li", {}, externe(s.nom, s.url))))) : null);
  const pied = el("div", { className: "pied" }, b && bouton("Voir le logement", "bouton oui", () => { toutFermer(); fiche(b.id); }), a.url && externe("Ouvrir l'annonce", a.url, "bouton"));
  $("analyse").replaceChildren(el("div", { className: "entete" }, rond("gauche", "Fermer l'analyse", () => history.back()), el("div", { className: "min" }, el("b", {}, a.adresse), el("small", {}, [a.titre, a.agence, `analysé le ${jourLong(a.date)}`].filter(Boolean).join(", ")))), el("div", { className: "defile" }, corps), pied.childElementCount ? pied : "");
}

// ---------- connexion et installation ----------
function deconnecter() {
  cle = ""; version = "";
  ["cle", "cache"].forEach(k => localStorage.removeItem(k));
  donnees = { annonces: [], lieux: [], echanges: [], analyses: [] };
  toutFermer();
  afficher();
  accueil();
}
function accueil(etape = INSTALLEE || LARGE.matches ? 2 : 1) {
  const n = $("accueil"), iphone = /iPhone|iPad/.test(navigator.userAgent), tete = el("img", { src: "icones/192.png", alt: "", width: 84, height: 84 });
  n.hidden = false;
  if (etape === 1) return n.replaceChildren(el("div", {}, tete, el("h1", {}, "Installe l'appli"),
    el("ol", {}, iphone ? [el("li", {}, "Ouvre cette page dans Safari, si ce n'est pas déjà fait."), el("li", {}, "Touche ", el("b", {}, icone("partage"), "Partager"), "."), el("li", {}, "Choisis ", el("b", {}, "Sur l'écran d'accueil"), ", puis Ajouter."), el("li", {}, "Ouvre l'icône Logements : elle te demandera un code.")]
      : [el("li", {}, "Ouvre le menu de ton navigateur."), el("li", {}, "Choisis Installer l'appli ou Ajouter à l'écran d'accueil."), el("li", {}, "Ouvre l'icône Logements : elle te demandera un code.")]),
    TG || cle ? bouton("Fermer", "bouton", () => { n.hidden = true; }) : bouton("Continuer sans installer", "suite", () => accueil(2))));
  const champ = el("input", { inputMode: "numeric", autocomplete: "one-time-code", maxLength: 7, placeholder: "000000", ariaLabel: "Code à 6 chiffres" }), avis = el("p", { className: "avis", role: "status" });
  const valider = async () => {
    const code = champ.value.replace(/\D/g, "");
    if (code.length !== 6 || champ.disabled) return;
    champ.disabled = true;
    avis.textContent = "Connexion…";
    try {
      const d = await fetch(API, { method: "POST", body: JSON.stringify({ action: "connexion", code }) }).then(r => r.json());
      if (!d.cle) throw new Error(d.erreur || "Réessaie dans un instant.");
      cle = d.cle;
      garder.ecrire("cle", cle);
      if (garder.lire("cle", "") !== cle) toast("Ce navigateur ne garde pas la connexion.");
      n.hidden = true;
      $("quitter").hidden = false;
      actualiser();
    } catch (e) { avis.textContent = e instanceof TypeError ? "Pas de connexion, réessaie." : e.message; champ.disabled = false; champ.select(); }
  };
  champ.addEventListener("input", valider);
  n.replaceChildren(el("div", {}, tete, el("h1", {}, "Connecte cet appareil"), el("p", {}, "Ton bot t'envoie un code. Tu ne le saisis qu'une fois."),
    el("a", { className: "bouton plein", href: LARGE.matches ? `https://t.me/${BOT}?start=connexion` : `tg://resolve?domain=${BOT}&start=connexion` }, "Recevoir mon code"), champ, avis,
    el("p", { className: "doux" }, "Rien ne s'ouvre ? Envoie /connexion à ton bot dans Telegram.")));
}

/** Une seule vue à la fois sur téléphone. La carte reste chargée dessous : on y revient sans attendre. */
function aller(v) {
  document.body.dataset.vue = v;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-current", b.dataset.vue === v ? "page" : "false"));
}
document.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => {
  const v = b.dataset.vue, meme = document.body.dataset.vue === v;
  toutFermer();
  aller(v);
  const p = v === "liste" ? $("p-liste") : v === "demandes" ? $("p-demandes") : v === "analyses" ? $("p-analyses") : null;
  if (meme && p) p.scrollTo({ top: 0, behavior: "smooth" });
}));
$("filtres").addEventListener("input", () => { garder.ecrire("filtres", [$("prix").value, $("surface").value, $("tri").value]); afficher(); });
$("filtres").addEventListener("submit", e => e.preventDefault());
$("b-reglages").addEventListener("click", () => ouvrirVolet("reglages", () => {}));
$("reglages").addEventListener("click", e => { if (e.target === $("reglages") || e.target.closest("[data-ferme]")) history.back(); });
$("b-centre").addEventListener("click", () => { choisir(null); cadrer(visibles()); });
$("relever").addEventListener("click", async () => { $("etat").textContent = "Lecture des e-mails…"; $("relever").disabled = true; await actualiser("relever"); $("relever").disabled = false; });
$("installer").addEventListener("click", () => { toutFermer(); accueil(1); });
$("quitter").addEventListener("click", deconnecter);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && pile.length) history.back();
  if (affichee && !pile.some(p => p.id === "visio") && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && (e.key === "ArrowLeft" || e.key === "ArrowRight")) voisin(e.key === "ArrowLeft" ? -1 : 1);
});
tirable("fiche", ".defile");
tirable("reglages", ".feuille");
tirable("analyse", ".defile");

(async () => {
  [$("prix").value, $("surface").value, $("tri").value] = garder.lire("filtres", ["1300", "20", "score"]);
  aller("carte");
  if (location.hash.includes("tgWebAppData")) { // ouverte dans Telegram : son identité suffit
    await new Promise(ok => { const s = el("script", { src: "https://telegram.org/js/telegram-web-app.js", onload: ok, onerror: ok }); document.head.append(s); });
    TG = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null;
    if (TG) {
      TG.ready(); TG.expand();
      if (TG.isVersionAtLeast("7.7")) TG.disableVerticalSwipes(); // sinon, déplacer la carte fermerait la fenêtre
      document.addEventListener("click", e => { const a = e.target.closest("a[target=_blank]"); if (a) { e.preventDefault(); sortir(a.href); } });
    }
  }
  $("installer").hidden = INSTALLEE || LARGE.matches;
  $("quitter").hidden = !!TG || !cle;
  if ("serviceWorker" in navigator && !TG) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!TG && !cle) return accueil();
  const cache = garder.lire("cache", null);
  if (cache) { donnees = { ...donnees, ...cache }; afficher(); } else lister();
  await actualiser();
  const but = new URLSearchParams(location.search).get("a"), a = parId(+but);
  if (but === "demandes" || but === "messages") aller("demandes");
  else if (/^analyse-\d+$/.test(but || "")) { aller("analyses"); ouvrirAnalyse(+but.slice(8)); }
  else if (a) SUIVI.slice(1).includes(a.statut) ? ouvrirFil(a.id) : fiche(a.id);
  actualiser("relever"); // va chercher les derniers e-mails sans attendre
})();
setInterval(() => { if (!document.hidden) actualiser(); }, 45000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) actualiser(); });
