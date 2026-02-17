/**
 * Amharic Fidel audio ingestion logic.
 *
 * Pure functions that parse audio filenames into structured letter records.
 * No filesystem access — takes string arrays so it's fully testable.
 */

export type FidelLetter = {
  id: string;
  glyph: string;
  roman: string;
  audioSrc: string;
  family: string;
  order: number; // vowel order within family (1-7)
  needsReview: boolean; // true if parsing was ambiguous
};

/**
 * Known Fidel families in traditional order.
 * Each entry: [familyId, label, firstGlyphCodePoint]
 *
 * Ethiopic syllabary layout:
 * Each family occupies 7 consecutive Unicode code points (the 7 vowel forms).
 * Some families have alternate characters in different Unicode ranges.
 */
const FIDEL_FAMILIES: [string, string, number][] = [
  ["ha",   "ሀ Ha",    0x1200], // ሀ ሁ ሂ ሃ ሄ ህ ሆ
  ["le",   "ለ Le",    0x1208], // ለ ሉ ሊ ላ ሌ ል ሎ
  ["hha",  "ሐ Hha",   0x1210], // ሐ ሑ ሒ ሓ ሔ ሕ ሖ
  ["me",   "መ Me",    0x1218], // መ ሙ ሚ ማ ሜ ም ሞ
  ["se2",  "ሠ Se(2)", 0x1220], // ሠ ሡ ሢ ሣ ሤ ሥ ሦ
  ["re",   "ረ Re",    0x1228], // ረ ሩ ሪ ራ ሬ ር ሮ
  ["se",   "ሰ Se",    0x1230], // ሰ ሱ ሲ ሳ ሴ ስ ሶ
  ["she",  "ሸ She",   0x1238], // ሸ ሹ ሺ ሻ ሼ ሽ ሾ
  ["qe",   "ቀ Qe",    0x1240], // ቀ ቁ ቂ ቃ ቄ ቅ ቆ
  ["qha",  "ቈ Qha",   0x1248], // ቈ ቊ ቋ ቌ ቍ (only 5)
  ["ha3",  "ኀ Ha(3)", 0x1280], // ኀ ኁ ኂ ኃ ኄ ኅ ኆ
  ["be",   "በ Be",    0x1260], // በ ቡ ቢ ባ ቤ ብ ቦ
  ["ve",   "ቨ Ve",    0x1268], // ቨ ቩ ቪ ቫ ቬ ቭ ቮ
  ["te",   "ተ Te",    0x1270], // ተ ቱ ቲ ታ ቴ ት ቶ
  ["che",  "ቸ Che",   0x1278], // ቸ ቹ ቺ ቻ ቼ ች ቾ
  ["ne",   "ነ Ne",    0x1290], // ነ ኑ ኒ ና ኔ ን ኖ
  ["gne",  "ኘ Gne",   0x1298], // ኘ ኙ ኚ ኛ ኜ ኝ ኞ
  ["a",    "አ A",     0x12A0], // አ ኡ ኢ ኣ ኤ እ ኦ
  ["ke",   "ከ Ke",    0x12A8], // ከ ኩ ኪ ካ ኬ ክ ኮ
  ["we",   "ወ We",    0x12C8], // ወ ዉ ዊ ዋ ዌ ው ዎ
  ["ze",   "ዘ Ze",    0x12D8], // ዘ ዙ ዚ ዛ ዜ ዝ ዞ
  ["zhe",  "ዠ Zhe",   0x12E0], // ዠ ዡ ዢ ዣ ዤ ዥ ዦ
  ["ye",   "የ Ye",    0x12E8], // የ ዩ ዪ ያ ዬ ይ ዮ
  ["de",   "ደ De",    0x12F0], // ደ ዱ ዲ ዳ ዴ ድ ዶ
  ["je",   "ጀ Je",    0x1300], // ጀ ጁ ጂ ጃ ጄ ጅ ጆ
  ["ge",   "ገ Ge",    0x1308], // ገ ጉ ጊ ጋ ጌ ግ ጎ
  ["tte",  "ጠ Tte",   0x1320], // ጠ ጡ ጢ ጣ ጤ ጥ ጦ
  ["chhe", "ጨ Chhe",  0x1328], // ጨ ጩ ጪ ጫ ጬ ጭ ጮ
  ["ppe",  "ጰ Ppe",   0x1330], // ጰ ጱ ጲ ጳ ጴ ጵ ጶ
  ["tse",  "ጸ Tse",   0x1338], // ጸ ጹ ጺ ጻ ጼ ጽ ጾ
  ["tse2", "ፀ Tse(2)",0x1340], // ፀ ፁ ፂ ፃ ፄ ፅ ፆ
  ["fe",   "ፈ Fe",    0x1348], // ፈ ፉ ፊ ፋ ፌ ፍ ፎ
  ["pe",   "ፐ Pe",    0x1350], // ፐ ፑ ፒ ፓ ፔ ፕ ፖ
];

