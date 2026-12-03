import type { Metadata } from "next";
import { TruthOrDare } from "./TruthOrDare";

export const metadata: Metadata = { title: "Truth or Dare · Games Night" };

export default function Page() {
  return <TruthOrDare />;
}
