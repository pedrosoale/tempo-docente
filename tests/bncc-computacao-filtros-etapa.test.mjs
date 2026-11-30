// Filtros contextuais por etapa de /bncc/computacao (Rodada 40, correção pós-revisão visual): o painel mostra primeiro a
// ETAPA e, abaixo dela, só os controles que se aplicam a ela — botões de ano (Anos Iniciais 1º–5º; Anos Finais 6º–9º), eixo
// (Educação Infantil e Ensino Fundamental) e competência específica (Ensino Médio). Os envios do painel são resolvidos no
// servidor (formulário GET, com ou sem JavaScript) para uma URL canônica sem avisos; URLs digitadas à mão seguem validadas com
// avisos. O comportamento no navegador (Client Component) é coberto por contratos do código-fonte e do bundle.
// Renderiza o worker já construído (dist/server/index.js); expectativas derivadas DIRETAMENTE dos JSONs do catálogo.
// Nenhum teste escreve em arquivo versionado.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const ESCOPOS = ["educacao-infantil", "anos-iniciais", "anos-finais", "ensino-medio"];
const habilidades = ESCOPOS.flatMap((e) => JSON.parse(readFileSync(join(RAIZ, "data", "bncc", `computacao-${e}.json`), "utf-8")).registros.filter((r) => r.codigo));
const fundamental = habilidades.filter((h) => h.etapa === "Ensino Fundamental");

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
const { default: worker } = await import(workerUrl.href);
const env = { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } };
const ctx = { waitUntil() {}, passThroughOnException() {} };

/** Resposta crua (sem seguir redirecionamentos). */
async function bruta(path) {
  const response = await worker.fetch(new Request(`http://localhost${path}`, { headers: { accept: "text/html" }, redirect: "manual" }), env, ctx);
  return { status: response.status, location: response.headers.get("location"), html: (await response.text()).replace(/<!-- -->/g, "") };
}
const cache = new Map();
async function render(path) {
  if (!cache.has(path)) cache.set(path, await bruta(path));
  return cache.get(path);
}
/** Simula um envio do painel (a requisição GET que o navegador faz: campos + marca `painel`) e segue o redirecionamento. */
async function enviar(parametros) {
  const primeira = await bruta(`/bncc/computacao?${parametros}&painel=1`);
  assert.equal(primeira.status, 307, `${parametros}: o envio do painel redireciona para a URL canônica`);
  const final = await render(primeira.location);
  assert.equal(final.status, 200, primeira.location);
  assert.ok(!final.html.includes("Não foi possível carregar"), "sem error boundary");
  assert.ok(!principal(final.html).includes('<ul class="comp-avisos"'), `${parametros}: nenhum aviso de filtro ignorado`);
  assert.ok(!/escolher-ano|painel=/.test(primeira.location), "a marca do painel nunca aparece na URL final");
  return { ...final, location: primeira.location };
}

const principal = (html) => html.match(/<main[^>]*id="main-content"[^>]*>[^]*?<\/main>/)?.[0] ?? "";
const decodificar = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const texto = (t) => decodificar(t.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const painel = (html) => principal(html).match(/<form[^>]*class="comp-form"[^>]*>[^]*?<\/form>/)?.[0] ?? "";
const fieldsetAno = (html) => painel(html).match(/<fieldset class="comp-ano"[^>]*>[^]*?<\/fieldset>/)?.[0] ?? "";
const botoes = (html) => [...fieldsetAno(html).matchAll(/<button ([^>]*)>([^<]*)<\/button>/g)].map((m) => ({
  rotulo: m[2],
  valor: m[1].match(/value="([^"]*)"/)?.[1],
  nome: m[1].match(/name="([^"]*)"/)?.[1],
  tipo: m[1].match(/type="([^"]*)"/)?.[1],
  ativo: /class="active"/.test(m[1]),
  pressionado: m[1].match(/aria-pressed="([^"]*)"/)?.[1],
}));
const opcoes = (html, id) => [...(painel(html).match(new RegExp(`<select id="${id}"[^]*?</select>`))?.[0] ?? "").matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);
const selecionada = (html, id) => painel(html).match(new RegExp(`<select id="${id}"[^]*?</select>`))?.[0].match(/<option value="([^"]*)" selected="">/)?.[1];
const contagem = (html) => Number(principal(html).match(/<strong>(\d+)<\/strong> resultados?/)?.[1]);
const codigos = (html) => [...principal(html).matchAll(/<code class="comp-codigo">([A-Z0-9]+)<\/code>/g)].map((m) => m[1]);
const esperadosDoAno = (rotulo) => fundamental.filter((h) => h.ano === rotulo || (h.anos_aplicaveis ?? []).includes(rotulo));
const ROTULOS = ["1º ano", "2º ano", "3º ano", "4º ano", "5º ano", "6º ano", "7º ano", "8º ano", "9º ano"];
const INICIAIS = ["Todos", ...ROTULOS.slice(0, 5)];
const FINAIS = ["Todos", ...ROTULOS.slice(5)];
const temControle = (html, id) => new RegExp(`id="${id}"`).test(painel(html));

