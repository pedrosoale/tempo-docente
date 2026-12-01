import { formatNumber, formatSigned } from "@/lib/saresp/analysis";
import { DERIVED_NOTE_ID } from "@/lib/saresp/labels";
import type { ExecutiveRow } from "@/lib/saresp/types";
import NotaCalculos from "./NotaCalculos";

export default function ResultSummaryCards({ rows }: { rows: ExecutiveRow[] }) {
  return (
    <section className="summary-section">
      <p className="eyebrow">Resumo</p>
      <h2>Resumo dos resultados</h2>
      <NotaCalculos />

      {rows.length ? (
        <div className="summary-grid" role="group" aria-label="Resultados por componente e série" aria-describedby={DERIVED_NOTE_ID}>
          {rows.map((row) => (
            <article key={`${row.codesc}-${row.serieAno}-${row.componente}`} className="summary-card">
              <span className="summary-card-label">
                {row.componente} — {row.serieAno}
              </span>
              <div className="compare-values">
                <div>
                  <small>2024</small>
                  <strong>{formatNumber(row.prof2024)}</strong>
                </div>
                <div>
                  <small>2025</small>
                  <strong>{formatNumber(row.prof2025)}</strong>
                </div>
                <div>
                  <small>Diferença em pontos</small>
                  <strong>{formatSigned(row.diff)}</strong>
                </div>
              </div>
              {row.diff === null && <p className="summary-card-note">Sem os dois anos nesta seleção.</p>}
            </article>
          ))}
        </div>
      ) : (
        <p className="table-note">Sem dados suficientes para os filtros atuais.</p>
      )}
    </section>
  );
}
