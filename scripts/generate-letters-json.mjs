import fs from "fs/promises";
import path from "path";

const audioDir = path.join(process.cwd(), "public", "audio", "letters");
const outDir = path.join(process.cwd(), "data");
const outFile = path.join(outDir, "letters.json");

async function main() {
  try {
    const files = await fs.readdir(audioDir);
    const re = /^(.+?)_(.+?)\.mp3$/u;
    const entries = [];

    for (const f of files) {
      if (!f.toLowerCase().endsWith('.mp3')) continue;
      const m = f.match(re);
      if (!m) continue;
      const glyph = m[1];
      const roman = m[2];
      entries.push({ glyph, roman, audioSrc: `/audio/letters/${f}` });
    }

    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(outFile, JSON.stringify(entries, null, 2), "utf8");
    console.log(`Wrote ${entries.length} entries to ${outFile}`);
  } catch (err) {
    console.error("Error generating letters.json:", err.message || err);
    process.exit(1);
  }
}

main();