// ---- 1. ordem do painel -------------------------------------------------------------------------------------------------------------------
test("ordem do painel: busca → etapa → ano → eixo → ações → ajuda → Dados oficiais (a etapa vem ANTES do ano)", async () => {
  const f = painel((await render("/bncc/computacao?etapa=anos-iniciais")).html);
  const marcas = ['id="comp-q"', 'id="comp-etapa"', '<fieldset class="comp-ano"', 'id="comp-eixo"', 'class="comp-form-acoes"', '<details class="comp-ajuda">', 'class="bncc-filter-source"'];
  const posicoes = marcas.map((m) => f.indexOf(m));
  assert.ok(posicoes.every((x) => x >= 0), `faltam controles: ${posicoes}`);
  assert.ok(posicoes.every((x, i) => i === 0 || x > posicoes[i - 1]), `ordem incorreta: ${posicoes}`);
  const em = painel((await render("/bncc/computacao?etapa=ensino-medio")).html);
  const ordemEm = ['id="comp-q"', 'id="comp-etapa"', 'id="comp-competencia"', 'class="comp-form-acoes"', '<details class="comp-ajuda">', 'class="bncc-filter-source"'].map((m) => em.indexOf(m));
  assert.ok(ordemEm.every((x, i) => x >= 0 && (i === 0 || x > ordemEm[i - 1])), `ordem do Ensino Médio: ${ordemEm}`);
});

// ---- 2. matriz de controles por etapa ------------------------------------------------------------------------------------------------------
test("matriz de controles: cada etapa mostra só os filtros que se aplicam a ela", async () => {
  const esperado = {
    "": { ano: null, eixo: false, competencia: false },
    "?etapa=todas": { ano: null, eixo: false, competencia: false },
    "?etapa=educacao-infantil": { ano: null, eixo: true, competencia: false },
    "?etapa=anos-iniciais": { ano: INICIAIS, eixo: true, competencia: false },
    "?etapa=anos-finais": { ano: FINAIS, eixo: true, competencia: false },
    "?etapa=ensino-medio": { ano: null, eixo: false, competencia: true },
  };
  for (const [consulta, e] of Object.entries(esperado)) {
    const { status, html } = await render(`/bncc/computacao${consulta}`);
    assert.equal(status, 200, consulta);
    assert.deepEqual(fieldsetAno(html) ? botoes(html).map((b) => b.rotulo) : null, e.ano, `${consulta || "(sem etapa)"}: botões de ano`);
    assert.equal(temControle(html, "comp-eixo"), e.eixo, `${consulta || "(sem etapa)"}: eixo`);
    assert.equal(temControle(html, "comp-competencia"), e.competencia, `${consulta || "(sem etapa)"}: competência`);
    assert.ok(!/<select[^>]*(id="comp-ano"|name="ano")/.test(painel(html)), "nunca um select de ano");
    assert.equal(temControle(html, "comp-etapa"), true, "o seletor de etapa está sempre presente");
    assert.equal(temControle(html, "comp-q"), true, "a busca está sempre presente");
  }
});

test("Anos Iniciais mostra exatamente Todos + 1º a 5º; Anos Finais exatamente Todos + 6º a 9º; sem botões de bloco", async () => {
  const iniciais = botoes((await render("/bncc/computacao?etapa=anos-iniciais")).html);
  const finais = botoes((await render("/bncc/computacao?etapa=anos-finais")).html);
  assert.deepEqual(iniciais.map((b) => b.rotulo), INICIAIS);
  assert.deepEqual(iniciais.map((b) => b.valor), ["", "1", "2", "3", "4", "5"]);
  assert.deepEqual(finais.map((b) => b.rotulo), FINAIS);
  assert.deepEqual(finais.map((b) => b.valor), ["", "6", "7", "8", "9"]);
  for (const b of [...iniciais, ...finais]) assert.ok(b.tipo === "submit" && b.nome === "escolher-ano", "botões submit reais do formulário GET");
  for (const etapa of ["anos-iniciais", "anos-finais"]) {
    const f = fieldsetAno((await render(`/bncc/computacao?etapa=${etapa}`)).html);
    assert.match(f, /^<fieldset class="comp-ano" data-contextual=""><legend>Ano<\/legend><div class="bncc-year-options">/);
    assert.ok(!/1º ao 5º|6º ao 9º|value="1-5"|value="6-9"/.test(f), "sem botões para os blocos oficiais");
  }
  assert.ok(iniciais.every((b) => !/^[6-9]º/.test(b.rotulo)) && finais.every((b) => !/^[1-5]º/.test(b.rotulo)));
});

test("Educação Infantil: sem botões de ano nem competência (não é seriada), com eixo e a nota; Ensino Médio: competências 1 a 7, sem ano nem eixo", async () => {
  const ei = await render("/bncc/computacao?etapa=educacao-infantil");
  assert.equal(fieldsetAno(ei.html), "");
  assert.ok(!temControle(ei.html, "comp-competencia") && temControle(ei.html, "comp-eixo"));
  assert.deepEqual(opcoes(ei.html, "comp-eixo"), ["", "pensamento-computacional", "mundo-digital", "cultura-digital"]);
  assert.ok(texto(painel(ei.html)).includes("A Educação Infantil não é organizada por ano neste documento."));
  const em = await render("/bncc/computacao?etapa=ensino-medio");
  assert.equal(fieldsetAno(em.html), "");
  assert.ok(!temControle(em.html, "comp-eixo"));
  assert.deepEqual(opcoes(em.html, "comp-competencia"), ["", "1", "2", "3", "4", "5", "6", "7"]);
  assert.ok(texto(painel(em.html)).includes("O Ensino Médio é organizado por competências específicas neste documento, sem divisão por ano."));
  for (const etapa of ["todas", "anos-iniciais", "anos-finais"]) {
    const { html } = await render(`/bncc/computacao?etapa=${etapa}`);
    assert.ok(!texto(painel(html)).includes("não é organizada por ano") && !texto(painel(html)).includes("sem divisão por ano"), `${etapa}: sem nota de etapa`);
  }
});

