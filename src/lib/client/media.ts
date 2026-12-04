"use client";
import { EXERCISES } from "@/data/program";
import type { ExerciseMedia } from "@/lib/types";
import { putLocalOnly } from "./store";

const BASE = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ?? "";
const MAX_SIDE = 1000;
const GIF_KEEP_LIMIT = 3.5 * 1024 * 1024;

export function publicUrl(path: string): string | null {
  if (!BASE || !path) return null;
  return `${BASE}/storage/v1/object/public/exercise-media/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Uploaded/imported image (exercise_media) wins over the program's mediaPath. */
export function mediaUrl(exerciseId: string, media: Record<string, string> | undefined): string | null {
  const path = media?.[exerciseId] ?? EXERCISES[exerciseId]?.mediaPath;
  return path ? publicUrl(path) : null;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Resize to at most 1000 px on the long side and re-encode. Animated GIFs are kept when small. */
export async function compressImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error("Use a jpg, png, webp or gif image.");
  if (file.type === "image/gif" && file.size <= GIF_KEEP_LIMIT) return file; // keep animation

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  // Prefer webp; Safari versions without webp encoding fall back to jpeg.
  const webp = await canvasToBlob(canvas, "image/webp", 0.82);
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await canvasToBlob(canvas, "image/jpeg", 0.85);
  if (!jpeg) throw new Error("Could not encode image.");
  return jpeg;
}

export async function uploadMedia(exerciseId: string, file: File): Promise<void> {
  if (!navigator.onLine) throw new Error("You're offline. Try again with signal.");
  const blob = await compressImage(file);
  const form = new FormData();
  form.set("exerciseId", exerciseId);
  form.set("file", blob, "image");
  const res = await fetch("/api/media", { method: "POST", body: form, credentials: "same-origin" });
  if (res.status === 401) throw new Error("Locked. Re-enter your access key.");
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Upload failed.");
  await putLocalOnly("exercise_media", (await res.json()) as ExerciseMedia);
}

export async function removeMedia(exerciseId: string): Promise<void> {
  const res = await fetch(`/api/media?exerciseId=${encodeURIComponent(exerciseId)}`, { method: "DELETE", credentials: "same-origin" });
  if (!res.ok) throw new Error("Could not remove image.");
  const row = (await res.json()) as ExerciseMedia | { ok: true };
  if ("id" in row) await putLocalOnly("exercise_media", row);
}
