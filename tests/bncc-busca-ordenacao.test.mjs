import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import arteFinais from "../data/bncc/arte-anos-finais.json" with { type: "json" };
import arteIniciais from "../data/bncc/arte-anos-iniciais.json" with { type: "json" };
import cienciasFinais from "../data/bncc/ciencias-anos-finais.json" with { type: "json" };
import cienciasIniciais from "../data/bncc/ciencias-anos-iniciais.json" with { type: "json" };
import competenciasGerais from "../data/bncc/competencias-gerais.json" with { type: "json" };
import edFisicaFinais from "../data/bncc/educacao-fisica-anos-finais.json" with { type: "json" };
import edFisicaIniciais from "../data/bncc/educacao-fisica-anos-iniciais.json" with { type: "json" };
import educacaoInfantil from "../data/bncc/educacao-infantil.json" with { type: "json" };
import medioNatureza from "../data/bncc/ensino-medio-ciencias-da-natureza.json" with { type: "json" };
import medioHumanas from "../data/bncc/ensino-medio-ciencias-humanas.json" with { type: "json" };
import medioPortugues from "../data/bncc/ensino-medio-lingua-portuguesa.json" with { type: "json" };
import medioLinguagens from "../data/bncc/ensino-medio-linguagens.json" with { type: "json" };
import medioMatematica from "../data/bncc/ensino-medio-matematica.json" with { type: "json" };
import religiosoFinais from "../data/bncc/ensino-religioso-anos-finais.json" with { type: "json" };
import religiosoIniciais from "../data/bncc/ensino-religioso-anos-iniciais.json" with { type: "json" };
import geografiaFinais from "../data/bncc/geografia-anos-finais.json" with { type: "json" };
import geografiaIniciais from "../data/bncc/geografia-anos-iniciais.json" with { type: "json" };
import historiaFinais from "../data/bncc/historia-anos-finais.json" with { type: "json" };
import historiaIniciais from "../data/bncc/historia-anos-iniciais.json" with { type: "json" };
import inglesFinais from "../data/bncc/lingua-inglesa-anos-finais.json" with { type: "json" };
import portuguesFinais from "../data/bncc/lingua-portuguesa-anos-finais.json" with { type: "json" };
import portuguesIniciais from "../data/bncc/lingua-portuguesa-anos-iniciais.json" with { type: "json" };
import matematicaFinais from "../data/bncc/matematica-anos-finais.json" with { type: "json" };
import matematicaIniciais from "../data/bncc/matematica-anos-iniciais.json" with { type: "json" };
import * as comp from "../lib/bncc/computacao.ts";
import * as consulta from "../lib/bncc/computacao-consulta.ts";
import { normalizarBuscaHub } from "../lib/bncc/busca-hub.ts";
import { filterSkills, uniqueSorted } from "../lib/bncc/search.mjs";
import { gerarCorpus } from "./helpers/bncc-busca-corpus.mjs";

// Rodada 54 (Etapa 2 do plano do erro 1102): a busca e a ordenação da BNCC curricular e da Computação deixaram de refazer, a cada
// requisição, a normalização dos registros, a criação do comparador e a varredura quadrática da Computação. Estes testes provam que
// NADA no resultado mudou (quantidade, códigos, ordem, agrupamento, paginação, avisos, projeção) e que o trabalho repetido sumiu.

const FIXADOS = new URL("./helpers/bncc-busca-fixados.json", import.meta.url);
const registros = (dataset) => dataset.registros;

