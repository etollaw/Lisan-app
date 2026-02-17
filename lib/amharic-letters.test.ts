import { describe, it, expect } from "vitest";
import {
  ALL_LETTERS,
  HA_FAMILY,
  LE_FAMILY,
  ME_FAMILY,
  pickDistractors,
  FAMILY_IDS,
  type FidelLetter,
} from "@/lib/amharic-letters";

describe("Amharic letter data integrity", () => {
  it("ALL_LETTERS contains 217 letters", () => {
    expect(ALL_LETTERS.length).toBe(217);
  });

  it("FAMILY_IDS contains 31 families", () => {
    expect(FAMILY_IDS.length).toBe(31);
  });

  it("HA_FAMILY has 7 letters", () => {
    expect(HA_FAMILY.length).toBe(7);
  });

  it("LE_FAMILY has 7 letters", () => {
    expect(LE_FAMILY.length).toBe(7);
  });

  it("ME_FAMILY has 7 letters", () => {
    expect(ME_FAMILY.length).toBe(7);
  });

  it("every letter has all required fields", () => {
    for (const letter of ALL_LETTERS) {
      expect(letter.id).toBeTruthy();
      expect(letter.glyph).toBeTruthy();
      expect(letter.roman).toBeTruthy();
      expect(letter.audioSrc).toBeTruthy();
      expect(letter.family).toBeTruthy();
      expect(typeof letter.order).toBe("number");
      expect(typeof letter.needsReview).toBe("boolean");
    }
  });

  it("every audioSrc starts with /audio/letters/ and ends with .mp3", () => {
    for (const letter of ALL_LETTERS) {
      expect(letter.audioSrc).toMatch(/^\/audio\/letters\/.+\.mp3$/);
    }
  });

  it("all IDs are globally unique", () => {
    const ids = ALL_LETTERS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("all glyphs are globally unique", () => {
    const glyphs = ALL_LETTERS.map((l) => l.glyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });

  it("every family ID in FAMILY_IDS appears in at least one letter", () => {
    const letterFamilies = new Set(ALL_LETTERS.map((l) => l.family));
    for (const fid of FAMILY_IDS) {
      expect(letterFamilies.has(fid)).toBe(true);
    }
  });

  it("order values are between 1 and 7 for all letters", () => {
    for (const letter of ALL_LETTERS) {
      expect(letter.order).toBeGreaterThanOrEqual(1);
      expect(letter.order).toBeLessThanOrEqual(7);
    }
  });

  it("no letters are flagged needsReview (clean dataset)", () => {
    const flagged = ALL_LETTERS.filter((l) => l.needsReview);
    expect(flagged.length).toBe(0);
  });
});

describe("pickDistractors", () => {
  it("returns the requested number of distractors", () => {
    const result = pickDistractors(217, 0, 3);
    expect(result.length).toBe(3);
  });

  it("never includes the correct index", () => {
    for (let i = 0; i < 50; i++) {
      const correctIdx = Math.floor(Math.random() * 217);
      const result = pickDistractors(217, correctIdx, 3);
      expect(result).not.toContain(correctIdx);
    }
  });

  it("returns unique indices", () => {
    for (let i = 0; i < 50; i++) {
      const result = pickDistractors(217, 0, 3);
      expect(new Set(result).size).toBe(result.length);
    }
  });

  it("returns all available when pool is too small", () => {
    // Pool of 3 items, correct is index 1, need 3 distractors → only 2 available
    const result = pickDistractors(3, 1, 3);
    expect(result.length).toBe(2);
    expect(result).not.toContain(1);
    expect(result.sort()).toEqual([0, 2]);
  });

  it("all indices are within range [0, poolSize)", () => {
    for (let i = 0; i < 50; i++) {
      const poolSize = 217;
      const result = pickDistractors(poolSize, 5, 3);
      for (const idx of result) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(poolSize);
      }
    }
  });
});

describe("Challenge data format (simulated seed validation)", () => {
  it("can generate valid challenge options for each HA_FAMILY letter", () => {
    for (let i = 0; i < HA_FAMILY.length; i++) {
      const target = HA_FAMILY[i];
      const targetIdx = ALL_LETTERS.indexOf(target);
      const distractorIndices = pickDistractors(ALL_LETTERS.length, targetIdx, 3);
      const distractors = distractorIndices.map((idx) => ALL_LETTERS[idx]);

      const options = [
        { text: target.glyph, correct: true, audioSrc: target.audioSrc },
        ...distractors.map((d) => ({
          text: d.glyph,
          correct: false,
          audioSrc: d.audioSrc,
        })),
      ];

      // Exactly 4 options
      expect(options.length).toBe(4);

      // Exactly 1 correct
      const correctCount = options.filter((o) => o.correct).length;
      expect(correctCount).toBe(1);

      // All have audioSrc
      for (const opt of options) {
        expect(opt.audioSrc).toBeTruthy();
        expect(opt.text).toBeTruthy();
      }

      // No duplicate glyphs
      const texts = options.map((o) => o.text);
      expect(new Set(texts).size).toBe(4);
    }
  });
});
