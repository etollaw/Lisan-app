/**
 * Delete the "Amharic Words" course and all associated data.
 * Used to re-seed after fixing storage paths.
 */
import "dotenv/config";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, inArray } from "drizzle-orm";
import * as schema from "../db/schema";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
const db = drizzle(pool, { schema });

async function cleanup() {
  const course = await db.query.courses.findFirst({
    where: eq(schema.courses.title, "Amharic Words"),
  });
  if (!course) {
    console.log("No word course found");
    process.exit(0);
  }
  console.log("Found course:", course.id, course.title);

  const units = await db
    .select()
    .from(schema.units)
    .where(eq(schema.units.courseId, course.id));
  console.log("Units:", units.length);
  const unitIds = units.map((u) => u.id);

  if (unitIds.length === 0) {
    await db.delete(schema.courses).where(eq(schema.courses.id, course.id));
    console.log("Deleted empty course");
    process.exit(0);
  }

  const lessons = await db
    .select()
    .from(schema.lessons)
    .where(inArray(schema.lessons.unitId, unitIds));
  console.log("Lessons:", lessons.length);
  const lessonIds = lessons.map((l) => l.id);

  if (lessonIds.length > 0) {
    const challenges = await db
      .select()
      .from(schema.challenges)
      .where(inArray(schema.challenges.lessonId, lessonIds));
    console.log("Challenges:", challenges.length);
    const challengeIds = challenges.map((c) => c.id);

    if (challengeIds.length > 0) {
      await db
        .delete(schema.challengeOptions)
        .where(inArray(schema.challengeOptions.challengeId, challengeIds));
      console.log("Deleted challenge options");

      await db
        .delete(schema.challengeProgress)
        .where(inArray(schema.challengeProgress.challengeId, challengeIds));
      console.log("Deleted challenge progress");

      await db
        .delete(schema.challenges)
        .where(inArray(schema.challenges.lessonId, lessonIds));
      console.log("Deleted challenges");
    }

    await db
      .delete(schema.lessons)
      .where(inArray(schema.lessons.unitId, unitIds));
    console.log("Deleted lessons");
  }

  await db.delete(schema.units).where(eq(schema.units.courseId, course.id));
  console.log("Deleted units");

  await db.delete(schema.courses).where(eq(schema.courses.id, course.id));
  console.log("Deleted course");

  console.log("Done!");
  process.exit(0);
}

cleanup().catch((err) => {
  console.error("Cleanup failed:", err);
  process.exit(1);
});
