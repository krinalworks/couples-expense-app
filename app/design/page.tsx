import type { Metadata } from "next";
import { Showcase } from "@/components/design/showcase";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

export default function DesignPage() {
  return <Showcase />;
}
