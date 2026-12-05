import type { Metadata } from "next";
import { Suspense } from "react";
import { cleanCode } from "@/lib/room";
import { HiLoMatch } from "../../HiLoMatch";

export const metadata: Metadata = { title: "Higher or Lower match · Games Night" };

export default function Page({ params, searchParams }: PageProps<"/games/higher-or-lower/m/[code]">) {
  return (
    <Suspense fallback={<p className="m-auto animate-pulse p-10 text-center text-white/60">Joining match…</p>}>
      {Promise.all([params, searchParams]).then(([{ code }, query]) => {
        const c = cleanCode(code) ?? code.toUpperCase();
        return <HiLoMatch key={c} code={c} invite={query.invite === "1"} />;
      })}
    </Suspense>
  );
}
