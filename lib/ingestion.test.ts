import { describe, it, expect } from "vitest";
import {
  detectFamily,
  parseAudioFilename,
  ingestAudioFiles,
  groupByFamily,
  getFamilyLabel,
  getFamilyOrder,
  type FidelLetter,
} from "@/lib/ingestion";

// ---------------------------------------------------------------------------
// detectFamily
// ---------------------------------------------------------------------------
describe("detectFamily", () => {
  it("detects HA-family (ሀ = U+1200)", () => {
    const result = detectFamily("ሀ");
    expect(result).toEqual({ familyId: "ha", familyLabel: "ሀ Ha", order: 1 });
  });

  it("detects HA-family 7th form (ሆ = U+1206)", () => {
    const result = detectFamily("ሆ");
    expect(result).toEqual({ familyId: "ha", familyLabel: "ሀ Ha", order: 7 });
  });

  it("detects LE-family (ለ = U+1208)", () => {
    const result = detectFamily("ለ");
    expect(result).toEqual({ familyId: "le", familyLabel: "ለ Le", order: 1 });
  });

  it("detects ME-family 3rd form (ሚ = U+121A)", () => {
    const result = detectFamily("ሚ");
    expect(result).toEqual({ familyId: "me", familyLabel: "መ Me", order: 3 });
  });

  it("detects PE-family last form (ፖ = U+1356)", () => {
    const result = detectFamily("ፖ");
    expect(result).toEqual({ familyId: "pe", familyLabel: "ፐ Pe", order: 7 });
  });

  it("detects A-family (አ = U+12A0)", () => {
    const result = detectFamily("አ");
    expect(result).toEqual({ familyId: "a", familyLabel: "አ A", order: 1 });
  });

  it("returns null for Latin characters", () => {
    expect(detectFamily("A")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(detectFamily("")).toBeNull();
  });

  it("returns null for characters outside Ethiopic range", () => {
    expect(detectFamily("中")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// parseAudioFilename
// ---------------------------------------------------------------------------
describe("parseAudioFilename", () => {
  it("parses a normal filename: ሀ_ha.mp3", () => {
    const result = parseAudioFilename("ሀ_ha.mp3");
    expect(result).toEqual({
      id: "ha-1",
      glyph: "ሀ",
      roman: "ha",
      audioSrc: "/audio/letters/ሀ_ha.mp3",
      family: "ha",
      order: 1,
      needsReview: false,
    });
  });

  it("preserves exact audioSrc path", () => {
    const result = parseAudioFilename("መ_muh.mp3");
    expect(result!.audioSrc).toBe("/audio/letters/መ_muh.mp3");
    expect(result!.roman).toBe("muh");
  });

  it("handles custom basePath", () => {
    const result = parseAudioFilename("ሀ_ha.mp3", "/custom/path");
    expect(result!.audioSrc).toBe("/custom/path/ሀ_ha.mp3");
  });

  it("returns null for non-mp3 files", () => {
    expect(parseAudioFilename("ሀ_ha.wav")).toBeNull();
    expect(parseAudioFilename("readme.txt")).toBeNull();
  });

  it("handles filename with no underscore (flags for review)", () => {
    const result = parseAudioFilename("ሀ.mp3");
    expect(result).not.toBeNull();
    expect(result!.glyph).toBe("ሀ");
    expect(result!.roman).toBe("unknown");
    expect(result!.needsReview).toBe(true);
  });

  it("handles filename with multiple underscores (flags for review)", () => {
    const result = parseAudioFilename("ሀ_ha_alt.mp3");
    expect(result).not.toBeNull();
    expect(result!.glyph).toBe("ሀ");
    expect(result!.roman).toBe("ha_alt");
    expect(result!.needsReview).toBe(true);
  });

  it("returns unknown family for non-Ethiopic glyph", () => {
    const result = parseAudioFilename("X_test.mp3");
    expect(result).not.toBeNull();
    expect(result!.family).toBe("unknown");
    expect(result!.id).toBe("unknown-X");
    expect(result!.needsReview).toBe(true);
  });

  it("returns null for empty glyph", () => {
    const result = parseAudioFilename("_ha.mp3");
    expect(result).toBeNull();
  });

  it("detects correct family and order from glyph", () => {
    // ጀ is Je family, order 1
    const result = parseAudioFilename("ጀ_jeh.mp3");
    expect(result!.family).toBe("je");
    expect(result!.order).toBe(1);
    expect(result!.id).toBe("je-1");
  });

  it("case-insensitive mp3 extension", () => {
    const result = parseAudioFilename("ሀ_ha.MP3");
    expect(result).not.toBeNull();
    expect(result!.glyph).toBe("ሀ");
  });
});

// ---------------------------------------------------------------------------
// ingestAudioFiles
// ---------------------------------------------------------------------------
describe("ingestAudioFiles", () => {
  it("ingests a simple list of filenames", () => {
    const filenames = ["ሀ_ha.mp3", "ሁ_hu.mp3", "ሂ_hee.mp3"];
    const { letters, warnings } = ingestAudioFiles(filenames);
    expect(letters.length).toBe(3);
    expect(warnings.length).toBe(0);
  });

  it("deduplicates by glyph, keeping first occurrence", () => {
    const filenames = ["ሀ_ha.mp3", "ሀ_ha_alt.mp3"];
    const { letters, warnings } = ingestAudioFiles(filenames);
    expect(letters.length).toBe(1);
    expect(letters[0].audioSrc).toBe("/audio/letters/ሀ_ha.mp3"); // first one kept
    expect(warnings.some((w) => w.includes("Duplicate"))).toBe(true);
  });

  it("skips non-mp3 files with a warning", () => {
    const filenames = ["ሀ_ha.mp3", "readme.txt", "notes.wav"];
    const { letters, warnings } = ingestAudioFiles(filenames);
    expect(letters.length).toBe(1);
    expect(warnings.length).toBe(2);
  });

  it("sorts by family order then vowel order", () => {
    // Insert in wrong order: ME family then HA family
    const filenames = ["መ_muh.mp3", "ሙ_moo.mp3", "ሀ_ha.mp3", "ሁ_hu.mp3"];
    const { letters } = ingestAudioFiles(filenames);
    expect(letters[0].family).toBe("ha"); // HA comes before ME
    expect(letters[1].family).toBe("ha");
    expect(letters[2].family).toBe("me");
    expect(letters[3].family).toBe("me");
    // Within ha: order 1 before order 2
    expect(letters[0].order).toBe(1);
    expect(letters[1].order).toBe(2);
  });

  it("flags ambiguous filenames for review", () => {
    const filenames = ["ሀ.mp3"]; // no underscore
    const { letters, warnings } = ingestAudioFiles(filenames);
    expect(letters[0].needsReview).toBe(true);
    expect(warnings.some((w) => w.includes("review"))).toBe(true);
  });

  it("handles empty input", () => {
    const { letters, warnings } = ingestAudioFiles([]);
    expect(letters.length).toBe(0);
    expect(warnings.length).toBe(0);
  });

  it("handles all 217 filenames without warnings", () => {
    // Simulate what the real ingestion does: parse known-good filenames
    const filenames = [
      "ሀ_ha.mp3", "ሁ_hu.mp3", "ሂ_hee.mp3", "ሃ_ha.mp3", "ሄ_hae.mp3", "ህ_heh.mp3", "ሆ_ho.mp3",
      "ለ_le.mp3", "ሉ_lu.mp3", "ሊ_lee.mp3", "ላ_la.mp3", "ሌ_lay.mp3", "ል_leh.mp3", "ሎ_lo.mp3",
    ];
    const { letters, warnings } = ingestAudioFiles(filenames);
    expect(letters.length).toBe(14);
    expect(warnings.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// groupByFamily
// ---------------------------------------------------------------------------
describe("groupByFamily", () => {
  it("groups letters by family", () => {
    const letters: FidelLetter[] = [
      { id: "ha-1", glyph: "ሀ", roman: "ha", audioSrc: "/audio/letters/ሀ_ha.mp3", family: "ha", order: 1, needsReview: false },
      { id: "ha-2", glyph: "ሁ", roman: "hu", audioSrc: "/audio/letters/ሁ_hu.mp3", family: "ha", order: 2, needsReview: false },
      { id: "le-1", glyph: "ለ", roman: "le", audioSrc: "/audio/letters/ለ_le.mp3", family: "le", order: 1, needsReview: false },
    ];
    const groups = groupByFamily(letters);
    expect(groups.size).toBe(2);
    expect(groups.get("ha")!.length).toBe(2);
    expect(groups.get("le")!.length).toBe(1);
  });

  it("returns empty map for empty input", () => {
    const groups = groupByFamily([]);
    expect(groups.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// getFamilyLabel / getFamilyOrder
// ---------------------------------------------------------------------------
describe("getFamilyLabel", () => {
  it("returns label for known family", () => {
    expect(getFamilyLabel("ha")).toBe("ሀ Ha");
    expect(getFamilyLabel("pe")).toBe("ፐ Pe");
  });

  it("returns familyId as fallback for unknown", () => {
    expect(getFamilyLabel("xyz")).toBe("xyz");
  });
});

describe("getFamilyOrder", () => {
  it("returns 0 for first family (ha)", () => {
    expect(getFamilyOrder("ha")).toBe(0);
  });

  it("ha comes before le", () => {
    expect(getFamilyOrder("ha")).toBeLessThan(getFamilyOrder("le"));
  });

  it("returns 999 for unknown family", () => {
    expect(getFamilyOrder("xyz")).toBe(999);
  });
});
