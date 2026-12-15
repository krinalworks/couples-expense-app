import type { MetadataRoute } from "next";
import tokens from "@/replica/design/tokens.json";

// The name is a placeholder until /replica-brand picks the real one.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Couples expenses",
    short_name: "Couples",
    description: "Log shared expenses in seconds and see your money together.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: tokens.color.bg,
    theme_color: tokens.color.bg,
    categories: ["finance", "lifestyle"],
    lang: "en-IN",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Add expense", short_name: "Add", url: "/add", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Balance", url: "/balance" },
    ],
  };
}
