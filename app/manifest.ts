import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "vemail",
    short_name: "vemail",
    description:
      "Your inbox, on your own domain — self-hosted email via Resend.",
    start_url: "/inbox",
    display: "standalone",
    background_color: "#0E1620",
    theme_color: "#3E5F8B",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
