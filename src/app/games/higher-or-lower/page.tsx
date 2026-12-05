import type { Metadata } from "next";
import { HiLoHome } from "./HiLoHome";

export const metadata: Metadata = { title: "Higher or Lower · Games Night" };

export default function Page() {
  return <HiLoHome />;
}
