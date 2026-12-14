import type { Metadata } from "next";
import { PickHome } from "./PickHome";

export const metadata: Metadata = { title: "Guess My Pick · Games Night" };

export default function Page() {
  return <PickHome />;
}
