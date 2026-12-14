import type { Metadata } from "next";
import { Suspense } from "react";
import { cleanCode } from "@/lib/room";
import { PickMatch } from "../../PickMatch";

export const metadata: Metadata = { title: "Guess My Pick match · Games Night" };

export default function Page({ params, searchParams }: PageProps<"/games/guess-my-pick/m/[code]">) {
  return (
    <Suspense fallback={<p className="m-auto animate-pulse p-10 text-center text-white/60">Joining match…</p>}>
      {Promise.all([params, searchParams]).then(([{ code }, query]) => {
        const c = cleanCode(code) ?? code.toUpperCase();
        return <PickMatch key={c} code={c} invite={query.invite === "1"} />;
      })}
    </Suspense>
  );
}
