import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSchoolAliases,
  buildSchoolIndex,
  buildSchoolStateComparison,
  buildStateBenchmark,
  CSV_BOM,
  describeSchoolResults,
  detailReference,
  formatNumber,
  formatSigned,
  formatCsvNumber,
  groupAverage,
  roundHalfAway,
  formatSchoolLabel,
  makeComparison,
  makeExecutiveComparison,
  matchSchoolIndex,
  normalizeSearch,
  REFERENCE_HEADERS,
  restrictToYear,
  toCsv,
  withSearchKey,
  withVariation,
} from "../lib/saresp/analysis.ts";
import { BENCHMARK_METHODOLOGY, reducedBaseNotice, REDUCED_BASE_NOTICE, schoolsWithData } from "../lib/saresp/labels.ts";

const NO_REFERENCES = { status: "ready", byPeriod: new Map() };

// Minimal RawRow factory — every test overrides only the fields it cares about, keeping each
// scenario's actual intent legible instead of buried in boilerplate.
function row(overrides = {}) {
  return {
    year: 2024,
    rede: "Rede Estadual",
    codrmet: "1",
    codesc: "100",
    nomesc: "ESCOLA TESTE",
    serieAno: "5º Ano EF",
    periodo: "GERAL",
    componente: "LÍNGUA PORTUGUESA",
    medprof: 200,
    ...overrides,
  };
}

// --- Período dedup: GERAL preference and fallback --------------------------------------------

test("prefers the GERAL period record over período-specific records when both exist", () => {
  const rows = [
    row({ periodo: "MANHÃ", medprof: 180 }),
    row({ periodo: "TARDE", medprof: 220 }),
    row({ periodo: "GERAL", medprof: 205 }),
  ];

  const [executive] = makeExecutiveComparison(rows);
  assert.equal(executive.prof2024, 205);
});

test("falls back to averaging período-specific records when GERAL is absent", () => {
  const rows = [row({ periodo: "MANHÃ", medprof: 180 }), row({ periodo: "TARDE", medprof: 220 })];

  const [executive] = makeExecutiveComparison(rows);
  assert.equal(executive.prof2024, 200);
});

test("falls back to the single período record when only one exists and GERAL is absent", () => {
  const rows = [row({ periodo: "TARDE", medprof: 214.7 })];

  const [executive] = makeExecutiveComparison(rows);
  assert.equal(executive.prof2024, 214.7);
});

// --- 2024x2025 pairing --------------------------------------------------------------------------

test("pairs 2024 and 2025 records for the same escola/série/componente into one executive row", () => {
  const rows = [row({ year: 2024, medprof: 200 }), row({ year: 2025, medprof: 215 })];

  const executive = makeExecutiveComparison(rows);
  assert.equal(executive.length, 1);
  assert.equal(executive[0].prof2024, 200);
  assert.equal(executive[0].prof2025, 215);
  assert.equal(executive[0].diff, 15);
});

test("keeps a result when only one year has data, without fabricating the missing year", () => {
  const rows = [row({ year: 2024, medprof: 200 })];

  const [executive] = makeExecutiveComparison(rows);
  assert.equal(executive.prof2024, 200);
  assert.equal(executive.prof2025, null);
  assert.equal(executive.diff, null);
});

test("never blends Língua Portuguesa and Matemática into the same comparison row", () => {
  const rows = [
    row({ componente: "LÍNGUA PORTUGUESA", medprof: 200 }),
    row({ componente: "MATEMÁTICA", medprof: 260 }),
  ];

  const executive = makeExecutiveComparison(rows);
  assert.equal(executive.length, 2);
  assert.deepEqual(
    executive.map((item) => item.componente).sort(),
    ["LÍNGUA PORTUGUESA", "MATEMÁTICA"]
  );
});

// --- Benchmark por componente e série ------------------------------------------------------------

test("computes the benchmark separately per componente and série — never blended across either", () => {
  const rows = [
    row({ codesc: "1", serieAno: "5º Ano EF", componente: "LÍNGUA PORTUGUESA", medprof: 100 }),
    row({ codesc: "2", serieAno: "5º Ano EF", componente: "LÍNGUA PORTUGUESA", medprof: 200 }),
    row({ codesc: "1", serieAno: "9º Ano EF", componente: "LÍNGUA PORTUGUESA", medprof: 400 }),
    row({ codesc: "1", serieAno: "5º Ano EF", componente: "MATEMÁTICA", medprof: 900 }),
  ];

  const benchmark = buildStateBenchmark(makeExecutiveComparison(rows));

  assert.equal(benchmark.get("5º Ano EF|LÍNGUA PORTUGUESA").prof2024, 150);
  assert.equal(benchmark.get("5º Ano EF|LÍNGUA PORTUGUESA").schoolCount2024, 2);
  assert.equal(benchmark.get("9º Ano EF|LÍNGUA PORTUGUESA").prof2024, 400);
  assert.equal(benchmark.get("5º Ano EF|MATEMÁTICA").prof2024, 900);
});

