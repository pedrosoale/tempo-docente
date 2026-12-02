import { Search } from "lucide-react";
import { benchmarkLabels } from "@/lib/saresp/labels";
import type { ExecutiveRow } from "@/lib/saresp/types";
import { ComponentBreakdownCharts } from "./Charts";

// `comparison` is expected to already be the executive (period-deduped) layer — see
// makeExecutiveComparison in lib/saresp/analysis.ts — so componente/série averages here aren't
// inflated by GERAL+TARDE double counting. This view names no school: only averages of the recorte.
export default function StateOverview({ comparison, period }: { comparison: ExecutiveRow[]; period: string }) {
  return (
    <>
      <p className="overview-hint">
        <Search size={17} />
        <span>
          Visão geral do recorte atual. Digite o nome de uma escola no filtro acima para consultar os resultados dela ao lado da{" "}
          {benchmarkLabels(period).long}.
        </span>
      </p>
      <ComponentBreakdownCharts comparison={comparison} period={period} />
    </>
  );
}
