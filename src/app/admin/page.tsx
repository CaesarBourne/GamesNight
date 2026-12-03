import type { Metadata } from "next";
import { AdminPanel } from "./AdminPanel";

// Not linked from anywhere — reach it directly at /admin. Keep it out of search results.
export const metadata: Metadata = {
  title: "Admin · Games Night",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AdminPanel />;
}
