/**
 * Amharic Fidel letter data for Lisan.
 *
 * Re-exports the auto-generated dataset from ingestion plus utility functions.
 * Run `npx tsx scripts/ingest-audio.ts` to regenerate amharic-letters.gen.ts.
 */

// Re-export everything from the generated file
export { ALL_LETTERS, FAMILY_IDS } from "./amharic-letters.gen";
export type { FidelLetter } from "./amharic-letters.gen";

// Also re-export individual families for backward compat
export {
  HA_FAMILY,
  LE_FAMILY,
  ME_FAMILY,
} from "./amharic-letters.gen";

/**
 * Generate distractor indices for a quiz challenge.
 * Given a pool of letters and the correct index, returns `count` random
 * distractor indices (not including correctIdx).
 */
export function pickDistractors(
  poolSize: number,
  correctIdx: number,
  count: number = 3
): number[] {
  if (poolSize <= count) {
    // Not enough letters for unique distractors — return all others
    return Array.from({ length: poolSize }, (_, i) => i).filter(
      (i) => i !== correctIdx
    );
  }

  const distractors = new Set<number>();
  while (distractors.size < count) {
    const r = Math.floor(Math.random() * poolSize);
    if (r !== correctIdx) distractors.add(r);
  }
  return Array.from(distractors);
}
