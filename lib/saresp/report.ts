// Relatório para impressão do SARESP (botão "Relatório"). Funções puras, sem DOM, para que o
// conteúdo impresso possa ser testado: descreve os mesmos números da tela, com a orientação de uso
// e a fonte oficial — sem ordenar por valor e sem classificar.
import { describeSchoolResults, detailReference, formatNumber, formatSigned, toTitleCase } from "./analysis.ts";
import {
  ALL_PERIODS,
  BENCHMARK_METHODOLOGY,
  DERIVED_NOTE,
  GAP_MESSAGES,
  methodologyHeading,
  periodLabel,
  periodMeanName,
  REFERENCE_MESSAGES,
  reducedBaseNotice,
  RESPONSIBLE_USE_ITEMS,
  RESPONSIBLE_USE_TITLE,
  SARESP_SOURCE,
  schoolsWithData,
} from "./labels.ts";
import type { DetailedRow, DetailReferences, ExecutiveRow, FilterState, SchoolStateRow } from "./types.ts";

type ScopeFilters = Pick<FilterState, "series" | "component" | "year" | "network">;

// Demais filtros do recorte consultado, escritos por extenso. No papel os filtros não aparecem, então
// o relatório e a impressão da página precisam dizer o que estava selecionado.
export function consultedScope(filters: ScopeFilters): Array<[string, string]> {
  return [
    ["Série/ano", filters.series || "todos"],
    ["Componente", filters.component || "todos"],
    ["Ano", filters.year && filters.year !== "Comparativo" ? filters.year : "2024 e 2025"],
    ["Rede", filters.network || "todas"],
  ];
}

export interface ReportInput {
  // Rótulo completo da escola quando há exatamente uma; null quando a busca corresponde a várias.
  schoolLabel: string | null;
  period: string;
  filters: ScopeFilters;
  schoolRows: SchoolStateRow[];
  matchedRows: ExecutiveRow[];
  // As mesmas linhas e referências da tabela detalhada: uma comparação por período.
  detailRows?: DetailedRow[];
  references?: DetailReferences;
}

export const PERIOD_COMPARISON_TITLE =
  "Comparação por período em 2025 (médias simples e diferenças calculadas pelo Tempo Docente; não são médias oficiais da SEDUC-SP):";

const PERIOD_ORDER = ["GERAL", "MANHÃ", "TARDE", "NOITE"];
const periodRank = (period: string) => (PERIOD_ORDER.includes(period) ? PERIOD_ORDER.indexOf(period) : PERIOD_ORDER.length);

// Uma linha por escola × componente × série × período, em ordem fixa de nomes (nunca por valor).
function periodComparisonLines(rows: DetailedRow[], references: DetailReferences, year: string, withSchool: boolean): string[] {
  return [...rows]
    .sort(
      (a, b) =>
        a.nomesc.localeCompare(b.nomesc, "pt-BR") ||
        a.codesc.localeCompare(b.codesc) ||
        a.componente.localeCompare(b.componente, "pt-BR") ||
        a.serieAno.localeCompare(b.serieAno, "pt-BR", { numeric: true }) ||
        periodRank(a.periodo) - periodRank(b.periodo) ||
        a.periodo.localeCompare(b.periodo, "pt-BR")
    )
    .map((row) => {
      const compared = detailReference(row, references, year);
      const school = withSchool ? `${row.nomesc} (Cód. ${row.codesc}) — ` : "";
      const head = `- ${school}${toTitleCase(row.componente)} — ${row.serieAno} — período ${periodLabel(row.periodo)}:`;
      const value = Number.isFinite(row.prof2025 as number) ? `escola ${formatNumber(row.prof2025)}` : GAP_MESSAGES.noSchoolResult.toLowerCase();
      if (compared.status !== "ok") return `${head} ${value}; ${REFERENCE_MESSAGES[compared.status]}.`;
      const notice = reducedBaseNotice(row.periodo, row.serieAno, 2025, compared.schoolCount);
      const gap = compared.gap === null ? "" : `; diferença ${formatSigned(compared.gap)} pontos`;
      return `${head} ${value}; ${periodMeanName(row.periodo).toLowerCase()} no recorte ${formatNumber(compared.reference)} (${schoolsWithData(compared.schoolCount)})${gap}.${notice ? ` ${notice}` : ""}`;
    });
}

