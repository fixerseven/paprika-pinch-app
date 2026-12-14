import { redirect } from "next/navigation";
import { devOpen, safeNext } from "@/lib/auth";
import Wordmark from "../ui/Wordmark";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  wrong: "That passcode isn't right.",
  locked: "Too many tries. Wait five minutes.",
  off: "Sign-in isn't set up on this server (PINCH_PASSCODE).",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next: rawNext, error } = await searchParams;
  const next = safeNext(rawNext, "/");
  if (devOpen()) redirect(next);
  return (
    <form className="login" method="post" action="/api/login">
      <h1>
        <Wordmark height={40} />
      </h1>
      <p className="sub">Enter your passcode.</p>
      <input type="hidden" name="next" value={next} />
      <input
        name="passcode"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        autoFocus
        required
        aria-label="Passcode"
      />
      {error && ERRORS[error] && <p className="err">{ERRORS[error]}</p>}
      <button type="submit" className="pri">
        Sign in
      </button>
    </form>
  );
}