// --- Benchmark e o filtro de rede: sem filtro mistura redes, filtrado isola uma rede ------------
// Mirrors what SarespReport.tsx actually does: `filters.network` filters `stateRows` BEFORE they
// reach makeExecutiveComparison/buildStateBenchmark — buildStateBenchmark itself has no rede
// concept, it just averages whatever executive rows it's given. These tests exercise the three
// real recortes the UI can produce, matching what BENCHMARK_METHODOLOGY (lib/saresp/labels.ts)
// now documents: no rede filter blends every network into one average.

test("recorte sem filtro de rede mistura Rede Estadual e Rede Municipal no mesmo benchmark", () => {
  const rows = [
    row({ codesc: "1", rede: "Rede Estadual", medprof: 100, year: 2024 }),
    row({ codesc: "2", rede: "Rede Municipal", medprof: 200, year: 2024 }),
  ];

  const benchmark = buildStateBenchmark(makeExecutiveComparison(rows));
  const entry = benchmark.get("5º Ano EF|LÍNGUA PORTUGUESA");

  assert.equal(entry.prof2024, 150); // (100 + 200) / 2 — both redes blended
  assert.equal(entry.schoolCount2024, 2);
});

test("recorte filtrado por Rede Estadual usa só escolas estaduais no benchmark", () => {
  const allRows = [
    row({ codesc: "1", rede: "Rede Estadual", medprof: 100, year: 2024 }),
    row({ codesc: "2", rede: "Rede Municipal", medprof: 200, year: 2024 }),
  ];
  const filteredByRede = allRows.filter((r) => r.rede === "Rede Estadual"); // mirrors filters.network

  const benchmark = buildStateBenchmark(makeExecutiveComparison(filteredByRede));
  const entry = benchmark.get("5º Ano EF|LÍNGUA PORTUGUESA");

  assert.equal(entry.prof2024, 100);
  assert.equal(entry.schoolCount2024, 1);
});

test("recorte filtrado por Rede Municipal usa só escolas municipais no benchmark", () => {
  const allRows = [
    row({ codesc: "1", rede: "Rede Estadual", medprof: 100, year: 2024 }),
    row({ codesc: "2", rede: "Rede Municipal", medprof: 200, year: 2024 }),
  ];
  const filteredByRede = allRows.filter((r) => r.rede === "Rede Municipal");

  const benchmark = buildStateBenchmark(makeExecutiveComparison(filteredByRede));
  const entry = benchmark.get("5º Ano EF|LÍNGUA PORTUGUESA");

  assert.equal(entry.prof2024, 200);
  assert.equal(entry.schoolCount2024, 1);
});

test("BENCHMARK_METHODOLOGY explains rede is only applied when filtered, and that 'Todos' blends every rede", () => {
  assert.match(BENCHMARK_METHODOLOGY, /rede, quando filtrada/);
  assert.match(BENCHMARK_METHODOLOGY, /Todos/);
  assert.match(BENCHMARK_METHODOLOGY, /mistura escolas.*de todas as redes/);
});

// --- Gaps and gap variation ------------------------------------------------------------------

test("computes gap2024, gap2025 and gapChange against the recorte benchmark", () => {
  const rawRows = [
    row({ codesc: "1", medprof: 190, year: 2024 }),
    row({ codesc: "1", medprof: 230, year: 2025 }),
    row({ codesc: "2", medprof: 210, year: 2024 }),
    row({ codesc: "2", medprof: 210, year: 2025 }),
  ];

  const executive = makeExecutiveComparison(rawRows);
  const benchmark = buildStateBenchmark(executive);
  const school = executive.filter((item) => item.codesc === "1");
  const [comparison] = buildSchoolStateComparison(school, benchmark);

  // Benchmark (simple mean of codesc 1 and 2): 2024 = (190+210)/2 = 200, 2025 = (230+210)/2 = 220.
  assert.equal(comparison.state2024, 200);
  assert.equal(comparison.state2025, 220);
  assert.equal(comparison.gap2024, -10); // 190 - 200
  assert.equal(comparison.gap2025, 10); // 230 - 220
  assert.equal(comparison.gapChange, 20); // 10 - (-10)
});

