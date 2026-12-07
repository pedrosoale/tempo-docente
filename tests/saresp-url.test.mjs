// Filtros do SARESP no endereço. Parâmetros estáveis de /saresp:
//   busca       texto digitado no campo Escola
//   escola      código da escola escolhida na lista (identifica a escola; há nomes repetidos)
//   serie       "2º Ano EF" | "5º Ano EF" | "9º Ano EF"
//   componente  "LÍNGUA PORTUGUESA" | "MATEMÁTICA"
//   periodo     "GERAL" | "MANHÃ" | "NOITE" | "TARDE"
//   ano         "2024" | "2025" | "Comparativo"
//   rede        "Rede Estadual" | "Rede Municipal"
// Sem parâmetro, o filtro está em "Todos". Usa os dados publicados em public/data/saresp/ e um
// histórico de navegador simulado; recarregar, voltar e avançar num navegador real são conferidos à parte.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  makeComparison,
  matchSchoolIndex,
  normalizeSearch,
  selectPeriodBenchmarks,
  toCsv,
  withSearchKey,
} from "../lib/saresp/analysis.ts";
import { buildReportText } from "../lib/saresp/report.ts";
import {
  buildSearch,
  clearSearch,
  INITIAL_FILTERS,
  readQuery,
  restoreFromSearch,
  SARESP_PATH,
  SEARCH_MAX_LENGTH,
  URL_PARAMS,
  writeUrl,
  YEAR_OPTIONS,
} from "../lib/saresp/url-state.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const data = (file) => JSON.parse(read(`public/data/saresp/${file}`));

const aliases = data("schools-aliases.json");
const index = data("schools-index.json").map((entry) => withSearchKey(entry, aliases));
const byCode = new Map(index.map((entry) => [entry.codesc, entry]));
const executive = data("executive.json");
const optionsOf = (key) => [...new Set(executive.map((row) => row[key]))].sort((a, b) => a.localeCompare(b, "pt-BR"));
const allowed = {
  series: optionsOf("serieAno"),
  components: optionsOf("componente"),
  periods: ["GERAL", "MANHÃ", "NOITE", "TARDE"],
  years: YEAR_OPTIONS,
  networks: optionsOf("rede"),
};
const restore = (search) => restoreFromSearch(search, index, allowed);
const filtersWith = (extra) => ({ ...INITIAL_FILTERS, ...extra });

const CASE = byCode.get("277319");
const CASE_FILTERS = filtersWith({ school: CASE.nomesc, series: "9º Ano EF", network: "Rede Municipal" });
const EVERY_FILTER = filtersWith({
  school: CASE.nomesc,
  series: "9º Ano EF",
  component: "LÍNGUA PORTUGUESA",
  period: "MANHÃ",
  year: "2025",
  network: "Rede Municipal",
});

// Duas escolas diferentes com o mesmo nome.
const HOMONYMS = (() => {
  const names = new Map();
  for (const entry of index) names.set(entry.nomesc, [...(names.get(entry.nomesc) ?? []), entry]);
  return [...names.values()].find((entries) => entries.length === 2);
})();

// Histórico de navegador: entradas, posição atual e o que cada chamada fez.
function fakeBrowser(url = SARESP_PATH) {
  const entries = [{ url, state: { marca: 0 } }];
  let position = 0;
  const calls = { replace: 0, push: 0 };
  const parts = () => new URL(entries[position].url, "https://exemplo.test");
  return {
    calls,
    location: {
      get pathname() {
        return parts().pathname;
      },
      get search() {
        return parts().search;
      },
      get hash() {
        return parts().hash;
      },
    },
    history: {
      get state() {
        return entries[position].state;
      },
      replaceState(state, unused, next) {
        calls.replace += 1;
        entries[position] = { url: next, state };
      },
      pushState() {
        calls.push += 1;
      },
    },
    // Um link: nova entrada, descartando o que havia adiante.
    visit(next) {
      entries.splice(position + 1, entries.length, { url: next, state: null });
      position += 1;
    },
    back() {
      position -= 1;
    },
    forward() {
      position += 1;
    },
    get url() {
      return entries[position].url;
    },
    get length() {
      return entries.length;
    },
  };
}

test("every filter is written to the address under its stable parameter name", () => {
  assert.deepEqual(URL_PARAMS, { school: "busca", code: "escola", series: "serie", component: "componente", period: "periodo", year: "ano", network: "rede" });
  const params = new URLSearchParams(buildSearch(EVERY_FILTER, "277319"));
  assert.deepEqual([...params], [
    ["busca", "AMELIO DE PAULA COELHO EMEB"],
    ["escola", "277319"],
    ["serie", "9º Ano EF"],
    ["componente", "LÍNGUA PORTUGUESA"],
    ["periodo", "MANHÃ"],
    ["ano", "2025"],
    ["rede", "Rede Municipal"],
  ]);
});

