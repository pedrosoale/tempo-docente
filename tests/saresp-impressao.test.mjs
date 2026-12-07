// Impressão do SARESP: o relatório do botão "Relatório" e as regras de impressão da própria página.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { buildSchoolStateComparison, buildStateBenchmark, makeExecutiveComparison } from "../lib/saresp/analysis.ts";
import { periodLabel, RESPONSIBLE_USE_ITEMS, SARESP_SOURCE } from "../lib/saresp/labels.ts";
import { buildReportHtml, buildReportText, consultedScope } from "../lib/saresp/report.ts";

const raw = (codesc, year, medprof) => ({
  codesc,
  year,
  medprof,
  nomesc: `ESCOLA FICTICIA ${codesc}`,
  rede: "Rede Estadual",
  codrmet: "1",
  serieAno: "5º Ano EF",
  periodo: "GERAL",
  componente: "MATEMÁTICA",
});
const executive = makeExecutiveComparison([raw("1", 2024, 200), raw("1", 2025, 180), raw("2", 2024, 220), raw("2", 2025, 240)]);
const schoolRows = buildSchoolStateComparison(executive.filter((row) => row.codesc === "1"), buildStateBenchmark(executive));
const NO_FILTERS = { series: "", component: "", year: "", network: "" };
const input = {
  schoolLabel: "ESCOLA FICTICIA 1 — Rede Estadual · Região 1 — Cód. 1",
  period: "",
  filters: NO_FILTERS,
  schoolRows,
  matchedRows: executive.filter((row) => row.codesc === "1"),
};
const FORBIDDEN = /destaque|recupera|prioridade|pontos de aten|evolu[çc][ãa]o|avan[çc]o|queda|mais cresceram|mais ca[íi]ram|abaixo d|acima d|public\/data|\.json/i;

test("the printed report identifies the school and period and restates the values", () => {
  const text = buildReportText(input);
  assert.match(text, /^Relatório SARESP — Tempo Docente\nEscola: ESCOLA FICTICIA 1 — .*Cód\. 1\nPeríodo selecionado: Todos\.\nResumo e gráficos: resultado geral\.\n/);
  assert.match(text, /2024: 200,0 pontos; 2025: 180,0 pontos\. Diferença entre as edições: -20,0 pontos\./);
  assert.match(text, /Diferença para a média geral das escolas do recorte: [^\n]*pontos em 2024 \(2 escolas com dados\) e [^\n]*pontos em 2025 \(2 escolas com dados\)\./);
  assert.match(text, /Como calculamos a média geral das escolas do recorte:/);
  assert.doesNotMatch(text, FORBIDDEN);
});

test("the printed report states the rest of the consulted cut", () => {
  assert.match(buildReportText(input), /Recorte consultado: Série\/ano: todos; Componente: todos; Ano: 2024 e 2025; Rede: todas\n/);
  const filters = { series: "5º Ano EF", component: "MATEMÁTICA", year: "2025", network: "Rede Estadual" };
  assert.deepEqual(consultedScope(filters), [
    ["Série/ano", "5º Ano EF"],
    ["Componente", "MATEMÁTICA"],
    ["Ano", "2025"],
    ["Rede", "Rede Estadual"],
  ]);
  assert.deepEqual(consultedScope({ ...NO_FILTERS, year: "Comparativo" })[2], ["Ano", "2024 e 2025"]);
  assert.match(buildReportText({ ...input, period: "TARDE", filters }), /Período considerado: tarde\nRecorte consultado: Série\/ano: 5º Ano EF;/);
  assert.match(buildReportText({ ...input, period: "TARDE", filters }), /média das escolas do recorte no período da tarde/);
});

test("the printed report carries the guidance once and the full official reference", () => {
  const text = buildReportText(input);
  for (const item of RESPONSIBLE_USE_ITEMS) assert.equal(text.split(item).length - 1, 1);
  assert.match(text, /orientação do Tempo Docente/);
  for (const expected of [SARESP_SOURCE.name, SARESP_SOURCE.agency, SARESP_SOURCE.unit, SARESP_SOURCE.editions, SARESP_SOURCE.limitation, SARESP_SOURCE.url]) {
    assert.ok(text.includes(expected), `missing ${expected}`);
  }
});

