import { NextResponse, type NextRequest } from "next/server";
import { EXERCISES } from "@/data/program";
import { requireAccess } from "@/lib/server/guard";
import { db, MEDIA_BUCKET } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit

const TYPES: Record<string, { ext: string; magic: (b: Uint8Array) => boolean }> = {
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/gif": { ext: "gif", magic: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 },
  "image/webp": {
    ext: "webp",
    magic: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
};

async function previousPath(exerciseId: string): Promise<string | null> {
  const { data } = await db().from("exercise_media").select("path").eq("id", exerciseId).maybeSingle();
  return (data?.path as string | undefined) ?? null;
}

async function removeIfCustom(path: string | null) {
  // Only delete images uploaded from the app; imported ones may be reused.
  if (path && path.startsWith("custom/")) await db().storage.from(MEDIA_BUCKET).remove([path]);
}

export async function POST(req: NextRequest) {
  const denied = await requireAccess();
  if (denied) return denied;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "bad form" }, { status: 400 });
  }
  const exerciseId = String(form.get("exerciseId") ?? "");
  const file = form.get("file");
  if (!EXERCISES[exerciseId]) return NextResponse.json({ error: "unknown exercise" }, { status: 400 });
  if (!(file instanceof Blob)) return NextResponse.json({ error: "no file" }, { status: 400 });
  if (file.size === 0 || file.size > MAX_BYTES) return NextResponse.json({ error: "file too large (max 4 MB)" }, { status: 413 });

  const kind = TYPES[file.type];
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!kind || !kind.magic(bytes)) return NextResponse.json({ error: "only jpg, png, webp or gif" }, { status: 415 });

  try {
    const old = await previousPath(exerciseId);
    const path = `custom/${exerciseId}-${Date.now()}.${kind.ext}`;
    const { error: upErr } = await db()
      .storage.from(MEDIA_BUCKET)
      .upload(path, bytes, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (upErr) throw new Error(upErr.message);

    const row = { id: exerciseId, path, updated_at: new Date().toISOString(), deleted: false };
    const { error } = await db().from("exercise_media").upsert(row, { onConflict: "id" });
    if (error) throw new Error(error.message);
    if (old !== path) await removeIfCustom(old);
    return NextResponse.json(row);
  } catch (e) {
    console.error("media upload failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "upload failed" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAccess();
  if (denied) return denied;
  const exerciseId = req.nextUrl.searchParams.get("exerciseId") ?? "";
  if (!EXERCISES[exerciseId]) return NextResponse.json({ error: "unknown exercise" }, { status: 400 });
  try {
    const old = await previousPath(exerciseId);
    if (!old) return NextResponse.json({ ok: true });
    await removeIfCustom(old);
    const row = { id: exerciseId, path: old, updated_at: new Date().toISOString(), deleted: true };
    const { error } = await db().from("exercise_media").upsert(row, { onConflict: "id" });
    if (error) throw new Error(error.message);
    return NextResponse.json(row);
  } catch (e) {
    console.error("media delete failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "delete failed" }, { status: 500 });
  }
}