export function buildReportText({
  schoolLabel,
  period,
  filters,
  schoolRows,
  matchedRows,
  detailRows = [],
  references = { status: "error", byPeriod: new Map() },
}: ReportInput): string {
  const results = schoolLabel
    ? describeSchoolResults(schoolRows, period).map((result) => `- ${result.title}: ${result.text}`)
    : matchedRows.map(
        (row) =>
          `- ${row.nomesc} (Cód. ${row.codesc}) — ${row.componente}, ${row.serieAno}: 2024: ${formatNumber(row.prof2024)}; 2025: ${formatNumber(row.prof2025)}`
      );

  return [
    "Relatório SARESP — Tempo Docente",
    schoolLabel ? `Escola: ${schoolLabel}` : "Recorte atual (mais de uma escola)",
    ...(period ? [`Período considerado: ${periodLabel(period)}`] : [ALL_PERIODS.selected, ALL_PERIODS.summary, ...(detailRows.length ? [ALL_PERIODS.detail] : [])]),
    `Recorte consultado: ${consultedScope(filters)
      .map(([name, value]) => `${name}: ${value}`)
      .join("; ")}`,
    "",
    // A nota dos cálculos acompanha qualquer relatório que traga diferenças, colada ao título da lista,
    // para não se separar dos resultados.
    ...(schoolLabel || detailRows.length ? [DERIVED_NOTE] : []),
    "Resultados por componente e série:",
    ...(results.length ? results : ["- Sem dados para os filtros atuais."]),
    "",
    ...(detailRows.length ? [PERIOD_COMPARISON_TITLE, ...periodComparisonLines(detailRows, references, filters.year, !schoolLabel), ""] : []),
    `${methodologyHeading(period, detailRows.length > 0)}: ${BENCHMARK_METHODOLOGY}`,
    "",
    `${RESPONSIBLE_USE_TITLE} (orientação do Tempo Docente):`,
    ...RESPONSIBLE_USE_ITEMS.map((item) => `- ${item}`),
    "",
    `Fonte: ${SARESP_SOURCE.name} — ${SARESP_SOURCE.agency}, ${SARESP_SOURCE.unit}.`,
    `Edições: ${SARESP_SOURCE.editions}.`,
    SARESP_SOURCE.limitation,
    SARESP_SOURCE.url,
  ].join("\n");
}

const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Documento completo (charset, idioma e título) com quebra de linha automática: sem isso, as linhas
// longas do <pre> saíam cortadas na folha. O último parágrafo (a fonte) vai num bloco próprio que
// não se divide entre páginas, para o endereço nunca ficar sozinho na folha seguinte.
export function buildReportHtml(text: string): string {
  const cut = text.lastIndexOf("\n\n");
  const blocks = cut < 0 ? [text] : [text.slice(0, cut), text.slice(cut + 2)];

  return [
    "<!doctype html>",
    '<html lang="pt-BR">',
    '<head><meta charset="utf-8"><title>Relatório SARESP — Tempo Docente</title>',
    "<style>",
    "@page { margin: 16mm; }",
    "body { margin: 24px; color: #000; background: #fff; }",
    "pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 11pt/1.45 Arial, sans-serif; }",
    "pre + pre { margin-top: 1.45em; break-inside: avoid; }",
    "@media print { body { margin: 0; } }",
    "</style></head>",
    `<body>${blocks.map((block) => `<pre>${escapeHtml(block)}</pre>`).join("\n")}</body></html>`,
  ].join("\n");
}