// ---- 3. estado ativo e aria-pressed ----------------------------------------------------------------------------------------------------------
test("estado ativo e aria-pressed: 'Todos' sem ano; um único botão ativo com ano; os demais false", async () => {
  for (const [caminho, rotulos, ativo] of [
    ["?etapa=anos-iniciais", INICIAIS, 0], ["?etapa=anos-iniciais&ano=3", INICIAIS, 3], ["?etapa=anos-iniciais&ano=1", INICIAIS, 1], ["?etapa=anos-iniciais&ano=5", INICIAIS, 5],
    ["?etapa=anos-finais", FINAIS, 0], ["?etapa=anos-finais&ano=6", FINAIS, 1], ["?etapa=anos-finais&ano=8", FINAIS, 3], ["?etapa=anos-finais&ano=9", FINAIS, 4],
  ]) {
    const lista = botoes((await render(`/bncc/computacao${caminho}`)).html);
    assert.deepEqual(lista.map((b) => b.rotulo), rotulos, caminho);
    assert.equal(lista.filter((b) => b.pressionado === "true").length, 1, caminho);
    assert.equal(lista.filter((b) => b.ativo).length, 1, caminho);
    assert.ok(lista[ativo].ativo && lista[ativo].pressionado === "true", `${caminho}: ${lista[ativo].rotulo} ativo`);
    assert.ok(lista.every((b, i) => i === ativo || (b.pressionado === "false" && !b.ativo)), `${caminho}: demais inativos`);
  }
});

test("URL direta sem etapa: o ano (ou a competência) já implica a etapa e o painel acompanha os resultados", async () => {
  const ano = await render("/bncc/computacao?ano=3");
  assert.equal(selecionada(ano.html, "comp-etapa"), "anos-iniciais");
  assert.deepEqual(botoes(ano.html).map((b) => b.rotulo), INICIAIS);
  assert.ok(botoes(ano.html)[3].ativo);
  const comp = await render("/bncc/computacao?competencia=3");
  assert.equal(selecionada(comp.html, "comp-etapa"), "ensino-medio");
  assert.ok(temControle(comp.html, "comp-competencia") && !fieldsetAno(comp.html));
});

