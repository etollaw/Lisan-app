import { describe, it, expect } from "vitest";
import {
  parseWordFilename,
  folderToCategory,
  getCategoryLabel,
  getCategoryOrder,
  scanWordAudio,
  sanitizeForStorage,
  buildStoragePath,
  CATEGORY_ORDER,
  FOLDER_TO_CATEGORY,
} from "./word-ingestion";

// ─── parseWordFilename ──────────────────────────────────────────────

describe("parseWordFilename", () => {
  it("parses simple filename", () => {
    expect(parseWordFilename("selam.mp3")).toEqual({
      transliteration: "selam",
      glyph: null,
    });
  });

  it("parses hyphenated filename", () => {
    expect(parseWordFilename("dehna-aderk.mp3")).toEqual({
      transliteration: "dehna-aderk",
      glyph: null,
    });
  });

  it("parses URL-encoded filename", () => {
    expect(parseWordFilename("e%C3%B1a.mp3")).toEqual({
      transliteration: "eña",
      glyph: null,
    });
  });

  it("parses space-encoded filename", () => {
    expect(parseWordFilename("brdi%20lbs.mp3")).toEqual({
      transliteration: "brdi lbs",
      glyph: null,
    });
  });

  it("parses number format with Amharic glyph", () => {
    expect(parseWordFilename("፩_1.mp3")).toEqual({
      transliteration: "1",
      glyph: "፩",
    });
  });

  it("parses large number glyph", () => {
    expect(parseWordFilename("፲፻፼_1000000.mp3")).toEqual({
      transliteration: "1000000",
      glyph: "፲፻፼",
    });
  });

  it("handles camelCase filenames", () => {
    expect(parseWordFilename("godguadaSahin.mp3")).toEqual({
      transliteration: "godguadaSahin",
      glyph: null,
    });
  });

  it("handles uppercase-start filenames", () => {
    expect(parseWordFilename("Talyan.mp3")).toEqual({
      transliteration: "Talyan",
      glyph: null,
    });
  });

  it("is case-insensitive for extension", () => {
    expect(parseWordFilename("selam.MP3")).toEqual({
      transliteration: "selam",
      glyph: null,
    });
  });
});

// ─── folderToCategory ───────────────────────────────────────────────

describe("folderToCategory", () => {
  it("maps known folder names to category slugs", () => {
    expect(folderToCategory("amharic_animals_audio")).toBe("animals");
    expect(folderToCategory("greeting_audio_files")).toBe("greetings");
    expect(folderToCategory("colors_audio")).toBe("colors");
    expect(folderToCategory("body_parts_audio")).toBe("body-parts");
    expect(folderToCategory("foods_drinks_audio")).toBe("food-and-drink");
  });

  it("returns null for unknown folders", () => {
    expect(folderToCategory("amharic_audio")).toBeNull();
    expect(folderToCategory("unknown_folder")).toBeNull();
  });

  it("returns null for the letters folder", () => {
    expect(folderToCategory("amharic_audio")).toBeNull();
  });
});

// ─── getCategoryLabel ───────────────────────────────────────────────

describe("getCategoryLabel", () => {
  it("returns human label for known categories", () => {
    expect(getCategoryLabel("animals")).toBe("Animals");
    expect(getCategoryLabel("body-parts")).toBe("Body Parts");
    expect(getCategoryLabel("food-and-drink")).toBe("Food & Drink");
  });

  it("returns the slug as fallback for unknown categories", () => {
    expect(getCategoryLabel("unknown")).toBe("unknown");
  });
});

// ─── getCategoryOrder ───────────────────────────────────────────────

describe("getCategoryOrder", () => {
  it("returns correct order for greetings (first)", () => {
    expect(getCategoryOrder("greetings")).toBe(0);
  });

  it("returns correct order for tools (last)", () => {
    expect(getCategoryOrder("tools")).toBe(CATEGORY_ORDER.length - 1);
  });

  it("returns length for unknown category (sort to end)", () => {
    expect(getCategoryOrder("unknown")).toBe(CATEGORY_ORDER.length);
  });
});

// ─── CATEGORY coverage ─────────────────────────────────────────────

describe("category maps consistency", () => {
  it("every FOLDER_TO_CATEGORY value has a label", () => {
    for (const cat of Object.values(FOLDER_TO_CATEGORY)) {
      expect(getCategoryLabel(cat)).not.toBe(cat);
    }
  });

  it("every FOLDER_TO_CATEGORY value has an order entry", () => {
    for (const cat of Object.values(FOLDER_TO_CATEGORY)) {
      expect(getCategoryOrder(cat)).toBeLessThan(CATEGORY_ORDER.length);
    }
  });

  it("CATEGORY_ORDER has no duplicates", () => {
    const set = new Set(CATEGORY_ORDER);
    expect(set.size).toBe(CATEGORY_ORDER.length);
  });

  it("has 20 categories", () => {
    expect(Object.keys(FOLDER_TO_CATEGORY).length).toBe(20);
    expect(CATEGORY_ORDER.length).toBe(20);
  });
});

// ─── scanWordAudio ──────────────────────────────────────────────────

