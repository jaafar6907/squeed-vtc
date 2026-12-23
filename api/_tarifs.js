// api/_tarifs.js — lit tarifs.csv et regles.csv (à la racine du dépôt GitHub)
// C'est le SEUL endroit où sont les prix : le serveur et les 2 formulaires (squeed.fr, ski.squeed.fr) les lisent ici.
// tarifs.csv : 1 ligne par trajet, prix ALLER SIMPLE —
//   colonnes 5 à 9  = du lundi au vendredi + dimanche (Berline, Van Éco, V-Class, Vito, Sprinter)
//   colonnes 10 à 14 = le samedi (même ordre). Case vide = « sur devis ».
const fs = require('fs');
const path = require('path');

const VEHICULES = 5;

function lireCsv(nom) {
  const txt = fs.readFileSync(path.join(process.cwd(), nom), 'utf-8').replace(/^\uFEFF/, '');
  const lignes = txt.split(/\r?\n/).filter((l) => l.trim() !== '');
  const sep = (lignes[0] || '').includes(';') ? ';' : ',';
  return lignes.slice(1).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()));
}

function nombre(c) {
  if (c == null || c === '') return null;
  const n = parseFloat(String(c).replace(/[€\s]/g, '').replace(',', '.'));
  return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

let cache = null, cacheLe = 0;

function chargerTarifs() {
  if (cache && Date.now() - cacheLe < 30000) return cache; // cache 30 s

  const prix = {};
  for (const c of lireCsv('tarifs.csv')) {
    const dep = c[0], dest = c[1];
    if (!dep || !dest) continue;
    const s = [], sa = [];
    for (let i = 0; i < VEHICULES; i++) { s.push(nombre(c[4 + i])); sa.push(nombre(c[9 + i])); }
    // Si la colonne samedi est entièrement vide, on reprend le prix de la semaine
    const samediVide = sa.every((x) => x === null);
    if (!prix[dep]) prix[dep] = {};
    prix[dep][dest] = { s, sa: samediVide ? s.slice() : sa };
  }
  // Gares de Grenoble et Chambéry : mêmes prix que leurs aéroports
  if (prix.GNB_AIR) prix.GNB_TRAIN = prix.GNB_AIR;
  if (prix.CMF_AIR) prix.CMF_TRAIN = prix.CMF_AIR;
  // Aéroport de Lyon-Bron : on accepte les deux codes (BRON ou BRON_AIR) dans tarifs.csv
  if (prix.BRON_AIR && !prix.BRON) prix.BRON = prix.BRON_AIR;
  if (prix.BRON && !prix.BRON_AIR) prix.BRON_AIR = prix.BRON;

  const r = { majo: 20, samedis: [], saison: { pct: 0, debut: '', fin: '' }, remises: [], ajouts: [], surDevis: [], horaires: [], prixMin: [], prixMinFinal: [], nuit: { pct: 20, de: '20:00', a: '06:00' }, jourMeme: { pct: 20, jours: ['samedi'] }, veille: { pct: 0 }, acompte: 30, acompteFixe: 0, delaiMin: 3, prixBerline: [], hausses: [], haussesSens: [], prixDepuis: [], ecartsSens: [], prixHeure: [], prixJour: [], sansBerline: { debut: '', fin: '' }, groupesVclass: [],
    dispo: { vclass_heure: 80, vclass_journee: 890, velar_heure: 120, heures_min: 2, heures_max: 12 }, supplements: [0, 0, 5, 20, 18, 0] };
  const SUPP = ['supplement_rehausseur', 'supplement_siege_enfant', 'supplement_siege_bebe',
    'supplement_support_ski', 'supplement_velo', 'supplement_fauteuil_roulant'];
  try {
    for (const c of lireCsv('regles.csv')) {
      const cle = c[0], val = c[1];
      if (cle === 'majoration_samedi_vacances') r.majo = parseFloat(val) || 0;
      else if (cle === 'saison_samedi_pourcent') r.saison.pct = parseFloat(String(val).replace(',', '.')) || 0;
      else if (cle === 'saison_debut' && /^\d{4}-\d{2}-\d{2}$/.test(val)) r.saison.debut = val;
      else if (cle === 'sans_berline_samedi_debut' && /^\d{4}-\d{2}-\d{2}$/.test(val)) r.sansBerline.debut = val;
      else if (cle === 'sans_berline_samedi_fin' && /^\d{4}-\d{2}-\d{2}$/.test(val)) r.sansBerline.fin = val;
      else if (cle === 'groupe_vclass') {
        // groupe_vclass;départs;destinations;prix par V-Class semaine;prix par V-Class samedi
        // => propose « 2 V-Class » (9-14 pers.) et « 3 V-Class » (15-21 pers.) à la place des 2 vans éco
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        r.groupesVclass.push({ departs: liste(c[1]), dests: liste(c[2]), s: nombre(c[3]), sa: nombre(c[4]) });
      }
      else if (/^dispo_(vclass_heure|vclass_journee|velar_heure|heures_min|heures_max)$/.test(cle)) {
        // Mise à disposition : dispo_vclass_heure;80 / dispo_vclass_journee;890 / dispo_velar_heure;120 / dispo_heures_min;2 / dispo_heures_max;12
        const n = parseFloat(String(val).replace(',', '.'));
        if (n > 0) r.dispo[cle.slice(6)] = n;
      }
      else if (cle === 'saison_fin' && /^\d{4}-\d{2}-\d{2}$/.test(val)) r.saison.fin = val;
      else if (cle === 'prix_berline_jour' && (/^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val) || /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/i.test(val))) {
        // prix_berline_jour;date, période ou jour;départs;destinations;prix => prix de la BERLINE ce jour-là (sinon la berline suit le Van Éco)
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        const pb = nombre(c[4]);
        if (pb) r.prixBerline.push({ date: String(val).toLowerCase(), departs: liste(c[2]), dests: liste(c[3]), prix: pb });
      }
      else if (cle === 'prix_min_final' && (/^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val) || /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/i.test(val))) {
        // prix_min_final;date, période ou jour;départs;destinations;Berline;Van Éco;V-Class;Vito => prix MINIMUM du trajet APRÈS toutes les hausses (ex. +30 % des samedis de février)
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        r.prixMinFinal.push({ date: String(val).toLowerCase(), departs: liste(c[2]), dests: liste(c[3]), prix: [nombre(c[4]), nombre(c[5]), nombre(c[6]), nombre(c[7]), null] });
      }
      else if (cle === 'prix_min_jour' && (/^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val) || /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/i.test(val))) {
        // prix_min_jour;date, période ou jour;départs;destinations;Berline;Van Éco;V-Class;Vito;Sprinter => prix MINIMUM par trajet ce jour-là
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        const prix = [];
        for (let i = 0; i < VEHICULES; i++) prix.push(nombre(c[4 + i]));
        r.prixMin.push({ date: String(val).toLowerCase(), departs: liste(c[2]), dests: liste(c[3]), prix });
      }
      else if (cle === 'prix_jour' && (/^\d{4}-\d{2}-\d{2}$/.test(val) || /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(val) || /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/i.test(val))) {
        // prix_jour;AAAA-MM-JJ ou jour (ex. dimanche = tous les dimanches);départs;destinations;Berline;Van Éco;V-Class;Vito;Sprinter (aller simple, case vide = prix habituel)
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        const prix = [];
        for (let i = 0; i < VEHICULES; i++) prix.push(nombre(c[4 + i]));
        r.prixJour.push({ date: String(val).toLowerCase(), departs: liste(c[2]), dests: liste(c[3]), prix });
      }
      else if (cle === 'prix_heure' && /^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val)) {
        // prix_heure;date ou période;départs;destinations;de (HH:MM);à (HH:MM);Berline;Van Éco;V-Class;Vito => prix FIXE du trajet si la prise en charge est dans ce créneau
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        const hh = (x) => { const m = String(x || '').match(/^(\d{1,2})[:h](\d{2})$/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
        if (hh(c[4]) && hh(c[5])) r.prixHeure.push({ date: val, departs: liste(c[2]), dests: liste(c[3]), de: hh(c[4]), a: hh(c[5]), prix: [nombre(c[6]), nombre(c[7]), nombre(c[8]), nombre(c[9]), null] });
      }
      else if (cle === 'horaire_jour' && /^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val)) {
        // horaire_jour;date ou période;départs;destinations;de (HH:MM);à (HH:MM) => prise en charge en ligne seulement dans ce créneau
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        const hh = (x) => { const m = String(x || '').match(/^(\d{1,2})[:h](\d{2})$/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
        if (hh(c[4]) && hh(c[5])) r.horaires.push({ date: val, departs: liste(c[2]), dests: liste(c[3]), de: hh(c[4]), a: hh(c[5]) });
      }
      else if (cle === 'sur_devis_jour') {
        // sur_devis_jour;jours (ex. samedi dimanche), dates (2027-03-22) ou périodes (2027-03-20..2027-03-27);départs;destinations => pas de prix en ligne (« sur devis »)
        const liste = (x) => String(x || '').toLowerCase().split(/[\s,|]+/).filter(Boolean);
        r.surDevis.push({ jours: liste(c[1]), departs: String(c[2] || '').split(/[\s,|]+/).filter(Boolean), dests: String(c[3] || '').split(/[\s,|]+/).filter(Boolean) });
      }
      else if (cle === 'ajout_jour' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
        // ajout_jour;AAAA-MM-JJ;montant en € ajouté par véhicule et par trajet;destinations (vide = toutes);départs (vide = tous)
        const eur = parseFloat(String(c[2] || '').replace(',', '.'));
        if (eur) r.ajouts.push({ date: val, eur, dests: String(c[3] || '').split(/[\s,|]+/).filter(Boolean), departs: String(c[4] || '').split(/[\s,|]+/).filter(Boolean) });
      }
      else if (cle === 'ecart_depuis' && /^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val)) {
        // ecart_depuis;date ou période;stations;vers;écart Berline;écart Vito;écart V-Class => quand le client PART de la station vers ces lieux :
        // Berline = prix du Van Éco + écart (même les samedis), Vito = prix du Van Éco + écart (vide = règle normale)
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        const num = (x) => { const s = String(x == null ? '' : x).trim(); return s === '' ? null : parseFloat(s.replace(',', '.')); };
        r.ecartsSens.push({ date: val, stations: liste(c[2]), vers: liste(c[3]), berline: num(c[4]), vito: num(c[5]), vclass: num(c[6]) });
      }
      else if (cle === 'prix_depuis' && /^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val)) {
        // prix_depuis;date ou période;stations;vers (codes, ex. LYS);Berline;Van Éco;V-Class;Vito => prix FIXE quand le client PART de la station vers ce lieu (ex. Huez -> Lyon aéroport pendant le festival)
        const liste = (x) => String(x || '').split(/[\s,|]+/).filter(Boolean);
        r.prixDepuis.push({ date: val, stations: liste(c[2]), vers: liste(c[3]), prix: [nombre(c[4]), nombre(c[5]), nombre(c[6]), nombre(c[7]), null] });
      }
      else if (cle === 'hausse_depuis' && /^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val)) {
        // hausse_depuis;date ou période;pourcentage;stations;vers (codes de départ, ex. LYS GVA) => +X % quand le client PART de la station vers ces lieux (ex. retours du festival vers les aéroports)
        const pct = parseFloat(String(c[2] || '').replace(',', '.'));
        if (pct) r.haussesSens.push({ date: val, pct, stations: String(c[3] || '').split(/[\s,|]+/).filter(Boolean), vers: String(c[4] || '').split(/[\s,|]+/).filter(Boolean) });
      }
      else if (cle === 'hausse_jour' && /^\d{4}-\d{2}-\d{2}(\.\.\d{4}-\d{2}-\d{2})?$/.test(val)) {
        // hausse_jour;date ou période;pourcentage;destinations (vide = toutes);départs (vide = tous) => +X % sur le prix FINAL du trajet ce jour-là (après tous les autres prix)
        const pct = parseFloat(String(c[2] || '').replace(',', '.'));
        if (pct) r.hausses.push({ date: val, pct, dests: String(c[3] || '').split(/[\s,|]+/).filter(Boolean), departs: String(c[4] || '').split(/[\s,|]+/).filter(Boolean) });
      }
      else if (cle === 'remise_jour' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
        // remise_jour;AAAA-MM-JJ;pourcentage;destinations (vide = toutes);départs (vide = tous)
        const pct = parseFloat(String(c[2] || '').replace(',', '.'));
        if (pct) r.remises.push({ date: val, pct, dests: String(c[3] || '').split(/[\s,|]+/).filter(Boolean), departs: String(c[4] || '').split(/[\s,|]+/).filter(Boolean) });
      }
      // Majoration de nuit : majoration_nuit;20 (en %, 0 = aucune) / nuit_debut;20:00 / nuit_fin;06:00
      else if (cle === 'majoration_nuit') r.nuit.pct = parseFloat(String(val).replace(',', '.')) || 0;
      else if ((cle === 'nuit_debut' || cle === 'nuit_fin') && /^\d{1,2}[:h]\d{2}$/.test(String(val).trim())) r.nuit[cle === 'nuit_debut' ? 'de' : 'a'] = String(val).trim().replace('h', ':').padStart(5, '0');
      // Réservation le jour même : majoration_jour_meme;20 (en %, 0 = aucune) / jour_meme_jours;samedi (jours concernés, séparés par des espaces)
      // Acompte payé en ligne (en % du prix total ; 100 = paiement complet seulement) : acompte_pourcent;30
      // Délai minimum entre la réservation et la prise en charge, en heures (0 = aucun) : delai_min_heures;3
      else if (cle === 'delai_min_heures') { const v = parseFloat(String(val).replace(',', '.')); if (v >= 0) r.delaiMin = v; }
      // Acompte en montant fixe (en €, prioritaire sur le pourcentage ; 0 = pourcentage) : acompte_fixe;100
      else if (cle === 'acompte_fixe') { const v = parseFloat(String(val).replace(',', '.')); r.acompteFixe = v > 0 ? v : 0; }
      else if (cle === 'acompte_pourcent') { const v = parseFloat(String(val).replace(',', '.')); if (v > 0 && v <= 100) r.acompte = v; }
      // Réservation la VEILLE du départ : majoration_veille;20 (en %, 0 = aucune), sur l'aller seulement
      else if (cle === 'majoration_veille') r.veille.pct = parseFloat(String(val).replace(',', '.')) || 0;
      else if (cle === 'majoration_jour_meme') r.jourMeme.pct = parseFloat(String(val).replace(',', '.')) || 0;
      else if (cle === 'jour_meme_jours') r.jourMeme.jours = String(val || '').toLowerCase().split(/[\s,|]+/).filter(Boolean);
      else if (cle === 'samedi_vacances' && /^\d{4}-\d{2}-\d{2}$/.test(val)) r.samedis.push(val);
      else if (SUPP.includes(cle)) r.supplements[SUPP.indexOf(cle)] = parseFloat(String(val).replace(',', '.')) || 0;
    }
  } catch (e) {
    console.error('regles.csv illisible, règles par défaut utilisées :', e.message);
  }

  cache = { prix, regles: r };
  cacheLe = Date.now();
  return cache;
}

module.exports = { chargerTarifs };
