import { formatNumber, formatSigned } from "@/lib/saresp/analysis";
import { benchmarkLabels, DERIVED_NOTE_ID } from "@/lib/saresp/labels";
import type { SchoolStateRow } from "@/lib/saresp/types";
import BaseDaMedia from "./BaseDaMedia";

// Diferença aritmética, sem cor: o sinal já indica o sentido, e a página não julga o valor.
function SignedCell({ value }: { value: number | null }) {
  return <span>{Number.isFinite(value as number) ? formatSigned(value) : "—"}</span>;
}

export default function SchoolVsState({ schoolLabel, rows, period }: { schoolLabel: string; rows: SchoolStateRow[]; period: string }) {
  const { short, long } = benchmarkLabels(period);
  const reference = short.toLowerCase();

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Comparação</p>
          <h2>Escola × {reference}</h2>
        </div>
      </div>

      {rows.length ? (
        <div className="table-wrap">
          <table aria-describedby={DERIVED_NOTE_ID}>
            <thead>
              <tr>
                <th>Componente</th>
                <th>Série</th>
                <th>Escola 2024</th>
                <th>Escola 2025</th>
                <th>Diferença da escola entre edições (pontos)</th>
                <th>{short} 2024</th>
                <th>{short} 2025</th>
                <th>Diferença da {reference} entre edições (pontos)</th>
                <th>Escola − {reference} 2024</th>
                <th>Escola − {reference} 2025</th>
                <th>Mudança nessa diferença (pontos)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.codesc}-${row.serieAno}-${row.componente}`}>
                  <td>{row.componente}</td>
                  <td>{row.serieAno}</td>
                  <td className="numeric">{formatNumber(row.prof2024)}</td>
                  <td className="numeric">{formatNumber(row.prof2025)}</td>
                  <td className="numeric">
                    <SignedCell value={row.diff} />
                  </td>
                  {([2024, 2025] as const).map((year) => (
                    <td key={year} className="numeric">
                      {row.hasStateReference && row[`stateCount${year}`] ? formatNumber(row[`state${year}`]) : "—"}
                      <BaseDaMedia count={row[`stateCount${year}`]} period={period} serieAno={row.serieAno} year={year} />
                    </td>
                  ))}
                  <td className="numeric">{row.hasStateReference ? <SignedCell value={row.stateDiff} /> : "—"}</td>
                  <td className="numeric">{row.hasStateReference ? <SignedCell value={row.gap2024} /> : "—"}</td>
                  <td className="numeric">{row.hasStateReference ? <SignedCell value={row.gap2025} /> : "—"}</td>
                  <td className="numeric">{row.hasStateReference ? <SignedCell value={row.gapChange} /> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="table-note">
          Sem dados suficientes para comparar {schoolLabel || "esta seleção"} com a {long}.
        </p>
      )}
    </section>
  );
}