describe("scanWordAudio", () => {
  it("builds a manifest from a mock filesystem", async () => {
    const mockFs: Record<string, Array<{ name: string; size: number }>> = {
      "/root/amharic_animals_audio": [
        { name: "selam.mp3", size: 1024 },
        { name: "anbesa.mp3", size: 2048 },
      ],
      "/root/colors_audio": [
        { name: "qey.mp3", size: 512 },
      ],
    };

    const manifest = await scanWordAudio(
      "/root",
      async () => ["amharic_animals_audio", "colors_audio", "amharic_audio"],
      async (dir: string) => mockFs[dir] ?? [],
    );

    expect(manifest.totalFiles).toBe(3);
    expect(manifest.validFiles).toBe(3);
    expect(manifest.skipped).toHaveLength(0);
    expect(Object.keys(manifest.categories)).toHaveLength(2);
    expect(manifest.categories["animals"]).toHaveLength(2);
    expect(manifest.categories["colors"]).toHaveLength(1);
  });

  it("skips non-MP3 files", async () => {
    const manifest = await scanWordAudio(
      "/root",
      async () => ["colors_audio"],
      async () => [{ name: "readme.txt", size: 100 }],
    );

    expect(manifest.validFiles).toBe(0);
    expect(manifest.skipped).toHaveLength(1);
    expect(manifest.skipped[0].reason).toContain("Not an MP3");
  });

  it("skips empty files", async () => {
    const manifest = await scanWordAudio(
      "/root",
      async () => ["colors_audio"],
      async () => [{ name: "empty.mp3", size: 0 }],
    );

    expect(manifest.validFiles).toBe(0);
    expect(manifest.skipped).toHaveLength(1);
    expect(manifest.skipped[0].reason).toContain("Empty file");
  });

  it("skips unknown folders", async () => {
    const manifest = await scanWordAudio(
      "/root",
      async () => ["amharic_audio", "random_folder"],
      async () => [{ name: "test.mp3", size: 100 }],
    );

    expect(manifest.totalFiles).toBe(0);
    expect(manifest.validFiles).toBe(0);
  });

  it("sorts entries by category order then alphabetically", async () => {
    const mockFs: Record<string, Array<{ name: string; size: number }>> = {
      "/root/colors_audio": [
        { name: "tikur.mp3", size: 100 },
        { name: "qey.mp3", size: 100 },
      ],
      "/root/greeting_audio_files": [
        { name: "selam.mp3", size: 100 },
      ],
    };

    const manifest = await scanWordAudio(
      "/root",
      async () => ["colors_audio", "greeting_audio_files"],
      async (dir: string) => mockFs[dir] ?? [],
    );

    // Greetings (order 0) before colors (order 3)
    expect(manifest.entries[0].category).toBe("greetings");
    // Within colors: qey before tikur
    expect(manifest.entries[1].transliteration).toBe("qey");
    expect(manifest.entries[2].transliteration).toBe("tikur");
  });

  it("correctly parses number files", async () => {
    const manifest = await scanWordAudio(
      "/root",
      async () => ["amharic_numbers_audio"],
      async () => [{ name: "፩_1.mp3", size: 100 }],
    );

    expect(manifest.entries[0].glyph).toBe("፩");
    expect(manifest.entries[0].transliteration).toBe("1");
    // Storage path uses just the number (ASCII-safe)
    expect(manifest.entries[0].storagePath).toBe("words/numbers/1.mp3");
  });

  it("correctly decodes URL-encoded filenames", async () => {
    const manifest = await scanWordAudio(
      "/root",
      async () => ["pronoun_audio_files"],
      async () => [{ name: "e%C3%B1a.mp3", size: 100 }],
    );

    expect(manifest.entries[0].transliteration).toBe("eña");
    expect(manifest.entries[0].filename).toBe("e%C3%B1a.mp3");
    // storagePath is sanitized to ASCII
    expect(manifest.entries[0].storagePath).toBe("words/pronouns/ena.mp3");
  });
});

// ─── sanitizeForStorage ─────────────────────────────────────────────

describe("sanitizeForStorage", () => {
  it("replaces ñ → n and ə → e", () => {
    expect(sanitizeForStorage("eña")).toBe("ena");
    expect(sanitizeForStorage("dehna-huñə")).toBe("dehna-hune");
  });

  it("strips remaining non-ASCII", () => {
    expect(sanitizeForStorage("hello፩world")).toBe("helloworld");
  });

  it("normalizes spaces to hyphens", () => {
    expect(sanitizeForStorage("brdi lbs")).toBe("brdi-lbs");
  });

  it("lowercases", () => {
    expect(sanitizeForStorage("Talyan")).toBe("talyan");
  });
});

describe("buildStoragePath", () => {
  it("uses numeric transliteration for numbers", () => {
    expect(buildStoragePath("numbers", "1", "፩")).toBe("words/numbers/1.mp3");
  });

  it("sanitizes non-number entries", () => {
    expect(buildStoragePath("greetings", "dehna-huñə", null)).toBe("words/greetings/dehna-hune.mp3");
  });
});
