"use client";
import { useRef, useState } from "react";
import { EXERCISES, type Exercise } from "@/data/program";
import { useLive } from "@/lib/client/hooks";
import { mediaUrl, removeMedia, uploadMedia } from "@/lib/client/media";
import { q } from "@/lib/client/store";
import { IconDumbbell, IconImage, IconTrash } from "./icons";
import { Sheet } from "./shell";

export function useMedia() {
  return useLive(() => q.media());
}

/** Image with a clean placeholder: never a broken image icon. */
export function ExerciseImage({ url, alt, className, iconSize = 20 }: { url: string | null; alt: string; className: string; iconSize?: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!url || failed === url) {
    return (
      <span className={`flex items-center justify-center bg-surface-2 text-muted ${className}`} aria-hidden>
        <IconDumbbell size={iconSize} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(url)} className={`bg-surface-2 object-cover ${className}`} />
  );
}

export function ExerciseThumb({ exerciseId, media }: { exerciseId: string; media: Record<string, string> | undefined }) {
  const ex = EXERCISES[exerciseId];
  return <ExerciseImage url={mediaUrl(exerciseId, media)} alt={ex ? `${ex.name} thumbnail` : ""} className="h-12 w-12 shrink-0 rounded-xl" />;
}

/** Bottom sheet with the image/GIF, note, form cues, alternatives and image upload. */
export function ExerciseSheet({
  exercise,
  open,
  onClose,
  media,
  onSwap,
  currentVariant,
}: {
  exercise: Exercise | null;
  open: boolean;
  onClose: () => void;
  media: Record<string, string> | undefined;
  onSwap?: (variant: string | null) => void;
  currentVariant?: string | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!exercise) return null;
  const url = mediaUrl(exercise.id, media);
  const custom = !!media?.[exercise.id];

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      await uploadMedia(exercise.id, f);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const range =
    exercise.repMin === null ? "to 2 reps short of failure" : `${exercise.repMin}-${exercise.repMax}${exercise.timed ? " s" : " reps"}`;

  return (
    <Sheet open={open} onClose={onClose} title={exercise.name}>
      <ExerciseImage url={url} alt={exercise.name} className="aspect-[4/3] w-full rounded-2xl" iconSize={40} />
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={() => fileRef.current?.click()} disabled={busy}>
          <IconImage size={18} />
          {busy ? "Uploading…" : "Change image"}
        </button>
        {custom && (
          <button
            type="button"
            className="btn-ghost"
            aria-label="Remove image"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await removeMedia(exercise.id);
              } catch (e) {
                setErr(e instanceof Error ? e.message : "Failed.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <IconTrash size={18} />
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}

      <p className="num mt-5 text-sm text-muted">
        {exercise.sets} sets · {range} · rest {exercise.restSeconds} s
      </p>
      {exercise.note && <p className="mt-3 text-[15px] leading-relaxed">{exercise.note}</p>}
      {exercise.cues && exercise.cues.length > 0 && (
        <>
          <h3 className="label mt-5">Form cues</h3>
          <ul className="mt-2 space-y-1.5">
            {exercise.cues.map((c) => (
              <li key={c} className="flex gap-2 text-[15px]">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                {c}
              </li>
            ))}
          </ul>
        </>
      )}
      {exercise.harderVariation && (
        <p className="mt-4 text-sm text-muted">
          <span className="font-semibold text-text">Harder variation:</span> {exercise.harderVariation}
        </p>
      )}
      {exercise.alternatives.length > 0 && (
        <>
          <h3 className="label mt-5">Alternatives</h3>
          <ul className="mt-2 space-y-2">
            {onSwap && currentVariant && (
              <li>
                <button type="button" className="btn-ghost w-full justify-start" onClick={() => onSwap(null)}>
                  Back to {exercise.name}
                </button>
              </li>
            )}
            {exercise.alternatives.map((a) => (
              <li key={a}>
                {onSwap ? (
                  <button
                    type="button"
                    className={`btn-ghost w-full justify-start ${currentVariant === a ? "ring-2 ring-accent" : ""}`}
                    onClick={() => onSwap(a)}
                    aria-pressed={currentVariant === a}
                  >
                    {currentVariant === a ? "Using: " : "Swap to "}
                    {a}
                  </button>
                ) : (
                  <span className="block rounded-xl bg-surface-2 px-4 py-3 text-[15px]">{a}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