// Mesma montagem de lib/bncc/data.ts (ordem incluída), feita aqui a partir dos JSONs porque data.ts usa o alias "@/" do bundler.
const COMPONENTES = [
  { slug: "matematica", skills: [...registros(matematicaIniciais), ...registros(matematicaFinais)] },
  { slug: "lingua-portuguesa", skills: [...registros(portuguesIniciais), ...registros(portuguesFinais)] },
  { slug: "arte", skills: [...registros(arteIniciais), ...registros(arteFinais)] },
  { slug: "educacao-fisica", skills: [...registros(edFisicaIniciais), ...registros(edFisicaFinais)] },
  { slug: "lingua-inglesa", skills: registros(inglesFinais) },
  { slug: "ciencias", skills: [...registros(cienciasIniciais), ...registros(cienciasFinais)] },
  { slug: "geografia", skills: [...registros(geografiaIniciais), ...registros(geografiaFinais)] },
  { slug: "historia", skills: [...registros(historiaIniciais), ...registros(historiaFinais)] },
  { slug: "ensino-religioso", skills: [...registros(religiosoIniciais), ...registros(religiosoFinais)] },
];
const fundamental = COMPONENTES.flatMap((c) => c.skills);
const habilidades = (dataset) => registros(dataset).filter((r) => r.tipo === "habilidade");
const competencias = (dataset) => registros(dataset).filter((r) => r.tipo === "competencia_especifica");
const medio = [...habilidades(medioLinguagens), ...registros(medioPortugues), ...habilidades(medioMatematica), ...habilidades(medioNatureza), ...habilidades(medioHumanas)];
const medioComp = [...competencias(medioLinguagens), ...competencias(medioMatematica), ...competencias(medioNatureza), ...competencias(medioHumanas)];
const infantilObjetivos = registros(educacaoInfantil).filter((r) => r.tipo === "objetivo_aprendizagem");
const infantilDireitos = registros(educacaoInfantil).filter((r) => r.tipo === "direito_aprendizagem");
const registrosHub = [...fundamental, ...registros(competenciasGerais), ...medio, ...medioComp, ...infantilObjetivos, ...infantilDireitos];

const entradas = { filterSkills, uniqueSorted, normalizarBuscaHub, registrosHub, componentes: COMPONENTES, medioSkills: medio, infantilObjetivos, consulta, comp };

test("a montagem do catálogo neste teste coincide com a da aplicação (1.616 registros; Computação com 141)", () => {
  assert.equal(registrosHub.length, 1616);
  assert.equal(fundamental.length, 1303);
  assert.equal(medio.length, 183);
  assert.equal(comp.listarHabilidades().length, 141);
});

test("equivalência completa: 522 cenários (busca, filtros, opções ordenadas, paginação, agrupamento, avisos) idênticos ao código anterior", () => {
  // Somente leitura: este teste nunca regrava as impressões fixadas (qualquer mudança no catálogo ou no comportamento exige revisão humana).
  const atual = gerarCorpus(entradas);
  const esperado = JSON.parse(readFileSync(FIXADOS, "utf8"));
  assert.deepEqual(Object.keys(atual), Object.keys(esperado), "o conjunto de cenários mudou");
  const diferentes = Object.keys(esperado).filter((id) => `${atual[id].qtd}:${atual[id].hash.slice(0, 32)}` !== esperado[id]);
  assert.deepEqual(diferentes, [], `cenários com resultado diferente do código anterior: ${diferentes.slice(0, 5).join(" | ")}`);
});

test("o corpus cobre os casos exigidos: código, acento, caixa, espaços, controle, consulta longa, sem resultado, filtros, páginas e parâmetros inválidos", () => {
  const ids = Object.keys(JSON.parse(readFileSync(FIXADOS, "utf8"))).join("\n");
  for (const marca of ['hub|q="EF07MA18"', 'hub|q="fração"', 'hub|q="fracao"', 'hub|q="FRAÇÃO"', 'hub|q="  frações   decimais "', "u0000", '"zzzzqq"', "comp|", 'pagina":"7"', 'pagina":"abc"', 'etapa":"inexistente"', "EF05CO011", "expl|", "infantil|", "medio|", "unico|"]) {
    assert.ok(ids.includes(marca), `corpus sem o caso ${marca}`);
  }
  assert.ok(ids.split("\n").some((id) => id.includes("d".repeat(40))), "corpus sem consulta longa");
});

test("busca com acento, sem acento, caixa alta e espaços extras devolve exatamente os mesmos registros (e na mesma ordem)", () => {
  const codigos = (q) => filterSkills(registrosHub, { query: q }).map((r) => r.codigo ?? r.slug);
  const base = codigos("fração");
  assert.ok(base.length > 0);
  for (const variante of ["fracao", "FRAÇÃO", "  Fração  ", "FRACAO"]) assert.deepEqual(codigos(variante), base, variante);
  assert.deepEqual(codigos("ef07ma18"), codigos("EF07MA18"));
  assert.deepEqual(codigos("EF07MA18"), ["EF07MA18"]);
});

