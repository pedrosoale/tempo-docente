// Apresentação responsável do SARESP: sem ranking nominal, sem classificações criadas pelo site,
// com orientação de uso e fonte oficial. Os componentes TSX são transpilados em memória com o
// TypeScript do projeto e renderizados com react-dom/server, usando escolas fictícias — nada é
// gravado em disco. A tela carregada (após o fetch no navegador) é montada por SarespReport; por
// isso a composição dela também é conferida no código-fonte.
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const requireFromRoot = createRequire(join(ROOT, "package.json"));
const read = (path) => readFileSync(join(ROOT, path), "utf8");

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
const analysis = load(join(ROOT, "lib/saresp/analysis"));
const labels = load(join(ROOT, "lib/saresp/labels"));
const component = (name) => load(join(ROOT, "app/saresp/components", name)).default;
const html = (name, props) => renderToStaticMarkup(React.createElement(component(name), props));
const visibleText = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const APPROVED_WORDING =
  "A variação entre edições é um dado observável que deve ser interpretado no contexto da escola. Isoladamente, ela não explica as causas da mudança nem permite atribuir mérito ou responsabilidade.";

// --- Escolas fictícias: uma acima e outra abaixo da média do recorte, e uma com dado incompleto ---

const raw = (codesc, nomesc, year, medprof, extra = {}) => ({
  year,
  medprof,
  codesc,
  nomesc,
  rede: "Rede Estadual",
  codrmet: "1",
  serieAno: "5º Ano EF",
  periodo: "GERAL",
  componente: "MATEMÁTICA",
  ...extra,
});

const RAW = [
  raw("1", "ESCOLA FICTICIA ALFA", 2024, 260),
  raw("1", "ESCOLA FICTICIA ALFA", 2025, 240),
  raw("2", "ESCOLA FICTICIA BETA", 2024, 150),
  raw("2", "ESCOLA FICTICIA BETA", 2025, 190),
  raw("3", "ESCOLA FICTICIA GAMA", 2025, 205),
];
const EXECUTIVE = analysis.makeExecutiveComparison(RAW);
const BENCHMARK = analysis.buildStateBenchmark(EXECUTIVE);
const rowsOf = (codesc) =>
  analysis.buildSchoolStateComparison(
    EXECUTIVE.filter((row) => row.codesc === codesc),
    BENCHMARK
  );

// Referências da tabela detalhada: a média informada vale para o período dela (GERAL quando nenhum).
const refs = (benchmark, period = "") => ({ status: "ready", byPeriod: new Map([[period || "GERAL", benchmark]]) });

const NO_FILTERS = { school: "", series: "", component: "", period: "", year: "", network: "" };

function loadedViews() {
  const views = [html("StateOverview", { comparison: EXECUTIVE, period: "" })];
  for (const codesc of ["1", "2", "3"]) {
    const rows = rowsOf(codesc);
    views.push(
      html("ResultSummaryCards", { rows: EXECUTIVE.filter((row) => row.codesc === codesc) }),
      html("SchoolVsState", { schoolLabel: "ESCOLA FICTICIA", rows, period: "" }),
      html("EvolutionChart", { rows, period: "" }),
      html("ResultadosEmTexto", { rows, schoolLabel: `ESCOLA FICTICIA ${codesc}`, period: "" }),
      html("ComparisonTable", {
        rows: analysis.makeComparison(RAW.filter((row) => row.codesc === codesc)),
        references: refs(BENCHMARK),
        period: "",
        showNote: false,
        onExport() {},
        onPrint() {},
      })
    );
  }
  views.push(html("UsoResponsavel", {}), html("FonteOficial", {}), html("ContextoImpressao", { school: "ESCOLA FICTICIA", filters: NO_FILTERS }));
  return views;
}

// Termos que o site não pode usar para qualificar escolas ou resultados. Montados por partes para
// que a própria lista não conte como ocorrência numa busca pelo repositório.
const FORBIDDEN = [
  ["escolas que mais", " cresceram"],
  ["escolas que mais", " caíram"],
  ["onde a escola mais", " avançou"],
  ["onde a escola mais", " recuou"],
  ["maior", " alta"],
  ["maiores", " altas"],
  ["maior", " queda"],
  ["maiores", " quedas"],
  ["desta", "que"],
  ["recupera", "ção"],
  ["priori", "dade"],
  ["pontos de", " atenção"],
  ["evolução", " positiva"],
  ["evolução", " negativa"],
  ["pequena", " variação"],
  ["diagnóstico", " automático"],
  ["merece", " investigação"],
  ["regres", "são"],
  ["avan", "ço"],
  ["retro", "cesso"],
  ["satisfa", "tório"],
  ["insufi", "ciente"],
  ["vence", "dor"],
  ["top", " 5"],
  ["top", " 10"],
].map((parts) => parts.join(""));
const ONLY_IN_THE_GUIDANCE = [["rank", "ing"].join(""), ["melh", "or"].join(""), ["pi", "or"].join("")];

function sources() {
  const files = [
    ...readdirSync(join(ROOT, "app/saresp/components")).map((name) => `app/saresp/components/${name}`),
    "app/saresp/page.tsx",
    "app/saresp/layout.tsx",
    "app/saresp/saresp.css",
    "lib/saresp/analysis.ts",
    "lib/saresp/labels.ts",
    "lib/saresp/report.ts",
    "lib/saresp/types.ts",
  ];
  const guidance = labels.RESPONSIBLE_USE_ITEMS;
  return files.map((file) => [file, guidance.reduce((text, item) => text.replaceAll(item, ""), read(file))]);
}

test("the ranking and diagnosis components no longer exist", () => {
  for (const name of ["Rankings.tsx", "Diagnosis.tsx"]) {
    assert.ok(!existsSync(join(ROOT, "app/saresp/components", name)), `${name} should have been removed`);
  }
  for (const name of ["classifySchoolPosition", "classifyVariation", "buildDiagnosis", "buildPriorities", "POSITION_BADGE_CLASS", "VARIATION_THRESHOLD"]) {
    assert.ok(!(name in analysis), `lib/saresp/analysis.ts must not export ${name}`);
  }
});

test("anti-regression: no forbidden ranking or classification wording in the SARESP source code", () => {
  for (const [file, text] of sources()) {
    const lower = text.toLocaleLowerCase("pt-BR");
    for (const phrase of FORBIDDEN) assert.ok(!lower.includes(phrase), `${file} contains "${phrase}"`);
    // A recusa de ranking só pode existir dentro da orientação de uso (já retirada acima).
    for (const word of ONLY_IN_THE_GUIDANCE) {
      assert.doesNotMatch(lower, new RegExp(`(^|[^\\p{L}])${word}`, "u"), `${file} contains "${word}" outside the guidance`);
    }
  }
});

