"use strict";
const $ = id => document.getElementById(id);
const TG = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null; // ouvert dans Telegram ?
const PETIT = matchMedia("(max-width: 800px)");
const SUIVI = ["go", "demande envoyée", "réponse reçue", "visite prévue"];
const RETIREES = ["refusée", "plus en ligne", "sans suite"];
let donnees = { annonces: [], lieux: [], echanges: [] }, ouvert = null, brouillons = {}, empreinte = "", choisi = null, cadree = false, occupe = false;

// Les textes viennent d'e-mails : ils sont toujours insérés comme du texte, jamais comme du HTML.
function el(tag, attrs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...enfants.filter(x => x !== null && x !== undefined && x !== false));
  return n;
}

const carte = L.map("carte", { zoomControl: false }).setView([48.85, 2.34], 12);
L.control.zoom({ position: "bottomright" }).addTo(carte);
L.tileLayer("https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
  { maxZoom: 19, attribution: "© IGN Géoplateforme" }).addTo(carte);
const couche = L.layerGroup().addTo(carte), reperes = L.layerGroup().addTo(carte), zone = L.layerGroup().addTo(carte);

const precise = a => a.precision !== "quartier" && !a.precision.startsWith("centre");
const euros = p => p ? p.toLocaleString("fr-FR") + " €" : "Prix ?";
const lieuDe = a => `${a.lat.toFixed(4)},${a.lon.toFixed(4)}`;
const parId = id => donnees.annonces.find(a => a.id === id);

function visibles() {
  const vue = $("vue").value, prix = +$("prix").value, surface = +$("surface").value;
  const garde = a => vue === "retirees" ? RETIREES.includes(a.statut) : vue === "suivi" ? SUIVI.includes(a.statut)
    : vue === "cours" ? !RETIREES.includes(a.statut) : a.statut === vue;
  const cle = { score: a => -a.score, recent: a => -a.id, prix: a => a.prix || 9999, surface: a => -(a.surface || 0), trajet: a => a.trajets[0].min }[$("tri").value];
  return donnees.annonces.filter(a => garde(a) && (!a.prix || a.prix <= prix) && (!a.surface || a.surface >= surface)).sort((a, b) => cle(a) - cle(b));
}

function classe(liste) {
  const s = liste[0].statut;
  if (liste.every(a => RETIREES.includes(a.statut))) return "retiree";
  if (liste.length === 1 && s === "go") return "go";
  if (liste.length === 1 && (s === "réponse reçue" || s === "visite prévue")) return "repondu";
  if (liste.length === 1 && SUIVI.includes(s)) return "envoye";
  return precise(liste[0]) ? "" : "approx";
}

// Une étiquette par endroit ; celles qui se toucheraient à ce niveau de zoom sont réunies, et un clic rapproche.
function regrouper(liste) {
  const parLieu = new Map();
  for (const a of liste) {
    if (!parLieu.has(lieuDe(a))) parLieu.set(lieuDe(a), []);
    parLieu.get(lieuDe(a)).push(a);
  }
  const blocs = [...parLieu.values()].map(g => ({ g, lieux: [[g[0].lat, g[0].lon]], p: carte.latLngToLayerPoint([g[0].lat, g[0].lon]) }));
  for (let i = 0; i < blocs.length; i++) for (let j = i + 1; j < blocs.length; j++)
    if (Math.abs(blocs[i].p.x - blocs[j].p.x) < 92 && Math.abs(blocs[i].p.y - blocs[j].p.y) < 27) {
      blocs[i].g = blocs[i].g.concat(blocs[j].g);
      blocs[i].lieux.push(...blocs[j].lieux);
      blocs.splice(j--, 1);
    }
  return blocs;
}