// --- Position classification ------------------------------------------------------------------

// --- Descrição dos resultados: só números, sem classificação ------------------------------------

function schoolRows(rawRows, codesc = "1") {
  const executive = makeExecutiveComparison(rawRows);
  return buildSchoolStateComparison(
    executive.filter((item) => item.codesc === codesc),
    buildStateBenchmark(executive)
  );
}

test("describeSchoolResults restates the published values and differences, in alphabetical order", () => {
  const rows = schoolRows([
    // Matemática: a escola 1 fica abaixo da média do recorte e o valor diminui.
    row({ codesc: "1", componente: "MATEMÁTICA", medprof: 210, year: 2024 }),
    row({ codesc: "1", componente: "MATEMÁTICA", medprof: 195, year: 2025 }),
    row({ codesc: "2", componente: "MATEMÁTICA", medprof: 250, year: 2024 }),
    row({ codesc: "2", componente: "MATEMÁTICA", medprof: 250, year: 2025 }),
    // Língua Portuguesa: acima da média do recorte e o valor aumenta.
    row({ codesc: "1", componente: "LÍNGUA PORTUGUESA", medprof: 220, year: 2024 }),
    row({ codesc: "1", componente: "LÍNGUA PORTUGUESA", medprof: 240, year: 2025 }),
    row({ codesc: "2", componente: "LÍNGUA PORTUGUESA", medprof: 200, year: 2024 }),
    row({ codesc: "2", componente: "LÍNGUA PORTUGUESA", medprof: 200, year: 2025 }),
  ]);

  const results = describeSchoolResults(rows);

  // Ordem fixa por componente — nunca pelo tamanho ou pelo sinal da diferença.
  assert.deepEqual(
    results.map((item) => item.title),
    ["Língua Portuguesa — 5º Ano EF", "Matemática — 5º Ano EF"]
  );
  assert.equal(
    results[0].text,
    "2024: 220,0 pontos; 2025: 240,0 pontos. Diferença entre as edições: +20,0 pontos. Diferença para a média geral das escolas do recorte: +10,0 pontos em 2024 (2 escolas com dados) e +20,0 pontos em 2025 (2 escolas com dados)."
  );
  assert.equal(
    results[1].text,
    "2024: 210,0 pontos; 2025: 195,0 pontos. Diferença entre as edições: -15,0 pontos. Diferença para a média geral das escolas do recorte: -20,0 pontos em 2024 (2 escolas com dados) e -27,5 pontos em 2025 (2 escolas com dados)."
  );
});

test("describeSchoolResults keeps incomplete data visible, without inventing the missing year", () => {
  const [result] = describeSchoolResults(schoolRows([row({ codesc: "1", year: 2025, medprof: 200 })]));

  assert.match(result.text, /^2025: 200,0 pontos\./);
  assert.match(result.text, /Não há resultado de 2024 nesta seleção, por isso não há diferença entre as edições\./);
  assert.doesNotMatch(result.text, /2024: /);
});

test("describeSchoolResults says when there is no recorte average for that cut", () => {
  const [executive] = makeExecutiveComparison([row({ codesc: "1", year: 2024, medprof: 200 })]);
  const [result] = describeSchoolResults(buildSchoolStateComparison([executive], new Map()));

  assert.match(result.text, /Não há média geral das escolas do recorte para esta série e componente\./);
  const [turn] = describeSchoolResults(buildSchoolStateComparison([executive], new Map()), "NOITE");
  assert.match(turn.text, /Não há média das escolas do recorte no período da noite para esta série e componente\./);
});

