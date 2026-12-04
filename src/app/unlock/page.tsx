import type { Metadata } from "next";
import { safeNext } from "@/lib/access";

export const metadata: Metadata = { title: "Unlock · Liftly" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  "1": "That key didn't match.",
  rate: "Too many tries. Wait 15 minutes and try again.",
  config: "APP_ACCESS_KEY is not set on the server (min 16 characters).",
};

export default async function UnlockPage(props: PageProps<"/unlock">) {
  const sp = await props.searchParams;
  const e = typeof sp.e === "string" ? sp.e : undefined;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const error = e ? ERRORS[e] : undefined;

  return (
    <main className="min-h-dvh flex flex-col justify-center px-6 pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-10 flex items-center gap-3">
          <span aria-hidden className="inline-block h-9 w-9 rounded-full border-[5px] border-accent" />
          <span className="text-2xl font-semibold tracking-tight">Liftly</span>
        </div>
        {/* Plain HTML form: works without JS and inside the installed PWA. */}
        <form method="post" action="/api/unlock" className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <label htmlFor="key" className="block text-sm text-muted">
            Enter access key
          </label>
          <input
            id="key"
            name="key"
            type="password"
            autoComplete="current-password"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            required
            autoFocus
            className="field w-full text-base"
            aria-invalid={!!error}
            aria-describedby={error ? "key-error" : undefined}
          />
          {error && (
            <p id="key-error" role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary w-full">
            Unlock
          </button>
        </form>
      </div>
    </main>
  );
}
