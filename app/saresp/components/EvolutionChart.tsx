import { formatNumber, formatSigned } from "@/lib/saresp/analysis";
import { benchmarkLabels, reducedBaseNotice, schoolsWithData } from "@/lib/saresp/labels";
import type { SchoolStateRow } from "@/lib/saresp/types";

const WIDTH = 560;
const HEIGHT = 300;
const PAD_TOP = 40;
const PAD_BOTTOM = 36;
const LEFT_MARGIN = 150;
const RIGHT_MARGIN = 120;
const MIN_LABEL_GAP = 30;

// Uma só cor para a escola, qualquer que seja o sentido da diferença: o gráfico mostra valores, não
// aprova nem reprova.
const SCHOOL_COLOR = "var(--navy)";

// Nudges overlapping labels apart along the shared value axis, keeping relative order, so séries
// with close proficiency scores stay readable.
function spreadLabels(points: Array<{ key: string; y: number }>): Map<string, number> {
  const sorted = [...points].sort((a, b) => a.y - b.y);
  for (let i = 1; i < sorted.length; i++) {
    const minY = sorted[i - 1].y + MIN_LABEL_GAP;
    if (sorted[i].y < minY) sorted[i].y = minY;
  }
  return new Map(sorted.map((p) => [p.key, p.y]));
}

