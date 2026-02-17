/**
 * Seed script: Inserts a full Amharic Letters (Fidel) course into the DB.
 *
 * Curriculum structure (auto-generated from all 217 ingested letters):
 *   1 course → multiple units (groups of ~4-5 families) → lessons (1 per family) → 7 challenges each
 *   Each challenge: "Which letter is this?" (SELECT) with 4 options (1 correct glyph + 3 distractors).
 *
 * Usage:  npx tsx ./scripts/seed-amharic.ts
 * Requires DATABASE_URL in .env
 */

import "dotenv/config";
import { Pool } from "pg";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";

import * as schema from "../db/schema";
import { ALL_LETTERS, FAMILY_IDS, pickDistractors } from "../lib/amharic-letters";
import { groupByFamily, getFamilyLabel } from "../lib/ingestion";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not defined");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const db = drizzle(pool, { schema });

const DEV_USER_ID = "dev_user_lisan";

/** How many families per unit */
const FAMILIES_PER_UNIT = 5;

async function main() {
  console.log("🌱 Seeding full Amharic Fidel course (217 letters, 31 families)...\n");

  // ── 1. Upsert course ──────────────────────────────────────────────
  const existingCourses = await db.query.courses.findMany();
  const existingAmharic = existingCourses.find(
    (c) => c.title === "Amharic (Fidel)"
  );

  let courseId: number;

  if (existingAmharic) {
    courseId = existingAmharic.id;
    console.log(`  Course already exists (id=${courseId}), reusing.`);

    // Clean up old units (cascades to lessons → challenges → options)
    const oldUnits = await db.query.units.findMany({
      where: eq(schema.units.courseId, courseId),
    });
    for (const u of oldUnits) {
      await db.delete(schema.units).where(eq(schema.units.id, u.id));
    }
    console.log(`  Cleared ${oldUnits.length} old unit(s).\n`);
  } else {
    const [course] = await db
      .insert(schema.courses)
      .values({
        title: "Amharic (Fidel)",
        imageSrc: "/am.svg",
      })
      .returning();
    courseId = course.id;
    console.log(`  Created course (id=${courseId})\n`);
  }

  // ── 2. Group letters by family ────────────────────────────────────
  const familyMap = groupByFamily(ALL_LETTERS);

  // Split families into units of FAMILIES_PER_UNIT
  const unitBatches: string[][] = [];
  for (let i = 0; i < FAMILY_IDS.length; i += FAMILIES_PER_UNIT) {
    unitBatches.push(FAMILY_IDS.slice(i, i + FAMILIES_PER_UNIT));
  }

  let globalLessonOrder = 0;
  let totalChallenges = 0;

  // ── 3. Create units + lessons + challenges ────────────────────────
  for (let uIdx = 0; uIdx < unitBatches.length; uIdx++) {
    const batch = unitBatches[uIdx];
    const unitNumber = uIdx + 1;
    const firstFamily = getFamilyLabel(batch[0]);
    const lastFamily = getFamilyLabel(batch[batch.length - 1]);

    const [unit] = await db
      .insert(schema.units)
      .values({
        courseId,
        title: `Unit ${unitNumber}`,
        description: `${firstFamily} — ${lastFamily}`,
        order: unitNumber,
      })
      .returning();

    console.log(`  Unit ${unitNumber}: "${unit.description}" (id=${unit.id})`);

    // One lesson per family in this unit
    for (let lIdx = 0; lIdx < batch.length; lIdx++) {
      const familyId = batch[lIdx];
      const familyLetters = familyMap.get(familyId);
      if (!familyLetters || familyLetters.length === 0) continue;

      globalLessonOrder++;

      const glyphs = familyLetters.map((l) => l.glyph).join(" ");
      const [lesson] = await db
        .insert(schema.lessons)
        .values({
          unitId: unit.id,
          title: glyphs,
          order: lIdx + 1,
        })
        .returning();

      // One challenge per letter in this family
      for (let cIdx = 0; cIdx < familyLetters.length; cIdx++) {
        const target = familyLetters[cIdx];

        const [challenge] = await db
          .insert(schema.challenges)
          .values({
            lessonId: lesson.id,
            type: "SELECT",
            question: "Which letter is this?",
            order: cIdx + 1,
          })
          .returning();

        // Pick 3 distractors from ALL letters
        const targetGlobalIdx = ALL_LETTERS.findIndex(
          (l) => l.id === target.id
        );
        const distractorIndices = pickDistractors(
          ALL_LETTERS.length,
          targetGlobalIdx,
          3
        );
        const distractors = distractorIndices.map((idx) => ALL_LETTERS[idx]);

        // Build 4 options then deterministic shuffle
        const optionData = [
          { letter: target, correct: true },
          ...distractors.map((d) => ({ letter: d, correct: false })),
        ];

        for (let j = optionData.length - 1; j > 0; j--) {
          const k = (cIdx * 7 + j * 3) % (j + 1);
          const tmp = optionData[j];
          optionData[j] = optionData[k];
          optionData[k] = tmp;
        }

        await db.insert(schema.challengeOptions).values(
          optionData.map((opt) => ({
            challengeId: challenge.id,
            text: opt.letter.glyph,
            correct: opt.correct,
            imageSrc: null,
            audioSrc: opt.letter.audioSrc,
          }))
        );

        totalChallenges++;
      }

      console.log(
        `    Lesson: ${glyphs} → ${familyLetters.length} challenges`
      );
    }
  }

  // ── 4. Ensure dev user progress exists ────────────────────────────
  if (process.env.LISAN_DEV_MODE === "1") {
    const existingProgress = await db.query.userProgress.findFirst({
      where: eq(schema.userProgress.userId, DEV_USER_ID),
    });

    if (!existingProgress) {
      await db.insert(schema.userProgress).values({
        userId: DEV_USER_ID,
        activeCourseId: courseId,
        userName: "Lisan Dev",
        userImageSrc: "/mascot.svg",
        hearts: 5,
        points: 0,
      });
      console.log(`\n  Created dev user progress (userId=${DEV_USER_ID})`);
    } else {
      await db
        .update(schema.userProgress)
        .set({ activeCourseId: courseId })
        .where(eq(schema.userProgress.userId, DEV_USER_ID));
      console.log(`\n  Updated dev user to Amharic course`);
    }
  }

  console.log(`\n✅ Amharic seed complete!`);
  console.log(`   ${unitBatches.length} units, ${globalLessonOrder} lessons, ${totalChallenges} challenges`);
}

main()
  .then(() => pool.end())
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    pool.end().then(() => process.exit(1));
  });