/**
 * Detect Fidel family and vowel order from glyph's Unicode code point.
 * Returns { familyId, familyLabel, order } or null if not recognized.
 */
export function detectFamily(glyph: string): { familyId: string; familyLabel: string; order: number } | null {
  const cp = glyph.codePointAt(0);
  if (cp === undefined) return null;

  for (const [familyId, familyLabel, startCp] of FIDEL_FAMILIES) {
    const offset = cp - startCp;
    if (offset >= 0 && offset < 7) {
      return { familyId, familyLabel, order: offset + 1 };
    }
  }
  return null;
}

/**
 * Parse a single audio filename into a FidelLetter record.
 *
 * Expected format: "ሀ_ha.mp3" → glyph="ሀ", roman="ha"
 * But handles edge cases: missing underscore, extra segments, etc.
 */
export function parseAudioFilename(filename: string, basePath: string = "/audio/letters"): FidelLetter | null {
  // Strip extension
  const withoutExt = filename.replace(/\.mp3$/i, "");
  if (withoutExt === filename) return null; // not an mp3

  // Split on underscore
  const parts = withoutExt.split("_");
  let glyph: string;
  let roman: string;
  let needsReview = false;

  if (parts.length === 2) {
    glyph = parts[0];
    roman = parts[1];
  } else if (parts.length === 1) {
    // No underscore — entire name is the glyph, roman unknown
    glyph = parts[0];
    roman = "unknown";
    needsReview = true;
  } else {
    // Multiple underscores — first part is glyph, rest is roman
    glyph = parts[0];
    roman = parts.slice(1).join("_");
    needsReview = true;
  }

  if (!glyph || glyph.length === 0) return null;

  // Detect family from Unicode
  const familyInfo = detectFamily(glyph);
  if (!familyInfo) {
    // Glyph not in known Ethiopic range — still create record but flag
    return {
      id: `unknown-${glyph}`,
      glyph,
      roman,
      audioSrc: `${basePath}/${filename}`,
      family: "unknown",
      order: 0,
      needsReview: true,
    };
  }

  return {
    id: `${familyInfo.familyId}-${familyInfo.order}`,
    glyph,
    roman,
    audioSrc: `${basePath}/${filename}`,
    family: familyInfo.familyId,
    order: familyInfo.order,
    needsReview,
  };
}

/**
 * Ingest a list of audio filenames into structured FidelLetter records.
 *
 * - Parses each filename
 * - Deduplicates by glyph (keeps first occurrence)
 * - Sorts by family order then vowel order
 * - Returns the full dataset + any warnings
 */
export function ingestAudioFiles(
  filenames: string[],
  basePath: string = "/audio/letters"
): { letters: FidelLetter[]; warnings: string[] } {
  const warnings: string[] = [];
  const byGlyph = new Map<string, FidelLetter>();

  for (const filename of filenames) {
    const letter = parseAudioFilename(filename, basePath);
    if (!letter) {
      warnings.push(`Skipped non-mp3 or unparseable file: ${filename}`);
      continue;
    }

    if (byGlyph.has(letter.glyph)) {
      // Duplicate glyph — keep first, warn
      warnings.push(`Duplicate glyph "${letter.glyph}" in file "${filename}", keeping earlier entry`);
      continue;
    }

    if (letter.needsReview) {
      warnings.push(`Flagged for review: "${filename}" (glyph="${letter.glyph}", roman="${letter.roman}")`);
    }

    byGlyph.set(letter.glyph, letter);
  }

  // Sort: by family order in FIDEL_FAMILIES, then by vowel order
  const familyOrder = new Map(FIDEL_FAMILIES.map(([id], i) => [id, i]));
  familyOrder.set("unknown", 999);

  const letters = Array.from(byGlyph.values()).sort((a, b) => {
    const fa = familyOrder.get(a.family) ?? 999;
    const fb = familyOrder.get(b.family) ?? 999;
    if (fa !== fb) return fa - fb;
    return a.order - b.order;
  });

  return { letters, warnings };
}

/**
 * Group letters by family for curriculum generation.
 */
export function groupByFamily(letters: FidelLetter[]): Map<string, FidelLetter[]> {
  const groups = new Map<string, FidelLetter[]>();
  for (const letter of letters) {
    const group = groups.get(letter.family) || [];
    group.push(letter);
    groups.set(letter.family, group);
  }
  return groups;
}

/**
 * Get the family display label for a family ID.
 */
export function getFamilyLabel(familyId: string): string {
  const entry = FIDEL_FAMILIES.find(([id]) => id === familyId);
  return entry ? entry[1] : familyId;
}

/**
 * Get the traditional family order index.
 */
export function getFamilyOrder(familyId: string): number {
  const idx = FIDEL_FAMILIES.findIndex(([id]) => id === familyId);
  return idx === -1 ? 999 : idx;
}
