/**
 * Ingest word audio files into Supabase Storage and seed the Amharic Words course.
 *
 * Pipeline:
 *   1. Scan local audio directory → build manifest
 *   2. Create Supabase Storage bucket (if needed)
 *   3. Upload MP3 files to Supabase Storage
 *   4. Seed DB: course → units (1 per category) → lessons → challenges + options
 *
 * Usage:
 *   npx tsx scripts/ingest-words.ts [--dry-run] [--skip-upload] [--skip-seed]
 *
 * Required env vars:
 *   DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { createClient } from "@supabase/supabase-js";

import * as schema from "../db/schema";
import {
  scanWordAudio,
  getCategoryOrder,
  getCategoryLabel,
  CATEGORY_ORDER,
  type WordEntry,
  type WordManifest,
} from "../lib/word-ingestion";

// ─── Config ─────────────────────────────────────────────────────────

const AUDIO_ROOT = "C:\\Users\\eldad\\OneDrive\\Desktop\\Lisan Audio File";
const BUCKET_NAME = "lisan-audio";
const COURSE_TITLE = "Amharic Words";
const COURSE_IMAGE = "/amharic-words.svg"; // placeholder
const WORDS_PER_LESSON = 7;
const OPTIONS_PER_CHALLENGE = 4;
const DEV_USER_ID = "dev_user_lisan";

const DRY_RUN = process.argv.includes("--dry-run");
const SKIP_UPLOAD = process.argv.includes("--skip-upload");
const SKIP_SEED = process.argv.includes("--skip-seed");

// ─── Validate env ───────────────────────────────────────────────────

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error(`Missing env var: ${name}`);
  return val;
}

const DATABASE_URL = requireEnv("DATABASE_URL");
const SUPABASE_URL = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_KEY = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

// ─── Clients ────────────────────────────────────────────────────────

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const db = drizzle(pool, { schema });
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ─── Step 1: Scan ───────────────────────────────────────────────────

async function scan(): Promise<WordManifest> {
  console.log(`\n📂 Scanning ${AUDIO_ROOT}...\n`);

  const manifest = await scanWordAudio(
    AUDIO_ROOT,
    async (dir) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    },
    async (dir) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries
        .filter((e) => e.isFile())
        .map((e) => ({
          name: e.name,
          size: fs.statSync(path.join(dir, e.name)).size,
        }));
    },
  );

  console.log(`  Total files scanned: ${manifest.totalFiles}`);
  console.log(`  Valid entries: ${manifest.validFiles}`);
  console.log(`  Skipped: ${manifest.skipped.length}`);

  if (manifest.skipped.length > 0) {
    console.log("\n  ⚠ Skipped files:");
    for (const s of manifest.skipped) {
      console.log(`    - ${s.path}: ${s.reason}`);
    }
  }

  console.log("\n  Categories:");
  const sortedCats = Object.keys(manifest.categories).sort(
    (a, b) => getCategoryOrder(a) - getCategoryOrder(b)
  );
  for (const cat of sortedCats) {
    console.log(`    ${getCategoryLabel(cat)}: ${manifest.categories[cat].length} words`);
  }

  return manifest;
}

// ─── Step 2: Upload to Supabase Storage ─────────────────────────────

async function uploadToStorage(manifest: WordManifest): Promise<Map<string, string>> {
  console.log(`\n☁️  Uploading ${manifest.validFiles} files to Supabase Storage (bucket: ${BUCKET_NAME})...\n`);

  // Create bucket if it doesn't exist
  const { data: buckets } = await supabase.storage.listBuckets();
  const bucketExists = buckets?.some((b) => b.name === BUCKET_NAME);

  if (!bucketExists) {
    const { error } = await supabase.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: 10 * 1024 * 1024, // 10MB
      allowedMimeTypes: ["audio/mpeg", "audio/mp3"],
    });
    if (error) throw new Error(`Failed to create bucket: ${error.message}`);
    console.log(`  ✅ Created bucket "${BUCKET_NAME}"`);
  } else {
    console.log(`  Bucket "${BUCKET_NAME}" already exists`);
  }

  // Upload files — track public URLs
  const urlMap = new Map<string, string>(); // storagePath → public URL
  let uploaded = 0;
  let skippedExisting = 0;
  let failed = 0;

  for (const entry of manifest.entries) {
    const fileBuf = fs.readFileSync(entry.localPath);

    const { error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(entry.storagePath, fileBuf, {
        contentType: "audio/mpeg",
        upsert: true, // overwrite if exists
      });

    if (error) {
      console.error(`  ❌ ${entry.storagePath}: ${error.message}`);
      failed++;
      continue;
    }

    const { data: urlData } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(entry.storagePath);

    urlMap.set(entry.storagePath, urlData.publicUrl);
    uploaded++;

    // Progress
    if (uploaded % 50 === 0) {
      console.log(`  ... ${uploaded}/${manifest.validFiles} uploaded`);
    }
  }

  console.log(`\n  ✅ Upload complete: ${uploaded} uploaded, ${skippedExisting} already existed, ${failed} failed`);
  return urlMap;
}

// ─── Step 3: Seed database ──────────────────────────────────────────

async function seedDatabase(manifest: WordManifest, urlMap: Map<string, string>) {
  console.log(`\n🌱 Seeding "${COURSE_TITLE}" course...\n`);

  // ── 1. Upsert course ──────────────────────────────────────────
  const existingCourses = await db.query.courses.findMany();
  const existingWords = existingCourses.find((c) => c.title === COURSE_TITLE);

  let courseId: number;
  if (existingWords) {
    courseId = existingWords.id;
    console.log(`  Course already exists (id=${courseId}), reusing.`);
  } else {
    const [course] = await db
      .insert(schema.courses)
      .values({ title: COURSE_TITLE, imageSrc: COURSE_IMAGE })
      .returning();
    courseId = course.id;
    console.log(`  Created course (id=${courseId})`);
  }

  // ── 2. Create units (one per category) ────────────────────────
  const sortedCategories = Object.keys(manifest.categories).sort(
    (a, b) => getCategoryOrder(a) - getCategoryOrder(b)
  );

  for (let unitIdx = 0; unitIdx < sortedCategories.length; unitIdx++) {
    const category = sortedCategories[unitIdx];
    const catEntries = manifest.categories[category];
    const label = getCategoryLabel(category);
    const unitOrder = unitIdx + 1;

    // Check existing
    const existingUnits = await db.query.units.findMany({
      where: eq(schema.units.courseId, courseId),
    });
    const existingUnit = existingUnits.find(
      (u) => u.order === unitOrder && u.courseId === courseId
    );

    let unitId: number;
    if (existingUnit) {
      unitId = existingUnit.id;
    } else {
      const [unit] = await db
        .insert(schema.units)
        .values({
          title: `Unit ${unitOrder}`,
          description: label,
          courseId,
          order: unitOrder,
        })
        .returning();
      unitId = unit.id;
    }

    // ── 3. Create lessons (group words into chunks of WORDS_PER_LESSON) ──
    const chunks = chunkArray(catEntries, WORDS_PER_LESSON);
    console.log(`  Unit ${unitOrder}: "${label}" (${catEntries.length} words → ${chunks.length} lessons)`);

    for (let lessonIdx = 0; lessonIdx < chunks.length; lessonIdx++) {
      const chunk = chunks[lessonIdx];
      const lessonOrder = lessonIdx + 1;
      const lessonTitle = chunk.length <= 3
        ? chunk.map((e) => e.transliteration).join(", ")
        : `${label} ${lessonOrder}`;

      // Check existing
      const existingLessons = await db.query.lessons.findMany({
        where: eq(schema.lessons.unitId, unitId),
      });
      const existingLesson = existingLessons.find(
        (l) => l.order === lessonOrder && l.unitId === unitId
      );

      let lessonId: number;
      if (existingLesson) {
        lessonId = existingLesson.id;
      } else {
        const [lesson] = await db
          .insert(schema.lessons)
          .values({
            title: lessonTitle,
            unitId,
            order: lessonOrder,
          })
          .returning();
        lessonId = lesson.id;
      }

      // ── 4. Create challenges + options ────────────────────────
      for (let chIdx = 0; chIdx < chunk.length; chIdx++) {
        const word = chunk[chIdx];
        const challengeOrder = chIdx + 1;

        // Check existing challenges
        const existingChallenges = await db.query.challenges.findMany({
          where: eq(schema.challenges.lessonId, lessonId),
        });
        const existingChallenge = existingChallenges.find(
          (c) => c.order === challengeOrder
        );

        let challengeId: number;
        if (existingChallenge) {
          challengeId = existingChallenge.id;
        } else {
          const displayText = word.glyph
            ? `What is "${word.glyph}"?`
            : `What does "${word.transliteration}" mean?`;

          const [challenge] = await db
            .insert(schema.challenges)
            .values({
              lessonId,
              type: "SELECT",
              question: displayText,
              order: challengeOrder,
            })
            .returning();
          challengeId = challenge.id;
        }

        // Check existing options
        const existingOptions = await db.query.challengeOptions.findMany({
          where: eq(schema.challengeOptions.challengeId, challengeId),
        });

        if (existingOptions.length > 0) continue; // already seeded

        // Pick distractors from same category
        const distractors = pickDistractors(
          catEntries,
          word,
          OPTIONS_PER_CHALLENGE - 1
        );

        // Build options: correct + distractors
        const audioUrl = urlMap.get(word.storagePath) ?? `/audio/${word.storagePath}`;

        const options = [
          {
            challengeId,
            text: word.transliteration,
            correct: true,
            audioSrc: audioUrl,
            imageSrc: null,
          },
          ...distractors.map((d) => ({
            challengeId,
            text: d.transliteration,
            correct: false,
            audioSrc: urlMap.get(d.storagePath) ?? `/audio/${d.storagePath}`,
            imageSrc: null,
          })),
        ];

        // Shuffle options
        shuffleArray(options);

        await db.insert(schema.challengeOptions).values(options);
      }
    }
  }

  // ── 5. Ensure dev user has progress for this course ──────────
  const existingProgress = await db.query.userProgress.findFirst({
    where: eq(schema.userProgress.userId, DEV_USER_ID),
  });

  if (!existingProgress) {
    await db.insert(schema.userProgress).values({
      userId: DEV_USER_ID,
      userName: "Lisan Dev",
      userImageSrc: "/mascot.svg",
      activeCourseId: courseId,
      hearts: 5,
      points: 0,
    });
    console.log(`\n  Created dev user progress`);
  }

  console.log(`\n✅ Seeding complete!`);
}

// ─── Helpers ────────────────────────────────────────────────────────

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function pickDistractors(
  pool: WordEntry[],
  correct: WordEntry,
  count: number
): WordEntry[] {
  const candidates = pool.filter(
    (e) => e.transliteration !== correct.transliteration
  );
  // Fisher-Yates partial shuffle
  const result: WordEntry[] = [];
  const used = new Set<number>();
  const n = Math.min(count, candidates.length);

  while (result.length < n) {
    const idx = Math.floor(Math.random() * candidates.length);
    if (!used.has(idx)) {
      used.add(idx);
      result.push(candidates[idx]);
    }
  }
  return result;
}

function shuffleArray<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

// ─── Main ───────────────────────────────────────────────────────────

async function main() {
  console.log("🚀 Lisan Word Audio Ingestion Pipeline\n");
  if (DRY_RUN) console.log("  ⚡ DRY RUN — no uploads or DB writes\n");

  // Step 1: Scan
  const manifest = await scan();

  if (manifest.validFiles === 0) {
    console.log("\n❌ No valid files found. Exiting.");
    return;
  }

  // Step 2: Upload
  let urlMap: Map<string, string>;
  if (SKIP_UPLOAD || DRY_RUN) {
    console.log("\n⏭  Skipping upload" + (DRY_RUN ? " (dry run)" : ""));
    // Build placeholder URLs
    urlMap = new Map(
      manifest.entries.map((e) => [
        e.storagePath,
        `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_NAME}/${e.storagePath}`,
      ])
    );
  } else {
    urlMap = await uploadToStorage(manifest);
  }

  // Step 3: Seed DB
  if (SKIP_SEED || DRY_RUN) {
    console.log("\n⏭  Skipping DB seed" + (DRY_RUN ? " (dry run)" : ""));
  } else {
    await seedDatabase(manifest, urlMap);
  }

  console.log("\n🎉 Done!");
}

main()
  .catch((err) => {
    console.error("\n❌ Pipeline failed:", err);
    process.exit(1);
  })
  .finally(() => pool.end());