test("the printed report of one school carries the calculation note once, right before the results", () => {
  const note = "Diferenças em pontos e variações percentuais são calculadas pelo Tempo Docente com base nos valores oficiais das edições consultadas.";
  for (const period of ["", "TARDE"]) {
    const text = buildReportText({ ...input, period });
    assert.equal(text.split(note).length - 1, 1);
    assert.ok(text.includes(`\n\n${note}\nResultados por componente e série:\n- `), "note sits between the cut and the results");
    assert.ok(buildReportHtml(text).includes(note));
  }
  // Várias escolas: o relatório não traz diferenças e por isso não leva a nota.
  const several = buildReportText({ ...input, schoolLabel: null, schoolRows: [], matchedRows: executive });
  assert.ok(!several.includes(note));
  assert.doesNotMatch(several, /Diferença|Variação/);
});

test("with several schools the report lists them in data order, with codes and without comparing them", () => {
  const text = buildReportText({ ...input, schoolLabel: null, period: "MANHÃ", schoolRows: [], matchedRows: executive });
  assert.match(text, /Recorte atual \(mais de uma escola\)\nPeríodo considerado: manhã/);
  assert.deepEqual([...text.matchAll(/\(Cód\. (\d+)\)/g)].map((match) => match[1]), executive.map((row) => row.codesc));
  assert.doesNotMatch(text, FORBIDDEN);
});

test("an empty selection prints a clear message instead of an empty block", () => {
  assert.match(buildReportText({ ...input, schoolRows: [], matchedRows: [] }), /- Sem dados para os filtros atuais\./);
  assert.equal(periodLabel(""), "geral");
});

test("the printed report keeps the base of the average and the night caution, and combines no grades", () => {
  const night = (codesc, year, medprof) => ({ ...raw(codesc, year, medprof), serieAno: "9º Ano EF", periodo: "NOITE" });
  const rows = makeExecutiveComparison([night("1", 2024, 200), night("2", 2024, 220), night("3", 2024, 240)]);
  const school = buildSchoolStateComparison(rows.filter((row) => row.codesc === "1"), buildStateBenchmark(rows));
  const text = buildReportText({ ...input, period: "NOITE", schoolRows: school, matchedRows: rows.filter((row) => row.codesc === "1") });
  assert.match(text, /-20,0 pontos em 2024 \(3 escolas com dados\)\. Base reduzida; interprete esta média com cautela\./);
  assert.doesNotMatch(text, /→|todas as séries|média geral dos anos/i);
});

test("the printable document declares charset and title, wraps long lines and escapes the text", () => {
  const html = buildReportHtml('ESCOLA <b> & "CIA"');
  assert.match(html, /^<!doctype html>\n<html lang="pt-BR">/);
  assert.match(html, /<meta charset="utf-8"><title>Relatório SARESP — Tempo Docente<\/title>/);
  assert.match(html, /white-space: pre-wrap/);
  assert.match(html, /<pre>ESCOLA &lt;b&gt; &amp; "CIA"<\/pre>/);
});