test("every filter is read back from the address", () => {
  const { filters, exactSchool } = restore(buildSearch(EVERY_FILTER, "277319"));
  assert.deepEqual(filters, EVERY_FILTER);
  assert.equal(exactSchool, CASE);
});

test("an address without parameters leaves every filter in its initial state and stays clean", () => {
  for (const search of ["", "?"]) assert.deepEqual(restore(search), { filters: INITIAL_FILTERS, exactSchool: null });
  assert.equal(buildSearch(INITIAL_FILTERS, null), "");
  const browser = fakeBrowser();
  writeUrl(browser, restore(browser.location.search).filters, null);
  assert.equal(browser.url, "/saresp");
  assert.deepEqual(browser.calls, { replace: 0, push: 0 });
});

test("empty filters never become empty parameters", () => {
  assert.equal(buildSearch(filtersWith({ period: "TARDE" }), null), "?periodo=TARDE");
  assert.equal(buildSearch(filtersWith({ school: "   " }), null), "");
  assert.equal(restore("?busca=&serie=&periodo=&escola=").filters.school, "");
  assert.deepEqual(restore("?busca=&serie=&periodo=&escola=").filters, INITIAL_FILTERS);
});

test("accented text and signs survive the round trip", () => {
  for (const school of ["JOSÉ DE ANCHIETA — ESCOLA", "São João 100% + A&B = C", "9º ano #1?", " professora "]) {
    const search = buildSearch(filtersWith({ school }), null);
    assert.equal(restore(search).filters.school, school, school);
  }
  const accented = buildSearch(filtersWith({ component: "LÍNGUA PORTUGUESA", period: "MANHÃ", series: "2º Ano EF" }), null);
  assert.match(accented, /L%C3%8DNGUA\+PORTUGUESA/);
  assert.deepEqual(restore(accented).filters, filtersWith({ component: "LÍNGUA PORTUGUESA", period: "MANHÃ", series: "2º Ano EF" }));
});

test("the school code restores the exact school", () => {
  const restored = restore("?escola=277319");
  assert.equal(restored.exactSchool, CASE);
  assert.equal(restored.filters.school, "AMELIO DE PAULA COELHO EMEB");
  // O código manda, mesmo que o texto do endereço diga outra coisa.
  assert.equal(restore("?busca=outra+coisa&escola=277319").filters.school, CASE.nomesc);
});

test("two schools with the same name are never swapped", () => {
  const [first, second] = HOMONYMS;
  assert.equal(first.nomesc, second.nomesc);
  assert.notEqual(first.codesc, second.codesc);
  for (const school of [first, second]) {
    const restored = restore(buildSearch(filtersWith({ school: school.nomesc }), school.codesc));
    assert.equal(restored.exactSchool.codesc, school.codesc);
  }
  // Só o nome não escolhe nenhuma das duas: continua sendo uma busca com as duas.
  const byName = restore(buildSearch(filtersWith({ school: first.nomesc }), null));
  assert.equal(byName.exactSchool, null);
  const codes = matchSchoolIndex(index, normalizeSearch(byName.filters.school)).map((entry) => entry.codesc);
  assert.ok(codes.includes(first.codesc) && codes.includes(second.codesc));
});

test("an unknown school code is ignored and no other school takes its place", () => {
  // O texto sozinho levaria a uma única escola: também é descartado.
  assert.equal(matchSchoolIndex(index, normalizeSearch(CASE.nomesc)).length, 1);
  for (const code of ["999999999", "27731", "abc", "277319x", "0277319", "-1", "277319%00"]) {
    const restored = restore(`?busca=${encodeURIComponent(CASE.nomesc)}&escola=${code}&serie=9%C2%BA+Ano+EF`);
    assert.equal(restored.exactSchool, null, code);
    assert.equal(restored.filters.school, "", code);
    assert.equal(restored.filters.series, "9º Ano EF", code);
  }
  // Se o texto leva a várias escolas (ou a nenhuma), ele continua sendo só uma busca.
  assert.equal(restore(`?busca=${encodeURIComponent(HOMONYMS[0].nomesc)}&escola=999999999`).filters.school, HOMONYMS[0].nomesc);
  assert.equal(restore("?busca=zzzz+nenhuma&escola=999999999").filters.school, "zzzz nenhuma");
  // Código repetido: nenhum dos dois vale.
  const repeated = restore(`?busca=${encodeURIComponent(CASE.nomesc)}&escola=277319&escola=277319`);
  assert.equal(repeated.exactSchool, null);
  assert.equal(repeated.filters.school, "");
});