test("detailReference compares a row only with the average of its own period", () => {
  // Duas escolas: no geral a média de 2025 é 210; só no turno da tarde é 150.
  const rawRows = [
    row({ codesc: "1", year: 2025, medprof: 200, periodo: "GERAL" }),
    row({ codesc: "1", year: 2025, medprof: 150, periodo: "TARDE" }),
    row({ codesc: "2", year: 2025, medprof: 220, periodo: "GERAL" }),
  ];
  const detailed = makeComparison(rawRows);
  const general = buildStateBenchmark(makeExecutiveComparison(rawRows));
  const afternoon = buildStateBenchmark(makeExecutiveComparison(rawRows.filter((item) => item.periodo === "TARDE")));
  const geralRow = detailed.find((item) => item.codesc === "1" && item.periodo === "GERAL");
  const tardeRow = detailed.find((item) => item.periodo === "TARDE");
  const ready = (entries) => ({ status: "ready", byPeriod: new Map(entries) });
  const all = ready([["GERAL", general], ["TARDE", afternoon]]);

  // Sem filtro: cada linha contra a média do próprio período, nunca a de outro.
  assert.deepEqual(detailReference(geralRow, all), { status: "ok", periodo: "GERAL", reference: 210, gap: -10, schoolCount: 2 });
  assert.deepEqual(detailReference(tardeRow, all), { status: "ok", periodo: "TARDE", reference: 150, gap: 0, schoolCount: 1 });
  // Sem referência do período da linha não há comparação: a geral não entra no lugar.
  const onlyGeneral = ready([["GERAL", general]]);
  assert.deepEqual(detailReference(tardeRow, onlyGeneral), { status: "none", periodo: "TARDE", reference: null, gap: null, schoolCount: 0 });
  // Carregando, falha e filtro de ano são motivos diferentes de "não há dados".
  for (const status of ["loading", "error"]) {
    assert.equal(detailReference(geralRow, { status, byPeriod: new Map() }).status, status);
  }
  assert.equal(detailReference(geralRow, all, "2024").status, "year");
  assert.equal(detailReference(geralRow, all, "2025").status, "ok");
});

test("the comparison and the description carry no classification of any kind", () => {
  const rows = schoolRows([
    row({ codesc: "1", year: 2024, medprof: 190 }),
    row({ codesc: "1", year: 2025, medprof: 230 }),
    row({ codesc: "2", year: 2024, medprof: 210 }),
    row({ codesc: "2", year: 2025, medprof: 210 }),
  ]);

  for (const key of ["position", "tone", "statusLabel", "priority"]) {
    assert.ok(!(key in rows[0]), `row must not carry "${key}"`);
  }
  assert.doesNotMatch(
    JSON.stringify(describeSchoolResults(rows)),
    /destaque|recupera|prioridade|aten[çc][ãa]o|avan[çc]o|queda|melhor|pior|evolu[çc]|regress|acima|abaixo/i
  );
});

test("formatSigned never puts a sign on a difference that rounds to zero", () => {
  assert.equal(formatNumber(-0), "0,0");
  assert.equal(formatNumber(-0.04), "0,0");
  assert.equal(formatNumber(-0.2, 0), "0");
  assert.equal(formatSigned(0), "0,0");
  assert.equal(formatSigned(0.04), "0,0");
  assert.equal(formatSigned(-0.04), "0,0");
  assert.equal(formatSigned(-0.00000001), "0,0");
  assert.equal(formatSigned(0.05001), "+0,1");
  assert.equal(formatSigned(-9.400000000000006), "-9,4");
  assert.equal(formatSigned(1234.5), "+1.234,5");
  assert.equal(formatSigned(null), "-");
});

// --- Arredondamento e base das médias ------------------------------------------------------------

test("one decimal, half away from zero, ignoring binary residue", () => {
  const cases = [
    [((170.4 - 192) / 192) * 100, "-11,3"],
    [((225.1 - 200) / 200) * 100, "12,6"],
    [((205.7 - 200) / 200) * 100, "2,9"],
    [((197.3 - 200) / 200) * 100, "-1,4"],
    [0.05, "0,1"],
    [-0.05, "-0,1"],
    [0.0499, "0,0"],
    [-0.0499, "0,0"],
    [1.005, "1,0"],
    [-8.788, "-8,8"],
  ];
  assert.equal(String(((170.4 - 192) / 192) * 100), "-11.249999999999998", "the residue case is a real one");
  for (const [value, expected] of cases) assert.equal(formatCsvNumber(value), expected, String(value));
  assert.equal(roundHalfAway(-2.5, 0), -3);
  assert.equal(formatNumber(244.65), "244,7");
});

test("a percentage against a zero base stays empty", () => {
  const [row2025] = makeComparison([row({ year: 2024, medprof: 0 }), row({ year: 2025, medprof: 10 })]);
  assert.equal(row2025.percent, null);
  assert.equal(formatCsvNumber(row2025.percent), "");
});

