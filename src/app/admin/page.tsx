import type { Metadata } from "next";
import { AdminPanel } from "./AdminPanel";

export const metadata: Metadata = { title: "Admin · Games Night" };

export default function Page() {
  return <AdminPanel />;
}