test("a value outside the options of each filter is ignored, never replaced by another", () => {
  const invalid = {
    serie: ["9o Ano EF", "3ª Série EM", "9º ANO EF", " 9º Ano EF"],
    componente: ["HISTÓRIA", "Matemática"],
    periodo: ["INTEGRAL", "manhã", "Todos"],
    ano: ["2023", "20255", "2025.0", "comparativo"],
    rede: ["Rede Federal", "rede municipal"],
  };
  for (const [name, values] of Object.entries(invalid)) {
    for (const value of values) {
      const search = `?${new URLSearchParams({ [name]: value })}`;
      assert.deepEqual(restore(search), { filters: INITIAL_FILTERS, exactSchool: null }, `${name}=${value}`);
    }
  }
  // Um valor inválido não derruba os válidos.
  assert.deepEqual(restore("?periodo=INTEGRAL&rede=Rede+Municipal").filters, filtersWith({ network: "Rede Municipal" }));
});

test("a repeated parameter is ignored, whatever its values", () => {
  for (const search of ["?periodo=TARDE&periodo=NOITE", "?periodo=TARDE&periodo=TARDE", "?periodo=&periodo=TARDE", "?periodo=TARDE&peri%6Fdo=NOITE"]) {
    assert.equal(restore(search).filters.period, "", search);
  }
  assert.equal(restore("?busca=alfa&busca=beta").filters.school, "");
  assert.deepEqual(restore("?ano=2024&ano=2025&rede=Rede+Estadual").filters, filtersWith({ network: "Rede Estadual" }));
});

test("a search text that is too long is ignored instead of cut", () => {
  const limit = "A".repeat(SEARCH_MAX_LENGTH);
  assert.equal(restore(`?busca=${limit}`).filters.school, limit);
  assert.equal(restore(`?busca=${limit}A`).filters.school, "");
  assert.equal(restore(`?busca=${"A".repeat(100_000)}`).filters.school, "");
  assert.equal(buildSearch(filtersWith({ school: `${limit}A` }), null), "");
  // O limite cobre o maior nome da base, com os nomes antigos.
  assert.ok(Math.max(...index.map((entry) => entry.searchKey.length)) <= SEARCH_MAX_LENGTH);
});

test("control characters and broken encoding are ignored without breaking anything", () => {
  for (const search of ["?busca=a%00b", "?busca=a%0Ab", "?busca=a%1Bb", "?busca=a%7Fb", "?busca=a%E2%80%AEb", "?busca=a%E2%80%A8b"]) {
    assert.equal(restore(search).filters.school, "", search);
  }
  for (const search of ["?busca=%", "?busca=%E0%A4%A", "?busca=%ZZ", "?busca=%FF", "?serie=%C2", "?%E0=1", "?%", "?=%", "?&&&", "?busca", "?escola=%"]) {
    assert.doesNotThrow(() => restore(search), search);
    assert.deepEqual(restore(search), { filters: INITIAL_FILTERS, exactSchool: null }, search);
    assert.doesNotThrow(() => buildSearch(INITIAL_FILTERS, null, search), search);
  }
  assert.deepEqual(readQuery("?busca=%ZZ&periodo=TARDE"), { period: "TARDE" });
});

test("clearing the filters leaves a clean /saresp address and no exact school", () => {
  const browser = fakeBrowser(`/saresp${buildSearch(EVERY_FILTER, "277319")}`);
  writeUrl(browser, INITIAL_FILTERS, null);
  assert.equal(browser.url, "/saresp");
  assert.deepEqual(restore(browser.location.search), { filters: INITIAL_FILTERS, exactSchool: null });
  assert.equal(clearSearch(buildSearch(EVERY_FILTER, "277319")), "");
  // Parâmetros de outra origem e a âncora não são do SARESP: ficam como estavam.
  assert.equal(clearSearch("?utm_source=a%20b&periodo=TARDE&x"), "?utm_source=a%20b&x");
  const shared = fakeBrowser("/saresp?utm_source=a%20b&periodo=TARDE#main-content");
  writeUrl(shared, filtersWith({ period: "NOITE" }), null);
  assert.equal(shared.url, "/saresp?utm_source=a%20b&periodo=NOITE#main-content");
  writeUrl(shared, INITIAL_FILTERS, null);
  assert.equal(shared.url, "/saresp?utm_source=a%20b#main-content");
});

