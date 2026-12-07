import { Download, Printer } from "lucide-react";
import { detailReference, DIFFERENCE_HEADER, formatNumber, formatSigned } from "@/lib/saresp/analysis";
import { comparisonScopeNote, DERIVED_NOTE_ID, GAP_MESSAGES, periodMeanName, REFERENCE_MESSAGES, referenceColumnHeaders } from "@/lib/saresp/labels";
import type { DetailedRow, DetailReference, DetailReferences } from "@/lib/saresp/types";
import BaseDaMedia from "./BaseDaMedia";
import NotaCalculos from "./NotaCalculos";

function gapText({ status, gap }: DetailReference): string {
  if (status === "loading") return GAP_MESSAGES.loading;
  if (status !== "ok") return GAP_MESSAGES.noReference;
  return gap === null ? GAP_MESSAGES.noSchoolResult : formatSigned(gap);
}

export default function ComparisonTable({
  rows,
  references,
  period,
  year = "",
  showNote,
  onExport,
  onPrint,
}: {
  rows: DetailedRow[];
  // Média do próprio período de cada linha, e se já está disponível.
  references: DetailReferences;
  // Valor do filtro Período ("" quando nenhum foi escolhido).
  period: string;
  // Valor do filtro Ano.
  year?: string;
  // Verdadeiro quando esta tabela é a primeira da página a mostrar diferenças (busca com várias
  // escolas). Na consulta de uma escola, a nota já está no resumo, e aqui a tabela só aponta para ela.
  showNote: boolean;
  onExport: () => void;
  onPrint: () => void;
}) {
  const headers = referenceColumnHeaders(period);
  // Exportar ou imprimir antes de as referências chegarem produziria um relatório incompleto.
  const loading = references.status === "loading";

  return (
    <section className="panel table-panel" aria-busy={loading}>
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Tabela</p>
          <h2>Comparação detalhada</h2>
        </div>
        <div className="table-actions">
          <button className="icon-text-button" type="button" onClick={onExport} disabled={loading}>
            <Download size={17} />
            Exportar CSV
          </button>
          <button className="icon-text-button" type="button" onClick={onPrint} disabled={loading}>
            <Printer size={17} />
            Relatório
          </button>
        </div>
      </div>
      {showNote && <NotaCalculos />}
      <p className="table-note comparison-note">{comparisonScopeNote(period)}</p>
      <p className="table-note comparison-note" role="status">
        {loading ? "Carregando as referências por período…" : references.status === "error" ? `${REFERENCE_MESSAGES.error}. Recarregue a página para tentar de novo.` : ""}
      </p>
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
              <th>{headers.reference}</th>
              <th>{headers.gap}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 300).map((row) => {
              const compared = detailReference(row, references, year);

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
                  {compared.status === "ok" ? (
                    <td className="numeric">
                      {formatNumber(compared.reference)}
                      {!period && <small className="mean-base">{periodMeanName(row.periodo)}</small>}
                      <BaseDaMedia count={compared.schoolCount} period={row.periodo} serieAno={row.serieAno} year={2025} />
                    </td>
                  ) : (
                    <td className="reference-missing">{REFERENCE_MESSAGES[compared.status]}</td>
                  )}
                  <td className={compared.status === "ok" && compared.gap !== null ? "numeric" : "reference-missing"}>{gapText(compared)}</td>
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
