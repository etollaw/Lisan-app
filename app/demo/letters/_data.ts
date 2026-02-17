/**
 * Single source of truth for Lisan demo letters.
 * audioSrc values are explicit and verified against actual files in public/audio/letters/.
 */

export type Letter = {
  id: string;
  glyph: string;
  roman: string;
  audioSrc: string;
};

export const LETTERS: Letter[] = [
  { id: "ha",  glyph: "ሀ", roman: "ha",  audioSrc: "/audio/letters/ሀ_ha.mp3" },
  { id: "le",  glyph: "ለ", roman: "le",  audioSrc: "/audio/letters/ለ_le.mp3" },
  { id: "hha", glyph: "ሐ", roman: "hha", audioSrc: "/audio/letters/ሐ_ha.mp3" },
  { id: "me",  glyph: "መ", roman: "me",  audioSrc: "/audio/letters/መ_muh.mp3" },
  { id: "re",  glyph: "ረ", roman: "re",  audioSrc: "/audio/letters/ረ_reh.mp3" },
  { id: "se",  glyph: "ሰ", roman: "se",  audioSrc: "/audio/letters/ሰ_seh.mp3" },
  { id: "qe",  glyph: "ቀ", roman: "qe",  audioSrc: "/audio/letters/ቀ_qeh.mp3" },
  { id: "be",  glyph: "በ", roman: "be",  audioSrc: "/audio/letters/በ_beh.mp3" },
  { id: "ne",  glyph: "ነ", roman: "ne",  audioSrc: "/audio/letters/ነ_neh.mp3" },
  { id: "a",   glyph: "አ", roman: "a",   audioSrc: "/audio/letters/አ_aa.mp3" },
];