test("typing replaces the current history entry: no new entry per key, and the entry keeps its state", () => {
  const browser = fakeBrowser();
  const state = browser.history.state;
  const name = "AMELIO";
  for (let length = 1; length <= name.length; length += 1) writeUrl(browser, filtersWith({ school: name.slice(0, length) }), null);
  assert.equal(browser.url, "/saresp?busca=AMELIO");
  assert.deepEqual(browser.calls, { replace: name.length, push: 0 });
  assert.equal(browser.length, 1);
  assert.equal(browser.history.state, state);
  // Sem mudança, nada é escrito.
  writeUrl(browser, filtersWith({ school: name }), null);
  assert.equal(browser.calls.replace, name.length);
});

test("nothing is written on another route, and a refused write does not break the page", () => {
  const elsewhere = fakeBrowser("/saeb?x=1");
  writeUrl(elsewhere, EVERY_FILTER, "277319");
  assert.equal(elsewhere.url, "/saeb?x=1");
  const limited = fakeBrowser();
  limited.history.replaceState = () => {
    throw new Error("SecurityError");
  };
  assert.doesNotThrow(() => writeUrl(limited, EVERY_FILTER, "277319"));
});

test("reload, leaving and coming back, and going forward again restore the same state", () => {
  const browser = fakeBrowser();
  const load = () => restore(browser.location.search);
  writeUrl(browser, CASE_FILTERS, "277319");
  const expected = { filters: CASE_FILTERS, exactSchool: CASE };

  assert.deepEqual(load(), expected, "reload");
  browser.visit("/saeb");
  browser.back();
  assert.deepEqual(load(), expected, "back");
  browser.forward();
  assert.equal(browser.url, "/saeb");
  browser.back();
  assert.deepEqual(load(), expected, "back again");
  assert.equal(browser.length, 2);
});

test("going back and forward between SARESP entries writes nothing that could loop", () => {
  const browser = fakeBrowser();
  writeUrl(browser, filtersWith({ period: "TARDE" }), null);
  browser.visit(`/saresp${browser.location.search}#main-content`);
  writeUrl(browser, filtersWith({ period: "NOITE" }), null);
  const writes = browser.calls.replace;
  for (const [move, period] of [["back", "TARDE"], ["forward", "NOITE"], ["back", "TARDE"], ["forward", "NOITE"]]) {
    browser[move]();
    const restored = restore(browser.location.search);
    assert.equal(restored.filters.period, period);
    writeUrl(browser, restored.filters, restored.exactSchool?.codesc ?? null);
  }
  assert.equal(browser.calls.replace, writes);
  assert.equal(browser.calls.push, 0);
});

test("an address with rejected values is normalized once and then stays put", () => {
  const browser = fakeBrowser("/saresp?periodo=INTEGRAL&escola=1&busca=zzzz&rede=Rede+Municipal");
  for (let round = 0; round < 3; round += 1) {
    const restored = restore(browser.location.search);
    writeUrl(browser, restored.filters, restored.exactSchool?.codesc ?? null);
  }
  assert.equal(browser.url, "/saresp?busca=zzzz&rede=Rede+Municipal");
  assert.equal(browser.calls.replace, 1);
});

test("the page restores before writing, listens to back and forward and adds no history entry", () => {
  const source = read("app/saresp/components/SarespReport.tsx").replace(/\r/g, "");
  // A leitura acontece junto da chegada dos dados, e só depois o endereço pode ser escrito.
  assert.match(
    source,
    /const restored = restoreFromSearch\(window\.location\.search, index, allowedValues\(executive\)\);\n\s+setFilters\(restored\.filters\);\n\s+setExactSchool\(restored\.exactSchool\);\n\s+setUrlRestored\(true\);/
  );
  assert.match(source, /if \(urlRestored\) writeUrl\(window, filters, exactSchool\?\.codesc \?\? null\);\n\s+\}, \[urlRestored, filters, exactSchool\]\);/);
  assert.match(source, /window\.addEventListener\("popstate", applyUrl\);\n\s+return \(\) => window\.removeEventListener\("popstate", applyUrl\);/);
  assert.match(source, /function handleReset\(\) \{\n\s+setFilters\(INITIAL_FILTERS\);\n\s+setExactSchool\(null\);/);
  for (const file of [source, read("lib/saresp/url-state.ts")]) {
    assert.doesNotMatch(file, /pushState\(|router\.(push|replace)|location\.(assign|replace|href\s*=)|sessionStorage|localStorage|document\.cookie/);
  }
  // O primeiro desenho é igual no servidor e no navegador: o estado inicial não lê o endereço.
  assert.match(source, /useState<FilterState>\(INITIAL_FILTERS\)/);
});

