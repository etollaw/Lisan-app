/**
 * Word-audio ingestion utilities.
 *
 * Scans a root directory of category folders containing .mp3 files,
 * parses filenames into structured word metadata, and produces a manifest
 * that drives both Supabase Storage upload and DB seeding.
 *
 * Directory structure expected:
 *   <root>/
 *     amharic_animals_audio/   → category "animals"
 *     greeting_audio_files/    → category "greetings"
 *     colors_audio/            → category "colors"
 *     ...
 *
 * Filename conventions handled:
 *   - Simple:     selam.mp3           → transliteration "selam"
 *   - Hyphenated: dehna-aderk.mp3     → transliteration "dehna-aderk"
 *   - Numbers:    ፩_1.mp3             → transliteration "1", glyph "፩"
 *   - URL-encoded: e%C3%B1a.mp3       → transliteration "eña"
 *   - Spaces:     brdi%20lbs.mp3      → transliteration "brdi lbs"
 */

// ─── Category name normalization ────────────────────────────────────

/** Maps raw folder names to clean category slugs */
const FOLDER_TO_CATEGORY: Record<string, string> = {
  amharic_animals_audio: "animals",
  amharic_furniture_audio: "furniture",
  amharic_kitchen_audio: "kitchen",
  amharic_numbers_audio: "numbers",
  appearance_audio_files: "appearance",
  body_parts_audio: "body-parts",
  city_audio_files: "city",
  colors_audio: "colors",
  country_audio_files: "countries",
  feeling_audio_files: "feelings",
  foods_drinks_audio: "food-and-drink",
  fruits_veggies_audio: "fruits-and-vegetables",
  greeting_audio_files: "greetings",
  nature_audio: "nature",
  occupation_audio_files: "occupations",
  pronoun_audio_files: "pronouns",
  relationship_audio_files: "relationships",
  time_audio_files: "time",
  tool_audio_files: "tools",
  wearables_audio: "wearables",
};

/** Human-readable labels for each category */
const CATEGORY_LABELS: Record<string, string> = {
  animals: "Animals",
  furniture: "Furniture & Home",
  kitchen: "Kitchen",
  numbers: "Numbers",
  appearance: "Appearance",
  "body-parts": "Body Parts",
  city: "City & Transport",
  colors: "Colors",
  countries: "Countries",
  feelings: "Feelings & Emotions",
  "food-and-drink": "Food & Drink",
  "fruits-and-vegetables": "Fruits & Vegetables",
  greetings: "Greetings",
  nature: "Nature",
  occupations: "Occupations",
  pronouns: "Pronouns",
  relationships: "Family & Relationships",
  time: "Time & Calendar",
  tools: "Tools",
  wearables: "Clothing & Wearables",
};

/** Order categories appear in the curriculum */
const CATEGORY_ORDER: string[] = [
  "greetings",
  "pronouns",
  "numbers",
  "colors",
  "body-parts",
  "animals",
  "food-and-drink",
  "fruits-and-vegetables",
  "kitchen",
  "feelings",
  "relationships",
  "appearance",
  "wearables",
  "nature",
  "city",
  "occupations",
  "time",
  "furniture",
  "countries",
  "tools",
];

// ─── Types ──────────────────────────────────────────────────────────

export interface WordEntry {
  /** Clean category slug, e.g. "animals" */
  category: string;
  /** Human label, e.g. "Animals" */
  categoryLabel: string;
  /** Transliteration extracted from filename, e.g. "selam" */
  transliteration: string;
  /** Amharic glyph if present in filename (numbers), e.g. "፩" */
  glyph: string | null;
  /** Original filename on disk, e.g. "selam.mp3" */
  filename: string;
  /** Relative path from audio root: "animals/selam.mp3" */
  storagePath: string;
  /** Absolute local file path (for upload) */
  localPath: string;
}

export interface WordManifest {
  /** Total files scanned */
  totalFiles: number;
  /** Files that passed validation */
  validFiles: number;
  /** Files that failed validation (with reasons) */
  skipped: Array<{ path: string; reason: string }>;
  /** Validated word entries grouped by category */
  categories: Record<string, WordEntry[]>;
  /** Flat list of all valid entries */
  entries: WordEntry[];
}

// ─── Parsing ────────────────────────────────────────────────────────

/**
 * Normalize a raw folder name into a category slug.
 * Returns null for unknown folders (like amharic_audio which is letters).
 */
export function folderToCategory(folderName: string): string | null {
  return FOLDER_TO_CATEGORY[folderName] ?? null;
}

/**
 * Get human-readable label for a category slug.
 */
export function getCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

/**
 * Get the curriculum order index for a category (0-based).
 */
export function getCategoryOrder(category: string): number {
  const idx = CATEGORY_ORDER.indexOf(category);
  return idx >= 0 ? idx : CATEGORY_ORDER.length;
}

/**
 * Parse a word audio filename into its components.
 *
 * Handles:
 * - URL-encoded chars: e%C3%B1a.mp3 → "eña"
 * - Number format: ፩_1.mp3 → glyph "፩", transliteration "1"
 * - Simple: selam.mp3 → transliteration "selam"
 * - Hyphenated: dehna-aderk.mp3 → transliteration "dehna-aderk"
 * - Spaced: brdi%20lbs.mp3 → transliteration "brdi lbs"
 */