function dessiner() {
  $("v-prix").value = euros(+$("prix").value);
  $("v-surface").value = $("surface").value + " m²";
  const liste = visibles();
  $("n-logements").textContent = liste.length;

  couche.clearLayers();
  for (const { g, lieux } of regrouper(liste)) {
    const mini = Math.min(...g.map(a => a.prix || Infinity));
    const texte = g.length > 1 ? `${g.length} dès ${mini < Infinity ? euros(mini) : "?"}` : euros(g[0].prix);
    const actif = g.some(a => a.id === choisi);
    const icone = el("div", { className: `puce ${classe(g)} ${actif ? "actif" : ""}` }, texte);
    L.marker([g[0].lat, g[0].lon], { icon: L.divIcon({ html: icone, className: "", iconSize: [0, 0] }), zIndexOffset: actif ? 1000 : 0, title: g[0].lieu, alt: `${texte}, ${g[0].lieu}` })
      .on("click", () => {
        if (lieux.length > 1 && carte.getZoom() < 17) carte.fitBounds(L.latLngBounds(lieux).pad(0.4), { maxZoom: Math.max(16, carte.getZoom() + 1) });
        else ouvrir(g[0].id);
      }).addTo(couche);
  }

  const vue = $("liste").scrollTop;
  $("liste").replaceChildren(...(liste.length ? liste.map(a => el("li", {}, el("button", { className: a.id === choisi ? "actif" : "", onclick: () => ouvrir(a.id, true) },
    photo(a, "vignette"),
    el("span", { className: "min" }, el("b", {}, euros(a.prix)), ` · ${a.surface ? a.surface.toLocaleString("fr-FR") + " m²" : "surface ?"}`,
      el("small", {}, a.lieu), el("small", {}, a.statut === "proposée" ? `${a.trajets[0].min} min de ${a.trajets[0].nom.split(" ")[0]} · note ${a.score}` : a.statut))))) : [el("li", { className: "vide" }, "Aucun logement avec ces filtres.")]));
  $("liste").scrollTop = vue;

  if (!cadree && PETIT.matches && donnees.centre) { cadree = true; carte.setView(donnees.centre, 13); return; }
  if (!cadree && liste.length) {
    carte.fitBounds(L.latLngBounds(liste.map(a => [a.lat, a.lon])).pad(0.03), { maxZoom: 15 });
    cadree = true;
    return dessiner();
  }
}

function photo(a, cls) {
  if (!a.image) return el("span", { className: cls });
  return el("img", { className: cls, src: a.image, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror: e => e.target.replaceWith(el("span", { className: cls })) });
}

function ouvrir(id, centrer) {
  choisi = id;
  const a = parId(id);
  aller("carte");
  dessiner();
  fiche();
  if (a && PETIT.matches) { // la fiche couvre le bas de l'écran : on place le logement au-dessus
    const z = Math.max(carte.getZoom(), centrer ? 14 : 0), p = carte.project([a.lat, a.lon], z).add([0, $("fiche").offsetHeight / 2]);
    carte.setView(carte.unproject(p, z), z);
  } else if (centrer && a) carte.panTo([a.lat, a.lon]);
}

function fermer() { choisi = null; dessiner(); fiche(); }