// --- Mesmos resultados -----------------------------------------------------------------------------

const published = data("period-benchmarks.json");
// Tabela, CSV e relatório de uma escola, montados como a página monta.
function outputs({ filters, exactSchool }) {
  const { nomesc, rede, codrmet, codesc } = exactSchool;
  const rows = makeComparison(
    data(`schools/${codesc}.json`)
      .map((row) => ({ ...row, codesc, nomesc, rede, codrmet }))
      .filter(
        (row) =>
          (!filters.series || row.serieAno === filters.series) &&
          (!filters.component || row.componente === filters.component) &&
          (!filters.period || row.periodo === filters.period) &&
          (!filters.network || row.rede === filters.network)
      )
  );
  const references = { status: "ready", byPeriod: selectPeriodBenchmarks(published, filters.network) };
  return {
    rows,
    csv: toCsv(rows, references, filters.year),
    report: buildReportText({ schoolLabel: nomesc, period: filters.period, filters, schoolRows: [], matchedRows: [], detailRows: rows, references }),
  };
}

test("restored filters give the same rows, CSV and report, and the municipal case stays exact", () => {
  const original = { filters: CASE_FILTERS, exactSchool: CASE };
  const restored = restore(buildSearch(CASE_FILTERS, "277319"));
  assert.deepEqual(outputs(restored), outputs(original));
  const { csv, report, rows } = outputs(restored);
  assert.equal(rows.length, 6);
  const expected = [
    ["Língua Portuguesa", "geral", "235,1", "média geral", "242,9", 514, "-7,8"],
    ["Língua Portuguesa", "manhã", "240,2", "média da manhã", "243,3", 431, "-3,1"],
    ["Língua Portuguesa", "tarde", "225,9", "média da tarde", "241,1", 169, "-15,2"],
    ["Matemática", "geral", "242,1", "média geral", "255,8", 514, "-13,7"],
    ["Matemática", "manhã", "244,8", "média da manhã", "256,8", 431, "-12,0"],
    ["Matemática", "tarde", "237,2", "média da tarde", "253,1", 169, "-15,9"],
  ];
  for (const [subject, period, school, mean, value, count, gap] of expected) {
    const line = `- ${subject} — 9º Ano EF — período ${period}: escola ${school}; ${mean} no recorte ${value} (${count} escolas com dados); diferença ${gap} pontos.`;
    assert.ok(report.includes(line), line);
    assert.ok(csv.includes(`"${value}";"${period.toUpperCase()}";"${count}";"${gap}"`), `${subject} ${period}`);
  }
  assert.match(report, /Recorte consultado: Série\/ano: 9º Ano EF; Componente: todos; Ano: 2024 e 2025; Rede: Rede Municipal\n/);
});

// --- Endereço canônico e servidor ------------------------------------------------------------------

async function render(path) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `saresp-url-${process.pid}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`https://tempodocente.com.br${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} }
  );
}

test("the server answers any query with the same page, a canonical without query and nothing injected", async () => {
  const attack = "</script><script>window.__invadido=1</script>\"><img src=x onerror=alert(1)>";
  for (const search of [
    "",
    buildSearch(EVERY_FILTER, "277319"),
    `?busca=${encodeURIComponent(attack)}`,
    `?${encodeURIComponent(attack)}=1&escola=${encodeURIComponent(attack)}`,
    "?busca=%E0%A4%A&serie=%",
    `?busca=${"A".repeat(4000)}&periodo=TARDE&periodo=NOITE`,
  ]) {
    const response = await render(`/saresp${search}`);
    assert.equal(response.status, 200, search.slice(0, 60));
    const html = await response.text();
    const canonical = [...html.matchAll(/<link[^>]*rel="canonical"[^>]*>/g)].map((match) => match[0].match(/href="([^"]*)"/)[1]);
    assert.deepEqual(canonical, ["https://tempodocente.com.br/saresp"], search.slice(0, 60));
    assert.ok(!html.includes("<script>window.__invadido"), "script injected");
    assert.ok(!html.includes("<img src=x"), "markup injected");
  }
  // O sitemap continua listando só o endereço sem consulta.
  const sitemap = await (await render("/sitemap.xml")).text();
  assert.equal(sitemap.split("<loc>https://tempodocente.com.br/saresp</loc>").length, 2);
  assert.doesNotMatch(sitemap, /saresp\?/);
});