export function parseWordFilename(filename: string): {
  transliteration: string;
  glyph: string | null;
} {
  // Strip extension
  const stem = filename.replace(/\.mp3$/i, "");

  // URL-decode
  let decoded: string;
  try {
    decoded = decodeURIComponent(stem);
  } catch {
    decoded = stem;
  }

  // Number pattern: "፩_1" → glyph + transliteration
  // eslint-disable-next-line no-control-regex
  const numberMatch = decoded.match(/^([^\x00-\x7F]+)_(.+)$/);
  if (numberMatch) {
    return {
      glyph: numberMatch[1],
      transliteration: numberMatch[2],
    };
  }

  return {
    transliteration: decoded,
    glyph: null,
  };
}

// ─── Storage path helpers ───────────────────────────────────────────

/**
 * Sanitize a string for use as a Supabase Storage key.
 * Supabase rejects non-ASCII characters, so we transliterate:
 *   ñ → n, ə → e, etc., and strip remaining non-ASCII.
 */
export function sanitizeForStorage(s: string): string {
  // Common transliterations for Amharic-adjacent diacritics
  const map: Record<string, string> = {
    ñ: "n",
    ə: "e",
    ä: "a",
    ö: "o",
    ü: "u",
    é: "e",
    è: "e",
    ê: "e",
    á: "a",
    à: "a",
    â: "a",
    ó: "o",
    ò: "o",
    ô: "o",
    ú: "u",
    ù: "u",
    û: "u",
    í: "i",
    ì: "i",
    î: "i",
  };

  let result = s;
  for (const [from, to] of Object.entries(map)) {
    result = result.replaceAll(from, to);
  }

  // Strip any remaining non-ASCII characters
  result = result.replace(/[^\x20-\x7E]/g, "");

  // Replace spaces with hyphens, collapse multiples
  result = result.replace(/\s+/g, "-").replace(/-+/g, "-");

  // Lowercase
  return result.toLowerCase();
}

/**
 * Build an ASCII-safe storage path from a WordEntry's parsed data.
 *
 *   Number entries: words/numbers/1.mp3
 *   Regular entries: words/greetings/dehna-hune.mp3
 */
export function buildStoragePath(category: string, transliteration: string, glyph: string | null): string {
  // For number entries, just use the numeric part
  const basename = glyph ? transliteration : sanitizeForStorage(transliteration);
  return `words/${category}/${basename}.mp3`;
}

// ─── Scanning ───────────────────────────────────────────────────────

/**
 * Scan a root directory and build a word manifest.
 * This is a pure data function — it reads the filesystem but does not
 * upload or seed anything.
 *
 * @param rootDir  Absolute path to the audio root directory
 * @param listDir  Function to list directory contents (for testability)
 * @param listFiles Function to list files in a directory (for testability)
 * @param fileExists Function to verify file exists (for testability)
 */
export async function scanWordAudio(
  rootDir: string,
  listDir: (dir: string) => Promise<string[]>,
  listFiles: (dir: string) => Promise<Array<{ name: string; size: number }>>,
): Promise<WordManifest> {
  const entries: WordEntry[] = [];
  const skipped: WordManifest["skipped"] = [];
  const categories: Record<string, WordEntry[]> = {};
  let totalFiles = 0;

  const folders = await listDir(rootDir);

  for (const folder of folders) {
    const category = folderToCategory(folder);
    if (!category) {
      // Skip unknown folders (e.g. amharic_audio = letters)
      continue;
    }

    const folderPath = `${rootDir}/${folder}`;
    const files = await listFiles(folderPath);

    for (const file of files) {
      totalFiles++;

      // Validate extension
      if (!file.name.toLowerCase().endsWith(".mp3")) {
        skipped.push({ path: `${folder}/${file.name}`, reason: "Not an MP3 file" });
        continue;
      }

      // Validate size
      if (file.size === 0) {
        skipped.push({ path: `${folder}/${file.name}`, reason: "Empty file (0 bytes)" });
        continue;
      }

      const parsed = parseWordFilename(file.name);

      // Validate transliteration isn't empty
      if (!parsed.transliteration.trim()) {
        skipped.push({ path: `${folder}/${file.name}`, reason: "Empty transliteration" });
        continue;
      }

      const entry: WordEntry = {
        category,
        categoryLabel: getCategoryLabel(category),
        transliteration: parsed.transliteration,
        glyph: parsed.glyph,
        filename: file.name,
        storagePath: buildStoragePath(category, parsed.transliteration, parsed.glyph),
        localPath: `${folderPath}/${file.name}`,
      };

      entries.push(entry);
      if (!categories[category]) categories[category] = [];
      categories[category].push(entry);
    }
  }

  // Sort entries within each category alphabetically
  for (const cat of Object.keys(categories)) {
    categories[cat].sort((a, b) => a.transliteration.localeCompare(b.transliteration));
  }

  // Sort the flat list by category order, then alphabetically
  entries.sort((a, b) => {
    const orderDiff = getCategoryOrder(a.category) - getCategoryOrder(b.category);
    if (orderDiff !== 0) return orderDiff;
    return a.transliteration.localeCompare(b.transliteration);
  });

  return {
    totalFiles,
    validFiles: entries.length,
    skipped,
    categories,
    entries,
  };
}

// ─── Exports for seeding ────────────────────────────────────────────

export { CATEGORY_ORDER, CATEGORY_LABELS, FOLDER_TO_CATEGORY };