// ---- 4. troca de etapa pelo painel ----------------------------------------------------------------------------------------------------------
test("trocar a etapa pelo painel limpa os filtros incompatíveis, volta à página 1, preserva a busca e não gera aviso", async () => {
  for (const [envio, esperada] of [
    // de Anos Iniciais (ano 3, eixo, busca, página 2) para cada etapa
    ["etapa=ensino-medio&ano=3&eixo=mundo-digital&q=dados&pagina=2", "/bncc/computacao?etapa=ensino-medio&q=dados#resultados"],
    ["etapa=educacao-infantil&ano=3&eixo=mundo-digital&q=dados&pagina=2", "/bncc/computacao?etapa=educacao-infantil&eixo=mundo-digital&q=dados#resultados"],
    ["etapa=anos-finais&ano=3&eixo=mundo-digital&q=dados&pagina=2", "/bncc/computacao?etapa=anos-finais&eixo=mundo-digital&q=dados#resultados"],
    ["etapa=todas&ano=3&eixo=mundo-digital&q=dados&pagina=2", "/bncc/computacao?etapa=todas&q=dados#resultados"],
    // de Anos Finais (ano 8) para Anos Iniciais
    ["etapa=anos-iniciais&ano=8&q=algoritmo", "/bncc/computacao?etapa=anos-iniciais&q=algoritmo#resultados"],
    // do Ensino Médio (competência 3) para as demais
    ["etapa=anos-iniciais&competencia=3&q=dados", "/bncc/computacao?etapa=anos-iniciais&q=dados#resultados"],
    ["etapa=anos-finais&competencia=3", "/bncc/computacao?etapa=anos-finais#resultados"],
    ["etapa=educacao-infantil&competencia=3&q=dados", "/bncc/computacao?etapa=educacao-infantil&q=dados#resultados"],
    ["etapa=todas&competencia=3&q=dados", "/bncc/computacao?etapa=todas&q=dados#resultados"],
    // mesma etapa: o que é compatível continua (o que é compatível continua)
    ["etapa=anos-iniciais&ano=3&eixo=mundo-digital&q=dados&pagina=4", "/bncc/computacao?etapa=anos-iniciais&ano=3&eixo=mundo-digital&q=dados#resultados"],
    ["etapa=ensino-medio&competencia=3&q=dados&pagina=2", "/bncc/computacao?etapa=ensino-medio&competencia=3&q=dados#resultados"],
    // Ensino Médio com eixo ou ano restantes de outra etapa
    ["etapa=ensino-medio&eixo=cultura-digital&ano=7", "/bncc/computacao?etapa=ensino-medio#resultados"],
  ]) {
    const r = await enviar(envio);
    assert.equal(r.location, esperada, envio);
    assert.ok(!r.location.includes("pagina"), "volta à página 1");
    const busca = /q=([^&#]*)/.exec(envio)?.[1];
    if (busca) assert.ok(principal(r.html).includes(`value="${busca}"`), `${envio}: a busca continua no campo`);
  }
});

test("depois da troca de etapa o painel mostra só os controles da nova etapa", async () => {
  const deIniciaisParaMedio = await enviar("etapa=ensino-medio&ano=3&eixo=mundo-digital");
  assert.equal(fieldsetAno(deIniciaisParaMedio.html), "");
  assert.ok(!temControle(deIniciaisParaMedio.html, "comp-eixo") && temControle(deIniciaisParaMedio.html, "comp-competencia"));
  assert.equal(selecionada(deIniciaisParaMedio.html, "comp-etapa"), "ensino-medio");
  const deMedioParaFinais = await enviar("etapa=anos-finais&competencia=3");
  assert.deepEqual(botoes(deMedioParaFinais.html).map((b) => b.rotulo), FINAIS);
  assert.ok(botoes(deMedioParaFinais.html)[0].ativo, "Todos ativo: todos os anos dos Anos Finais");
  assert.ok(!temControle(deMedioParaFinais.html, "comp-competencia"));
  const paraTodas = await enviar("etapa=todas&ano=3&eixo=mundo-digital&competencia=2");
  assert.ok(!fieldsetAno(paraTodas.html) && !temControle(paraTodas.html, "comp-eixo") && !temControle(paraTodas.html, "comp-competencia"));
  const paraInfantil = await enviar("etapa=educacao-infantil&ano=3&competencia=2");
  assert.ok(!fieldsetAno(paraInfantil.html) && temControle(paraInfantil.html, "comp-eixo") && !temControle(paraInfantil.html, "comp-competencia"));
});

// ---- 5. botões de ano ------------------------------------------------------------------------------------------------------------------------
test("clicar em um ano: etapa do ano, resultados do catálogo e blocos EF15CO (1º–5º) e EF69CO (6º–9º) incluídos, sem aviso", async () => {
  const bloco15 = fundamental.filter((h) => h.bloco_anos && /^1º ao 5º/.test(h.bloco_anos));
  const bloco69 = fundamental.filter((h) => h.bloco_anos && /^6º ao 9º/.test(h.bloco_anos));
  assert.ok(bloco15.length > 0 && bloco69.length > 0);
  for (let n = 1; n <= 9; n++) {
    const etapa = n <= 5 ? "anos-iniciais" : "anos-finais";
    const r = await enviar(`etapa=${etapa}&escolher-ano=${n}`);
    assert.equal(r.location, `/bncc/computacao?etapa=${etapa}&ano=${n}#resultados`);
    const esperados = esperadosDoAno(ROTULOS[n - 1]);
    assert.equal(contagem(r.html), esperados.length, `${n}º ano`);
    assert.deepEqual([...codigos(r.html)].sort(), esperados.map((h) => h.codigo).sort(), `códigos do ${n}º ano`);
    const [dentro, fora] = n <= 5 ? [bloco15, bloco69] : [bloco69, bloco15];
    assert.ok(dentro.every((h) => codigos(r.html).includes(h.codigo)), `${n}º ano inclui o bloco que o abrange`);
    assert.ok(fora.every((h) => !codigos(r.html).includes(h.codigo)), `${n}º ano não inclui o bloco do outro segmento`);
    assert.ok(botoes(r.html)[n <= 5 ? n : n - 5].ativo, `${n}º ano ativo`);
  }
  assert.ok(bloco15.every((h) => h.codigo.startsWith("EF15CO")) && bloco69.every((h) => h.codigo.startsWith("EF69CO")));
});

test("'Todos' limpa só o ano e mantém a etapa, a busca e o eixo; volta à página 1", async () => {
  const r = await enviar("etapa=anos-finais&ano=7&q=algoritmo&eixo=mundo-digital&pagina=2&escolher-ano=");
  assert.equal(r.location, "/bncc/computacao?etapa=anos-finais&eixo=mundo-digital&q=algoritmo#resultados");
  assert.ok(botoes(r.html)[0].ativo && botoes(r.html).slice(1).every((b) => b.pressionado === "false"));
  assert.equal(selecionada(r.html, "comp-etapa"), "anos-finais");
  const iniciais = await enviar("etapa=anos-iniciais&ano=4&escolher-ano=");
  assert.equal(iniciais.location, "/bncc/computacao?etapa=anos-iniciais#resultados");
  assert.equal(contagem(iniciais.html), 50, "todos os anos dos Anos Iniciais");
  const todos = await enviar("etapa=todas&q=dados&pagina=3&escolher-ano=");
  assert.equal(todos.location, "/bncc/computacao?etapa=todas&q=dados#resultados");
});

test("um ano de outro segmento manda na etapa (o botão clicado nunca é ignorado) e a competência é descartada", async () => {
  for (const [envio, esperada] of [
    ["etapa=educacao-infantil&escolher-ano=3", "/bncc/computacao?etapa=anos-iniciais&ano=3#resultados"],
    ["etapa=ensino-medio&competencia=3&escolher-ano=7", "/bncc/computacao?etapa=anos-finais&ano=7#resultados"],
    ["etapa=todas&escolher-ano=2", "/bncc/computacao?etapa=anos-iniciais&ano=2#resultados"],
    ["etapa=anos-finais&escolher-ano=4&q=dados", "/bncc/computacao?etapa=anos-iniciais&ano=4&q=dados#resultados"],
  ]) assert.equal((await enviar(envio)).location, esperada, envio);
});

// ---- 6. URLs digitadas à mão, parâmetros inválidos e repetidos -----------------------------------------------------------------------------------
test("URLs externas com combinações inválidas continuam validadas COM aviso (200) e nunca geram erro", async () => {
  for (const caminho of ["?etapa=ensino-medio&ano=3", "?etapa=educacao-infantil&competencia=2", "?etapa=ensino-medio&eixo=mundo-digital", "?etapa=anos-iniciais&competencia=3", "?etapa=anos-iniciais&ano=8", "?etapa=anos-finais&ano=2"]) {
    const r = await render(`/bncc/computacao${caminho}`);
    assert.equal(r.status, 200, caminho);
    assert.ok(!r.html.includes("Não foi possível carregar"), caminho);
    assert.match(principal(r.html), /<ul class="comp-avisos" aria-label="Avisos sobre os filtros">/, `${caminho}: aviso visível`);
  }
  for (const caminho of ["?ano=99", "?ano=3&ano=4", "?etapa=xyz&q=a&q=b&pagina=-3", "?etapa[]=anos-finais", "?__proto__=1&etapa=todas"]) {
    const r = await render(`/bncc/computacao${caminho}`);
    assert.equal(r.status, 200, caminho);
    assert.ok(!r.html.includes("Não foi possível carregar"));
  }
});

test("parâmetros inválidos e repetidos nos envios do painel nunca geram 500 nem error boundary e não vazam a marca do painel", async () => {
  for (const caminho of [
    "painel=1", "painel=1&painel=2", "painel[]=1", "painel=1&etapa[]=anos-finais", "painel=1&etapa=xyz&ano=99&eixo=zzz&competencia=zzz&pagina=-3", "painel=1&q=a&q=b",
    "painel=1&q=" + "a".repeat(3000), "__proto__=3&painel=1", "painel=1&etapa=anos-finais&etapa=ensino-medio&ano=7&ano=2",
    "escolher-ano=99", "escolher-ano=abc", "escolher-ano=1-5", "escolher-ano=6-9", "escolher-ano=0", "escolher-ano=1&escolher-ano=2", "escolher-ano[]=3", "escolher-ano=" + "9".repeat(3000),
  ]) {
    const primeira = await bruta(`/bncc/computacao?${caminho}`);
    assert.ok(primeira.status === 307 || primeira.status === 200, `${caminho.slice(0, 60)}: ${primeira.status}`);
    const final = primeira.status === 307 ? await render(primeira.location) : primeira;
    assert.equal(final.status, 200, caminho.slice(0, 60));
    assert.ok(!final.html.includes("Não foi possível carregar"), `${caminho.slice(0, 60)}: error boundary`);
    assert.ok(!/escolher-ano|painel/.test(primeira.location ?? ""), "a marca do painel nunca vai para a URL final");
  }
  // O repetido usa só o primeiro valor; bloco e valor desconhecido não viram ano.
  assert.equal((await bruta("/bncc/computacao?escolher-ano=1&escolher-ano=2")).location, "/bncc/computacao?etapa=anos-iniciais&ano=1#resultados");
  assert.equal((await bruta("/bncc/computacao?escolher-ano=1-5")).location, "/bncc/computacao#resultados");
  assert.equal((await bruta("/bncc/computacao?painel=1&etapa=anos-finais&etapa=ensino-medio")).location, "/bncc/computacao?etapa=anos-finais#resultados");
});

// ---- 7. HTML inicial, sem JavaScript ----------------------------------------------------------------------------------------------------------
test("sem JavaScript: formulário GET no HTML inicial, com a marca do painel e o botão \"Buscar\" como padrão (mantém o ano); nada oculto por JS", async () => {
  for (const caminho of ["/bncc/computacao", "/bncc/computacao?etapa=anos-finais&ano=7", "/bncc/computacao?etapa=ensino-medio&competencia=2", "/bncc/computacao?etapa=educacao-infantil"]) {
    const { html } = await render(caminho);
    const f = painel(html);
    const abertura = f.match(/^<form[^>]*>/)[0];
    assert.match(abertura, /method="get"/);
    assert.match(abertura, /action="\/bncc\/computacao#resultados"/);
    assert.match(abertura, /role="search"/);
    assert.match(f, /<input type="hidden" name="painel" value="1"\/>/, caminho);
    assert.ok(!/<div hidden id="S:\d+">/.test(html));
    assert.doesNotMatch(principal(html), /onclick=|onsubmit=|onchange=|javascript:/i);
    const submits = [...f.matchAll(/<button [^>]*type="submit"[^>]*>([^<]*)<\/button>/g)];
    assert.match(submits[0][0], /data-padrao/, "o primeiro submit do formulário (Enter no campo de busca) é o botão Buscar");
    assert.equal(submits[0][1], "Buscar");
    assert.equal(submits.filter((m) => /Consultar/.test(m[1])).length, 0, "sem o antigo botão Consultar");
    assert.equal(/name="ano"/.test(submits[0][0]), /comp-ano/.test(f), `${caminho}: o ano atual só viaja quando há botões de ano`);
    assert.match(f, /<noscript>[^]*Buscar[^]*<\/noscript>/, "dica sem JavaScript");
  }
  const direto = painel((await render("/bncc/computacao?etapa=anos-finais&ano=7")).html);
  assert.match(direto.match(/<button [^>]*data-padrao[^>]*>/)[0], /value="7"/);
  // O botão "Buscar" é um controle real do campo de busca (dentro do mesmo grupo, depois do campo).
  assert.match(direto, /<div class="comp-busca">[^]*<input id="comp-q"[^>]*name="q"[^>]*\/><button type="submit" data-padrao/);
});

// ---- 8. contagens oficiais -----------------------------------------------------------------------------------------------------------------------
test("contagens oficiais preservadas: 141 no total; 11 / 50 / 54 / 26 por etapa; cada ano conforme o catálogo", async () => {
  assert.equal(habilidades.length, 141);
  for (const [etapa, n] of [["todas", 141], ["educacao-infantil", 11], ["anos-iniciais", 50], ["anos-finais", 54], ["ensino-medio", 26]]) {
    assert.equal(contagem((await render(`/bncc/computacao?etapa=${etapa}`)).html), n, etapa);
  }
  for (let n = 1; n <= 9; n++) {
    const etapa = n <= 5 ? "anos-iniciais" : "anos-finais";
    assert.equal(contagem((await render(`/bncc/computacao?etapa=${etapa}&ano=${n}`)).html), esperadosDoAno(ROTULOS[n - 1]).length, ROTULOS[n - 1]);
  }
  assert.equal(contagem((await render("/bncc/computacao?etapa=ensino-medio&competencia=3")).html), habilidades.filter((h) => h.competencia_especifica === 3).length);
  assert.equal(contagem((await render("/bncc/computacao?ano=1-5")).html), fundamental.filter((h) => h.bloco_anos && /^1º ao 5º/.test(h.bloco_anos)).length, "bloco por URL direta continua válido");
});

// ---- 9. responsividade (contrato de CSS) e fonte única de verdade -------------------------------------------------------------------------------------
test("CSS: a grade de anos é a da BNCC curricular (nada redeclarado) e só em celulares os botões quebram em linhas, sem faixa rolável", () => {
  const css = readFileSync(join(RAIZ, "app", "(bncc-computacao)", "bncc", "computacao", "computacao.css"), "utf-8");
  const curricular = readFileSync(join(RAIZ, "app", "bncc", "bncc.css"), "utf-8");
  const celular = css.match(/@media \(max-width: 640px\) \{[^]*?\n\}\n/)?.[0] ?? "";
  const fora = css.replace(celular, "");
  assert.ok(!fora.includes(".bncc-year-options"), "sem regras próprias para a grade de anos fora do bloco de celular");
  assert.ok(!/\.bncc-year-options button(:hover|\.active)/.test(css), "hover e estado ativo vêm só do CSS compartilhado");
  assert.match(celular, /\.comp-ano \.bncc-year-options \{[^}]*display: grid;[^}]*overflow-x: visible;/);
  assert.ok(!/!important/.test(css));
  assert.match(curricular, /\.bncc-year-options \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(curricular, /\.bncc-year-options \{\s*display: flex;\s*overflow-x: auto;/);
  assert.match(css, /\.comp-form > \.comp-field-etapa,/, "a etapa ocupa a largura inteira do painel em tablet");
});

test("fonte única de verdade: a página e o resolvedor usam controlesDaEtapa (nenhuma regra de compatibilidade duplicada no cliente)", () => {
  const pagina = readFileSync(join(RAIZ, "app", "(bncc-computacao)", "bncc", "computacao", "page.tsx"), "utf-8");
  const lib = readFileSync(join(RAIZ, "lib", "bncc", "computacao-consulta.ts"), "utf-8");
  assert.match(pagina, /controlesDaEtapa\(etapaDoPainel\)/);
  assert.match(lib, /const aplica = controlesDaEtapa\(etapa\);/);
  assert.doesNotMatch(pagina, /["']use client["']|onChange|onClick/, "a página inteira continua sendo Server Component");
  assert.equal([...lib.matchAll(/export function controlesDaEtapa/g)].length, 1);
});

// ---- 10. atualização imediata (melhoria progressiva), URLs canônicas e filtros invisíveis ----------------------------------------------------
const PASTA_ROTA = join(RAIZ, "app", "(bncc-computacao)", "bncc", "computacao");
const lerComponente = () => readFileSync(join(PASTA_ROTA, "components", "FormularioDoPainel.tsx"), "utf-8");
const lerPagina = () => readFileSync(join(PASTA_ROTA, "page.tsx"), "utf-8");
const sem_comentarios = (src) => src.replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const todosJs = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? todosJs(join(dir, d.name)) : d.name.endsWith(".js") ? [join(dir, d.name)] : []));

test("componente cliente mínimo: só os controles são Client Component; sem catálogo, sem filtragem, sem fetch, sem window.location e sem regra de compatibilidade", () => {
  const src = sem_comentarios(lerComponente());
  assert.match(lerComponente(), /^"use client";/);
  const importacoes = [...src.matchAll(/^import [^]*? from "([^"]+)";/gm)].map((m) => m[1]).sort();
  assert.deepEqual(importacoes, ["next/navigation", "react"], "importa só o roteador e o React");
  assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|data\/bncc|\.json["'`]|window\.location|location\.(href|assign|replace)|history\.(push|replace)State/, "navegação só pelo roteador");
  assert.doesNotMatch(src, /controlesDaEtapa|lerConsulta|listarOpcoesAno|anos-iniciais|anos-finais|ensino-medio|educacao-infantil|\.filter\(|\.includes\(|catalogo|computacao-(educacao|anos|ensino)/i, "nenhuma regra de etapa nem filtragem no cliente");
  assert.match(src, /roteador\.push\(`\$\{action\}\?\$\{consulta\.toString\(\)\}`, \{ scroll: false \}\)/, "navegação suave sem rolar");
  assert.match(src, /parametroSemAncora/, "o nome do parâmetro vem do servidor por prop (não duplica o contrato)");
  const pagina = lerPagina();
  assert.match(pagina, /<FormularioDoPainel action=\{CAMINHO\} ariaLabel="[^"]+" parametroSemAncora=\{PARAMETRO_SEM_ANCORA\}>/);
  assert.equal([...pagina.matchAll(/<FormularioDoPainel/g)].length, 1);
});

test("auto-aplicação: só um <select> dispara o envio ao mudar; busca de texto só por Enter ou botão; envio pelo próprio formulário (FormData + remetente)", () => {
  const src = sem_comentarios(lerComponente());
  assert.match(src, /onChange=\{aoMudar\}/);
  assert.match(src, /if \(!\(evento\.target instanceof HTMLSelectElement\)\) return;/, "digitar no campo de busca nunca envia");
  assert.match(src, /onSubmit=\{aoEnviar\}/);
  assert.match(src, /evento\.preventDefault\(\)/);
  assert.match(src, /new FormData\(form, remetente\)/, "usa os próprios campos do formulário (e o botão que enviou)");
  assert.match(src, /querySelector<HTMLElement>\("\[data-padrao\]"\)/, "a troca de um <select> usa o botão Buscar como remetente");
  assert.doesNotMatch(src, /onInput|onKeyUp|onKeyDown|oninput/, "digitar não aplica nada");
  assert.match(src, /JUNTAR_MUDANCAS_MS/, "setas num <select> são juntadas num único envio");
  assert.match(lerPagina(), /<input\s+id="comp-q"\s+type="search"\s+name="q"/, "o campo de busca é um input comum dentro do formulário");
});

test("estado de atualização acessível: aria-busy, região role=status e controles contextuais antigos inertes (exceto o que tem o foco)", async () => {
  const src = sem_comentarios(lerComponente());
  assert.match(src, /aria-busy=\{atualizando\}/);
  assert.match(src, /<p className="sr-only" role="status" aria-live="polite">/);
  assert.match(src, /querySelectorAll\("\[data-contextual\]"\)/);
  assert.match(src, /toggleAttribute\("inert", [^)]*!\(ativo && el\.contains\(ativo\)\)/, "o grupo que tem o foco não fica inerte");
  assert.match(src, /if \(atualizando\) return;/, "um segundo envio durante a atualização é ignorado");
  assert.match(src, /restaurarFoco/, "o foco volta ao controle usado se o roteador o perdeu");
  assert.match(src, /buscar: !!ativo\?\.matches\("\[data-padrao\]"\)/, "o botão Buscar não tem id: é lembrado à parte");
  assert.match(src, /guardado\.buscar \? "\.comp-form \[data-padrao\]"/, "e recebe o foco de volta");
  // O HTML inicial marca exatamente os controles contextuais (ano, eixo, competência) e nunca etapa, busca ou ações.
  for (const [caminho, quantos] of [["?etapa=anos-iniciais", 2], ["?etapa=anos-finais", 2], ["?etapa=educacao-infantil", 1], ["?etapa=ensino-medio", 1], ["", 0], ["?etapa=todas", 0]]) {
    const f = painel((await render(`/bncc/computacao${caminho}`)).html);
    assert.equal([...f.matchAll(/data-contextual=""/g)].length, quantos, `${caminho || "(sem etapa)"}: grupos contextuais`);
    assert.doesNotMatch(f.match(/<div class="bncc-select-field comp-field comp-field-etapa">[^]*?<\/div>/)[0], /data-contextual/);
    assert.doesNotMatch(f.match(/<div class="comp-busca">[^]*?<\/div>/)[0], /data-contextual/);
    assert.match(f, /aria-busy="false"/);
  }
  const css = readFileSync(join(PASTA_ROTA, "computacao.css"), "utf-8");
  assert.match(css, /\.comp-form\[aria-busy="true"\]/, "a atualização é indicada visualmente");
});

test("o bundle do navegador não carrega o catálogo nem filtra os 141 registros: nenhum código, texto oficial ou caminho de dados nos arquivos do cliente", () => {
  const cliente = join(RAIZ, "dist", "client");
  assert.ok(existsSync(cliente), "rode npm run build antes dos testes");
  const arquivos = todosJs(cliente);
  assert.ok(arquivos.length > 0);
  const amostras = habilidades.filter((_, i) => i % 6 === 0).map((h) => h.codigo);
  const frases = habilidades.map((h) => (h.texto_oficial ?? h.texto ?? "").slice(0, 40)).filter((t) => t.length >= 30).filter((_, i) => i % 11 === 0);
  assert.ok(amostras.length >= 20 && frases.length >= 5, `amostras ${amostras.length}, frases ${frases.length}`);
  let pedacoDoPainel = 0;
  for (const arquivo of arquivos) {
    const conteudo = readFileSync(arquivo, "utf-8");
    if (conteudo.includes("bncc-computacao-painel-foco")) pedacoDoPainel++;
    assert.ok(!/data\/bncc\/computacao|computacao-(anos|educacao|ensino)[a-z-]*\.json/.test(conteudo), `${arquivo}: caminho de dados da Computação no bundle`);
    for (const codigo of amostras) assert.ok(!conteudo.includes(codigo), `${arquivo}: ${codigo} no bundle do cliente`);
    for (const frase of frases) assert.ok(!conteudo.includes(frase), `${arquivo}: texto oficial no bundle do cliente`);
  }
  assert.ok(pedacoDoPainel >= 1, "o componente do painel está em algum arquivo do cliente (o teste olhou o lugar certo)");
});

test("URLs canônicas dos envios do painel: nunca com parâmetros vazios, internos, repetidos ou incompatíveis com a etapa", async () => {
  const etapas = ["", "todas", "educacao-infantil", "anos-iniciais", "anos-finais", "ensino-medio"];
  const permitidos = { "": [], todas: [], "educacao-infantil": ["eixo"], "anos-iniciais": ["ano", "eixo"], "anos-finais": ["ano", "eixo"], "ensino-medio": ["competencia"] };
  let verificados = 0;
  for (const etapa of etapas) {
    for (const extra of ["", "&ano=3", "&ano=8", "&eixo=mundo-digital", "&competencia=3", "&ano=3&eixo=cultura-digital&competencia=2", "&ano=&eixo=&competencia=", "&q=", "&q=dados&pagina=3", "&ano=3&ano=8"]) {
      for (const botao of ["", "&escolher-ano=3", "&escolher-ano=8", "&escolher-ano="]) {
        const consulta = `etapa=${etapa}${extra}${botao}`;
        for (const marca of ["", "&sem-ancora=1"]) {
          const r = await bruta(`/bncc/computacao?${consulta}${marca}&painel=1`);
          assert.equal(r.status, 307, consulta);
          const [caminho, ancora] = r.location.split("#");
          const pesquisa = new URLSearchParams(caminho.split("?")[1] ?? "");
          assert.equal(ancora, marca ? undefined : "resultados", `${consulta}${marca}: âncora só sem a navegação suave`);
          for (const [chave, valor] of pesquisa) assert.ok(valor !== "", `${consulta}: parâmetro vazio ${chave}`);
          assert.equal(new Set(pesquisa.keys()).size, [...pesquisa.keys()].length, `${consulta}: parâmetro repetido`);
          assert.ok(!/painel|escolher-ano|sem-ancora|pagina/.test(caminho), `${consulta}: parâmetro interno ou página 2+: ${r.location}`);
          const etapaFinal = pesquisa.get("etapa") ?? "";
          for (const chave of ["ano", "eixo", "competencia"]) if (pesquisa.has(chave)) assert.ok(permitidos[etapaFinal].includes(chave), `${consulta}: ${chave} não se aplica a "${etapaFinal}": ${r.location}`);
          if (pesquisa.has("ano")) assert.ok((etapaFinal === "anos-iniciais" ? ["1", "2", "3", "4", "5"] : ["6", "7", "8", "9"]).includes(pesquisa.get("ano")), `${consulta}: ano de outro segmento: ${r.location}`);
          verificados++;
        }
      }
    }
  }
  assert.ok(verificados >= 400);
  assert.equal((await bruta("/bncc/computacao?etapa=anos-iniciais&ano=3&eixo=mundo-digital&q=dados&painel=1")).location, "/bncc/computacao?etapa=anos-iniciais&ano=3&eixo=mundo-digital&q=dados#resultados");
  assert.equal((await bruta("/bncc/computacao?etapa=anos-iniciais&ano=3&eixo=mundo-digital&q=dados&painel=1&sem-ancora=1")).location, "/bncc/computacao?etapa=anos-iniciais&ano=3&eixo=mundo-digital&q=dados");
  assert.equal((await bruta("/bncc/computacao?etapa=&ano=&eixo=&competencia=&q=&painel=1")).location, "/bncc/computacao#resultados");
});

test("filtros invisíveis nunca atuam: URLs digitadas à mão com filtro que a etapa não mostra ignoram o filtro, avisam e nunca dão erro", async () => {
  const casos = [
    ["?etapa=todas&eixo=mundo-digital", 141], ["?etapa=todas&ano=3", 141], ["?etapa=todas&competencia=3", 141], ["?etapa=todas&ano=3&eixo=mundo-digital&competencia=2", 141],
    ["?eixo=mundo-digital", null], ["?etapa=educacao-infantil&ano=3", 11], ["?etapa=educacao-infantil&competencia=2", 11], ["?etapa=educacao-infantil&ano=3&competencia=2", 11],
    ["?etapa=anos-iniciais&ano=8", 50], ["?etapa=anos-finais&ano=2", 54], ["?etapa=anos-iniciais&competencia=3", 50], ["?etapa=anos-finais&competencia=3", 54],
    ["?etapa=ensino-medio&ano=3", 26], ["?etapa=ensino-medio&eixo=mundo-digital", 26], ["?etapa=ensino-medio&ano=7&eixo=cultura-digital", 26],
  ];
  for (const [caminho, esperado] of casos) {
    const r = await render(`/bncc/computacao${caminho}`);
    assert.equal(r.status, 200, caminho);
    assert.ok(!r.html.includes("Não foi possível carregar"), caminho);
    assert.match(principal(r.html), /<ul class="comp-avisos" aria-label="Avisos sobre os filtros">/, `${caminho}: aviso visível`);
    if (esperado === null) assert.ok(Number.isNaN(contagem(r.html)) && !codigos(r.html).length, `${caminho}: sem etapa não há resultados filtrados por um eixo invisível`);
    else assert.equal(contagem(r.html), esperado, `${caminho}: o filtro invisível não pode estar atuando`);
    assert.doesNotMatch(texto(principal(r.html).match(/<ul class="comp-avisos"[^]*?<\/ul>/)[0]), /undefined|\[object/);
    assert.ok(!/class="active"/.test(fieldsetAno(r.html).replace(/<button [^>]*value=""[^>]*>/, "")), `${caminho}: nenhum botão de ano ativo escondido`);
  }
  // As ações do painel, ao contrário, nunca mostram aviso (o servidor limpa em silêncio).
  for (const envio of ["etapa=todas&eixo=mundo-digital", "etapa=ensino-medio&ano=3", "etapa=educacao-infantil&competencia=2"]) await enviar(envio);
});

test("voltar, avançar e recarregar: a página é função só da URL e o formulário é remontado com os valores da URL", async () => {
  for (const caminho of ["/bncc/computacao?etapa=anos-iniciais&ano=4&q=dados", "/bncc/computacao?etapa=ensino-medio&competencia=3", "/bncc/computacao?etapa=educacao-infantil&eixo=mundo-digital", "/bncc/computacao"]) {
    const primeira = await bruta(caminho);
    const segunda = await bruta(caminho);
    assert.equal(primeira.html, segunda.html, `${caminho}: mesma URL, mesma página`);
    const f = painel(primeira.html);
    const consulta = new URL(`http://x${caminho}`).searchParams;
    assert.equal(selecionada(primeira.html, "comp-etapa"), consulta.get("etapa") ?? "todas", caminho);
    if (consulta.get("q")) assert.match(f, new RegExp(`name="q" value="${consulta.get("q")}"`));
  }
  assert.match(sem_comentarios(lerComponente()), /<form\s+key=\{parametros\}/, "voltar/avançar não deixam um <select> com valor antigo");
});
