// Basic objectionable-text filter for names shown to other people (App Store guideline 1.2).
// Deliberately short: only obvious Turkish and English swear words and slurs.
// Matching is whole-word, so normal names that merely contain these letters pass
// (e.g. "Sikke", "Amcaoğlu", "Scunthorpe").

const WORDS = [
  // Türkçe
  'amk', 'aq', 'amq', 'amına', 'amina', 'amcık', 'amcik', 'amını', 'amini',
  'sik', 'sikik', 'sikerim', 'sikeyim', 'siktir', 'siktirgit', 'sikiş', 'sikis',
  'yarrak', 'yarak', 'yarra', 'dalyarak', 'dalyarrak',
  'orospu', 'orosbu', 'oruspu', 'orospuçocuğu', 'orospucocugu', 'oç', 'oc',
  'piç', 'pezevenk', 'pezo', 'gavat', 'kahpe', 'kaltak', 'sürtük', 'surtuk', 'kevaşe', 'kevase',
  'göt', 'götveren', 'gotveren', 'götoş', 'ibne', 'ipne', 'puşt', 'pust',
  'yavşak', 'yavsak', 'şerefsiz', 'serefsiz', 'ananısikeyim', 'ananisikeyim',
  // English
  'fuck', 'fucker', 'fucking', 'fucked', 'motherfucker', 'shit', 'bullshit', 'bitch',
  'cunt', 'asshole', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'retard',
];

const BLOCKED = new Set(WORDS.map((w) => w.toLocaleLowerCase('tr')));

/** Words of a text in both Turkish and plain lowercase ("SIKTIR" → "sıktır" and "siktir"). */
function words(value) {
  const s = String(value ?? '');
  const out = new Set();
  for (const lower of [s.toLocaleLowerCase('tr'), s.toLowerCase()]) {
    for (const w of lower.split(/[^\p{L}]+/u)) if (w) out.add(w);
  }
  return out;
}

export function isProfane(value) {
  for (const w of words(value)) if (BLOCKED.has(w)) return true;
  return false;
}
