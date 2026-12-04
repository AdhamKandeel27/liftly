/**
 * Import exercise images from the open-source free-exercise-db project
 * (https://github.com/yuhonas/free-exercise-db), licensed under The Unlicense
 * (public domain dedication, see its LICENSE.md). Only that repository is
 * contacted: no other website is scraped.
 *
 * Usage:
 *   npm run import-images              # import, skipping images you uploaded yourself
 *   npm run import-images -- --dry-run # only print the match report
 *   npm run import-images -- --force   # also replace your own uploads
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { EXERCISES } from "../src/data/program";

const RAW = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main";
const BUCKET = "exercise-media";

/** Hand-picked matches (free-exercise-db ids), tried in order. */
const MAP: Record<string, string[]> = {
  "incline-machine-press": ["Leverage_Incline_Chest_Press", "Incline_Dumbbell_Press"],
  "flat-machine-press": ["Leverage_Chest_Press", "Machine_Bench_Press", "Leverage_Decline_Chest_Press"],
  "pec-deck": ["Butterfly"],
  "lateral-raise": ["Side_Lateral_Raise"],
  "triceps-pushdown": ["Triceps_Pushdown", "Triceps_Pushdown_-_Rope_Attachment"],
  "pushup-finisher": ["Pushups"],
  "lat-pulldown": ["Wide-Grip_Lat_Pulldown", "Full_Range-Of-Motion_Lat_Pulldown"],
  row: ["Seated_Cable_Rows", "Dumbbell_Incline_Row", "Leverage_Iso_Row"],
  "face-pull": ["Face_Pull"],
  "db-curl": ["Dumbbell_Bicep_Curl"],
  "dead-hang": [], // not in the dataset
  "cable-crunch": ["Cable_Crunch"],
  "hack-squat": ["Hack_Squat"],
  "db-rdl": ["Stiff-Legged_Dumbbell_Deadlift", "Romanian_Deadlift"],
  "leg-press": ["Leg_Press"],
  "leg-curl": ["Lying_Leg_Curls", "Seated_Leg_Curl"],
  "calf-raise": ["Standing_Calf_Raises", "Calf_Press_On_The_Leg_Press_Machine"],
  plank: ["Plank"],
  "pushup-feet-elevated": ["Push-Ups_With_Feet_Elevated", "Decline_Push-Up"],
  "inverted-row": ["Inverted_Row"],
  dips: ["Dips_-_Chest_Version"],
  "close-grip-pulldown": ["Close-Grip_Front_Lat_Pulldown", "V-Bar_Pulldown"],
  "shoulder-press": ["Leverage_Shoulder_Press", "Machine_Shoulder_Military_Press", "Dumbbell_Shoulder_Press"],
  "s4-db-curl": ["Dumbbell_Bicep_Curl"],
  "overhead-triceps": ["Cable_Rope_Overhead_Triceps_Extension"],
  "s4-lateral-raise": ["Side_Lateral_Raise"],
  "s4-dead-hang": [],
  "reverse-crunch": ["Reverse_Crunch", "Dead_Bug"],
};

interface DbExercise {
  id: string;
  name: string;
  images: string[];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["machine", "the", "and", "with", "or"].includes(w));

/** Fallback: best token overlap with the exercise name (requires a strong match). */
function fuzzy(name: string, all: DbExercise[]): DbExercise | undefined {
  const want = new Set(norm(name));
  let best: { ex: DbExercise; score: number } | undefined;
  for (const ex of all) {
    const words = norm(ex.name);
    if (!words.length || !ex.images.length) continue;
    const hit = words.filter((w) => want.has(w)).length;
    const score = hit / Math.max(want.size, words.length);
    if (hit >= 2 && score >= 0.6 && (!best || score > best.score)) best = { ex, score };
  }
  return best?.ex;
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const force = process.argv.includes("--force");
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dry && (!url || !key)) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
    process.exit(1);
  }

  console.log("Source: free-exercise-db (The Unlicense, public domain).");
  const res = await fetch(`${RAW}/dist/exercises.json`);
  if (!res.ok) throw new Error(`Could not download exercises.json (${res.status})`);
  const all = (await res.json()) as DbExercise[];
  const byId = new Map(all.map((e) => [e.id, e]));

  const supabase = dry ? null : createClient(url!, key!, { auth: { persistSession: false } });
  const existing = new Map<string, string>();
  if (supabase) {
    const { data, error } = await supabase.from("exercise_media").select("id, path, deleted");
    if (error) throw new Error(`Reading exercise_media failed: ${error.message}`);
    for (const r of data ?? []) if (!r.deleted) existing.set(r.id as string, r.path as string);
  }

  const matched: string[] = [];
  const unmatched: string[] = [];
  const skipped: string[] = [];

  for (const ex of Object.values(EXERCISES)) {
    const candidates = (MAP[ex.id] ?? []).map((id) => byId.get(id)).filter((e): e is DbExercise => !!e && e.images.length > 0);
    const source = candidates[0] ?? (MAP[ex.id] === undefined ? fuzzy(ex.name, all) : undefined);
    if (!source) {
      unmatched.push(`  ✗ ${ex.name} (${ex.id})`);
      continue;
    }
    const line = `  ✓ ${ex.name} (${ex.id})  ←  ${source.name}`;
    const current = existing.get(ex.id);
    if (current?.startsWith("custom/") && !force) {
      skipped.push(`  • ${ex.name}: kept your own image (use --force to replace)`);
      continue;
    }
    if (dry || !supabase) {
      matched.push(line);
      continue;
    }

    const img = await fetch(`${RAW}/exercises/${source.images[0]}`);
    if (!img.ok) {
      unmatched.push(`  ✗ ${ex.name} (${ex.id}): download failed (${img.status})`);
      continue;
    }
    const bytes = new Uint8Array(await img.arrayBuffer());
    // Versioned file name so phones never show a stale cached image.
    const path = `free-exercise-db/${ex.id}-${Date.now()}.jpg`;
    const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg", cacheControl: "31536000", upsert: true });
    if (up.error) {
      unmatched.push(`  ✗ ${ex.name} (${ex.id}): upload failed: ${up.error.message}`);
      continue;
    }
    if (current?.startsWith("free-exercise-db/")) await supabase.storage.from(BUCKET).remove([current]);
    const row = { id: ex.id, path, updated_at: new Date().toISOString(), deleted: false };
    const { error } = await supabase.from("exercise_media").upsert(row, { onConflict: "id" });
    if (error) {
      unmatched.push(`  ✗ ${ex.name} (${ex.id}): db write failed: ${error.message}`);
      continue;
    }
    matched.push(line);
  }

  console.log(`\nMatched${dry ? " (dry run, nothing uploaded)" : " and uploaded"}: ${matched.length}`);
  console.log(matched.join("\n"));
  if (skipped.length) console.log(`\nSkipped: ${skipped.length}\n${skipped.join("\n")}`);
  console.log(`\nNo match: ${unmatched.length}`);
  console.log(unmatched.join("\n") || "  (none)");
  if (unmatched.length) console.log("\nAdd your own photo for these from the exercise sheet (tap the exercise name → Change image).");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