function fiche() {
  const a = parId(choisi), f = $("fiche");
  zone.clearLayers();
  f.hidden = !a;
  if (!a) return;
  if (!precise(a)) L.circle([a.lat, a.lon], { radius: a.precision === "quartier" ? 350 : 900, color: "#22463b", weight: 1, dashArray: "5", fillOpacity: .07, interactive: false }).addTo(zone);
  const groupe = visibles().filter(b => lieuDe(b) === lieuDe(a)), rang = groupe.findIndex(b => b.id === a.id);
  const voisin = d => ouvrir(groupe[(rang + d + groupe.length) % groupe.length].id);
  const btn = (texte, cls, action, extra) => el("button", { type: "button", className: cls, onclick: () => agir(action, a.id, extra && extra()) }, texte);
  const voir = a.url ? el("a", { href: a.url, target: "_blank", rel: "noopener noreferrer", className: "large" }, "Voir l'annonce") : null;

  const corps = el("div", { className: `corps ${a.statut === "go" ? "" : "tri"}` },
    el("div", { className: "prix" }, euros(a.prix), el("span", {}, `  ${a.surface ? a.surface.toLocaleString("fr-FR") + " m²" : ""}  ·  note ${a.score}/100`)),
    el("h2", {}, a.titre),
    el("p", {}, a.lieu, el("br"), el("span", { className: "doux" }, precise(a) ? "Position : rue de l'annonce" : a.precision === "quartier" ? "Position approximative : quartier" : "Position approximative : adresse non indiquée")),
    ...a.trajets.map(t => el("p", {}, `${t.nom} : ${t.km.toLocaleString("fr-FR")} km, environ ${t.min} min  `, el("a", { className: "lien", href: t.url, target: "_blank", rel: "noopener noreferrer" }, "Trajet exact"))),
    ...a.alertes.map(t => el("p", { className: "alerte" }, t)));

  const actions = el("div", { className: "actions" });
  if (a.statut === "proposée") actions.append(btn("Go", "oui", "go"), btn("Retirer", "nan", "non"), voir || "", btn("L'annonce n'est plus en ligne", "large", "perdue"));
  else if (a.statut === "go") {
    const zoneTexte = el("textarea", { value: a.message, readOnly: true });
    zoneTexte.setAttribute("aria-label", "Message de demande");
    const adresse = el("input", { type: "email", placeholder: "E-mail de l'agence, si tu l'as", value: a.contact || "" });
    adresse.setAttribute("aria-label", "E-mail de l'agence");
    corps.append(zoneTexte);
    actions.append(
      el("button", { type: "button", className: "oui large", onclick: async () => {
        try { await navigator.clipboard.writeText(a.message); toast("Message copié : colle-le dans le formulaire de l'annonce."); }
        catch { zoneTexte.select(); toast("Copie le texte sélectionné avec Ctrl + C."); }
        if (a.url) lien(a.url);
      } }, "Copier le message et ouvrir l'annonce"),
      btn("C'est envoyé", "", "envoyee"), btn("Retirer", "nan", "non"));
    corps.append(actions, el("form", { className: "courriel", onsubmit: e => {
      e.preventDefault();
      if (!adresse.value.trim()) return toast("Indique d'abord l'adresse e-mail.");
      agir("mail", a.id, adresse.value.trim());
    } }, adresse, el("button", { className: "bouton" }, "Envoyer l'e-mail")));
  } else if (RETIREES.includes(a.statut)) actions.append(btn("Remettre sur la carte", "large", "remettre"), voir || "");
  else actions.append(el("button", { type: "button", className: "oui large", onclick: () => ouvrirFil(a.id) }, "Messages et suivi"), voir || "");
  if (a.statut !== "go") corps.append(actions);
  corps.append(el("p", { className: "doux" }, `${a.site} · reçue le ${a.recue.slice(8, 10)}/${a.recue.slice(5, 7)} · ${a.statut}`));

  f.replaceChildren(
    el("div", { className: "barre" }, el("span", {}, groupe.length > 1 ? `${rang + 1} sur ${groupe.length} à cet endroit` : ""),
      el("span", {}, groupe.length > 1 && el("button", { type: "button", ariaLabel: "Précédent", onclick: () => voisin(-1) }, "‹"),
        groupe.length > 1 && el("button", { type: "button", ariaLabel: "Suivant", onclick: () => voisin(1) }, "›"),
        el("button", { type: "button", ariaLabel: "Fermer", onclick: fermer }, "×"))),
    ...(a.image && a.statut !== "go" ? [photo(a, "photo")] : []), corps);
  f.scrollTop = 0;
}

// Dans Telegram, les annonces s'ouvrent dans le navigateur et la carte reste en place.
function lien(url) { TG ? TG.openLink(url) : window.open(url, "_blank", "noopener"); }

