// Testes do alinhamento visual de /bncc/computacao com a consulta curricular da BNCC (Rodada 40). Verificam os CONTRATOS de
// estrutura e de classes (não duplicam o CSS): introdução com cartão de escopo, painel lateral de filtros, contagem, cartões
// com selo do código, metadados, texto oficial integral e explicação/exemplos em <details> dentro do cartão — sem página
// individual por habilidade. As rotas são renderizadas pelo worker já construído (dist/server/index.js) e as expectativas
// vêm DIRETAMENTE dos JSONs do catálogo. Nenhum teste escreve em arquivo versionado.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const ESCOPOS = ["educacao-infantil", "anos-iniciais", "anos-finais", "ensino-medio"];
const catalogos = Object.fromEntries(ESCOPOS.map((e) => [e, JSON.parse(readFileSync(join(RAIZ, "data", "bncc", `computacao-${e}.json`), "utf-8"))]));
const habilidades = ESCOPOS.flatMap((e) => catalogos[e].registros.filter((r) => r.codigo));
const porCodigo = new Map(habilidades.map((h) => [h.codigo, h]));

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
const { default: worker } = await import(workerUrl.href);

const cache = new Map();
async function render(path) {
  if (!cache.has(path)) {
    const response = await worker.fetch(
      new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
      { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
      { waitUntil() {}, passThroughOnException() {} },
    );
    cache.set(path, { status: response.status, html: (await response.text()).replace(/<!-- -->/g, "") });
  }
  return cache.get(path);
}
const principal = (html) => html.match(/<main[^>]*id="main-content"[^>]*>[^]*?<\/main>/)?.[0] ?? "";
const decodificar = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const texto = (trecho) => decodificar(trecho.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const bruto = (trecho) => decodificar(trecho.replace(/<[^>]+>/g, ""));
const cartoes = (html) => principal(html).split('<article class="comp-item ').slice(1).map((c) => c.split("</article>")[0]);
const titulos = (html) => [...principal(html).matchAll(/<h([1-6])\b[^>]*>([^]*?)<\/h\1>/g)].map((m) => ({ nivel: Number(m[1]), texto: texto(m[2]) }));
const codigoDe = (cartao) => cartao.match(/<code class="comp-codigo">([A-Z0-9]+)<\/code>/)?.[1];

const PAGINA_ANOS_INICIAIS = await render("/bncc/computacao?etapa=anos-iniciais");
const PAGINA_TODAS = await render("/bncc/computacao?etapa=todas");

// ---- 1. introdução: mesmo sistema visual da consulta curricular -----------------------------------------------------
test("introdução: mesma estrutura da consulta curricular (breadcrumb, h1 único, cartão de escopo com 3 linhas)", async () => {
  const { status, html } = await render("/bncc/computacao");
  assert.equal(status, 200);
  const m = principal(html);
  assert.match(m, /<section class="bncc-intro comp-intro">/);
  assert.match(m, /<nav class="bncc-breadcrumb comp-breadcrumb" aria-label="Breadcrumb">/);
  assert.equal([...m.matchAll(/<h1\b/g)].length, 1, "um único h1");
  const escopo = m.match(/<aside class="bncc-scope-card" aria-label="Escopo da consulta">[^]*?<\/aside>/)?.[0] ?? "";
  assert.equal([...escopo.matchAll(/<strong>/g)].length, 3, "três linhas, como em BnccIntro");
  assert.ok(texto(escopo).includes("141 objetivos e habilidades"));
});

// ---- 2. layout: painel lateral + coluna de resultados ----------------------------------------------------------------
test("layout: seção do explorador curricular com painel lateral 'Filtros' antes da coluna de resultados", async () => {
  const m = principal((await render("/bncc/computacao")).html);
  const iSecao = m.indexOf('<section class="bncc-explorer-section comp-consulta"');
  const iLayout = m.indexOf('<div class="container bncc-explorer-layout">');
  const iPainel = m.indexOf('<aside class="bncc-filters comp-filtros"');
  const iColuna = m.indexOf('<div class="bncc-results-column comp-resultados" id="resultados"');
  assert.ok(iSecao >= 0 && iLayout > iSecao && iPainel > iLayout && iColuna > iPainel, "seção < layout < painel < resultados");
  const painel = m.slice(iPainel, iColuna);
  assert.ok(texto(painel).includes("Filtros"), "título Filtros");
  assert.match(painel, /<div class="bncc-filter-source"><strong>Dados oficiais<\/strong><span>BNCC Computação — Resolução CNE\/CEB nº 1\/2022<\/span><\/div>/);
  assert.match(painel, /<a class="button button-secondary comp-botao" href="\/bncc\/computacao">Limpar filtros<\/a>/);
  assert.match(painel, /<button type="submit" data-padrao=""[^>]*class="comp-busca-botao"[^>]*>Buscar<\/button>/);
  assert.doesNotMatch(painel, /Consultar<\/button>/, "o botão virou Buscar (associado ao campo de busca)");
});

test("filtros: formulário GET com role=search, campos com label associado e os mesmos nomes públicos de antes", async () => {
  const painel = principal((await render("/bncc/computacao?etapa=anos-finais&ano=7&eixo=pensamento-computacional&q=dados")).html);
  const form = painel.match(/<form[^>]*class="comp-form"[^>]*>/)?.[0] ?? "";
  assert.match(form, /action="\/bncc\/computacao#resultados"/);
  assert.match(form, /method="get"/);
  assert.match(form, /role="search"/);
  // eixo e competência só existem nas etapas a que se aplicam (Rodada 40); aqui (Anos Finais) há busca, etapa e eixo.
  for (const [id, name] of [["comp-q", "q"], ["comp-etapa", "etapa"], ["comp-eixo", "eixo"]]) {
    assert.match(painel, new RegExp(`<label for="${id}">`), `label de ${id}`);
    assert.match(painel, new RegExp(`<(input|select)[^>]*id="${id}"[^>]*name="${name}"`), `${id} → name=${name}`);
  }
  assert.match(painel, /<option value="anos-finais" selected="">/);
  assert.match(painel, /<input[^>]*value="dados"/);
});

// ---- 3. cartões -----------------------------------------------------------------------------------------------------
test("cartão: bncc-result-card com selo do código e metadados, texto oficial, rodapé e <details> dentro do próprio cartão", () => {
  const lista = cartoes(PAGINA_ANOS_INICIAIS.html);
  assert.equal(lista.length, 24, "24 cartões na página 1");
  for (const c of lista) {
    const ordem = ['<div class="bncc-result-meta">', '<code class="comp-codigo">', '<span class="comp-contexto">', '<p class="bncc-result-skill comp-texto">', '<div class="comp-rodape">', '<details class="comp-apoio">']
      .map((marca) => c.indexOf(marca));
    assert.ok(ordem.every((x) => x >= 0), `${codigoDe(c)}: faltam partes`);
    assert.ok(ordem.every((x, k) => k === 0 || x > ordem[k - 1]), `${codigoDe(c)}: ordem meta → código → contexto → texto → rodapé → detalhes`);
    assert.ok(c.includes("</details>"), "o details fecha dentro do cartão");
  }
  assert.equal(new Set(lista.map(codigoDe)).size, 24);
});

test("cartão: texto oficial integral, etapa/ano, eixo e objeto de conhecimento idênticos ao catálogo", () => {
  for (const c of [...cartoes(PAGINA_ANOS_INICIAIS.html), ...cartoes(PAGINA_TODAS.html)]) {
    const h = porCodigo.get(codigoDe(c));
    assert.ok(h, `${codigoDe(c)} existe no catálogo`);
    const skill = c.match(/<p class="bncc-result-skill comp-texto">([^]*?)<\/p>/)[1];
    assert.equal(bruto(skill), h.texto, `texto de ${h.codigo}`);
    const contexto = texto(c.match(/<span class="comp-contexto">([^]*?)<\/span>/)[1]);
    assert.ok(contexto.startsWith(h.etapa), `${h.codigo}: contexto começa pela etapa`);
    if (h.eixo) assert.ok(c.includes(`<dt>Eixo</dt><dd>${h.eixo}</dd>`), `eixo de ${h.codigo}`);
    else assert.ok(!c.includes("<dt>Eixo</dt>"));
    if (h.objeto_conhecimento) assert.ok(c.includes("<dt>Objeto de conhecimento</dt>") && texto(c).includes(texto(h.objeto_conhecimento)), `objeto de ${h.codigo}`);
    else assert.ok(!c.includes("<dt>Objeto de conhecimento</dt>"));
  }
});

test("explicação e exemplos oficiais completos dentro do <details> do cartão, sem reescrita (amostra: 1ª página de cada etapa)", async () => {
  const paginas = [PAGINA_ANOS_INICIAIS, PAGINA_TODAS, await render("/bncc/computacao?etapa=educacao-infantil"), await render("/bncc/computacao?etapa=ensino-medio"), await render("/bncc/computacao?etapa=anos-finais")];
  let verificados = 0;
  for (const { html } of paginas) {
    for (const c of cartoes(html)) {
      const h = porCodigo.get(codigoDe(c));
      const detalhes = c.match(/<details class="comp-apoio">[^]*?<\/details>/)?.[0] ?? "";
      assert.ok(detalhes, `${h.codigo}: details`);
      assert.match(detalhes, /^<details class="comp-apoio"><summary>[^<]+<\/summary><div class="comp-apoio-corpo">/);
      const paragrafos = [...detalhes.matchAll(/<p class="comp-apoio-texto">([^]*?)<\/p>/g)].map((m) => bruto(m[1]));
      const esperados = [h.explicacao, ...h.exemplos].filter(Boolean);
      assert.deepEqual(paragrafos, esperados, `explicação e exemplos de ${h.codigo}, na ordem, íntegros`);
      verificados++;
    }
  }
  assert.ok(verificados >= 24 + 11 + 24);
});

test("fidelidade: as 141 habilidades, 130 explicações e 160 blocos de exemplos do catálogo aparecem nos cartões das 6 páginas", async () => {
  const todas = [PAGINA_TODAS, ...(await Promise.all([2, 3, 4, 5, 6].map((n) => render(`/bncc/computacao?etapa=todas&pagina=${n}`))))];
  const lista = todas.flatMap(({ html }) => cartoes(html));
  assert.equal(lista.length, 141);
  assert.equal(new Set(lista.map(codigoDe)).size, 141);
  const comExplicacao = habilidades.filter((h) => h.explicacao).length;
  const comExemplos = habilidades.filter((h) => h.exemplos.length > 0).length;
  assert.equal(comExplicacao, 130);
  assert.equal(habilidades.reduce((s, h) => s + h.exemplos.length, 0), 160);
  const html = todas.map((p) => principal(p.html)).join("");
  assert.equal([...html.matchAll(/<h4>Explicação<\/h4>/g)].length, comExplicacao);
  assert.equal([...html.matchAll(/<h4>Exemplos?<\/h4>/g)].length, comExemplos);
  assert.equal([...html.matchAll(/<p class="comp-apoio-texto">/g)].length, comExplicacao + 160);
});

// ---- 4. sem página individual -------------------------------------------------------------------------------------------
test("sem 'Ver habilidade' e sem rota individual EF…CO: nenhum link dos cartões aponta para uma página por habilidade", async () => {
  for (const { html } of [PAGINA_TODAS, PAGINA_ANOS_INICIAIS, await render("/bncc/computacao?etapa=ensino-medio"), await render("/bncc/computacao?q=dados")]) {
    const m = principal(html);
    assert.ok(!/Ver habilidade/i.test(m), "sem 'Ver habilidade'");
    const hrefs = [...m.matchAll(/<a [^>]*href="([^"]+)"/g)].map((x) => x[1]);
    assert.ok(hrefs.every((h) => !/^\/bncc\/(ef|em|ei)\d+co/i.test(h)), "nenhum link para /bncc/<código EF…CO>");
    for (const c of cartoes(html)) {
      for (const href of [...c.matchAll(/href="([^"]+)"/g)].map((x) => x[1])) assert.match(href, /^\/bncc\/[a-z]+\d+[a-z]+\d+$/i, `link de cartão só para outro componente curricular: ${href}`);
    }
  }
  assert.equal((await render("/bncc/ef01co01")).status, 404);
  assert.equal((await render("/bncc/ef05co11")).status, 404);
  assert.equal((await render("/bncc/ef05lp01")).status, 200);
});

// ---- 5. paginação, contagem e URLs -----------------------------------------------------------------------------------
test("contagem, no máximo 24 por página e paginação por links GET com os filtros preservados", async () => {
  const sumario = principal(PAGINA_TODAS.html).match(/<div class="bncc-results-summary comp-resumo">[^]*?<\/div>/)?.[0] ?? "";
  assert.ok(texto(sumario).startsWith("141 resultados de 141 · mostrando 1–24 (página 1 de 6)"));
  assert.match(sumario, /<p class="comp-contagem" role="status">/);
  const tamanhos = [];
  for (let n = 1; n <= 6; n++) tamanhos.push(cartoes((await render(`/bncc/computacao?etapa=todas&pagina=${n}`)).html).length);
  assert.deepEqual(tamanhos, [24, 24, 24, 24, 24, 21]);
  for (const [caminho, parametros] of [
    ["/bncc/computacao?etapa=todas&q=dados&pagina=2", ["q=dados"]],
    ["/bncc/computacao?etapa=anos-iniciais&pagina=2", ["etapa=anos-iniciais"]],
  ]) {
    const nav = principal((await render(caminho)).html).match(/<nav class="comp-paginacao"[^>]*>[^]*?<\/nav>/)?.[0] ?? "";
    assert.ok(nav, `nav de paginação em ${caminho}`);
    assert.equal([...nav.matchAll(/aria-current="page"/g)].length, 1, "uma única página atual");
    const links = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => decodificar(m[1]));
    assert.ok(links.length >= 1 && links.every((h) => h.startsWith("/bncc/computacao?") && h.endsWith("#resultados") && parametros.every((x) => h.includes(x))), `filtros e busca preservados em ${caminho}`);
  }
});

test("parâmetros inválidos e repetidos continuam saneados com avisos visíveis (200, sem error boundary)", async () => {
  for (const caminho of ["/bncc/computacao?etapa=xyz", "/bncc/computacao?q=a&q=b", "/bncc/computacao?pagina=-3&etapa=todas", "/bncc/computacao?q=" + "a".repeat(500)]) {
    const { status, html } = await render(caminho);
    assert.equal(status, 200, caminho);
    assert.ok(!html.includes("Não foi possível carregar"), caminho);
    assert.match(principal(html), /<ul class="comp-avisos" aria-label="Avisos sobre os filtros">/, caminho);
  }
});

test("sem busca: escolha de etapa; sem resultado: estado vazio curricular com h3; HTML inicial completo (nada oculto por JavaScript)", async () => {
  const base = await render("/bncc/computacao");
  assert.ok(principal(base.html).includes('<div class="comp-etapas">'));
  assert.equal(cartoes(base.html).length, 0);
  const vazio = await render("/bncc/computacao?q=XX99ZZ00");
  assert.equal(vazio.status, 200);
  assert.match(principal(vazio.html), /<div class="bncc-empty-state comp-vazio">[^]*?<h3 class="bncc-empty-state-title">Nenhum resultado para esta seleção\.<\/h3>/);
  for (const { html } of [base, vazio, PAGINA_ANOS_INICIAIS, PAGINA_TODAS]) {
    assert.ok(!/<div hidden id="S:\d+">/.test(html), "sem segmento oculto de Suspense");
    assert.ok(!/<template id="B:\d+"><\/template>/.test(principal(html)));
    assert.match(principal(html), /<form[^>]*class="comp-form"[^>]*method="get"/);
  }
});

// ---- 6. acessibilidade: títulos e controles ---------------------------------------------------------------------------
test("hierarquia de títulos: h1 único, sem salto de nível, grupos em h3 e blocos de apoio em h4 dentro do cartão", () => {
  const t = titulos(PAGINA_ANOS_INICIAIS.html);
  assert.equal(t.filter((x) => x.nivel === 1).length, 1);
  t.forEach((x, i) => i > 0 && assert.ok(x.nivel - t[i - 1].nivel <= 1, `salto de nível antes de "${x.texto}"`));
  assert.ok(t.some((x) => x.nivel === 2 && x.texto === "Consultar habilidades e objetivos"));
  assert.ok(t.filter((x) => x.nivel === 3).length >= 1, "grupos por ano em h3");
  for (const c of cartoes(PAGINA_ANOS_INICIAIS.html)) assert.ok(!/<h[1-3]\b/.test(c), "nenhum título h1–h3 dentro do cartão");
});

test("controles acessíveis: <summary> só com texto, nenhum link ou botão vazio, nenhum id duplicado", () => {
  const m = principal(PAGINA_TODAS.html);
  const resumos = [...m.matchAll(/<details class="comp-apoio"><summary>([^]*?)<\/summary>/g)];
  assert.equal(resumos.length, 24, "um resumo por cartão da página 1");
  for (const r of resumos) assert.ok(texto(r[1]).length > 0 && !/<[a-z]/i.test(r[1]), "summary do cartão com texto simples");
  for (const a of m.matchAll(/<a\b[^>]*>([^]*?)<\/a>/g)) assert.ok(texto(a[1]).length > 0 || /aria-label=/.test(a[0]), `link sem nome acessível: ${a[0].slice(0, 80)}`);
  for (const b of m.matchAll(/<button\b[^>]*>([^]*?)<\/button>/g)) assert.ok(texto(b[1]).length > 0 || /aria-label=/.test(b[0]), "botão sem nome");
  const ids = [...m.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(new Set(ids).size, ids.length, "ids únicos");
  assert.equal([...m.matchAll(/aria-current="page"/g)].length, 2, "breadcrumb + paginação, uma vez cada");
});

// ---- 7. contratos de código e de CSS ------------------------------------------------------------------------------------
test("página e componentes de servidor: nenhum \"use client\", fetch ou data/bncc (o único Client Component, FormularioDoPainel, é coberto em filtros-etapa)", () => {
  const pasta = join(RAIZ, "app", "(bncc-computacao)", "bncc", "computacao");
  for (const arquivo of ["page.tsx", "components/ResultadoItem.tsx", "components/Paginacao.tsx", "components/PremissasCompetencias.tsx"]) {
    const fonte = readFileSync(join(pasta, arquivo), "utf-8");
    assert.doesNotMatch(fonte, /["']use client["']|\bfetch\(|XMLHttpRequest|data\/bncc/, arquivo);
  }
});

test("CSS: responsivo em 980 e 640 px, reaproveita o sistema curricular (sem terceiro sistema) e não usa !important", () => {
  const css = readFileSync(join(RAIZ, "app", "(bncc-computacao)", "bncc", "computacao", "computacao.css"), "utf-8");
  assert.match(css, /@media \(max-width: 980px\)/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.doesNotMatch(css, /!important/);
  // O cartão herda borda, raio, fundo e padding de .bncc-result-card: .comp-item não os redeclara.
  const regra = css.match(/\.comp-item \{[^}]*\}/)?.[0] ?? "";
  assert.ok(regra && !/(border|background|padding)/.test(regra), "o cartão herda o visual curricular");
  const shared = readFileSync(join(RAIZ, "app", "bncc", "bncc.css"), "utf-8");
  for (const classe of [".bncc-result-card {", ".bncc-result-meta code", ".bncc-filters {", ".bncc-results-summary {", ".bncc-scope-card {"]) assert.ok(shared.includes(classe), `${classe} existe no CSS compartilhado`);
});

// ---- 8. sem regressão nas páginas curriculares ---------------------------------------------------------------------------
test("páginas curriculares tradicionais continuam iguais: explorador, filtros e 'Ver habilidade' (com página individual)", async () => {
  for (const caminho of ["/bncc", "/bncc/ensino-fundamental", "/bncc/matematica", "/bncc/lingua-portuguesa", "/bncc/educacao-infantil", "/bncc/ensino-medio", "/bncc/ef05lp01"]) {
    assert.equal((await render(caminho)).status, 200, caminho);
  }
  // O explorador curricular é um componente cliente (o HTML inicial é o esqueleto de carregamento): o contrato dele é o
  // próprio código-fonte, que esta rodada não altera.
  const html = (await render("/bncc/matematica")).html;
  assert.ok(!principal(html).includes("comp-"), "nenhuma classe da Computação vaza para a consulta curricular");
  const explorador = readFileSync(join(RAIZ, "app", "bncc", "components", "BnccExplorer.tsx"), "utf-8");
  assert.ok(explorador.includes('<aside className="bncc-filters" aria-label="Filtros da BNCC">'));
  assert.ok(explorador.includes('<article className="bncc-result-card" key={skill.codigo}>'));
  assert.ok(explorador.includes("Ver habilidade"));
  assert.ok(!/computa/i.test(explorador), "o explorador curricular não menciona a Computação");
});
