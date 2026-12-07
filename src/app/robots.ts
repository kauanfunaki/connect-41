import type { MetadataRoute } from "next";
import { robotsDoConnect } from "@/lib/site/robots";

// O `/robots.txt` do Connect: barra as telas internas e libera só as públicas
// (07/12/2026, BUG-1168). As regras e o porquê estão em src/lib/site/robots.ts.
export default function robots(): MetadataRoute.Robots {
  return robotsDoConnect();
}