let minuteur;
function toast(texte, annuler) {
  clearTimeout(minuteur);
  $("toast").replaceChildren(texte, ...(annuler ? [el("button", { type: "button", onclick: annuler }, "Annuler")] : []));
  $("toast").hidden = false;
  minuteur = setTimeout(() => { $("toast").hidden = true; }, 7000);
}

async function appeler(corps) {
  if (!TG) throw new Error("Ouvre cette page avec le bouton « Logements » de ton bot Telegram.");
  let r;
  try { r = await fetch(API, { method: "POST", body: JSON.stringify({ telegram: TG.initData, ...corps }) }); }
  catch { throw new Error("Pas de connexion, nouvel essai dans un instant."); }
  const d = await r.json().catch(() => ({ erreur: "Le service ne répond pas, nouvel essai dans un instant." }));
  if (d.erreur === "acces") throw new Error("Session expirée : ferme la page et rouvre-la depuis Telegram.");
  if (d.erreur) throw new Error(d.erreur);
  return d;
}

async function agir(action, id, contact, plus = {}) {
  if (occupe) return false;
  occupe = true;
  document.querySelectorAll("#fiche button, #fil button").forEach(b => { b.disabled = true; });
  const a = parId(id), avant = visibles(), rang = avant.findIndex(b => b.id === id);
  const suivant = a && [...avant.slice(rang + 1), ...avant.slice(0, Math.max(rang, 0))].find(b => lieuDe(b) === lieuDe(a));
  let ok = false;
  try {
    const d = await appeler({ action, id, contact, ...plus });
    recevoir(d);
    ok = true;
    if (choisi === id && ["non", "perdue", "remettre", "fin"].includes(action)) choisi = suivant ? suivant.id : null;
    toast(d.retour, action === "non" || action === "perdue" || action === "fin" ? () => agir("remettre", id) : null);
  } catch (e) { toast(e.message); }
  occupe = false;
  afficher();
  return ok;
}

function afficher() { dessiner(); fiche(); demandes(); fil(); }

function recevoir(d) {
  donnees = d;
  empreinte = JSON.stringify([d.annonces, d.echanges]);
  $("etat").className = "";
  $("etat").textContent = d.pause ? "En pause (/reprendre dans Telegram)" : d.lu ? `Alertes lues à ${d.lu}` : "Connecté";
  const n = d.echanges.filter(e => !e.lu).length;
  $("n-lus").hidden = !n;
  $("n-lus").textContent = n;
  if (!reperes.getLayers().length) for (const l of d.lieux)
    L.marker([l.lat, l.lon], { icon: L.divIcon({ html: el("div", { className: "repere" }, l.nom), className: "", iconSize: [0, 0] }), interactive: false }).addTo(reperes);
}

async function actualiser(action) {
  if (occupe) return;
  try {
    const avant = empreinte, ids = new Set(donnees.annonces.map(a => a.id)), gids = new Set(donnees.echanges.map(e => e.gid)), d = await appeler(action ? { action } : {});
    if (occupe) return;
    recevoir(d);
    if (avant === empreinte) return;
    const neuves = d.annonces.filter(a => !ids.has(a.id) && a.statut === "proposée").length, reponses = d.echanges.filter(e => !gids.has(e.gid) && e.sens === "reçu").length;
    if (avant && reponses) toast("Nouvelle réponse dans Demandes");
    else if (avant && neuves) toast(neuves > 1 ? `${neuves} nouveaux logements` : "Un nouveau logement");
    dessiner();
    demandes();
    if (!$("fiche").contains(document.activeElement)) fiche(); // ne pas effacer une saisie en cours
    if (!$("fil").contains(document.activeElement)) fil();
  } catch (e) {
    $("etat").className = "panne";
    $("etat").textContent = e.message;
    if (!empreinte) toast(e.message);
  }
}