test("the number of schools is written in full, singular and plural", () => {
  assert.equal(schoolsWithData(1), "1 escola com dados");
  assert.equal(schoolsWithData(2), "2 escolas com dados");
  assert.equal(schoolsWithData(3), "3 escolas com dados");
  assert.equal(schoolsWithData(6148), "6.148 escolas com dados");
  assert.equal(schoolsWithData(0), "nenhuma escola com dados");
});

test("the reduced-base caution covers the confirmed night case only, with no automatic cut", () => {
  for (const count of [1, 2, 3]) assert.equal(reducedBaseNotice("NOITE", "9º Ano EF", 2024, count), REDUCED_BASE_NOTICE);
  assert.equal(reducedBaseNotice("NOITE", "9º Ano EF", 2024, 0), null);
  assert.equal(reducedBaseNotice("NOITE", "9º Ano EF", 2025, 3), null);
  assert.equal(reducedBaseNotice("NOITE", "5º Ano EF", 2024, 3), null);
  for (const period of ["", "GERAL", "MANHÃ", "TARDE"]) assert.equal(reducedBaseNotice(period, "9º Ano EF", 2024, 1), null);
});

test("each average counts only the schools whose value entered it", () => {
  const rawRows = [
    row({ codesc: "1", year: 2024, medprof: 200 }),
    row({ codesc: "1", year: 2025, medprof: 210 }),
    row({ codesc: "2", year: 2024, medprof: 220 }),
    // A escola 3 só tem 2025; a 4 é de outra série; a 5, de outro componente.
    row({ codesc: "3", year: 2025, medprof: 240 }),
    row({ codesc: "4", year: 2024, medprof: 300, serieAno: "9º Ano EF" }),
    row({ codesc: "5", year: 2024, medprof: 100, componente: "MATEMÁTICA" }),
    // Duas linhas da mesma escola no mesmo ano (geral e turno) contam uma vez só.
    row({ codesc: "1", year: 2024, medprof: 200, periodo: "TARDE" }),
  ];
  const executive = makeExecutiveComparison(rawRows);
  const key = `${rawRows[0].serieAno}|${rawRows[0].componente}`;
  const entry = buildStateBenchmark(executive).get(key);
  assert.deepEqual([entry.schoolCount2024, entry.schoolCount2025], [2, 2]);
  assert.deepEqual([entry.prof2024, entry.prof2025], [210, 225]);
  const grouped = groupAverage(executive.filter((item) => item.componente === rawRows[0].componente), "serieAno").find((item) => item.name === rawRows[0].serieAno);
  assert.deepEqual([grouped.schoolCount2024, grouped.schoolCount2025, grouped.prof2024, grouped.prof2025], [2, 2, 210, 225]);
  const turn = buildStateBenchmark(makeExecutiveComparison(rawRows.filter((item) => item.periodo === "TARDE"))).get(key);
  assert.deepEqual([turn.schoolCount2024, turn.schoolCount2025, turn.prof2025], [1, 0, null]);
});

// --- CSV export -----------------------------------------------------------------------------

test("toCsv exports headers (including Codigo/Regiao) and escapes fields containing the delimiter/quotes", () => {
  const detailed = makeComparison([
    row({ nomesc: 'ESCOLA "TESTE"; LTDA', codesc: "42", codrmet: "3", year: 2024, medprof: 200 }),
    row({ nomesc: 'ESCOLA "TESTE"; LTDA', codesc: "42", codrmet: "3", year: 2025, medprof: 215 }),
  ]);

  const csv = toCsv(detailed, NO_REFERENCES);
  const [header, dataLine] = csv.split("\n");

  assert.equal(header, "Escola;Codigo;Regiao;Serie/Ano;Componente;Periodo;Rede;Prof 2024;Prof 2025;Diferença calculada pelo Tempo Docente (pontos);Variação calculada pelo Tempo Docente (%);" + REFERENCE_HEADERS.join(";"));
  assert.match(dataLine, /"ESCOLA ""TESTE""; LTDA"/);
  assert.match(dataLine, /"42"/);
  assert.match(dataLine, /"3"/);
  assert.match(dataLine, /200/);
  assert.match(dataLine, /215/);
});

