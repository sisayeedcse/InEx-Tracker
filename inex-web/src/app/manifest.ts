import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "InEx Tracker — Personal Finance OS",
    short_name: "InEx",
    description:
      "Fast, secure personal finance workspace for multi-wallet balances, instant natural-language logging, transfers, and planned cost estimations.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
    orientation: "portrait-primary",
  };
}
