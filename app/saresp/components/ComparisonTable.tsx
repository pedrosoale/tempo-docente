import { Download, Printer } from "lucide-react";
import { detailReference, DIFFERENCE_HEADER, formatNumber, formatSigned } from "@/lib/saresp/analysis";
import { benchmarkLabels, comparisonScopeNote, DERIVED_NOTE_ID } from "@/lib/saresp/labels";
import type { DetailedRow, StateBenchmark } from "@/lib/saresp/types";
import BaseDaMedia from "./BaseDaMedia";
import NotaCalculos from "./NotaCalculos";

export default function ComparisonTable({
  rows,
  stateBenchmark,
  period,
  showNote,
  onExport,
  onPrint,
}: {
  rows: DetailedRow[];
  stateBenchmark: StateBenchmark;
  // Valor do filtro Período ("" quando nenhum foi escolhido).
  period: string;
  // Verdadeiro quando esta tabela é a primeira da página a mostrar diferenças (busca com várias
  // escolas). Na consulta de uma escola, a nota já está no resumo, e aqui a tabela só aponta para ela.
  showNote: boolean;
  onExport: () => void;
  onPrint: () => void;
}) {
  const { short } = benchmarkLabels(period);

  return (
    <section className="panel table-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Tabela</p>
          <h2>Comparação detalhada</h2>
        </div>
        <div className="table-actions">
          <button className="icon-text-button" type="button" onClick={onExport}>
            <Download size={17} />
            Exportar CSV
          </button>
          <button className="icon-text-button" type="button" onClick={onPrint}>
            <Printer size={17} />
            Relatório
          </button>
        </div>
      </div>
      {showNote && <NotaCalculos />}
      <p className="table-note comparison-note">{comparisonScopeNote(period)}</p>
      <div className="table-wrap">
        <table aria-describedby={DERIVED_NOTE_ID}>
          <thead>
            <tr>
              <th>Escola</th>
              <th>Código</th>
              <th>Série</th>
              <th>Componente</th>
              <th>Período</th>
              <th>2024</th>
              <th>2025</th>
              <th>{DIFFERENCE_HEADER}</th>
              <th>{short} 2025</th>
              <th>Escola − {short.toLowerCase()} 2025</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((row) => {
              const { samePeriod, reference, gap, schoolCount } = detailReference(row, stateBenchmark, period);

              return (
                <tr key={`${row.codesc}-${row.serieAno}-${row.periodo}-${row.componente}`}>
                  <td>{row.nomesc}</td>
                  <td className="numeric">{row.codesc}</td>
                  <td>{row.serieAno}</td>
                  <td>{row.componente}</td>
                  <td>{row.periodo}</td>
                  <td className="numeric">{formatNumber(row.prof2024)}</td>
                  <td className="numeric">{formatNumber(row.prof2025)}</td>
                  <td className="numeric">{formatSigned(row.diff)}</td>
                  {samePeriod ? (
                    <>
                      <td className="numeric">
                        {reference !== null ? formatNumber(reference) : "—"}
                        <BaseDaMedia count={schoolCount} period={period} serieAno={row.serieAno} year={2025} />
                      </td>
                      <td className="numeric">{gap !== null ? formatSigned(gap) : "—"}</td>
                    </>
                  ) : (
                    <>
                      <td>Não comparado</td>
                      <td>Não comparado</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 300 && <p className="table-note">Mostrando as primeiras 300 linhas. Use os filtros ou exporte o CSV para ver o conjunto completo.</p>}
    </section>
  );
}
