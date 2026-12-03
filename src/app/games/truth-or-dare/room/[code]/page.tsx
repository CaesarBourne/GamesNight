import type { Metadata } from "next";
import { Suspense } from "react";
import { cleanCode } from "@/lib/room";
import { TruthOrDare } from "../../TruthOrDare";

export const metadata: Metadata = { title: "Truth or Dare room · Games Night" };

/** Online room: everyone who opens this link plays the same game. */
export default function Page({ params, searchParams }: PageProps<"/games/truth-or-dare/room/[code]">) {
  return (
    <Suspense fallback={<p className="m-auto animate-pulse p-10 text-center text-white/60">Joining the room…</p>}>
      {Promise.all([params, searchParams]).then(([{ code }, query]) => (
        <TruthOrDare
          key={code}
          room={cleanCode(code) ?? code.toUpperCase()}
          invite={query.invite === "1"}
        />
      ))}
    </Suspense>
  );
}
