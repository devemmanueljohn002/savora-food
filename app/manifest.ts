import type { MetadataRoute } from "next";

/**
 * Web App Manifest for Savora Food.
 *
 * Served by Next.js at /manifest.webmanifest and linked automatically in the
 * document head. Icon set is generated from the official stacked logo
 * (public/savora-logo-stacked.png) into public/icons/ — see
 * `scripts/` history / the PWA icon notes in the repo README for regeneration.
 *
 * Keep "any" and "maskable" entries separate: Android only applies the
 * circular/rounded mask to icons explicitly marked maskable, and the manifest
 * spec treats each entry's purpose as a single token.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Savora Food",
    short_name: "Savora",
    description:
      "Order hot, freshly cooked meals, cakes, snacks and drinks from trusted local kitchens. Your Food. Your Choice. Delivered.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf8f4",
    theme_color: "#ff6500",
    lang: "en",
    categories: ["food", "shopping"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-1024.png",
        sizes: "1024x1024",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-1024.png",
        sizes: "1024x1024",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}