test("toCsv keeps schools sharing a nomesc distinguishable in the exported file via Codigo/Regiao", () => {
  const detailed = makeComparison([
    row({ codesc: "875", nomesc: "CASTRO ALVES", codrmet: "1", year: 2024, medprof: 210 }),
    row({ codesc: "33613", nomesc: "CASTRO ALVES", codrmet: "5", year: 2024, medprof: 250 }),
  ]);

  const csv = toCsv(detailed, NO_REFERENCES);
  const lines = csv.split("\n").slice(1); // drop header
  assert.equal(lines.length, 2);

  const line875 = lines.find((line) => line.includes('"875"'));
  const line33613 = lines.find((line) => line.includes('"33613"'));
  assert.ok(line875, "row for codesc 875 must be present");
  assert.ok(line33613, "row for codesc 33613 must be present");
  assert.notEqual(line875, line33613);

  // Both rows share the same "Escola" text (CASTRO ALVES) — Codigo/Regiao are what a spreadsheet
  // reader actually distinguishes them by, not the name column.
  assert.match(line875, /^"CASTRO ALVES";"875";"1";/);
  assert.match(line33613, /^"CASTRO ALVES";"33613";"5";/);
});

test("CSV_BOM is exactly one U+FEFF character — the exact byte a text editor could accidentally drop", () => {
  // toCsv() itself stays BOM-free (SarespReport.tsx prepends CSV_BOM only at download time) so its
  // own header-string assertions above don't have to account for an invisible leading character.
  assert.equal(CSV_BOM.length, 1);
  assert.equal(CSV_BOM.charCodeAt(0), 0xfeff);
  assert.equal(toCsv([], NO_REFERENCES).startsWith(CSV_BOM), false);
});

// --- Escolas com nomes iguais, códigos diferentes --------------------------------------------

test("two schools sharing a nomesc stay distinguishable by codesc throughout the pipeline", () => {
  const rawRows = [
    row({ codesc: "875", nomesc: "CASTRO ALVES", rede: "Rede Estadual", codrmet: "1", medprof: 210, year: 2024 }),
    row({ codesc: "33613", nomesc: "CASTRO ALVES", rede: "Rede Estadual", codrmet: "5", medprof: 250, year: 2024 }),
  ];

  // The comparison layers group by codesc, not nomesc — two rows in, two rows out.
  const executive = makeExecutiveComparison(rawRows);
  assert.equal(executive.length, 2);
  assert.deepEqual(
    executive.map((item) => item.codesc).sort(),
    ["33613", "875"]
  );

  // The school index offers one entry per codesc — formatSchoolLabel renders each distinctly even
  // though both share a nomesc, because the label always ends in the (different) codesc.
  const index = buildSchoolIndex(rawRows);
  assert.equal(index.length, 2);
  const labels = index.map((entry) => formatSchoolLabel(entry));
  assert.notEqual(labels[0], labels[1]);
  assert.ok(labels.every((label) => label.startsWith("CASTRO ALVES — Rede Estadual")));

  const entry875 = index.find((entry) => entry.codesc === "875");
  const entry33613 = index.find((entry) => entry.codesc === "33613");
  assert.equal(formatSchoolLabel(entry875), formatSchoolLabel(rawRows[0]));
  assert.equal(formatSchoolLabel(entry33613), formatSchoolLabel(rawRows[1]));

  // The combobox carries codesc as its actual selection value (see SchoolCombobox.tsx's
  // onSelect(codesc)) — no text parsing involved, so both schools are unambiguously selectable
  // even though matchSchoolIndex (below) would return both for a bare "CASTRO ALVES" query.
  assert.notEqual(entry875.codesc, entry33613.codesc);
});

// --- Busca textual: preserva 2024x2025 mesmo quando o nome muda entre os anos ------------------
// The old (pre-payload-reduction) design filtered the FULL raw dataset client-side, so a school's
// 2024 row (old name) and 2025 row (new name) were both directly searchable. Now the client only
// ever holds the lightweight schools-index.json (one entry per codesc, current name only) plus the
// tiny schools-aliases.json (old names for the ~43 actually-renamed schools) — these two tests
// cover that the SAME guarantee (searchable by either name, and both years still show up once a
// school resolves) survives that redesign end to end.

test("a renamed school's raw rows both survive makeExecutiveComparison once resolved by codesc", () => {
  const rows = [
    // Same codesc, renamed between 2024 and 2025 — the school itself didn't change, only its label.
    row({ codesc: "500", nomesc: "ESCOLA ANTIGA", year: 2024, medprof: 190 }),
    row({ codesc: "500", nomesc: "ESCOLA NOVA", year: 2025, medprof: 210 }),
  ];

  const executive = makeExecutiveComparison(rows);
  assert.equal(executive.length, 1);
  assert.equal(executive[0].prof2024, 190);
  assert.equal(executive[0].prof2025, 210);
});