test("anti-regression: no forbidden wording in the rendered views", () => {
  const guidance = labels.RESPONSIBLE_USE_ITEMS;
  for (const view of loadedViews()) {
    const text = guidance.reduce((all, item) => all.replaceAll(item, ""), visibleText(view)).toLocaleLowerCase("pt-BR");
    for (const phrase of FORBIDDEN) assert.ok(!text.includes(phrase), `rendered view contains "${phrase}"`);
    for (const word of ONLY_IN_THE_GUIDANCE) assert.doesNotMatch(text, new RegExp(`(^|[^\\p{L}])${word}`, "u"));
  }
});

test("the overview with no school selected names no school and lists no ranking", () => {
  const overview = html("StateOverview", { comparison: EXECUTIVE, period: "" });
  assert.doesNotMatch(overview, /ESCOLA FICTICIA/);
  assert.doesNotMatch(overview, /Cód\./);
  assert.doesNotMatch(overview, /<ol/);
  // Os gráficos agregados por componente continuam presentes.
  assert.match(overview, /MATEMÁTICA/);
  assert.match(overview, /class="panel chart-panel"/);
});

test("no view colours or marks a school as approved or failed", () => {
  for (const view of loadedViews()) {
    assert.doesNotMatch(view, /class="[^"]*\b(positive|negative|positive-text|negative-text|status|tone-[a-z-]+)\b/);
    assert.doesNotMatch(view, /lucide-(arrow-up-right|arrow-down-right|trending-up|trending-down)[^>]*diff/);
    assert.doesNotMatch(view, /var\(--(teal-dark|danger-dark)\)/);
  }
});