// ---------- demandes et conversations ----------
const jour = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}${d.length > 10 ? " à " + d.slice(11, 16) : ""}` : "";
const messagesDe = id => donnees.echanges.filter(e => typeof id === "number" ? e.annonce === id : e.gid === id).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const pastille = s => el("span", { className: `statut ${s === "demande envoyée" ? "envoye" : s === "go" ? "go" : s === "réponse reçue" || s === "visite prévue" ? "repondu" : "fini"}` }, s === "go" ? "à envoyer" : s);

function demandes() {
  const suivis = donnees.annonces.filter(a => SUIVI.includes(a.statut) || (a.demandee && RETIREES.includes(a.statut)))
    .map(a => ({ a, m: messagesDe(a.id) })).map(x => ({ ...x, date: x.m.length ? x.m[x.m.length - 1].date : x.a.demandee || x.a.recue, neuf: x.m.some(e => !e.lu) }))
    .sort((x, y) => y.neuf - x.neuf || (x.date < y.date ? 1 : -1));
  const seuls = donnees.echanges.filter(e => !e.annonce && e.sens === "reçu").sort((x, y) => x.date < y.date ? 1 : -1);
  const bloc = (titre, lignes) => lignes.length ? [el("h2", {}, titre, el("span", {}, ` ${lignes.length}`)), el("ul", { className: "liste" }, ...lignes)] : [];
  const carteDemande = ({ a, m, date, neuf }) => el("li", {}, el("button", { type: "button", className: ouvert === a.id ? "actif" : "", onclick: () => ouvrirFil(a.id) }, photo(a, "vignette"),
    el("span", { className: "min" }, el("span", { className: "haut" }, el("b", {}, euros(a.prix)), pastille(a.statut)),
      el("small", {}, [a.lieu, a.agence].filter(Boolean).join(" · ")),
      el("small", { className: neuf ? "neuf" : "" }, a.visite && a.statut === "visite prévue" ? `Visite le ${jour(a.visite)}` : m.length ? `${m[m.length - 1].sens === "reçu" ? "" : "Moi : "}${m[m.length - 1].texte.replace(/\n/g, " ").slice(0, 80)}` : "Message prêt à envoyer"),
      el("small", {}, jour(date)))));
  const est = (...s) => suivis.filter(x => s.includes(x.a.statut)).map(carteDemande);
  const contenu = [
    ...bloc("Messages à rattacher", seuls.map(e => el("li", {}, el("button", { type: "button", className: ouvert === e.gid ? "actif" : "", onclick: () => ouvrirFil(e.gid) }, el("span", { className: "vignette lettre" }, (e.qui[0] || "?").toUpperCase()),
      el("span", { className: "min" }, el("b", {}, e.qui), el("small", {}, e.sujet), el("small", { className: e.lu ? "" : "neuf" }, e.texte.replace(/\n/g, " ").slice(0, 80)), el("small", {}, jour(e.date))))))),
    ...bloc("Réponses et visites", est("réponse reçue", "visite prévue")), ...bloc("En attente de réponse", est("demande envoyée")),
    ...bloc("À envoyer", est("go")), ...bloc("Terminées", est(...RETIREES))];
  $("demandes").replaceChildren(...(contenu.length ? contenu : [el("p", { className: "vide" }, "Aucune demande pour l'instant. Fais « Go » sur un logement pour commencer.")]));
}

function ouvrirFil(id) {
  const a = parId(id);
  if (a && a.statut === "go") return ouvrir(id, true); // le message n'est pas encore parti
  ouvert = id;
  aller("demandes");
  demandes();
  fil(true);
  if (typeof id === "number" && messagesDe(id).some(e => !e.lu)) appeler({ action: "lu", id }).then(d => { recevoir(d); demandes(); }).catch(() => {});
}

function fil(bas) {
  const f = $("fil"), id = ouvert, m = messagesDe(id), a = typeof id === "number" ? parId(id) : null;
  document.body.classList.toggle("fil", !!(id && (a || m.length)));
  f.hidden = !(id && (a || m.length));
  if (f.hidden) return;
  const retour = [...m].reverse().find(e => e.sens === "reçu" && e.adresse), hauteur = f.querySelector(".messages") ? f.querySelector(".messages").scrollTop : 0;
  const tel = [...new Set(m.filter(e => e.sens === "reçu").flatMap(e => e.texte.match(/(?:\+33|\b0)[ .]?[1-9](?:[ .-]?\d{2}){4}\b/g) || []).map(t => t.replace(/[ .-]/g, "")))][0];
  const btn = (texte, cls, clic) => el("button", { type: "button", className: cls, onclick: clic }, texte);
  const externe = (texte, url) => el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texte);

  const outils = el("div", { className: "outils" }, tel && el("a", { href: "tel:" + tel }, "Appeler"), a && a.url && externe("Annonce", a.url), a && btn("Carte", "", () => { ouvert = null; fil(); ouvrir(a.id, true); }));
  const bulles = m.map(e => el("article", { className: e.sens === "reçu" ? "recu" : "moi" }, el("header", {}, el("b", {}, e.qui), ` · ${jour(e.date)}`), el("p", { className: "objet" }, e.sujet),
    ...e.avis.map(t => el("p", { className: "alerte" }, t)), el("p", { className: "texte" }, e.texte),
    e.liens.length ? el("div", { className: "outils" }, ...e.liens.map(l => externe(l.t, l.u))) : null));
  if (!m.length) bulles.push(el("p", { className: "vide" }, "Aucun message pour l'instant."));

  const pied = el("div", { className: "pied" });
  if (!a) {
    const choix = el("select", {}, el("option", { value: "" }, "Ce message parle de quel logement ?"), ...donnees.annonces.filter(x => !RETIREES.includes(x.statut)).sort((x, y) => SUIVI.includes(y.statut) - SUIVI.includes(x.statut))
      .map(x => el("option", { value: x.id }, `${euros(x.prix)} · ${x.surface || "?"} m² · ${x.lieu}`)));
    choix.setAttribute("aria-label", "Logement concerné");
    choix.addEventListener("change", async () => { const n = +choix.value; if (n && await agir("rattacher", n, null, { gid: id })) ouvrirFil(n); });
    pied.append(el("div", { className: "rattacher" }, choix, btn("Classer", "bouton", async () => { if (await agir("ignorer", 0, null, { gid: id })) fermerFil(); })));
  }
  if (retour) {
    const zone = el("textarea", { value: brouillons[id] || "", placeholder: `Répondre à ${retour.qui}`, oninput: e => { brouillons[id] = e.target.value; } });
    zone.setAttribute("aria-label", "Ta réponse");
    const modele = (nom, t) => btn(nom, "", () => { zone.value = brouillons[id] = t; zone.focus(); });
    pied.append(el("div", { className: "outils modeles" },
      modele("Mes disponibilités", "Bonjour,\n\nMerci pour votre retour. Je suis disponible pour une visite le … ou le …, plutôt en fin de journée.\n\nCordialement,"),
      modele("Électricité comprise ?", "Bonjour,\n\nMerci pour votre retour. Pouvez-vous me dire si l'électricité est comprise dans les charges ?\n\nCordialement,"),
      modele("Confirmer la visite", "Bonjour,\n\nJe vous confirme ma présence à la visite. Pouvez-vous me rappeler l'adresse exacte et le nom de la personne à contacter ?\n\nCordialement,")),
      zone, btn("Envoyer la réponse", "bouton oui", async () => {
        const texte = zone.value.trim();
        if (!texte) return toast("Écris d'abord ta réponse.");
        if (texte.includes("…")) return toast("Complète les « … » avant d'envoyer.");
        if (await agir("repondre", a ? a.id : 0, null, { gid: retour.gid, texte })) { delete brouillons[id]; fil(true); }
      }));
  } else if (m.some(e => e.sens === "reçu")) pied.append(el("p", { className: "doux" }, "Cet expéditeur n'accepte pas de réponse par e-mail : utilise les liens du message."));
  if (a && SUIVI.includes(a.statut)) {
    const quand = el("input", { type: "datetime-local", value: a.visite ? a.visite.replace(" ", "T") : "" });
    quand.setAttribute("aria-label", "Date de la visite");
    pied.append(el("details", {}, el("summary", {}, "Suivi : visite, réponse par téléphone, fin"), el("div", { className: "suivi" }, quand, btn("Noter la visite", "bouton", () => quand.value ? agir("visite", a.id, null, { date: quand.value }) : toast("Choisis d'abord la date de la visite.")),
      btn("Réponse reçue", "bouton", () => agir("reponse", a.id)), btn("Sans suite", "bouton nan", () => agir("fin", a.id)))));
  } else if (a) pied.append(btn("Reprendre cette demande", "bouton", () => agir("remettre", a.id)));

  f.replaceChildren(el("div", { className: "tete" }, el("button", { type: "button", className: "retour", ariaLabel: "Fermer la conversation", onclick: fermerFil }, "‹"),
    el("div", { className: "min" }, el("span", { className: "haut" }, el("b", {}, a ? `${euros(a.prix)} · ${a.surface ? a.surface.toLocaleString("fr-FR") + " m²" : ""}` : m[0].qui), a && pastille(a.statut)),
      el("small", {}, a ? [a.lieu, a.agence, a.visite && `visite le ${jour(a.visite)}`].filter(Boolean).join(" · ") : m[0].sujet)), outils), el("div", { className: "messages" }, ...bulles), pied);
  const v = f.querySelector(".messages");
  v.scrollTop = bas ? v.lastElementChild.offsetTop - v.offsetTop - 10 : hauteur;
}

function fermerFil() { ouvert = null; fil(); demandes(); }

/** Sur téléphone, une seule vue à la fois ; sur grand écran, la carte reste toujours visible. */
function aller(vue) {
  document.body.dataset.vue = vue;
  if (vue !== "demandes" && ouvert) { ouvert = null; fil(); }
  $("titre").textContent = vue === "demandes" ? "Demandes" : "Logements";
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-current", b.dataset.vue === vue));
  if (vue === "carte") carte.invalidateSize();
}

$("filtres").addEventListener("input", () => { dessiner(); fiche(); });
$("filtres").addEventListener("submit", e => e.preventDefault());
document.addEventListener("keydown", e => { if (e.key === "Escape") { fermer(); fermerFil(); } });
carte.on("click", fermer);
carte.on("zoomend", () => { if (cadree) dessiner(); });
document.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => { if (b.dataset.vue !== "carte") fermer(); aller(b.dataset.vue); }));
$("relever").addEventListener("click", async () => { $("etat").textContent = "Lecture des e-mails…"; $("relever").disabled = true; await actualiser("relever"); $("relever").disabled = false; });
if (TG) {
  TG.ready();
  TG.expand();
  if (TG.isVersionAtLeast("7.7")) TG.disableVerticalSwipes(); // sinon, déplacer la carte fermerait la fenêtre
  document.addEventListener("click", e => {
    const a = e.target.closest("a[target=_blank]");
    if (a) { e.preventDefault(); lien(a.href); }
  });
}
aller("carte");
(async () => {
  await actualiser();
  const but = new URLSearchParams(location.search).get("a");
  if (but === "demandes" || but === "messages") aller("demandes");
  else if (parId(+but)) SUIVI.slice(1).includes(parId(+but).statut) ? ouvrirFil(+but) : ouvrir(+but, true);
  actualiser("relever"); // va chercher les derniers e-mails sans attendre
  setInterval(() => { if (!document.hidden) actualiser(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) actualiser(); });
})();