test("busca e ordenação não mudam os dados: nenhum registro é alterado e nenhuma chave é acrescentada", () => {
  const antes = JSON.stringify(registrosHub);
  const chaves = registrosHub.slice(0, 50).map((r) => Reflect.ownKeys(r).length);
  for (const q of ["matemática", "fração", "EF07MA18", "brincar", "texto", "zzzz"]) filterSkills(registrosHub, { query: q });
  uniqueSorted(fundamental.map((s) => s.objeto_conhecimento ?? "").filter(Boolean));
  consulta.buscar({ etapa: "todas", ano: null, eixo: null, competencia: null, q: "algoritmo" });
  assert.equal(JSON.stringify(registrosHub), antes, "um registro foi alterado");
  assert.deepEqual(registrosHub.slice(0, 50).map((r) => Reflect.ownKeys(r).length), chaves, "uma chave foi acrescentada a um registro");
});

test("listarHabilidades e listarTodosRegistros continuam devolvendo um array novo a cada chamada, com os mesmos registros", () => {
  const a = comp.listarHabilidades();
  const b = comp.listarHabilidades();
  assert.notEqual(a, b);
  a.push("lixo");
  a.length = 0;
  assert.equal(comp.listarHabilidades().length, 141);
  assert.deepEqual(b.map((h) => h.codigo), comp.listarHabilidades().map((h) => h.codigo));
  const t = comp.listarTodosRegistros();
  t.pop();
  assert.equal(comp.listarTodosRegistros().length, 15 + 57 + 61 + 33);
});

// Referência: a fórmula anterior, reescrita aqui para comparar com a atual em muitos casos.
const referenciaUniqueSorted = (valores) => [...new Set(valores)].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));

test("ordenação: uniqueSorted dá o mesmo resultado que a fórmula anterior em todos os valores reais do catálogo e em casos sintéticos", () => {
  const listas = [];
  for (const { skills } of COMPONENTES) {
    listas.push(skills.flatMap((s) => s.anos_aplicaveis ?? [s.ano]));
    listas.push(skills.map((s) => s.unidade_tematica ?? s.campo_atuacao ?? ""));
    listas.push(skills.map((s) => s.objeto_conhecimento ?? "").filter(Boolean));
    listas.push(skills.map((s) => s.codigo));
  }
  listas.push(medio.map((s) => s.campo_atuacao ?? "").filter(Boolean), registrosHub.map((r) => r.codigo).filter(Boolean));
  listas.push(["10", "9", "2", "1", "10"], ["é", "e", "f", "E", "á", "a", "Á"], ["", "a", "", "B", "b"], ["EF01MA10", "EF01MA2", "ef01ma3", "EF01MA1"], ["1º ano", "10º ano", "2º ano"], ["ç", "c", "d", "Ç"], [], ["a"]);
  for (const lista of listas) assert.deepEqual(uniqueSorted(lista), referenciaUniqueSorted(lista));
});

test("ordenação: valores que não são texto seguem o caminho anterior (mesmo erro)", () => {
  assert.throws(() => referenciaUniqueSorted([2, 1]), TypeError);
  assert.throws(() => uniqueSorted([2, 1]), TypeError);
  assert.deepEqual(uniqueSorted([]), []);
  assert.deepEqual(uniqueSorted(["a"]), ["a"]);
});

// ---- Trabalho repetido: contagens determinísticas, com restauração garantida ----
function contando(funcoes, corpo) {
  const contagem = {};
  const originais = [];
  for (const [objeto, nome, rotulo] of funcoes) {
    const original = objeto[nome];
    originais.push([objeto, nome, original]);
    Object.defineProperty(objeto, nome, { configurable: true, writable: true, value: function (...args) { contagem[rotulo] = (contagem[rotulo] ?? 0) + 1; return original.apply(this, args); } });
  }
  try { corpo(); } finally { for (const [objeto, nome, original] of originais) Object.defineProperty(objeto, nome, { configurable: true, writable: true, value: original }); }
  return contagem;
}
const NORMALIZE = [String.prototype, "normalize", "normalize"];
const LOCALE_COMPARE = [String.prototype, "localeCompare", "localeCompare"];
const FIND = [Array.prototype, "find", "find"];

