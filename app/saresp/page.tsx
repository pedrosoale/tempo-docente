import type { Metadata } from "next";
import SarespReport from "./components/SarespReport";

const DESCRIPTION =
  "Consulte a proficiência do SARESP por escola em 2024 e 2025, com a média das escolas do recorte como referência e a fonte oficial indicada.";

export const metadata: Metadata = {
  title: "Relatório SARESP | Tempo Docente",
  description: DESCRIPTION,
  alternates: { canonical: "/saresp" },
  openGraph: {
    title: "Relatório SARESP | Tempo Docente",
    description: DESCRIPTION,
    url: "/saresp",
  },
};

export default function SarespPage() {
  return <SarespReport />;
}
