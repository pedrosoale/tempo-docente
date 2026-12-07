import { ALL_PERIODS, periodLabel } from "@/lib/saresp/labels";
import { consultedScope } from "@/lib/saresp/report";
import type { FilterState } from "@/lib/saresp/types";

// Só aparece no papel (ver o bloco @media print em saresp.css). Na impressão os filtros e a busca
// somem; sem este bloco, a folha não diria qual escola, período e recorte foram consultados.
export default function ContextoImpressao({ school, filters }: { school: string; filters: FilterState }) {
  const items: Array<[string, string]> = [
    ["Escola", school],
    ["Período", filters.period ? periodLabel(filters.period) : `Todos. ${ALL_PERIODS.summary} ${ALL_PERIODS.detail}`],
    ...consultedScope(filters),
  ];

  return (
    <section className="print-context" aria-labelledby="saresp-contexto-titulo">
      <h2 id="saresp-contexto-titulo">Recorte consultado</h2>
      <dl>
        {items.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
