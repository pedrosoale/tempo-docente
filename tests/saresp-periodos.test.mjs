// Comparação detalhada por período: no filtro Período "Todos", cada linha é comparada com a média do
// próprio período, com os mesmos números do filtro de um período só — na tabela, no CSV e no relatório.
// Usa os dados publicados em public/data/saresp/ e monta as linhas como SarespReport.tsx monta.
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
  buildPeriodBenchmarks,
  buildStateBenchmark,
  detailReference,
  makeComparison,
  REFERENCE_HEADERS,
  restrictToYear,
  selectPeriodBenchmarks,
  toCsv,
  withVariation,
} from "../lib/saresp/analysis.ts";
import { REFERENCE_MESSAGES } from "../lib/saresp/labels.ts";
import { buildReportHtml, buildReportText, PERIOD_COMPARISON_TITLE } from "../lib/saresp/report.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "public/data/saresp");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const data = (file) => JSON.parse(readFileSync(join(DATA, file), "utf8"));

const EXECUTIVE_FILES = { GERAL: "executive.json", "MANHÃ": "executive-manha.json", TARDE: "executive-tarde.json", NOITE: "executive-noite.json" };
const PERIODS = Object.keys(EXECUTIVE_FILES);
const NETWORKS = ["", "Rede Estadual", "Rede Municipal"];
const SERIES = ["2º Ano EF", "5º Ano EF", "9º Ano EF"];
const COMPONENTS = ["LÍNGUA PORTUGUESA", "MATEMÁTICA"];
const NO_FILTERS = { series: "", component: "", period: "", year: "", network: "" };

const seeds = Object.fromEntries(PERIODS.map((period) => [period, data(EXECUTIVE_FILES[period])]));
const executive = Object.fromEntries(PERIODS.map((period) => [period, seeds[period].map((row) => withVariation(row))]));
const published = data("period-benchmarks.json");
const index = new Map(data("schools-index.json").map((entry) => [entry.codesc, entry]));

// As referências do filtro "Todos", como a página as monta.
const allPeriods = (network = "") => ({ status: "ready", byPeriod: selectPeriodBenchmarks(published, network) });

// As referências de um período escolhido, como a página as monta a partir do arquivo daquele período.
function onePeriod(period, filters = NO_FILTERS) {
  const rows = executive[period]
    .filter(
      (row) =>
        (!filters.series || row.serieAno === filters.series) &&
        (!filters.component || row.componente === filters.component) &&
        (!filters.network || row.rede === filters.network)
    )
    .map((row) => restrictToYear(row, filters.year))
    .filter((row) => Number.isFinite(row.prof2024) || Number.isFinite(row.prof2025));
  return { status: "ready", byPeriod: new Map([[period, buildStateBenchmark(rows)]]) };
}

// As linhas da tabela detalhada de uma escola, com os filtros aplicados.
function schoolRows(codesc, filters = NO_FILTERS) {
  const { nomesc, rede, codrmet } = index.get(codesc);
  const rows = data(`schools/${codesc}.json`)
    .map((row) => ({ ...row, codesc, nomesc, rede, codrmet }))
    .filter(
      (row) =>
        (!filters.series || row.serieAno === filters.series) &&
        (!filters.component || row.componente === filters.component) &&
        (!filters.period || row.periodo === filters.period) &&
        (!filters.network || row.rede === filters.network) &&
        (!filters.year || filters.year === "Comparativo" || row.year === Number(filters.year))
    );
  return makeComparison(rows);
}

const CASE = "277319";
const caseFilters = { ...NO_FILTERS, series: "9º Ano EF" };
const caseRows = schoolRows(CASE, caseFilters);
const rowOf = (rows, period, componente) => rows.find((row) => row.periodo === period && row.componente === componente);

// --- Componentes TSX transpilados em memória (como em saresp-apresentacao.test.mjs) ---
const requireFromRoot = createRequire(join(ROOT, "package.json"));
const cache = new Map();
function load(path) {
  const file = [path, `${path}.ts`, `${path}.tsx`].find((candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate));
  assert.ok(file, `module not found: ${path}`);
  if (cache.has(file)) return cache.get(file).exports;
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    fileName: file,
  }).outputText;
  const loaded = { exports: {} };
  cache.set(file, loaded);
  const localRequire = (id) => {
    if (id.startsWith("@/")) return load(join(ROOT, id.slice(2)));
    if (id.startsWith(".")) return load(resolve(dirname(file), id));
    return requireFromRoot(id);
  };
  new Function("require", "module", "exports", code)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}