// --- Escola renomeada: identidade exibida deve ser a mais recente, em toda a pipeline -----------
// Reproduces the real codesc 10603 case: "CEMEB TERRA BRASILIS" (2024) renamed to "CEMEB
// PROFESSORA ELIZABETH OLIVEIRA RODRIGUES" (2025). Every function that dedupes rows by codesc must
// display the CURRENT (highest year) name/rede/codrmet — not whichever row was inserted first
// (always 2024, since rows load as [...data2024, ...data2025]) — otherwise the picker never offers
// the school's current name, and the "Escola selecionada" confirmation can show a name the user
// never typed nor selected.

const RENAMED_SCHOOL_2024 = row({ codesc: "10603", nomesc: "CEMEB TERRA BRASILIS", rede: "Rede Municipal", codrmet: "5", year: 2024, medprof: 191.9 });
const RENAMED_SCHOOL_2025 = row({ codesc: "10603", nomesc: "CEMEB PROFESSORA ELIZABETH OLIVEIRA RODRIGUES", rede: "Rede Municipal", codrmet: "5", year: 2025, medprof: 160.9 });

test("buildSchoolIndex shows a renamed school's CURRENT (2025) name, one entry per codesc", () => {
  const index = buildSchoolIndex([RENAMED_SCHOOL_2024, RENAMED_SCHOOL_2025]);
  assert.equal(index.length, 1);
  assert.equal(index[0].nomesc, "CEMEB PROFESSORA ELIZABETH OLIVEIRA RODRIGUES");
  assert.equal(formatSchoolLabel(index[0]), "CEMEB PROFESSORA ELIZABETH OLIVEIRA RODRIGUES — Rede Municipal · Região 5 — Cód. 10603");
  assert.equal(index[0].codesc, "10603");
});

test("buildSchoolIndex falls back to the only available name when a school hasn't been renamed (single year)", () => {
  const index = buildSchoolIndex([RENAMED_SCHOOL_2024]);
  assert.equal(formatSchoolLabel(index[0]), "CEMEB TERRA BRASILIS — Rede Municipal · Região 5 — Cód. 10603");
});

// --- normalizeSearch + matchSchoolIndex: the school combobox's matching logic -------------------

test("normalizeSearch strips accents, trims, and lowercases", () => {
  assert.equal(normalizeSearch("  ESCOLA MUNICÍPAL   "), "escola municipal");
  assert.equal(normalizeSearch("São Paulo"), "sao paulo");
  assert.equal(normalizeSearch(""), "");
});

test("matchSchoolIndex returns every match sorted alphabetically by nomesc, unbounded", () => {
  const index = [
    { codesc: "3", nomesc: "ZETA ESCOLA", searchKey: normalizeSearch("ZETA ESCOLA") },
    { codesc: "1", nomesc: "ALFA ESCOLA", searchKey: normalizeSearch("ALFA ESCOLA") },
    { codesc: "2", nomesc: "BETA COLEGIO", searchKey: normalizeSearch("BETA COLEGIO") },
  ];

  const matches = matchSchoolIndex(index, "escola");
  assert.deepEqual(matches.map((m) => m.codesc), ["1", "3"]); // ALFA before ZETA; BETA has no "escola" substring

  assert.deepEqual(matchSchoolIndex(index, ""), []);
  assert.deepEqual(matchSchoolIndex(index, "inexistente"), []);
});

test("matchSchoolIndex returns both homonyms for a name-only query, leaving disambiguation to the caller", () => {
  const index = [
    { codesc: "875", nomesc: "CASTRO ALVES", searchKey: normalizeSearch("CASTRO ALVES") },
    { codesc: "33613", nomesc: "CASTRO ALVES", searchKey: normalizeSearch("CASTRO ALVES") },
  ];

  const matches = matchSchoolIndex(index, normalizeSearch("castro alves"));
  assert.equal(matches.length, 2);
  assert.deepEqual(
    matches.map((m) => m.codesc).sort(),
    ["33613", "875"]
  );
});

// --- withVariation: client-side hydration of the executive*.json wire shape ---------------------

test("withVariation computes diff/percent from prof2024/prof2025 alone", () => {
  // Mirrors how SarespReport.tsx rehydrates a fetched ExecutiveRowSeed (see lib/saresp/types.ts)
  // back into a full ExecutiveRow, without re-running makeExecutiveComparison over raw data it no
  // longer holds in memory.
  const hydrated = withVariation({ codesc: "1", prof2024: 200, prof2025: 215 });
  assert.equal(hydrated.diff, 15);
  assert.equal(hydrated.percent, 7.5);

  const missingYear = withVariation({ codesc: "2", prof2024: 200, prof2025: null });
  assert.equal(missingYear.diff, null);
  assert.deepEqual(Object.keys(missingYear).sort(), ["codesc", "diff", "percent", "prof2024", "prof2025"]);
});

