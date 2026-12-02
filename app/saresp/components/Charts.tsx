"use client";

import { useSyncExternalStore } from "react";
import { Bar, BarChart,CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipValueType } from "recharts";
import { formatNumber, groupAverage } from "@/lib/saresp/analysis";
import { benchmarkLabels, reducedBaseNotice, schoolsWithData } from "@/lib/saresp/labels";
import type { ExecutiveRow, GroupAverageRow } from "@/lib/saresp/types";
import BaseDaMedia from "./BaseDaMedia";

// A dica de um ponto do gráfico traz a média e quantas escolas a formam.
function tooltipText(period: string, value: TooltipValueType | undefined, year: string, row: GroupAverageRow | undefined) {
  const text = formatNumber(typeof value === "number" ? value : undefined);
  const count = year === "2024" ? row?.schoolCount2024 : row?.schoolCount2025;
  if (!row || !count) return text;
  const notice = reducedBaseNotice(period, row.name, Number(year), count);
  return `${text} (${schoolsWithData(count)})${notice ? ` ${notice}` : ""}`;
}

// Os mesmos valores das barras, com a base de cada média, em texto: serve a quem não passa o ponteiro,
// usa leitor de tela ou imprime.
function MeanTable({ rows, period }: { rows: GroupAverageRow[]; period: string }) {
  return (
    <table className="mean-table">
      <caption>{benchmarkLabels(period).short} e escolas com dados</caption>
      <thead>
        <tr>
          <th scope="col">Ano/série</th>
          <th scope="col">2024</th>
          <th scope="col">2025</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            {([2024, 2025] as const).map((year) => (
              <td key={year}>
                <span className="numeric">{row[`schoolCount${year}`] ? formatNumber(row[`prof${year}`]) : "—"}</span>
                <BaseDaMedia count={row[`schoolCount${year}`]} period={period} serieAno={row.name} year={year} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Em telas estreitas a dica do gráfico fica parada no canto dele: seguindo o ponteiro, ela passava
// da borda por um instante e alargava a página. A posição e a animação são pedidas à própria
// biblioteca, que escreve o estilo no elemento; assim o CSS não precisa forçar nada por cima.
const NARROW_QUERY = "(max-width: 820px)";
const narrowTooltipProps = { position: { x: 0, y: 0 }, isAnimationActive: false };

function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// No servidor não há largura de tela: a página é montada como larga e ajustada no navegador.
function useNarrowScreen() {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false
  );
}

const tooltipContentStyle = {
  padding: "10px 12px",
  border: "1px solid #dfe7e5",
  borderRadius: 10,
  background: "#ffffff",
  boxShadow: "0 10px 30px rgba(18, 53, 91, 0.1)",
  fontSize: 12,
};

const tooltipLabelStyle = { color: "#12355b", fontWeight: 700, marginBottom: 4 };
const axisTick = { fontSize: 11, fill: "#66788a" };

const COLOR_2024 = "#12355b";
const COLOR_2025 = "#18ae8f";

// As duas edições se distinguem pelo preenchimento (cheio × listrado) e pela posição, não só pela
// cor: continua legível em preto e branco.
function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill={COLOR_2025} />
      <line x1="1.5" y1="0" x2="1.5" y2="6" stroke="#ffffff" strokeWidth="3" />
    </pattern>
  );
}

// Legenda fora da biblioteca de gráficos: é HTML estático, com amostra e descrição por escrito.
function BarLegend({ patternId }: { patternId: string }) {
  return (
    <ul className="chart-legend">
      <li>
        <svg width="14" height="14" aria-hidden="true">
          <rect width="14" height="14" fill={COLOR_2024} />
        </svg>
        2024: barra cheia, à esquerda
      </li>
      <li>
        <svg width="14" height="14" aria-hidden="true">
          <defs>
            <Hatch id={`${patternId}-legenda`} />
          </defs>
          <rect x="0.5" y="0.5" width="13" height="13" fill={`url(#${patternId}-legenda)`} stroke={COLOR_2025} />
        </svg>
        2025: barra listrada, à direita
      </li>
    </ul>
  );
}

export function ComponentBreakdownCharts({ comparison, period }: { comparison: ExecutiveRow[]; period: string }) {
  const narrow = useNarrowScreen();
  const componentNames = [...new Set(comparison.map((row) => row.componente).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  if (!componentNames.length) {
    return (
      <article className="panel chart-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Comparação</p>
            <h2>{benchmarkLabels(period).short}, por componente</h2>
          </div>
        </div>
        <p className="table-note">Sem dados suficientes para montar o gráfico com os filtros atuais.</p>
      </article>
    );
  }

  return (
    <section className="component-grid">
      {componentNames.map((name, index) => {
        const patternId = `saresp-listras-${index}`;
        const rows = comparison.filter((row) => row.componente === name);
        const bySerie = groupAverage(rows, "serieAno")
          .filter((row) => Number.isFinite(row.prof2024) || Number.isFinite(row.prof2025))
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

        return (
          <article className="panel chart-panel" key={name}>
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Resultados por ano/série</p>
                <h2>{name}</h2>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={bySerie} margin={{ left: 0, right: 12, bottom: 12 }} title={`${name}: ${benchmarkLabels(period).long}, separada por ano/série`}>
                <defs>
                  <Hatch id={patternId} />
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7ecea" vertical={false} />
                <XAxis dataKey="name" interval={0} tick={axisTick} stroke="#dfe7e5" />
                <YAxis tickFormatter={(value: number) => formatNumber(value, 0)} tick={axisTick} stroke="#dfe7e5" />
                <Tooltip
                  {...(narrow ? narrowTooltipProps : {})}
                  formatter={(value, year, item) => tooltipText(period, value, String(year), item?.payload as GroupAverageRow | undefined)}
                  // Largura limitada pela tela: o texto com a base não pode empurrar a página para o lado.
                  contentStyle={{ ...tooltipContentStyle, whiteSpace: "normal", maxWidth: "min(220px, 42vw)" }}
                  labelStyle={tooltipLabelStyle}
                  cursor={{ fill: "rgba(18, 53, 91, 0.04)" }}
                />
                <Bar dataKey="prof2024" name="2024" fill={COLOR_2024} radius={[4, 4, 0, 0]} />
                <Bar dataKey="prof2025" name="2025" fill={`url(#${patternId})`} stroke={COLOR_2025} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <BarLegend patternId={patternId} />
            <MeanTable rows={bySerie} period={period} />
          </article>
        );
      })}
    </section>
  );
}