test("in the printable document the source stays together in a block of its own, with nothing lost", () => {
  const text = buildReportText(input);
  const html = buildReportHtml(text);
  const blocks = [...html.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((match) => match[1]);
  assert.equal(blocks.length, 2);
  assert.ok(blocks[1].startsWith(`Fonte: ${SARESP_SOURCE.name}`));
  assert.ok(blocks[1].endsWith(SARESP_SOURCE.url.replaceAll("&", "&amp;")));
  const unescaped = blocks.join("\n\n").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  assert.equal(unescaped, text);
  assert.match(html, /pre \+ pre \{ margin-top: [\d.]+em; break-inside: avoid; \}/);
});

// --- Impressão da própria página ---------------------------------------------------------------

const CSS = readFileSync(new URL("../app/saresp/saresp.css", import.meta.url), "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
const PRINT_AT = CSS.indexOf("@media print {");
const PRINT = CSS.slice(PRINT_AT);
// Regras do bloco de impressão, como pares [seletores, declarações].
const printRules = [...PRINT.slice("@media print {".length).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => [
  match[1].split(",").map((selector) => selector.trim()),
  match[2],
]);
const hidden = printRules.filter(([, body]) => /display:\s*none|visibility:\s*hidden/.test(body)).flatMap(([selectors]) => selectors);
const hides = (target) => hidden.some((selector) => selector === target || selector.endsWith(` ${target}`));

test("printing the page leaves out navigation, filters, search, buttons and interactive extras", () => {
  assert.ok(PRINT_AT > 0, "no print rules");
  for (const target of [
    ".site-header",
    ".footer",
    ".skip-link",
    ".filters-panel",
    ".intro-stats",
    ".dashboard-intro p",
    ".overview-hint",
    "button",
    "input",
    "select",
    ".table-actions",
    ".combobox-listbox",
    ".recharts-tooltip-wrapper",
  ]) {
    assert.ok(hides(target), `${target} should not be printed`);
  }
  // As regras de navegação só valem na página do SARESP.
  assert.doesNotMatch(PRINT, /\n {2}\.(site-header|footer|skip-link)/);
});

test("printing the page keeps everything that documents the result", () => {
  const necessary = [
    "print-context",
    "scope-note",
    "derived-note",
    "slope-diff-note",
    "responsible-panel",
    "source-panel",
    "source-links",
    "summary-section",
    "summary-card",
    "narrative-panel",
    "result-text-list",
    "result-text-context",
    "table-panel",
    "table-wrap",
    "table-note",
    "comparison-note",
    "component-grid",
    "chart-panel",
    "chart-legend",
    "mean-table",
    "mean-bases",
    "mean-base",
    "mean-caution",
    "slope-wrap",
    "panel",
    "dashboard-intro",
  ];
  for (const selector of hidden) {
    const target = selector.split(" ").at(-1);
    if (target.includes("::")) continue; // enfeites desenhados por pseudo-elemento
    for (const name of necessary) assert.doesNotMatch(target, new RegExp(`\\.${name}(?![\\w-])`), `${selector} hides necessary content`);
    assert.doesNotMatch(target, /^(table|svg|ul|dl|li|h1|h2|a|section|article|main)$/, `${selector} hides a whole element type`);
  }
  // O recorte consultado só existe no papel.
  assert.match(CSS.slice(0, PRINT_AT), /\.print-context \{\n {2}display: none;\n\}/);
  assert.match(PRINT, /\.saresp-main \.print-context \{\n {4}display: block;/);
});

test("printing the page does not cut tables or charts and shows link addresses", () => {
  assert.match(PRINT, /\.saresp-main \.slope-wrap,\n {2}\.saresp-main \.table-wrap \{\n {4}overflow: visible;/);
  assert.match(PRINT, /\.saresp-main table \{\n {4}min-width: 0;/);
  assert.match(PRINT, /\.source-links a::after \{\n {4}content: " \(" attr\(href\) "\)";/);
  // Números não se partem no meio e palavras não são quebradas em qualquer letra.
  assert.match(PRINT, /\.saresp-main td\.numeric \{\n {4}white-space: nowrap;/);
  assert.match(PRINT, /\.saresp-main th,\n {2}\.saresp-main td \{[^}]*overflow-wrap: normal;/);
  assert.match(PRINT, /\.saresp-main \.mean-table,\n {2}\.saresp-main \.mean-bases li \{\n {4}break-inside: avoid;/);
  // Títulos não ficam sozinhos no fim de uma página.
  assert.match(PRINT, /\.saresp-main \.summary-section,/);
  assert.match(PRINT, /\.saresp-main \.result-text-context,[^{]*\{\n {4}break-after: avoid;/);
  // O aviso da tabela não se parte; a coluna da diferença não rouba largura; ano/série numa linha.
  assert.match(PRINT, /\.saresp-main \.comparison-note \{\n {4}margin-top: 6px;\n {4}break-inside: avoid;/);
  assert.match(PRINT, /\.saresp-main \.table-panel th:nth-child\(8\) \{\n {4}width: 9%;/);
  assert.match(PRINT, /\.saresp-main \.table-panel td:nth-child\(3\) \{\n {4}white-space: nowrap;/);
  assert.match(PRINT, /\.saresp-main \.summary-card \{\n {4}padding: 8px 12px;/);
  // A oitava coluna da tabela detalhada é mesmo a da diferença.
  const table = readFileSync(new URL("../app/saresp/components/ComparisonTable.tsx", import.meta.url), "utf8");
  const headers = [...table.matchAll(/<th>(.*?)<\/th>/g)].map((match) => match[1]);
  assert.deepEqual([headers[2], headers[7]], ["Série", "{DIFFERENCE_HEADER}"]);
  // A nota dos cálculos não se separa do que vem depois dela.
  assert.match(PRINT, /\.saresp-main \.derived-note \{\n {4}break-after: avoid;/);
  // Os gráficos de barras vivem num contêiner de largura zero do recharts: limitar a largura deles na
  // impressão os fazia sair em branco.
  assert.doesNotMatch(PRINT, /recharts-(wrapper|surface|responsive)/);
});