test("restrictToYear nulls the other year and recomputes diff, matching what filtering raw rows to one year used to produce", () => {
  const hydrated = withVariation({ codesc: "1", prof2024: 200, prof2025: 215 });

  const only2024 = restrictToYear(hydrated, "2024");
  assert.equal(only2024.prof2024, 200);
  assert.equal(only2024.prof2025, null);
  assert.equal(only2024.diff, null);

  const only2025 = restrictToYear(hydrated, "2025");
  assert.equal(only2025.prof2024, null);
  assert.equal(only2025.prof2025, 215);
  assert.equal(only2025.diff, null);
});

test("restrictToYear leaves both years intact for '' and 'Comparativo'", () => {
  const hydrated = withVariation({ codesc: "1", prof2024: 200, prof2025: 215 });

  assert.deepEqual(restrictToYear(hydrated, ""), hydrated);
  assert.deepEqual(restrictToYear(hydrated, "Comparativo"), hydrated);
});

test("makeExecutiveComparison and makeComparison show the renamed school's CURRENT name for every row, not just the ones with 2025 data", () => {
  const rows = [RENAMED_SCHOOL_2024, RENAMED_SCHOOL_2025];

  const [executive] = makeExecutiveComparison(rows);
  assert.equal(executive.nomesc, "CEMEB PROFESSORA ELIZABETH OLIVEIRA RODRIGUES");
  assert.equal(executive.prof2024, 191.9);
  assert.equal(executive.prof2025, 160.9);

  const [detailed] = makeComparison(rows);
  assert.equal(detailed.nomesc, "CEMEB PROFESSORA ELIZABETH OLIVEIRA RODRIGUES");
  assert.equal(detailed.codesc, "10603");
});

// --- schools-aliases.json: keeps a renamed school findable by its OLD name too -------------------
// The index (schools-index.json) only ever displays a school's CURRENT name — searchability by an
// older, retired one is covered separately (see buildSchoolAliases in lib/saresp/analysis.ts) so
// the ~9.717 never-renamed schools don't each carry a searchKey-sized field just to cover the rare
// renamed case. These tests cover the real codesc 10603 case end-to-end through that pipeline.

test("buildSchoolAliases captures only the non-current name(s) for a renamed school, and omits unrenamed ones entirely", () => {
  const aliases = buildSchoolAliases([RENAMED_SCHOOL_2024, RENAMED_SCHOOL_2025]);
  assert.deepEqual(aliases, { "10603": ["CEMEB TERRA BRASILIS"] });

  const unrenamed = [row({ codesc: "1", nomesc: "ESCOLA X", year: 2024 }), row({ codesc: "1", nomesc: "ESCOLA X", year: 2025 })];
  assert.deepEqual(buildSchoolAliases(unrenamed), {});
});

test("withSearchKey leaves an unrenamed school's searchKey as just its own normalized name", () => {
  const entry = { codesc: "1", nomesc: "ESCOLA SEM RENOMEACAO", rede: "Rede Estadual", codrmet: "1" };
  const searchable = withSearchKey(entry, {}); // no alias entry for this codesc
  assert.equal(searchable.searchKey, normalizeSearch("ESCOLA SEM RENOMEACAO"));
});

test("a renamed school is findable by its OLD name via matchSchoolIndex, even though the index only displays the current one", () => {
  const rawRows = [RENAMED_SCHOOL_2024, RENAMED_SCHOOL_2025];
  const index = buildSchoolIndex(rawRows);
  const aliases = buildSchoolAliases(rawRows);
  const searchable = index.map((entry) => withSearchKey(entry, aliases));

  assert.equal(searchable[0].nomesc, "CEMEB PROFESSORA ELIZABETH OLIVEIRA RODRIGUES"); // display: current name only

  const byOldName = matchSchoolIndex(searchable, normalizeSearch("terra brasilis"));
  assert.equal(byOldName.length, 1);
  assert.equal(byOldName[0].codesc, "10603");

  const byNewName = matchSchoolIndex(searchable, normalizeSearch("elizabeth"));
  assert.equal(byNewName.length, 1);
  assert.equal(byNewName[0].codesc, "10603");
});