test("a school above and a school below the recorte average are shown the same way", () => {
  const classes = (codesc) =>
    [...html("EvolutionChart", { rows: rowsOf(codesc), period: "" }).matchAll(/(?:class|fill|stroke)="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(classes("1"), classes("2"));
});

test("the individual consultation keeps its official values, tables and chart", () => {
  const rows = rowsOf("2");
  const cards = visibleText(html("ResultSummaryCards", { rows: EXECUTIVE.filter((row) => row.codesc === "2") }));
  assert.match(cards, /150,0/);
  assert.match(cards, /190,0/);
  assert.match(cards, /\+40,0/);

  const comparison = html("SchoolVsState", { schoolLabel: "ESCOLA FICTICIA BETA", rows, period: "" });
  for (const header of ["Escola 2024", "Escola 2025", "Média geral do recorte 2024", "Média geral do recorte 2025", "Escola − média geral do recorte 2025", "Mudança nessa diferença"]) {
    assert.ok(comparison.includes(header), `missing column ${header}`);
  }
  assert.equal((comparison.match(/<th>/g) ?? []).length, (comparison.match(/<td/g) ?? []).length);

  const chart = html("EvolutionChart", { rows, period: "" });
  assert.match(chart, /<svg[^>]*role="img"[^>]*aria-label="MATEMÁTICA: resultados da escola e média geral das escolas do recorte em 2024 e 2025"/);
  assert.match(chart, /Média geral das escolas do recorte/);

  const table = html("ComparisonTable", { rows: analysis.makeComparison(RAW.filter((row) => row.codesc === "2")), references: refs(BENCHMARK), period: "", onExport() {}, onPrint() {} });
  assert.equal((table.match(/<th>/g) ?? []).length, (table.match(/<td/g) ?? []).length);
  assert.match(table, /Exportar CSV/);
  assert.match(table, /ESCOLA FICTICIA BETA/);
});

test("a school with a single year is shown as incomplete, not as a result", () => {
  const cards = visibleText(html("ResultSummaryCards", { rows: EXECUTIVE.filter((row) => row.codesc === "3") }));
  assert.match(cards, /Sem os dois anos nesta seleção\./);
  assert.match(visibleText(html("ResultadosEmTexto", { rows: rowsOf("3"), schoolLabel: "ESCOLA FICTICIA GAMA", period: "" })), /Não há resultado de 2024 nesta seleção/);
});

test("the responsible-use guidance is attributed to Tempo Docente and states the real limitation", () => {
  const guidance = visibleText(html("UsoResponsavel", {}));
  assert.match(guidance, /orientação do Tempo Docente/);
  assert.match(guidance, /contexto de cada escola/);
  // A variação é um dado que se observa; o que ela não faz, sozinha, é explicar causas ou atribuir.
  assert.equal(guidance.split(APPROVED_WORDING).length - 1, 1);
  assert.equal(labels.RESPONSIBLE_USE_ITEMS[1], APPROVED_WORDING);
  assert.doesNotMatch(guidance, /não (mostra|demonstra|permite (medir|observar|comparar))|não (se )?pode (ser )?(medi|observa)/i);
  assert.match(guidance, /não informa quantos estudantes foram avaliados/);
  assert.match(guidance, /não para julgar nem para montar ranking de escolas/);
  assert.doesNotMatch(guidance, /SEDUC/, "the guidance must not be presented as coming from the source");
});

test("the official source block names the base, agency, editions, dates and exact links", () => {
  const block = html("FonteOficial", {});
  const text = visibleText(block);
  for (const expected of ["Proficiência do SARESP por Escola", "Secretaria da Educação do Estado de São Paulo (SEDUC-SP)", "SUPLAN", "2024 e 2025", "30/11/2026", "15/06/2026", "eram idênticos aos publicados no portal", "não se atualiza automaticamente"]) {
    assert.ok(text.includes(expected), `source block is missing ${expected}`);
  }
  const hrefs = [...block.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(hrefs, [
    "https://dados.educacao.sp.gov.br/dataset/profici%C3%AAncia-do-sistema-de-avalia%C3%A7%C3%A3o-de-rendimento-escolar-do-estado-de-s%C3%A3o-paulo-saresp-60",
    "https://dados.educacao.sp.gov.br/dicionario-de-dados-proficiencia-saresp",
  ]);
  assert.equal((block.match(/target="_blank" rel="noopener noreferrer"/g) ?? []).length, 2);
});

test("the report composes the guidance and the source exactly once, outside the loading states", () => {
  const report = read("app/saresp/components/SarespReport.tsx");
  assert.equal((report.match(/<UsoResponsavel \/>/g) ?? []).length, 1);
  assert.equal((report.match(/<FonteOficial \/>/g) ?? []).length, 1);
  for (const name of ["ResultSummaryCards", "SchoolVsState", "EvolutionChart", "ResultadosEmTexto", "ComparisonTable", "StateOverview", "Filters"]) {
    assert.match(report, new RegExp(`<${name}[\\s>]`), `${name} is no longer composed`);
  }
  assert.doesNotMatch(report, /public\/data\/saresp\.|arquivos JSON/);
});

async function render(path) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `saresp-${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} }
  );
}

const CSS = () => read("app/saresp/saresp.css").replace(/\r\n/g, "\n");

test("keyboard focus stays visible: nothing removes the outline and the active suggestion is ringed", () => {
  const css = CSS();
  assert.doesNotMatch(css, /outline:\s*(0|none)\b/);
  assert.doesNotMatch(css, /outline-(width|style):\s*(0|none)\b/);
  assert.match(css, /\.combobox-option\.is-active \{[^}]*outline: 3px solid var\(--color-focus\);\s*outline-offset: -3px;/);
  const globals = read("app/globals.css").replace(/\r\n/g, "\n");
  assert.match(globals, /:focus-visible \{\s*outline: 3px solid var\(--color-focus\);/);
});

test("the explanatory notes keep their text in a single block, so narrow screens do not split the label", () => {
  const sources = read("app/saresp/components/SarespReport.tsx") + read("app/saresp/components/StateOverview.tsx");
  const notes = [...sources.matchAll(/<p className="(?:scope-note|overview-hint)">([\s\S]*?)<\/p>/g)].map((match) => match[1]);
  assert.ok(notes.length >= 7);
  for (const note of notes) assert.match(note.trim(), /^<[A-Za-z]+ size=\{17\} \/>\s*<span>[\s\S]*<\/span>$/);
});

test("the text summary names the school and period and stays descriptive in every scenario", () => {
  for (const codesc of ["1", "2", "3"]) {
    const text = visibleText(html("ResultadosEmTexto", { rows: rowsOf(codesc), schoolLabel: `ESCOLA HOMONIMA — Cód. ${codesc}`, period: "TARDE" }));
    assert.match(text, new RegExp(`Escola: ESCOLA HOMONIMA — Cód\\. ${codesc}\\. Período considerado: tarde\\.`));
    assert.doesNotMatch(text, /mérito|responsab|porque|devido|causa|acima|abaixo|melhor|pior|evolu|queda|avan[çc]/i);
  }
  const above = visibleText(html("ResultadosEmTexto", { rows: rowsOf("1"), schoolLabel: "A", period: "" }));
  const below = visibleText(html("ResultadosEmTexto", { rows: rowsOf("2"), schoolLabel: "B", period: "" }));
  assert.match(above, /2024: 260,0 pontos; 2025: 240,0 pontos\. Diferença entre as edições: -20,0 pontos\./);
  assert.match(below, /2024: 150,0 pontos; 2025: 190,0 pontos\. Diferença entre as edições: \+40,0 pontos\./);
  // Mesma estrutura de frase para quem está acima e para quem está abaixo da média do recorte.
  const shape = (text) => text.replace(/Escola: [AB]/, "Escola").replace(/[+-]?\d+(,\d)?/g, "N");
  assert.equal(shape(above), shape(below));
});

test("the text summary shows the same numbers as the comparison table", () => {
  const rows = rowsOf("2");
  const text = visibleText(html("ResultadosEmTexto", { rows, schoolLabel: "B", period: "" }));
  const table = visibleText(html("SchoolVsState", { schoolLabel: "B", rows, period: "" }));
  for (const value of text.match(/[+-]?\d+,\d/g)) assert.ok(table.includes(value), `table is missing ${value}`);
});

test("without JavaScript the results are not loaded (known limitation, not full support)", async () => {
  const page = await (await render("/saresp")).text();
  const markup = page.slice(page.indexOf("<body")).replace(/<script\b[\s\S]*?<\/script>/g, "");
  assert.match(markup, /Carregando dados do SARESP/);
  assert.doesNotMatch(markup, /class="summary-card|class="result-text-list|id="school-search"/);
});

test("without JavaScript, /saresp still delivers the guidance, the source link and neutral metadata", async () => {
  const response = await render("/saresp");
  assert.equal(response.status, 200);
  const page = await response.text();
  const markup = page.slice(page.indexOf("<body")).replace(/<script\b[\s\S]*?<\/script>/g, "");

  assert.equal((markup.match(/id="saresp-uso-titulo"/g) ?? []).length, 1);
  assert.equal((markup.match(/id="saresp-fonte-titulo"/g) ?? []).length, 1);
  for (const item of labels.RESPONSIBLE_USE_ITEMS) assert.equal(markup.split(item).length - 1, 1, `guidance item should appear once: ${item}`);
  assert.match(markup, /href="https:\/\/dados\.educacao\.sp\.gov\.br\/dataset\//);
  assert.match(markup, /Fonte oficial/);
  assert.match(page, /<link rel="canonical" href="https:\/\/tempodocente\.com\.br\/saresp"/);
  const description = page.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
  assert.match(description, /fonte oficial/);
  assert.doesNotMatch(description, /benchmark|gap|diagnóstico/i);
});

test("responsive rules exist for the new blocks and the old classification styles are gone", () => {
  const css = read("app/saresp/saresp.css");
  assert.match(css, /grid-template-columns: repeat\(auto-fit, minmax\(min\(260px, 100%\), 1fr\)\)/);
  for (const selector of [".responsible-panel", ".source-panel", ".result-text-list"]) assert.ok(css.includes(selector));
  assert.doesNotMatch(css, /\.ranking|\.tone-|\.status|\.positive|\.negative|\.diagnos/);
});

// --- Redação aprovada ----------------------------------------------------------------------------

// As formulações anteriores, montadas por partes para a própria lista não contar como ocorrência.
const PREVIOUS_WORDINGS = [
  ["é um dado observável e deve ser ", "interpretada"],
  ["deve ser ", "interpretada no contexto"],
  ["não mostra, por si só, ", "melhora ou piora"],
].map((parts) => parts.join(""));

test("the approved wording is the only one about the change between editions", () => {
  const texts = [...sources().map(([file]) => [file, read(file)]), ["README.md", read("README.md")]];
  for (const [file, text] of texts) {
    for (const previous of PREVIOUS_WORDINGS) assert.ok(!text.includes(previous), `${file} still has "${previous}"`);
    assert.doesNotMatch(text, /(evolu[çc][ãa]o|varia[çc][ãa]o)[^.\n]{0,80}n[ãa]o (se )?(pode|consegue)[^.\n]{0,40}(observ|medi|ver)/i, file);
  }
  assert.equal(read("README.md").split(APPROVED_WORDING).length - 1, 1);
  assert.doesNotMatch(APPROVED_WORDING, /SEDUC/);
});

// --- Média sempre qualificada e comparação por período --------------------------------------------

const QUALIFIER = /^s? (do mesmo período|do próprio período|geral|das escolas do recorte|simples|oficial|da manhã|da tarde|da noite|da proficiência|desse mesmo turno)/;
function unqualifiedMeans(text) {
  return [...text.matchAll(/m[ée]dia/giu)].map((match) => text.slice(match.index + match[0].length, match.index + match[0].length + 30)).filter((after) => !QUALIFIER.test(after));
}

test("no view says just \"average\": every mention tells which one", () => {
  for (const period of ["", "MANHÃ", "TARDE", "NOITE"]) {
    const rows = rowsOf("2");
    const texts = [
      html("StateOverview", { comparison: EXECUTIVE, period }),
      html("StateOverview", { comparison: [], period }),
      html("SchoolVsState", { schoolLabel: "B", rows, period }),
      html("SchoolVsState", { schoolLabel: "B", rows: [], period }),
      html("EvolutionChart", { rows, period }),
      html("EvolutionChart", { rows: [], period }),
      html("ResultadosEmTexto", { rows, schoolLabel: "B", period }),
      html("ComparisonTable", { rows: analysis.makeComparison(RAW), references: refs(BENCHMARK, period), period, onExport() {}, onPrint() {} }),
    ].map((markup) => `${visibleText(markup)} ${[...markup.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]).join(" ")}`);
    texts.push(labels.BENCHMARK_METHODOLOGY, labels.comparisonScopeNote(period), labels.benchmarkLabels(period).long, labels.benchmarkLabels(period).short);
    // A cautela se refere à média já nomeada ao lado dela.
    for (const text of texts) assert.deepEqual(unqualifiedMeans(text.replaceAll(labels.REDUCED_BASE_NOTICE, "")), [], text.slice(0, 120));
  }
  // O relatório principal monta frases próprias: o código dele não escreve a palavra solta.
  const report = read("app/saresp/components/SarespReport.tsx").replace(/\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  assert.deepEqual(unqualifiedMeans(report), []);
});

test("each period has its own reference name", () => {
  assert.deepEqual(labels.benchmarkLabels(""), { short: "Média geral do recorte", long: "média geral das escolas do recorte" });
  assert.deepEqual(labels.benchmarkLabels("GERAL"), labels.benchmarkLabels(""));
  assert.deepEqual(labels.benchmarkLabels("MANHÃ"), { short: "Média da manhã no recorte", long: "média das escolas do recorte no período da manhã" });
  assert.equal(new Set(["", "MANHÃ", "TARDE", "NOITE"].map((period) => labels.benchmarkLabels(period).long)).size, 4);
  const text = visibleText(html("ResultadosEmTexto", { rows: rowsOf("2"), schoolLabel: "B", period: "TARDE" }));
  assert.match(text, /Período considerado: tarde\./);
  assert.match(text, /Diferença para a média das escolas do recorte no período da tarde: /);
});

test("without a period filter the detailed table compares each row with its own period", () => {
  const rawRows = [...RAW, raw("2", "ESCOLA FICTICIA BETA", 2025, 120, { periodo: "TARDE" }), raw("3", "ESCOLA FICTICIA GAMA", 2025, 100, { periodo: "TARDE" })];
  const afternoonBenchmark = analysis.buildStateBenchmark(analysis.makeExecutiveComparison(rawRows.filter((row) => row.periodo === "TARDE")));
  const detailed = analysis.makeComparison(rawRows.filter((row) => row.codesc === "2"));
  const references = { status: "ready", byPeriod: new Map([["GERAL", BENCHMARK], ["TARDE", afternoonBenchmark]]) };
  const table = html("ComparisonTable", { rows: detailed, references, period: "", onExport() {}, onPrint() {} });
  const lines = [...table.matchAll(/<tr>(.*?)<\/tr>/g)].map((match) => visibleText(match[1]));
  const general = lines.find((line) => line.includes("GERAL") && line.includes("ESCOLA"));
  const afternoon = lines.find((line) => line.includes("TARDE"));
  // GERAL: média de 240, 190 e 205. TARDE: média de 120 e 100.
  assert.match(general, /211,7 Média geral 3 escolas com dados -21,7\s*$/);
  assert.match(afternoon, /110,0 Média da tarde 2 escolas com dados \+10,0\s*$/);
  const text = visibleText(table);
  assert.doesNotMatch(text, /Não comparado|só as linhas GERAL/);
  assert.match(text, /Média do mesmo período no recorte 2025/);
  assert.match(text, /Escola − média do mesmo período no recorte 2025/);
  assert.doesNotMatch(text, /Média geral do recorte 2025/);
  assert.match(text, /cada linha é comparada com a média das escolas do recorte no mesmo período da linha/);

  const turn = visibleText(html("ComparisonTable", { rows: detailed.filter((row) => row.periodo === "TARDE"), references: refs(afternoonBenchmark, "TARDE"), period: "TARDE", onExport() {}, onPrint() {} }));
  assert.match(turn, /Média da tarde no recorte 2025/);
  assert.match(turn, /Cada linha é comparada com a média das escolas do recorte no período da tarde\./);
  assert.match(turn, /110,0\s+2 escolas com dados\s+\+10,0/);
});

test("the published per-period summaries are each school's values of that period only", () => {
  const index = JSON.parse(read("public/data/saresp/schools-index.json"));
  const files = { "MANHÃ": "executive-manha.json", TARDE: "executive-tarde.json", NOITE: "executive-noite.json" };
  const published = Object.fromEntries(
    Object.entries(files).map(([period, file]) => [
      period,
      new Map(JSON.parse(read(`public/data/saresp/${file}`)).map((row) => [`${row.codesc}|${row.serieAno}|${row.componente}`, row])),
    ])
  );
  const checked = { "MANHÃ": 0, TARDE: 0, NOITE: 0 };
  const problems = [];
  for (const entry of index) {
    for (const row of JSON.parse(read(`public/data/saresp/schools/${entry.codesc}.json`))) {
      if (!(row.periodo in files)) continue;
      const value = published[row.periodo].get(`${entry.codesc}|${row.serieAno}|${row.componente}`)?.[`prof${row.year}`];
      if (value !== row.medprof) problems.push(`${row.periodo} ${entry.codesc}`);
      checked[row.periodo]++;
    }
  }
  assert.deepEqual(problems.slice(0, 5), []);
  for (const [period, count] of Object.entries(checked)) assert.ok(count > 0, period);
});

// --- Legendas que não dependem de cor -------------------------------------------------------------

test("the line chart legend names each line style and draws it", () => {
  const chart = html("EvolutionChart", { rows: rowsOf("2"), period: "" });
  const legend = chart.match(/<ul class="chart-legend">(.*?)<\/ul>/)[1];
  const items = [...legend.matchAll(/<li>(.*?)<\/li>/g)].map((match) => match[1]);
  assert.equal(items.length, 2);
  assert.match(visibleText(items[0]), /Escola: linha contínua com pontos/);
  assert.match(visibleText(items[1]), /Média geral das escolas do recorte: linha tracejada/);
  assert.match(items[0], /<circle /);
  assert.doesNotMatch(items[0], /stroke-dasharray/);
  assert.match(items[1], /stroke-dasharray="5 4"/);
  // No desenho, só a referência é tracejada.
  const drawing = chart.match(/<svg width="560".*?<\/svg>/)[0];
  const lines = [...drawing.matchAll(/<line [^>]*>/g)].map((match) => match[0]);
  assert.ok(lines.some((line) => line.includes("stroke-dasharray")));
  assert.ok(lines.some((line) => !line.includes("stroke-dasharray")));
});

test("the bar chart legend says which bar is which, by fill and position", () => {
  const overview = html("StateOverview", { comparison: EXECUTIVE, period: "" });
  const legend = overview.match(/<ul class="chart-legend">(.*?)<\/ul>/)[1];
  assert.match(visibleText(legend), /2024: barra cheia, à esquerda\s+2025: barra listrada, à direita/);
  assert.match(legend, /<pattern id="saresp-listras-0-legenda"/);
  assert.match(legend, /fill="url\(#saresp-listras-0-legenda\)"/);
  const source = read("app/saresp/components/Charts.tsx");
  assert.match(source, /<Bar dataKey="prof2024" name="2024" fill=\{COLOR_2024\}/);
  assert.match(source, /<Bar dataKey="prof2025" name="2025" fill=\{`url\(#\$\{patternId\}\)`\}/);
  assert.match(source, /<Hatch id=\{patternId\} \/>/);
  assert.doesNotMatch(source, /<Legend/);
  assert.doesNotMatch(CSS(), /\.slope-dot/);
});

// --- Contexto impresso ----------------------------------------------------------------------------

test("the printed context names the school, the period and the rest of the cut", () => {
  const block = html("ContextoImpressao", { school: "ESCOLA FICTICIA — Cód. 1", filters: { ...NO_FILTERS, period: "TARDE", network: "Rede Estadual" } });
  const text = visibleText(block);
  for (const expected of ["Recorte consultado", "ESCOLA FICTICIA — Cód. 1", "Período tarde", "Série/ano todos", "Componente todos", "Ano 2024 e 2025", "Rede Rede Estadual"]) {
    assert.ok(text.replace(/\s+/g, " ").includes(expected), `missing ${expected}: ${text}`);
  }
  const everyPeriod = visibleText(html("ContextoImpressao", { school: "x", filters: NO_FILTERS }));
  assert.match(everyPeriod, /Período Todos\. Resumo e gráficos: resultado geral\. Comparação detalhada: cada linha usa a média do próprio período\./);
  assert.match(read("app/saresp/components/SarespReport.tsx"), /<ContextoImpressao school=\{consultedSchool\} filters=\{filters\} \/>/);
});

// --- M59: nenhum número junta anos escolares diferentes ---------------------------------------

const GRADES = ["2º Ano EF", "5º Ano EF", "9º Ano EF"];
const standalone = (value) => new RegExp(`(?<![\\d.,])${value.replace(".", "\\.")}(?![\\d])`);

test("the overview shows each grade on its own and no figure combining them", () => {
  // Médias por série: 100/110, 200/210 e 300/320. A junção das três daria 200,0 e 213,3.
  const rows = analysis.makeExecutiveComparison(
    GRADES.flatMap((serieAno, i) => [raw(`g${i}`, "ESCOLA FICTICIA", 2024, 100 * (i + 1), { serieAno }), raw(`g${i}`, "ESCOLA FICTICIA", 2025, 100 * (i + 1) + (i === 2 ? 20 : 10), { serieAno })])
  );
  const markup = html("StateOverview", { comparison: rows, period: "" });
  const text = visibleText(markup);
  assert.match(text, /Resultados por ano\/série/);
  assert.doesNotMatch(text, standalone("213,3"));
  assert.doesNotMatch(text, /→|pts/);
  assert.doesNotMatch(markup, /chart-stat/);
  for (const grade of GRADES) assert.ok(text.includes(grade), grade);
  for (const value of ["100,0", "110,0", "200,0", "210,0", "300,0", "320,0"]) assert.match(text, standalone(value));
  assert.equal((text.match(/(?<![\d.,])200,0(?!\d)/g) ?? []).length, 1, "200,0 appears once: the 5th grade value, not a combined one");
});

test("with the published data, the combined cross-grade averages are gone and the grade values remain", () => {
  const rows = JSON.parse(read("public/data/saresp/executive.json")).map((row) => analysis.withVariation(row));
  const text = visibleText(html("StateOverview", { comparison: rows, period: "" }));
  const benchmark = analysis.buildStateBenchmark(rows);
  for (const componente of [...new Set(rows.map((row) => row.componente))]) {
    for (const year of [2024, 2025]) {
      const combined = analysis.formatNumber(analysis.average(rows.filter((row) => row.componente === componente).map((row) => row[`prof${year}`])));
      assert.doesNotMatch(text, standalone(combined), `${componente} ${year} combined ${combined}`);
    }
  }
  for (const entry of benchmark.values()) {
    for (const year of [2024, 2025]) {
      assert.ok(text.includes(`${analysis.formatNumber(entry[`prof${year}`])} ${labels.schoolsWithData(entry[`schoolCount${year}`])}`), `${entry.serieAno} ${entry.componente} ${year}`);
    }
  }
});

test("no source keeps a cross-grade aggregate", () => {
  const charts = read("app/saresp/components/Charts.tsx");
  assert.doesNotMatch(charts, /average\(|chart-stat|avg20/);
  assert.match(charts, /groupAverage\(rows, "serieAno"\)/);
  assert.doesNotMatch(CSS(), /chart-stat/);
  for (const file of ["SarespReport", "SchoolVsState", "EvolutionChart", "ComparisonTable", "ResultadosEmTexto", "StateOverview"]) {
    assert.doesNotMatch(read(`app/saresp/components/${file}.tsx`), /average\(|groupAverage/, file);
  }
  // A referência do recorte é sempre por série e componente.
  assert.match(read("lib/saresp/analysis.ts"), /const key = \[row\.serieAno, row\.componente\]\.join\("\|"\);/);
});

// --- M60: toda média diz de quantas escolas vem ------------------------------------------------

// n escolas no período escolhido, no 9º ano; mais uma escola sem 2025 e outra de outra série.
function scenario(n, { period = "", extras = true } = {}) {
  const periodo = period || "GERAL";
  const base = { serieAno: "9º Ano EF", periodo };
  const rows = Array.from({ length: n }, (_, i) => [raw(`s${i}`, `ESCOLA ${i}`, 2024, 200 + i, base), raw(`s${i}`, `ESCOLA ${i}`, 2025, 210 + i, base)]).flat();
  if (extras) rows.push(raw("so2024", "ESCOLA SO 2024", 2024, 240, base), raw("outra", "ESCOLA OUTRA SERIE", 2024, 150, { serieAno: "5º Ano EF", periodo }));
  const executive = analysis.makeExecutiveComparison(rows);
  const benchmark = analysis.buildStateBenchmark(executive);
  const school = executive.filter((row) => row.codesc === "s0");
  return { executive, benchmark, rows: analysis.buildSchoolStateComparison(school, benchmark), detailed: analysis.makeComparison(rows.filter((row) => row.codesc === "s0")) };
}

function views(data, period) {
  return {
    overview: html("StateOverview", { comparison: data.executive, period }),
    comparison: html("SchoolVsState", { schoolLabel: "ESCOLA 0", rows: data.rows, period }),
    chart: html("EvolutionChart", { rows: data.rows, period }),
    narrative: html("ResultadosEmTexto", { rows: data.rows, schoolLabel: "ESCOLA 0", period }),
    table: html("ComparisonTable", { rows: data.detailed, references: refs(data.benchmark, period), period, onExport() {}, onPrint() {} }),
  };
}

test("every view states the exact number of schools behind each average, for every period", () => {
  for (const period of ["", "MANHÃ", "TARDE", "NOITE"]) {
    for (const n of [1, 3, 5]) {
      // 2024: n escolas com os dois anos mais uma só com 2024; 2025: só as n.
      const all = Object.fromEntries(Object.entries(views(scenario(n, { period }), period)).map(([name, markup]) => [name, visibleText(markup).replace(/\s+/g, " ")]));
      const y2024 = labels.schoolsWithData(n + 1);
      const y2025 = labels.schoolsWithData(n);
      for (const [name, text] of Object.entries(all)) {
        const where = `${name} ${period || "geral"} n=${n}`;
        assert.ok(text.includes(y2025), `${where}: ${y2025}`);
        if (name !== "table") assert.ok(text.includes(y2024), `${where}: ${y2024}`);
        assert.doesNotMatch(text, /\bn ?= ?\d/, where);
      }
      assert.match(all.narrative, new RegExp(`pontos em 2024 \\(${y2024}\\) e [+-]?\\d+,\\d pontos em 2025 \\(${y2025}\\)\\.`));
      assert.match(all.chart, new RegExp(`9º Ano EF — [^:]+: 2024, ${y2024}; 2025, ${y2025}\\.`));
      assert.ok(all.comparison.indexOf(y2024) < all.comparison.indexOf(y2025), "2024 count comes in the 2024 column");
    }
  }
  assert.match(visibleText(views(scenario(1, { extras: false }), "").narrative), /\(1 escola com dados\)/);
});

test("every average cell has its base next to it", () => {
  const data = scenario(4);
  const all = views(data, "");
  const cells = (markup) => [...markup.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((match) => match[1]);
  const [comparison] = [cells(all.comparison)];
  // Colunas 6 e 7 da comparação são as médias de 2024 e 2025.
  for (const index of [5, 6]) assert.match(comparison[index], /class="mean-base">[^<]*escolas? com dados/);
  assert.match(cells(all.table)[8], /class="mean-base">4 escolas com dados/);
  for (const cell of cells(all.overview)) assert.match(cell, /class="mean-base">/);
});

test("the confirmed night case carries the caution on screen, in text and in accessible content", () => {
  for (const n of [1, 2, 3]) {
    const all = views(scenario(n, { period: "NOITE", extras: false }), "NOITE");
    // A tabela detalhada mostra só a média de 2025, que não é o caso confirmado.
    for (const [name, markup] of Object.entries(all)) {
      assert.equal(visibleText(markup).includes(labels.REDUCED_BASE_NOTICE), name !== "table", `${name} n=${n}`);
    }
  }
  // Mesmo número de escolas em outro turno: a contagem aparece, a cautela não (sem corte automático).
  for (const period of ["", "MANHÃ", "TARDE"]) {
    for (const markup of Object.values(views(scenario(3, { period, extras: false }), period))) {
      assert.ok(!visibleText(markup).includes(labels.REDUCED_BASE_NOTICE), period);
    }
  }
  const { chart, overview } = views(scenario(3, { period: "NOITE", extras: false }), "NOITE");
  const id = chart.match(/<svg[^>]*aria-describedby="([^"]+)"/)[1];
  assert.match(chart, new RegExp(`<ul class="mean-bases" id="${id}">`));
  assert.match(overview, /<caption>Média da noite no recorte e escolas com dados<\/caption>/);
  assert.match(overview, /<th scope="row">9º Ano EF<\/th>/);
});

test("a year without any school says so instead of showing a number", () => {
  const night = analysis.makeExecutiveComparison([1, 2, 3].map((i) => raw(`n${i}`, "ESCOLA", 2024, 200 + i, { serieAno: "9º Ano EF", periodo: "NOITE" })));
  const text = visibleText(html("StateOverview", { comparison: night, period: "NOITE" })).replace(/\s+/g, " ");
  assert.match(text, /202,0 3 escolas com dados Base reduzida; interprete esta média com cautela\. — nenhuma escola com dados/);
});

test("the text summary stays coherent in every period, one or two years and incomplete data", () => {
  const cases = [
    ["", 2], ["MANHÃ", 2], ["TARDE", 1], ["NOITE", 3], ["NOITE", 1], ["", 40],
  ];
  for (const [period, n] of cases) {
    const data = scenario(n, { period, extras: false });
    const text = visibleText(html("ResultadosEmTexto", { rows: data.rows, schoolLabel: "ESCOLA 0", period })).replace(/\s+/g, " ");
    const [row] = data.rows;
    assert.ok(text.includes(`2024: ${analysis.formatNumber(row.prof2024)} pontos; 2025: ${analysis.formatNumber(row.prof2025)} pontos.`), text);
    assert.ok(text.includes(`${analysis.formatSigned(row.gap2024)} pontos em 2024 (${labels.schoolsWithData(n)})`), text);
    assert.ok(text.includes(labels.benchmarkLabels(period).long), text);
    assert.doesNotMatch(text.replaceAll(labels.REDUCED_BASE_NOTICE, ""), /mérito|responsab|porque|devido|causa|melhor|pior|melhora|queda|avan[çc]|acima|abaixo/i);
    assert.equal(text.includes(labels.REDUCED_BASE_NOTICE), period === "NOITE");
  }
  const single = analysis.makeExecutiveComparison([raw("u", "ESCOLA", 2024, 200), raw("v", "ESCOLA", 2024, 220), raw("v", "ESCOLA", 2025, 230)]);
  const bench = analysis.buildStateBenchmark(single);
  const text = visibleText(html("ResultadosEmTexto", { rows: analysis.buildSchoolStateComparison(single.filter((row) => row.codesc === "u"), bench), schoolLabel: "U", period: "" })).replace(/\s+/g, " ");
  assert.match(text, /Não há resultado de 2025 nesta seleção/);
  assert.match(text, /-10,0 pontos em 2024 \(2 escolas com dados\)\./);
  assert.doesNotMatch(text, /em 2025 \(/);
});

test("published data: every count equals the schools that have that value, and the night case is still three", () => {
  const files = { "": ["executive.json", "GERAL"], "MANHÃ": ["executive-manha.json", "MANHÃ"], TARDE: ["executive-tarde.json", "TARDE"], NOITE: ["executive-noite.json", "NOITE"] };
  const index = JSON.parse(read("public/data/saresp/schools-index.json"));
  const schools = new Map();
  for (const entry of index) {
    for (const row of JSON.parse(read(`public/data/saresp/schools/${entry.codesc}.json`))) {
      for (const network of ["", entry.rede]) {
        const key = `${row.periodo}|${network}|${row.serieAno}|${row.componente}|${row.year}`;
        if (!schools.has(key)) schools.set(key, new Set());
        schools.get(key).add(entry.codesc);
      }
    }
  }
  const problems = [];
  let checked = 0;
  for (const [period, [file, periodo]] of Object.entries(files)) {
    const rows = JSON.parse(read(`public/data/saresp/${file}`));
    for (const network of ["", "Rede Estadual", "Rede Municipal"]) {
      const benchmark = analysis.buildStateBenchmark(rows.filter((row) => !network || row.rede === network).map((row) => analysis.withVariation(row)));
      for (const entry of benchmark.values()) {
        for (const year of [2024, 2025]) {
          const expected = schools.get(`${periodo}|${network}|${entry.serieAno}|${entry.componente}|${year}`)?.size ?? 0;
          if (entry[`schoolCount${year}`] !== expected) problems.push(`${period} ${network} ${entry.serieAno} ${year}: ${entry[`schoolCount${year}`]} != ${expected}`);
          checked++;
        }
      }
    }
  }
  assert.deepEqual(problems.slice(0, 5), []);
  assert.ok(checked > 100);
  for (const { period, serieAno, year } of labels.CONFIRMED_REDUCED_BASES) {
    for (const componente of ["LÍNGUA PORTUGUESA", "MATEMÁTICA"]) assert.equal(schools.get(`${period}||${serieAno}|${componente}|${year}`).size, 3);
  }
});

test("on narrow screens the chart tooltip stays inside the chart, without forcing styles over the library", () => {
  const css = CSS();
  assert.doesNotMatch(css, /!important/);
  const charts = read("app/saresp/components/Charts.tsx");
  // A mesma largura de corte das regras de tela estreita do CSS.
  assert.match(css, /@media \(max-width: 820px\) \{/);
  assert.match(charts, /const NARROW_QUERY = "\(max-width: 820px\)";/);
  // Posição fixa no canto e sem animação, pedidas à biblioteca só em tela estreita.
  assert.match(charts, /const narrowTooltipProps = \{ position: \{ x: 0, y: 0 \}, isAnimationActive: false \};/);
  assert.match(charts, /<Tooltip\s+\{\.\.\.\(narrow \? narrowTooltipProps : \{\}\)\}/);
  assert.match(charts, /const narrow = useNarrowScreen\(\);/);
  assert.match(charts, /query\.addEventListener\("change", onChange\);/);
  assert.equal((charts.match(/<Tooltip/g) ?? []).length, 1);
  assert.doesNotMatch(charts.slice(charts.indexOf("<Tooltip")), /\n\s+(position|isAnimationActive)=/);
  assert.match(charts, /maxWidth: "min\(220px, 42vw\)"/);
});

// --- Atribuição dos cálculos (M61) -----------------------------------------------------------------

const NOTE =
  "Diferenças em pontos e variações percentuais são calculadas pelo Tempo Docente com base nos valores oficiais das edições consultadas.";
const occurrences = (text, part) => text.split(part).length - 1;
const headerCells = (markup) => [...markup.matchAll(/<th(?: [^>]*)?>(.*?)<\/th>/g)].map((match) => visibleText(match[1]).trim());

function differenceViews(codesc, period = "") {
  const rows = rowsOf(codesc);
  const detailed = analysis.makeComparison(RAW.filter((row) => row.codesc === codesc));
  const table = (showNote) => html("ComparisonTable", { rows: detailed, references: refs(BENCHMARK, period), period, showNote, onExport() {}, onPrint() {} });
  return {
    summary: html("ResultSummaryCards", { rows: EXECUTIVE.filter((row) => row.codesc === codesc) }),
    comparison: html("SchoolVsState", { schoolLabel: "ESCOLA FICTICIA", rows, period }),
    chart: html("EvolutionChart", { rows, period }),
    narrative: html("ResultadosEmTexto", { rows, schoolLabel: "ESCOLA FICTICIA", period }),
    table: table(false),
    tableWithNote: table(true),
  };
}

test("the calculation note uses the approved wording, as visible text", () => {
  assert.equal(labels.DERIVED_NOTE, NOTE);
  assert.doesNotMatch(NOTE, /SEDUC/);
  const markup = html("NotaCalculos", {});
  assert.match(markup, new RegExp(`^<p class="scope-note derived-note" id="${labels.DERIVED_NOTE_ID}"><svg [^>]*aria-hidden="true"[^>]*>.*</svg><span>${NOTE}</span></p>$`));
  assert.doesNotMatch(markup, / title=| hidden=|sr-only|tooltip/);
  const css = CSS();
  assert.doesNotMatch(css, /\.derived-note[^{]*\{[^}]*(display: none|visibility: hidden|font-size: [0-9]px|opacity)/);
  assert.match(css, /\.derived-note \{\n {2}color: var\(--soft-ink\);\n\}/);
});

test("each consultation shows the note once, next to the first differences, and the tables point to it", () => {
  for (const codesc of ["1", "2", "3"]) {
    const views = differenceViews(codesc);
    // Uma escola: a nota abre o resumo; a tabela detalhada não repete.
    assert.equal(occurrences(views.summary, NOTE), 1);
    assert.ok(views.summary.indexOf(NOTE) < views.summary.indexOf("summary-grid"), "note comes before the cards");
    for (const name of ["comparison", "chart", "narrative", "table"]) assert.equal(occurrences(views[name], NOTE), 0, name);
    // Várias escolas: a tabela detalhada é a única com diferenças e leva a nota antes dela.
    assert.equal(occurrences(views.tableWithNote, NOTE), 1);
    assert.ok(views.tableWithNote.indexOf(NOTE) < views.tableWithNote.indexOf("<table"));
    for (const name of ["summary", "comparison", "narrative", "table"]) {
      assert.match(views[name], new RegExp(`aria-describedby="${labels.DERIVED_NOTE_ID}"`), `${name} ${codesc}`);
    }
  }
  const report = read("app/saresp/components/SarespReport.tsx");
  assert.match(report, /showNote=\{!isSingleSchool\}/);
  assert.match(report, /\{isSingleSchool && \(\s*<>\s*<ResultSummaryCards /);
  // A visão geral não mostra diferenças e por isso não leva a nota.
  const overview = html("StateOverview", { comparison: EXECUTIVE, period: "" });
  assert.equal(occurrences(overview, NOTE), 0);
  assert.doesNotMatch(visibleText(overview), /Diferença|Variação|Mudança/);
});

test("no derived difference is shown under an ambiguous or official-looking label", () => {
  for (const codesc of ["1", "2", "3"]) {
    for (const period of ["", "TARDE"]) {
      const views = differenceViews(codesc, period);
      const reference = labels.benchmarkLabels(period).short.toLowerCase();
      for (const [name, markup] of Object.entries(views)) {
        for (const cell of headerCells(markup)) {
          assert.doesNotMatch(cell, /^(Diferença|Diferenca|Variação|Evolução|Status|Situação)$/, `${name}: ${cell}`);
          assert.doesNotMatch(cell, /oficial|SEDUC/i, `${name}: ${cell}`);
        }
        assert.doesNotMatch(visibleText(markup), /Variação|Evolução|diferença oficial/i, name);
      }
      assert.ok(headerCells(views.table).includes("Diferença calculada pelo Tempo Docente (pontos)"));
      const compared = headerCells(views.comparison);
      for (const header of [
        "Diferença da escola entre edições (pontos)",
        `Diferença da ${reference} entre edições (pontos)`,
        "Mudança nessa diferença (pontos)",
      ]) {
        assert.ok(compared.includes(header), header);
      }
      assert.match(views.summary, /<small>Diferença em pontos<\/small>/);
      assert.match(visibleText(views.narrative), /As diferenças deste bloco são cálculos do Tempo Docente\./);
      // A explicação do número com sinal só aparece quando há diferença desenhada.
      const drawn = rowsOf(codesc).some((row) => Number.isFinite(row.diff));
      assert.equal(/Número com sinal, à direita: diferença da escola entre as duas edições, em pontos\./.test(visibleText(views.chart)), drawn, codesc);
      assert.equal(/class="slope-label-diff"/.test(views.chart), drawn, codesc);
      assert.doesNotMatch(views.chart, />-(<!-- -->)? ?pts</);
    }
  }
});

test("a school without both years gets no signed number and no dash in its place on the chart", () => {
  assert.ok(rowsOf("2").some((row) => Number.isFinite(row.diff)), "fixture with both years");
  assert.ok(rowsOf("3").every((row) => !Number.isFinite(row.diff)), "fixture with a single year");
  const single = html("EvolutionChart", { rows: rowsOf("3"), period: "" });
  assert.doesNotMatch(single, /slope-label-diff|slope-diff-note/);
  assert.doesNotMatch(visibleText(single), /(^|\s)- pts/);
  assert.match(html("EvolutionChart", { rows: rowsOf("2"), period: "" }), /class="slope-label-diff"[^>]*>\+40,0/);
});

test("the summary cards are wide enough for their three columns and wrap instead of overflowing", () => {
  const css = CSS();
  assert.match(css, /\.summary-grid \{[^}]*grid-template-columns: repeat\(auto-fit, minmax\(min\(280px, 100%\), 1fr\)\);/);
  assert.match(css, /\.compare-values \{[^}]*flex-wrap: wrap;/);
  assert.match(css, /\.compare-values > div:last-child \{\n {2}flex: 1 1 0;\n\}/);
});

test("the README separates official values from Tempo Docente calculations", () => {
  const readme = read("README.md").replace(/\s+/g, " ");
  const section = readme.slice(readme.indexOf("### Valores oficiais e cálculos do Tempo Docente"), readme.indexOf("### Variação percentual no CSV"));
  assert.ok(section.length > 200, "section is present");
  for (const part of [
    "Vem da fonte",
    "Calculado pelo Tempo Docente",
    "diferença em pontos entre as edições",
    "variação percentual",
    "média simples",
    "contagem de escolas",
    "Texto gerado",
    "Arredondamento",
    NOTE,
    "não são classificações oficiais da SEDUC-SP",
    "não indicam causa, mérito ou responsabilidade",
  ]) {
    assert.ok(section.includes(part), `README is missing ${part}`);
  }
  assert.match(labels.BENCHMARK_METHODOLOGY, /A média simples e a contagem de escolas são calculadas pelo Tempo Docente\./);
});

// --- Integridade: a mudança é de apresentação; os dados publicados são os mesmos ---------------

const sha = (buffer) => createHash("sha256").update(buffer).digest("hex");
const PINNED = JSON.parse(read("tests/helpers/saresp-dados-fixados.json"));

test("official data is unchanged: every published SARESP file matches the pinned fingerprint", () => {
  const base = join(ROOT, "public/data/saresp");
  for (const [name, expected] of Object.entries(PINNED.arquivos)) {
    assert.equal(sha(readFileSync(join(base, name))), expected, `${name} changed`);
  }
  const partitions = readdirSync(join(base, "schools")).sort();
  assert.equal(partitions.length, PINNED.escolas, "no school may be added or removed");
  const aggregate = createHash("sha256");
  for (const name of partitions) aggregate.update(`${name}|${sha(readFileSync(join(base, "schools", name)))}\n`);
  assert.equal(aggregate.digest("hex"), PINNED.particoes);
});

test("every school of the index remains searchable by its current name", () => {
  const index = JSON.parse(read("public/data/saresp/schools-index.json"));
  const aliases = JSON.parse(read("public/data/saresp/schools-aliases.json"));
  assert.equal(index.length, PINNED.escolas);
  const searchable = index.map((entry) => analysis.withSearchKey(entry, aliases));
  const unreachable = searchable.filter((entry) => !entry.searchKey.includes(analysis.normalizeSearch(entry.nomesc)));
  assert.deepEqual(unreachable, []);
});