function ComponentSlope({ componente, rows, period, basesId }: { componente: string; rows: SchoolStateRow[]; period: string; basesId: string }) {
  const { short, long } = benchmarkLabels(period);
  const referenceTitle = `${long.charAt(0).toUpperCase()}${long.slice(1)}`;
  const hasAnyStateReference = rows.some((row) => row.hasStateReference);
  const values = rows
    .flatMap((row) => [row.prof2024, row.prof2025, row.state2024, row.state2025])
    .filter((value): value is number => Number.isFinite(value as number));

  if (!values.length) {
    return (
      <article className="panel chart-panel slope-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">2024 e 2025</p>
            <h2>{componente}</h2>
          </div>
        </div>
        <p className="table-note">Sem dados suficientes para montar o gráfico.</p>
      </article>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pad = Math.max(range * 0.18, 6);
  const domainMin = min - pad;
  const domainMax = max + pad;
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const xLeft = LEFT_MARGIN;
  const xRight = WIDTH - RIGHT_MARGIN;

  function yScale(value: number): number {
    return PAD_TOP + (1 - (value - domainMin) / (domainMax - domainMin)) * plotHeight;
  }

  const schoolLeft = spreadLabels(
    rows.filter((row) => Number.isFinite(row.prof2024)).map((row) => ({ key: row.serieAno, y: yScale(row.prof2024 as number) }))
  );
  const schoolRight = spreadLabels(
    rows.filter((row) => Number.isFinite(row.prof2025)).map((row) => ({ key: row.serieAno, y: yScale(row.prof2025 as number) }))
  );

  return (
    <article className="panel chart-panel slope-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">2024 e 2025</p>
          <h2>{componente}</h2>
        </div>
      </div>

      <div className="slope-wrap">
        <svg
          width={WIDTH}
          height={HEIGHT}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${componente}: resultados da escola e ${long} em 2024 e 2025`}
          aria-describedby={basesId}
        >
          <text x={xLeft} y={20} textAnchor="middle" className="slope-axis-title">
            2024
          </text>
          <text x={xRight} y={20} textAnchor="middle" className="slope-axis-title">
            2025
          </text>

          {rows.map((row) => {
            const y2024 = schoolLeft.get(row.serieAno);
            const y2025 = schoolRight.get(row.serieAno);
            const stateY2024 = row.hasStateReference && Number.isFinite(row.state2024) ? yScale(row.state2024 as number) : null;
            const stateY2025 = row.hasStateReference && Number.isFinite(row.state2025) ? yScale(row.state2025 as number) : null;

            return (
              <g key={row.serieAno}>
                {Number.isFinite(stateY2024 as number) && Number.isFinite(stateY2025 as number) && (
                  <line x1={xLeft} y1={stateY2024 as number} x2={xRight} y2={stateY2025 as number} stroke="var(--muted)" strokeWidth={2} strokeDasharray="5 4" />
                )}
                {Number.isFinite(y2024 as number) && Number.isFinite(y2025 as number) && (
                  <line x1={xLeft} y1={y2024 as number} x2={xRight} y2={y2025 as number} stroke={SCHOOL_COLOR} strokeWidth={2.5} />
                )}

                {Number.isFinite(y2024 as number) && (
                  <>
                    <circle cx={xLeft} cy={y2024} r={5} fill={SCHOOL_COLOR} stroke="#fff" strokeWidth={2} />
                    <text x={xLeft - 12} y={(y2024 as number) - 5} textAnchor="end" className="slope-label-name">
                      {row.serieAno}
                    </text>
                    <text x={xLeft - 12} y={(y2024 as number) + 11} textAnchor="end" className="slope-label-value">
                      {formatNumber(row.prof2024)} pts
                    </text>
                  </>
                )}

                {Number.isFinite(y2025 as number) && (
                  <>
                    <circle cx={xRight} cy={y2025} r={5} fill={SCHOOL_COLOR} stroke="#fff" strokeWidth={2} />
                    <text x={xRight + 12} y={(y2025 as number) - 5} textAnchor="start" className="slope-label-value">
                      {formatNumber(row.prof2025)} pts
                    </text>
                    {/* Sem os dois anos não há diferença: nada é escrito, em vez de um traço que pareceria sinal. */}
                    {Number.isFinite(row.diff as number) && (
                      <text x={xRight + 12} y={(y2025 as number) + 11} textAnchor="start" className="slope-label-diff">
                        {formatSigned(row.diff)} pts
                      </text>
                    )}
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Amostras em SVG, com o traço escrito por extenso: a leitura não depende de cor nem das cores de
          fundo, que a impressão costuma descartar. */}
      <ul className="chart-legend">
        <li>
          <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden="true">
            <line x1="1" y1="5" x2="33" y2="5" stroke={SCHOOL_COLOR} strokeWidth="2.5" />
            <circle cx="17" cy="5" r="4" fill={SCHOOL_COLOR} />
          </svg>
          Escola: linha contínua com pontos
        </li>
        <li>
          <svg width="34" height="10" viewBox="0 0 34 10" aria-hidden="true">
            <line x1="1" y1="5" x2="33" y2="5" stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 4" />
          </svg>
          {referenceTitle}: linha tracejada
        </li>
      </ul>
      {/* O número com sinal, ao lado do ponto de 2025, é cálculo do site (ver a nota no resumo). */}
      {rows.some((row) => Number.isFinite(row.diff as number)) && (
        <p className="slope-diff-note">Número com sinal, à direita: diferença da escola entre as duas edições, em pontos.</p>
      )}
      {/* Quantas escolas formam cada linha tracejada, por ano/série e por edição. */}
      <ul className="mean-bases" id={basesId}>
        {[...rows]
          .sort((a, b) => a.serieAno.localeCompare(b.serieAno, "pt-BR", { numeric: true }))
          .map((row) => {
            const notice = ([2024, 2025] as const).map((year) => reducedBaseNotice(period, row.serieAno, year, row[`stateCount${year}`])).find(Boolean);
            return (
              <li key={row.serieAno}>
                <strong>{row.serieAno}</strong> — {short}: 2024, {schoolsWithData(row.stateCount2024)}; 2025, {schoolsWithData(row.stateCount2025)}.
                {notice && <span className="mean-caution">{notice}</span>}
              </li>
            );
          })}
      </ul>
      {!hasAnyStateReference && <p className="table-note">{short} não disponível para esta seleção.</p>}
    </article>
  );
}

export default function EvolutionChart({ rows, period }: { rows: SchoolStateRow[]; period: string }) {
  const componentNames = [...new Set(rows.map((row) => row.componente).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  if (!componentNames.length) {
    return (
      <section className="component-grid">
        <article className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">2024 e 2025</p>
              <h2>Escola × {benchmarkLabels(period).short.toLowerCase()}</h2>
            </div>
          </div>
          <p className="table-note">Sem dados suficientes para montar o gráfico com os filtros atuais.</p>
        </article>
      </section>
    );
  }

  return (
    <section className="component-grid">
      {componentNames.map((componente, index) => (
        <ComponentSlope
          key={componente}
          basesId={`saresp-bases-${index}`}
          componente={componente}
          period={period}
          rows={rows.filter((row) => row.componente === componente)}
        />
      ))}
    </section>
  );
}
