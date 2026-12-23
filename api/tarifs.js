// api/tarifs.js — donne la grille de prix aux formulaires de squeed.fr et ski.squeed.fr
// Adresse : https://reservation.squeed.fr/api/tarifs
const { chargerTarifs } = require('./_tarifs');

module.exports = function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  try {
    const t = chargerTarifs();
    return res.status(200).json({
      prix: t.prix,                     // prix[depart][destination] = { s: [semaine…], sa: [samedi…] }
      samedis: t.regles.samedis,
      majo: t.regles.majo / 100,
      saison: { pct: t.regles.saison.pct / 100, debut: t.regles.saison.debut, fin: t.regles.saison.fin },
      prixJour: t.regles.prixJour,
      prixBerline: t.regles.prixBerline || [], // prix de la berline certains jours (sinon = Van Éco)
      sansBerline: t.regles.sansBerline,
      groupesVclass: t.regles.groupesVclass,
      dispo: t.regles.dispo,
      ajouts: t.regles.ajouts || [],
      surDevis: t.regles.surDevis || [],
      horaires: t.regles.horaires || [],
      prixHeure: t.regles.prixHeure || [], // prix fixe selon l'heure de prise en charge (ex. retours de nuit)
      nuit: { pct: (t.regles.nuit || {}).pct / 100 || 0, de: (t.regles.nuit || {}).de || '20:00', a: (t.regles.nuit || {}).a || '06:00' }, // majoration de nuit
      veille: { pct: ((t.regles.veille || {}).pct || 0) / 100 }, // réservation la veille du départ (aller seulement)
      jourMeme: { pct: ((t.regles.jourMeme || {}).pct || 0) / 100, jours: (t.regles.jourMeme || {}).jours || [] }, // réservation le jour même (aller seulement)
      delaiMin: typeof t.regles.delaiMin === 'number' ? t.regles.delaiMin : 3, // heures minimum avant la prise en charge (réservation le jour même)
      acompte: (t.regles.acompte || 30) / 100, // part du prix payée en ligne si le client choisit l'acompte
      acompteFixe: t.regles.acompteFixe || 0, // acompte en € fixe (prioritaire sur le pourcentage)
      prixMinFinal: t.regles.prixMinFinal || [], // minimum après toutes les hausses (lignes prix_min_final)
      prixMin: t.regles.prixMin || [],     // prix minimum certains jours (lignes prix_min_jour)   // créneaux de prise en charge imposés (lignes horaire_jour)   // jours sans prix en ligne (lignes sur_devis_jour)
      hausses: t.regles.hausses || [], // +X % sur le prix final certains jours
      prixDepuis: t.regles.prixDepuis || [], // prix fixe quand le client part de la station (ex. Huez -> Lyon aéroport)
      haussesSens: t.regles.haussesSens || [],
      ecartsSens: t.regles.ecartsSens || [], // Berline / Vito = prix du Van Éco + écart, quand le client part de la station // +X % quand le client part de la station (ex. retours du festival vers les aéroports)
      remises: t.regles.remises.map((x) => ({ date: x.date, pct: x.pct / 100, dests: x.dests, departs: x.departs })),
      supplements: t.regles.supplements,
    });
  } catch (err) {
    console.error('Erreur tarifs :', err);
    return res.status(500).json({ error: 'Tarifs indisponibles' });
  }
};
