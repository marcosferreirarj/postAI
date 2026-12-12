import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "postAI",
    short_name: "postAI",
    description: "Seu Instagram no piloto automático, com você no controle.",
    start_url: "/",
    display: "standalone",
    background_color: "#0E1024",
    theme_color: "#2F6BFF",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