const React = requireFromRoot("react");
const { renderToStaticMarkup } = requireFromRoot("react-dom/server");
const table = (props) =>
  renderToStaticMarkup(
    React.createElement(load(join(ROOT, "app/saresp/components/ComparisonTable")).default, { showNote: false, onExport() {}, onPrint() {}, ...props })
  );
const visibleText = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// Células de cada linha do corpo, na ordem das colunas.
const bodyCells = (markup) =>
  [...markup.split("<tbody>")[1].matchAll(/<tr>(.*?)<\/tr>/g)].map((line) =>
    [...line[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((cell) => visibleText(cell[1]))
  );

// --- CSV ---
const parseCsv = (csv) => {
  const [header, ...lines] = csv.split("\n");
  return [header.split(";"), ...lines.map((line) => line.slice(1, -1).split('";"'))];
};
const referenceColumns = (line) => line.slice(11);

const reportOf = (rows, references, extra = {}) =>
  buildReportText({
    schoolLabel: "ESCOLA CONSULTADA",
    period: "",
    filters: { series: "9º Ano EF", component: "", year: "", network: "" },
    schoolRows: [],
    matchedRows: [],
    detailRows: rows,
    references,
    ...extra,
  });
const periodLines = (text) => text.split(`${PERIOD_COMPARISON_TITLE}\n`)[1].split("\n\n")[0].split("\n");

// --- Regra: cada linha com a média do próprio período --------------------------------------------

test("with all periods, every row uses the average of its own period and no other", () => {
  const references = allPeriods();
  for (const period of ["GERAL", "MANHÃ", "TARDE"]) {
    for (const componente of COMPONENTS) {
      const compared = detailReference(rowOf(caseRows, period, componente), references);
      const own = buildStateBenchmark(executive[period]).get(`9º Ano EF|${componente}`);
      assert.equal(compared.status, "ok", period);
      assert.equal(compared.periodo, period);
      assert.equal(compared.reference, own.prof2025, `${period} ${componente}`);
      assert.equal(compared.schoolCount, own.schoolCount2025, `${period} ${componente}`);
      for (const other of PERIODS.filter((item) => item !== period)) {
        const wrong = buildStateBenchmark(executive[other]).get(`9º Ano EF|${componente}`);
        assert.notEqual(compared.reference, wrong?.prof2025, `${period} usou a média de ${other}`);
      }
    }
  }
});

test("a night row is compared with night schools only", () => {
  const night = { codesc: "x", serieAno: "9º Ano EF", componente: "MATEMÁTICA", periodo: "NOITE", prof2025: 200 };
  // 2025 não tem nenhuma escola à noite: não se usa a média de outro período no lugar.
  assert.equal(detailReference(night, allPeriods()).status, "none");
  // Com dados à noite (fictícios), a linha usa a média da noite.
  const entry = (prof2025, schoolCount2025) => ({ prof2025, schoolCount2025 });
  const references = {
    status: "ready",
    byPeriod: new Map([
      ["GERAL", new Map([["9º Ano EF|MATEMÁTICA", entry(260, 40)]])],
      ["NOITE", new Map([["9º Ano EF|MATEMÁTICA", entry(180, 3)]])],
    ]),
  };
  assert.deepEqual(detailReference(night, references), { status: "ok", periodo: "NOITE", reference: 180, gap: 20, schoolCount: 3 });
});

test("a period without its own file still gets its own average", () => {
  const seed = (periodo, prof2025) => ({
    codesc: periodo,
    nomesc: periodo,
    rede: "Rede Estadual",
    codrmet: "1",
    serieAno: "9º Ano EF",
    componente: "MATEMÁTICA",
    prof2024: null,
    prof2025,
  });
  const built = buildPeriodBenchmarks({ GERAL: [seed("a", 250)], INTEGRAL: [seed("b", 280)] });
  const references = { status: "ready", byPeriod: selectPeriodBenchmarks(built, "") };
  const row = { codesc: "b", serieAno: "9º Ano EF", componente: "MATEMÁTICA", periodo: "INTEGRAL", prof2025: 281 };
  assert.deepEqual(detailReference(row, references), { status: "ok", periodo: "INTEGRAL", reference: 280, gap: 1, schoolCount: 1 });
});

test("all periods and one selected period give identical numbers and school counts, in every cut", () => {
  let compared = 0;
  for (const network of NETWORKS) {
    for (const year of ["", "2025", "Comparativo"]) {
      for (const period of PERIODS) {
        for (const series of ["", "9º Ano EF"]) {
          for (const component of ["", "MATEMÁTICA"]) {
            const single = onePeriod(period, { ...NO_FILTERS, network, year, series, component }).byPeriod.get(period);
            const all = allPeriods(network).byPeriod.get(period);
            for (const [key, entry] of single) {
              if (entry.prof2025 === null && entry.schoolCount2025 === 0) continue;
              const [serieAno, componente] = key.split("|");
              const row = { codesc: "x", serieAno, componente, periodo: period, prof2025: 200 };
              assert.deepEqual(
                detailReference(row, { status: "ready", byPeriod: new Map([[period, single]]) }, year),
                detailReference(row, { status: "ready", byPeriod: new Map([[period, all]]) }, year),
                `${network}|${year}|${period}|${key}`
              );
              compared += 1;
            }
          }
        }
      }
    }
  }
  assert.ok(compared > 300, String(compared));
});

test("the network filter changes the base of every period to that network only", () => {
  for (const period of ["GERAL", "MANHÃ", "TARDE"]) {
    const counts = NETWORKS.map((network) => allPeriods(network).byPeriod.get(period).get("9º Ano EF|MATEMÁTICA").schoolCount2025);
    assert.equal(counts[0], counts[1] + counts[2], period);
    for (const network of NETWORKS.slice(1)) {
      const own = executive[period].filter(
        (row) => row.rede === network && row.serieAno === "9º Ano EF" && row.componente === "MATEMÁTICA" && row.prof2025 !== null
      );
      assert.equal(allPeriods(network).byPeriod.get(period).get("9º Ano EF|MATEMÁTICA").schoolCount2025, own.length);
    }
  }
});

test("series and components are never mixed", () => {
  const geral = allPeriods().byPeriod.get("GERAL");
  const keys = SERIES.flatMap((serie) => COMPONENTS.map((componente) => `${serie}|${componente}`));
  assert.deepEqual([...geral.keys()].sort(), [...keys].sort());
  assert.equal(new Set(keys.map((key) => geral.get(key).prof2025)).size, keys.length);
  for (const key of keys) {
    const [serieAno, componente] = key.split("|");
    const row = { codesc: "x", serieAno, componente, periodo: "GERAL", prof2025: 200 };
    assert.equal(detailReference(row, allPeriods()).reference, geral.get(key).prof2025, key);
  }
});

test("the reference is the 2025 edition: other years are never averaged in", () => {
  const own = executive["MANHÃ"].filter((row) => row.serieAno === "9º Ano EF" && row.componente === "MATEMÁTICA");
  const values = own.map((row) => row.prof2025).filter((value) => value !== null);
  const compared = detailReference(rowOf(caseRows, "MANHÃ", "MATEMÁTICA"), allPeriods());
  assert.equal(compared.schoolCount, values.length);
  assert.ok(Math.abs(compared.reference - values.reduce((sum, value) => sum + value, 0) / values.length) < 1e-9);
  // Filtro Ano em 2024: a comparação, que é de 2025, não é feita.
  assert.equal(detailReference(rowOf(caseRows, "MANHÃ", "MATEMÁTICA"), allPeriods(), "2024").status, "year");
});

// --- Caso real conferido contra os dados publicados ------------------------------------------------

test("school 277319, 9th year, Rede: Todas: values, averages and differences close against the published data", () => {
  // Médias refeitas a partir dos arquivos por escola, sem passar pelo código da página.
  const independent = new Map();
  for (const file of readdirSync(join(DATA, "schools"))) {
    for (const row of data(`schools/${file}`)) {
      if (row.year !== 2025 || row.serieAno !== "9º Ano EF") continue;
      const key = `${row.periodo}|${row.componente}`;
      const group = independent.get(key) ?? { sum: 0, count: 0 };
      group.sum += row.medprof;
      group.count += 1;
      independent.set(key, group);
    }
  }
  const expected = [
    // período, componente, escola 2025, média, escolas, diferença
    ["GERAL", "LÍNGUA PORTUGUESA", 235.1, "244,7", 4195, "-9,6"],
    ["MANHÃ", "LÍNGUA PORTUGUESA", 240.2, "245,8", 3561, "-5,6"],
    ["TARDE", "LÍNGUA PORTUGUESA", 225.9, "238,1", 974, "-12,2"],
    ["GERAL", "MATEMÁTICA", 242.1, "262,3", 4195, "-20,2"],
    ["MANHÃ", "MATEMÁTICA", 244.8, "263,9", 3561, "-19,1"],
    ["TARDE", "MATEMÁTICA", 237.2, "253,8", 974, "-16,6"],
  ];
  assert.equal(index.get(CASE).nomesc, "AMELIO DE PAULA COELHO EMEB");
  assert.equal(caseRows.length, expected.length);
  const format = (value) => value.toFixed(1).replace(".", ",");
  for (const [period, componente, school, mean, count, gap] of expected) {
    const row = rowOf(caseRows, period, componente);
    const compared = detailReference(row, allPeriods());
    const check = independent.get(`${period}|${componente}`);
    assert.equal(row.prof2025, school, `${period} ${componente}`);
    assert.equal(compared.schoolCount, count);
    assert.equal(check.count, count);
    assert.ok(Math.abs(compared.reference - check.sum / check.count) < 1e-9, `${period} ${componente}`);
    assert.equal(format(compared.reference), mean);
    assert.equal(format(compared.gap), gap);
  }
});

// O recorte da captura que originou o defeito: Rede Municipal. Os valores esperados são fixos e as médias
// são refeitas aqui dos arquivos por escola, sem period-benchmarks.json e sem o cálculo da aplicação.
test("school 277319, 9th year, Rede Municipal: the captured cut, in table, CSV and report", () => {
  const network = "Rede Municipal";
  const expected = [
    // componente, período, escola 2025, média municipal, escolas, diferença
    ["LÍNGUA PORTUGUESA", "GERAL", "235,1", "242,9", 514, "-7,8"],
    ["LÍNGUA PORTUGUESA", "MANHÃ", "240,2", "243,3", 431, "-3,1"],
    ["LÍNGUA PORTUGUESA", "TARDE", "225,9", "241,1", 169, "-15,2"],
    ["MATEMÁTICA", "GERAL", "242,1", "255,8", 514, "-13,7"],
    ["MATEMÁTICA", "MANHÃ", "244,8", "256,8", 431, "-12,0"],
    ["MATEMÁTICA", "TARDE", "237,2", "253,1", 169, "-15,9"],
  ];
  const format = (value) => value.toFixed(1).replace(".", ",");
  const sums = new Map();
  for (const [codesc, school] of index) {
    for (const row of data(`schools/${codesc}.json`)) {
      if (row.year !== 2025 || row.serieAno !== "9º Ano EF") continue;
      for (const rede of school.rede === network ? ["todas", network] : ["todas"]) {
        const key = `${rede}|${row.periodo}|${row.componente}`;
        const group = sums.get(key) ?? { sum: 0, schools: new Set() };
        group.sum += row.medprof;
        group.schools.add(codesc);
        sums.set(key, group);
      }
    }
  }
  const mean = (rede, period, componente) => {
    const group = sums.get(`${rede}|${period}|${componente}`);
    return group.sum / group.schools.size;
  };

  assert.equal(index.get(CASE).nomesc, "AMELIO DE PAULA COELHO EMEB");
  assert.equal(index.get(CASE).rede, network);
  const filters = { ...caseFilters, network };
  const rows = schoolRows(CASE, filters);
  assert.equal(rows.length, expected.length);
  const references = allPeriods(network);

  const [, ...csvAll] = parseCsv(toCsv(rows, references));
  const reportAll = periodLines(reportOf(rows, references, { filters }));
  const tableAll = bodyCells(table({ rows, references, period: "" }));
  const names = { GERAL: "Média geral", "MANHÃ": "Média da manhã", TARDE: "Média da tarde" };

  for (const [componente, period, school, municipal, count, gap] of expected) {
    const label = `${componente} ${period}`;
    const row = rowOf(rows, period, componente);
    const compared = detailReference(row, references);
    assert.equal(format(row.prof2025), school, label);
    assert.equal(sums.get(`${network}|${period}|${componente}`).schools.size, count, label);
    assert.equal(format(mean(network, period, componente)), municipal, label);
    assert.equal(compared.schoolCount, count, label);
    assert.ok(Math.abs(compared.reference - mean(network, period, componente)) < 1e-9, label);
    assert.equal(format(compared.reference), municipal, label);
    assert.equal(format(compared.gap), gap, label);
    // Nem a média de outro período, nem a de todas as redes.
    for (const other of Object.keys(names).filter((item) => item !== period)) {
      assert.ok(Math.abs(compared.reference - mean(network, other, componente)) > 1e-6, `${label} x ${other}`);
    }
    assert.ok(Math.abs(compared.reference - mean("todas", period, componente)) > 1e-6, `${label} x todas as redes`);
    assert.notEqual(compared.schoolCount, sums.get(`todas|${period}|${componente}`).schools.size, label);

    // O filtro de um período só dá exatamente o mesmo, sem arredondar.
    const one = { ...filters, period };
    assert.deepEqual(detailReference(row, onePeriod(period, one)), compared, label);

    // Tabela, CSV e relatório dizem os mesmos números.
    const cells = tableAll.find((line) => line[3] === componente && line[4] === period);
    assert.equal(cells[6], school, label);
    assert.equal(cells[8], `${municipal} ${names[period]} ${count} escolas com dados`, label);
    assert.equal(cells[9], gap, label);
    const csvLine = csvAll.find((line) => line[4] === componente && line[5] === period);
    assert.equal(csvLine[8], school, label);
    assert.deepEqual(referenceColumns(csvLine), [municipal, period, String(count), gap, "Média calculada"], label);
    const subject = componente === "MATEMÁTICA" ? "Matemática" : "Língua Portuguesa";
    const line = `- ${subject} — 9º Ano EF — período ${period.toLowerCase()}: escola ${school}; ${names[period].toLowerCase()} no recorte ${municipal} (${count} escolas com dados); diferença ${gap} pontos.`;
    assert.ok(reportAll.includes(line), line);
  }

  for (const period of Object.keys(names)) {
    const one = { ...filters, period };
    const oneRows = schoolRows(CASE, one);
    const oneReferences = onePeriod(period, one);
    for (const cells of bodyCells(table({ rows: oneRows, references: oneReferences, period }))) {
      const same = tableAll.find((line) => line[3] === cells[3] && line[4] === period);
      assert.equal(cells[8], same[8].replace(` ${names[period]}`, ""), period);
      assert.equal(cells[9], same[9], period);
    }
    const [, ...csvOne] = parseCsv(toCsv(oneRows, oneReferences));
    for (const csvLine of csvOne) assert.ok(csvAll.some((line) => line.join() === csvLine.join()), `${period} CSV`);
    for (const line of periodLines(reportOf(oneRows, oneReferences, { period, filters: one }))) assert.ok(reportAll.includes(line), line);
  }
});

// --- Tabela ------------------------------------------------------------------------------------------

test("the table with all periods fills every row and names the period of each average", () => {
  const markup = table({ rows: caseRows, references: allPeriods(), period: "" });
  const lines = bodyCells(markup);
  assert.equal(lines.length, 6);
  const names = { GERAL: "Média geral", "MANHÃ": "Média da manhã", TARDE: "Média da tarde" };
  for (const cells of lines) {
    const period = cells[4];
    assert.match(cells[8], new RegExp(`^\\d{3},\\d ${names[period]} \\d[\\d.]* escolas com dados$`), period);
    assert.match(cells[9], /^[+-]\d+,\d$/);
  }
  assert.doesNotMatch(visibleText(markup), /Não comparado|Sem referência/);
  assert.match(visibleText(markup), /Média do mesmo período no recorte 2025/);
});

test("a selected period shows the same numbers as its rows in the all-periods table", () => {
  const all = bodyCells(table({ rows: caseRows, references: allPeriods(), period: "" }));
  for (const period of ["GERAL", "MANHÃ", "TARDE"]) {
    const filters = { ...caseFilters, period };
    const markup = table({ rows: schoolRows(CASE, filters), references: onePeriod(period, filters), period });
    const lines = bodyCells(markup);
    assert.equal(lines.length, 2, period);
    for (const cells of lines) {
      const same = all.find((other) => other[4] === period && other[3] === cells[3]);
      assert.equal(cells[8], same[8].replace(/ Média (geral|da manhã|da tarde)/, ""), period);
      assert.equal(cells[9], same[9], period);
    }
    // Com um período escolhido, o cabeçalho continua o específico.
    assert.doesNotMatch(visibleText(markup), /do mesmo período no recorte 2025/);
  }
});

test("a real absence says why, without zero and without borrowing another period", () => {
  const rows = schoolRows("901124").filter((row) => row.periodo === "NOITE");
  assert.ok(rows.length > 0);
  for (const cells of bodyCells(table({ rows, references: allPeriods(), period: "" }))) {
    assert.equal(cells[8], "Nenhuma escola com dados neste período em 2025");
    assert.equal(cells[9], "Sem referência");
  }
  const csv = parseCsv(toCsv(rows, allPeriods()));
  for (const line of csv.slice(1)) {
    assert.deepEqual(referenceColumns(line), ["", "NOITE", "", "", "Nenhuma escola com dados neste período em 2025"]);
  }
  for (const line of periodLines(reportOf(rows, allPeriods()))) {
    assert.match(line, /período noite: escola sem resultado em 2025; Nenhuma escola com dados neste período em 2025\.$/);
  }
});

test("while loading, the table says so, shows no number and blocks export and report", () => {
  const markup = table({ rows: caseRows, references: { status: "loading", byPeriod: new Map() }, period: "" });
  assert.match(markup, /aria-busy="true"/);
  assert.equal((markup.match(/<button[^>]*disabled=""/g) ?? []).length, 2);
  assert.match(visibleText(markup), /Carregando as referências por período…/);
  for (const cells of bodyCells(markup)) {
    assert.equal(cells[8], REFERENCE_MESSAGES.loading);
    assert.equal(cells[9], "Aguardando referência");
  }
});

test("a load failure is reported as a failure, never as a finished comparison", () => {
  const failed = { status: "error", byPeriod: new Map() };
  const markup = table({ rows: caseRows, references: failed, period: "" });
  assert.match(visibleText(markup), /Não foi possível carregar a referência deste período\. Recarregue a página/);
  for (const cells of bodyCells(markup)) {
    assert.equal(cells[8], "Não foi possível carregar a referência deste período");
    assert.equal(cells[9], "Sem referência");
  }
  for (const line of parseCsv(toCsv(caseRows, failed)).slice(1)) {
    assert.deepEqual([line[11], line[13], line[14]], ["", "", ""]);
    assert.equal(line[15], "Não foi possível carregar a referência deste período");
  }
  for (const line of periodLines(reportOf(caseRows, failed))) {
    assert.match(line, /Não foi possível carregar a referência deste período\.$/);
    assert.doesNotMatch(line, /diferença|média/);
  }
});

test("the page requests the small file only when needed and tells loading from failure", () => {
  const source = read("app/saresp/components/SarespReport.tsx").replace(/\r/g, "");
  assert.match(source, /const needsPeriodBenchmarks = showsDetailedView && !filters\.period;/);
  assert.equal(source.split("/data/saresp/period-benchmarks.json").length - 1, 1);
  assert.match(source, /setPeriodBenchmarksFailed\(true\)/);
  assert.match(source, /status: failedPeriodoVariants\.has\(filters\.period\) \? "error" : "loading"/);
  assert.match(source, /status: periodBenchmarksFailed \? "error" : "loading"/);
  assert.match(source, /selectPeriodBenchmarks\(periodBenchmarks, filters\.network\)/);
  assert.match(source, /toCsv\(comparison, references, filters\.year\)/);
  assert.match(source, /detailRows: comparison,\n\s+references,/);
  assert.match(source, /references=\{references\}\n\s+period=\{filters\.period\}\n\s+year=\{filters\.year\}/);
});

// --- CSV --------------------------------------------------------------------------------------------

test("the CSV carries the average, its period, the school count and the difference of every row", () => {
  const [header, ...lines] = parseCsv(toCsv(caseRows, allPeriods()));
  assert.deepEqual(header.slice(11), [...REFERENCE_HEADERS]);
  assert.equal(lines.length, caseRows.length);
  const morning = lines.find((line) => line[5] === "MANHÃ" && line[4] === "LÍNGUA PORTUGUESA");
  assert.deepEqual(referenceColumns(morning), ["245,8", "MANHÃ", "3561", "-5,6", "Média calculada"]);
  const afternoon = lines.find((line) => line[5] === "TARDE" && line[4] === "MATEMÁTICA");
  assert.deepEqual(referenceColumns(afternoon), ["253,8", "TARDE", "974", "-16,6", "Média calculada"]);
  for (const line of lines) {
    assert.equal(line.length, 16);
    assert.equal(line[12], line[5], "o período da referência é o da linha");
  }
});

test("each line of a single-period CSV is exactly the same line of the all-periods CSV", () => {
  for (const codesc of [CASE, "901124"]) {
    for (const network of ["", index.get(codesc).rede]) {
      const filters = { ...NO_FILTERS, network };
      const all = toCsv(schoolRows(codesc, filters), allPeriods(network)).split("\n");
      let seen = 0;
      for (const period of PERIODS) {
        const one = { ...filters, period };
        const rows = schoolRows(codesc, one);
        if (!rows.length) continue;
        const [header, ...lines] = toCsv(rows, onePeriod(period, one)).split("\n");
        assert.equal(header, all[0]);
        for (const line of lines) assert.ok(all.includes(line), `${codesc} ${period}: ${line}`);
        seen += lines.length;
      }
      assert.equal(seen, all.length - 1, codesc);
    }
  }
});

// --- Relatório impresso --------------------------------------------------------------------------------

test("the printed report compares every period, in a fixed order, attributed to Tempo Docente", () => {
  const text = reportOf(caseRows, allPeriods());
  assert.match(text, /calculadas pelo Tempo Docente; não são médias oficiais da SEDUC-SP\):\n/);
  const lines = periodLines(text);
  assert.deepEqual(
    lines.map((line) => line.match(/- (.*?) — 9º Ano EF — período (\S+):/).slice(1).join(" ")),
    [
      "Língua Portuguesa geral",
      "Língua Portuguesa manhã",
      "Língua Portuguesa tarde",
      "Matemática geral",
      "Matemática manhã",
      "Matemática tarde",
    ]
  );
  assert.equal(lines[1], "- Língua Portuguesa — 9º Ano EF — período manhã: escola 240,2; média da manhã no recorte 245,8 (3.561 escolas com dados); diferença -5,6 pontos.");
  assert.equal(lines[5], "- Matemática — 9º Ano EF — período tarde: escola 237,2; média da tarde no recorte 253,8 (974 escolas com dados); diferença -16,6 pontos.");
  const html = buildReportHtml(text);
  for (const line of lines) assert.ok(html.includes(line), line);
  assert.match(html, /Fonte oficial|SEDUC-SP/);
});

test("a single-period report repeats the same comparison lines of the all-periods report", () => {
  const all = periodLines(reportOf(caseRows, allPeriods()));
  for (const period of ["GERAL", "MANHÃ", "TARDE"]) {
    const filters = { ...caseFilters, period };
    const lines = periodLines(reportOf(schoolRows(CASE, filters), onePeriod(period, filters), { period }));
    assert.equal(lines.length, 2);
    for (const line of lines) assert.ok(all.includes(line), line);
  }
});

test("table, CSV and report carry no ranking, classification or diagnosis", () => {
  const outputs = [
    visibleText(table({ rows: caseRows, references: allPeriods(), period: "" })),
    toCsv(caseRows, allPeriods()),
    periodLines(reportOf(caseRows, allPeriods())).join("\n"),
  ];
  for (const output of outputs) {
    assert.doesNotMatch(output, /ranking|posição|destaque|recupera|prioridade|aten[çc][ãa]o|acima|abaixo|melhor|pior|classifica|diagn[óo]stico/i);
  }
});

// --- "Todos" no texto: resumo pelo resultado geral, comparação por período ---------------------------

const ALL_PERIODS_HEADER = `Período selecionado: Todos.
Resumo e gráficos: resultado geral.
Comparação detalhada: cada linha usa a média do próprio período.
`;
const EVERY_MEAN = "Como calculamos cada média das escolas do recorte (a geral e a de cada período): ";
const times = (text, part) => text.split(part).length - 1;

test("with Todos, the report of one school and of several says both readings once, never just \"geral\"", () => {
  const several = [...schoolRows(CASE, caseFilters), ...schoolRows("901124", caseFilters)];
  for (const [rows, extra] of [
    [caseRows, {}],
    [several, { schoolLabel: null }],
  ]) {
    const text = reportOf(rows, allPeriods(), extra);
    const html = buildReportHtml(text);
    assert.equal(times(text, ALL_PERIODS_HEADER), 1);
    for (const line of ALL_PERIODS_HEADER.trim().split(/\r?\n/)) assert.equal(times(html, line), 1, line);
    assert.doesNotMatch(text, /Período considerado/);
    assert.equal(times(text, EVERY_MEAN), 1);
    assert.doesNotMatch(text, /Como calculamos a média geral/);
    assert.equal(times(text, "calculadas pelo Tempo Docente com base"), 1);
    assert.equal(periodLines(text).length, rows.length);
    assert.doesNotMatch(text.split("Como ler estes resultados")[0], /ranking|posição|destaque|prioridade|acima|abaixo|melhor|pior|classifica|diagn[óo]stico/i);
  }
});

test("a selected period keeps its own wording, in header and methodology", () => {
  const names = { GERAL: ["geral", "média geral das escolas do recorte"], "MANHÃ": ["manhã", "média das escolas do recorte no período da manhã"], TARDE: ["tarde", "média das escolas do recorte no período da tarde"], NOITE: ["noite", "média das escolas do recorte no período da noite"] };
  for (const [period, [label, mean]] of Object.entries(names)) {
    const filters = { ...caseFilters, period };
    const rows = schoolRows(period === "NOITE" ? "901124" : CASE, period === "NOITE" ? { ...NO_FILTERS, period } : filters);
    for (const extra of [{ period }, { period, schoolLabel: null }]) {
      const text = reportOf(rows, onePeriod(period, filters), extra);
      assert.equal(times(text, `
Período considerado: ${label}
`), 1, period);
      assert.equal(times(text, `Como calculamos a ${mean}: `), 1, period);
      assert.doesNotMatch(text, /Período selecionado|Resumo e gráficos: resultado geral|cada linha usa a média/, period);
    }
  }
});

test("the page names the methodology by what it shows", () => {
  const { methodologyHeading } = load(join(ROOT, "lib/saresp/labels"));
  assert.equal(methodologyHeading("", true), EVERY_MEAN.slice(0, -2));
  assert.equal(methodologyHeading("", false), "Como calculamos a média geral das escolas do recorte");
  assert.equal(methodologyHeading("TARDE", true), "Como calculamos a média das escolas do recorte no período da tarde");
  assert.match(read("app/saresp/components/SarespReport.tsx"), /<strong>\{methodologyHeading\(filters\.period, showsDetailedView\)\}:<\/strong> \{BENCHMARK_METHODOLOGY\}/);
});

// --- Arquivo derivado --------------------------------------------------------------------------------

test("the published averages file is exactly what the published executive files give", () => {
  const rebuilt = JSON.stringify(buildPeriodBenchmarks(seeds));
  assert.equal(readFileSync(join(DATA, "period-benchmarks.json"), "utf8"), rebuilt);
  assert.equal(JSON.stringify(buildPeriodBenchmarks(seeds)), rebuilt);
  // Só agregados: nenhuma escola identificada.
  assert.deepEqual(
    [...new Set(published.flatMap((entry) => Object.keys(entry)))].sort(),
    ["componente", "periodo", "prof2024", "prof2025", "rede", "schoolCount2024", "schoolCount2025", "serieAno"]
  );
  assert.ok(statSync(join(DATA, "period-benchmarks.json")).size < 20_000);
});

test("--check accepts the published file and writes nothing", () => {
  const file = join(DATA, "period-benchmarks.json");
  const before = [readFileSync(file, "utf8"), statSync(file).mtimeMs];
  const run = spawnSync(process.execPath, ["--experimental-strip-types", join(ROOT, "scripts/saresp/build-data.mjs"), "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual([readFileSync(file, "utf8"), statSync(file).mtimeMs], before);
});