test("busca da página principal: os registros são normalizados uma vez; a busca seguinte só normaliza o termo", () => {
  filterSkills(registrosHub, { query: "geometria" }); // garante o índice montado
  const c = contando([NORMALIZE], () => {
    filterSkills(registrosHub, { query: "fração" });
    filterSkills([...registrosHub], { query: "porcentagem" }); // outro array, mesmos objetos
  });
  assert.ok((c.normalize ?? 0) <= 2, `normalizações repetidas por busca: ${c.normalize}`);
});

test("o índice não é montado na importação (sem custo no início): a normalização dos registros só ocorre na primeira busca", async () => {
  const c = contando([NORMALIZE], () => {});
  assert.equal(c.normalize ?? 0, 0);
  let importado;
  const contagem = {};
  const original = String.prototype.normalize;
  String.prototype.normalize = function (...a) { contagem.n = (contagem.n ?? 0) + 1; return original.apply(this, a); };
  try { importado = await import(`../lib/bncc/search.mjs?frio=${Date.now()}`); } finally { String.prototype.normalize = original; }
  assert.equal(contagem.n ?? 0, 0, "importar o módulo não deve normalizar nada");
  assert.equal(typeof importado.filterSkills, "function");
});

test("ordenação: o comparador é reutilizado (nenhum localeCompare e no máximo um Intl.Collator criado)", () => {
  const colecao = [];
  const original = Intl.Collator;
  let criados = 0;
  globalThis.Intl.Collator = new Proxy(original, { construct(alvo, args) { criados += 1; return new alvo(...args); } });
  let c;
  try {
    c = contando([LOCALE_COMPARE], () => {
      for (let i = 0; i < 5; i++) colecao.push(uniqueSorted(fundamental.map((s) => s.objeto_conhecimento ?? "").filter(Boolean)));
    });
  } finally { globalThis.Intl.Collator = original; }
  assert.equal(c.localeCompare ?? 0, 0, "localeCompare não deve ser chamado para textos");
  assert.ok(criados <= 1, `comparadores criados: ${criados}`);
  assert.ok(colecao.every((x) => x.length === colecao[0].length));
});

test("Computação: sem varredura quadrática — uma busca de um termo não faz buscas por código dentro de laços", () => {
  const filtros = { etapa: "todas", ano: null, eixo: null, competencia: null, q: "algoritmo" };
  consulta.buscar(filtros); // monta os índices (uma vez)
  const c = contando([FIND, NORMALIZE], () => {
    const itens = consulta.buscar(filtros);
    consulta.agruparResultados(itens);
    consulta.paginar(itens, 1);
  });
  assert.ok((c.find ?? 0) <= 3, `chamadas de find por busca: ${c.find}`);
  assert.ok((c.normalize ?? 0) <= 1, `normalizações por busca: ${c.normalize}`);
});

test("Computação: busca por literal impresso e por código oficial continuam levando ao mesmo registro", () => {
  const por = (q) => consulta.buscar({ etapa: "todas", ano: null, eixo: null, competencia: null, q }).map((i) => i.codigo);
  assert.deepEqual(por("EF05CO011"), ["EF05CO11"]);
  assert.deepEqual(por("ef05co011"), ["EF05CO11"]);
  assert.deepEqual(por("EF05CO11"), ["EF05CO11"]);
  assert.equal(comp.codigoImpressoNaFonte("EF05CO11"), "EF05CO011");
  assert.equal(comp.codigoImpressoNaFonte("ef05co11"), "EF05CO011");
  assert.equal(comp.codigoImpressoNaFonte("EF01CO01"), "EF01CO01");
  assert.equal(comp.codigoImpressoNaFonte("inexistente"), null);
  assert.equal(comp.buscarPorCodigo(" ef05co11 ")?.codigo, "EF05CO11");
  assert.equal(comp.buscarPorCodigo("computacao.ef01co01"), undefined, "id interno nunca é código");
});
