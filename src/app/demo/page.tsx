import type { Metadata } from "next";

import Configurator from "@/components/Configurator";

export const metadata: Metadata = {
  // el nombre del sitio lo agrega la plantilla de títulos (app/layout.tsx)
  title: "Armá tu placard",
  description: "Diseñá tu placard a medida en 3D y mirá el precio al instante.",
};

export default function DemoPage() {
  return <Configurator />;
}
