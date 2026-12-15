import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { TETO_DE_ATIVOS, conferirCaminhos, conferirOrcamento, contarAtivos, fichasDoCatalogo, problemasDaPagina, publicar, removerSaida, sha256 } from "../scripts/bncc/paginas-estaticas-lib.mjs";

// Rodada 64: as fichas estáticas mostram o artigo sem JavaScript, e o gerador recusa saída defeituosa.
// Exige `npm run build` feito antes. Este arquivo só LÊ dist/; as mutações acontecem em pastas temporárias.

const raiz = fileURLToPath(new URL("../", import.meta.url));
const PAGINAS = join(raiz, "dist", "client", "bncc");
const fichas = fichasDoCatalogo(raiz);
const html = (codigo) => readFileSync(join(PAGINAS, `${codigo}.html`), "utf8");

const temporaria = (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "bncc-mutacao-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  return pasta;
};

test("sem JavaScript: as 1.579 fichas trazem o artigo direto no HTML, nenhuma oculta", () => {
  assert.equal(fichas.size, 1579);
  const reprovadas = [...fichas].map(([codigo, registro]) => [codigo, problemasDaPagina(html(codigo), codigo, registro)]).filter(([, p]) => p.length > 0);
  assert.deepEqual(reprovadas.slice(0, 5), []);
  assert.equal(reprovadas.length, 0, `${reprovadas.length} fichas reprovadas`);
});

test("a ficha está fora da fronteira de loading e não há duas rotas para o mesmo endereço", () => {
  assert.ok(existsSync(join(raiz, "app", "(bncc-skill)", "bncc", "[codigo]", "page.tsx")));
  assert.equal(existsSync(join(raiz, "app", "bncc", "[codigo]")), false, "a rota antiga não pode continuar");
  const nomes = readdirSync(join(raiz, "app", "(bncc-skill)"), { recursive: true }).map(String);
  assert.equal(nomes.some((n) => /loading\.tsx$/.test(n)), false, "nenhum loading.tsx no grupo da ficha");
  assert.ok(existsSync(join(raiz, "app", "bncc", "loading.tsx")), "as demais páginas da BNCC mantêm o seu loading");
});

test("o Worker (fallback) também entrega o artigo direto, inclusive nas fichas que antes vinham ocultas", async () => {
  const { default: worker } = await import(new URL("../dist/server/index.js", import.meta.url).href);
  const env = { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } };
  for (const codigo of ["ef69lp53", "ef69lp42", "ef01lp19", "em13cnt101", "ei01cg01"]) {
    const resposta = await worker.fetch(new Request(`https://tempodocente.com.br/bncc/${codigo}`), env, { waitUntil() {}, passThroughOnException() {} });
    const corpo = await resposta.text();
    assert.equal(resposta.status, 200, codigo);
    assert.match(corpo, /<main[^>]*id="main-content"[^>]*>(?:<!--[^>]*-->)*<article class="bncc-skill-page">/, `${codigo}: artigo não está direto no <main>`);
    assert.equal(corpo.includes("bncc-loading-grid\"><div></div>"), false, `${codigo}: esqueleto de carga no HTML`);
  }
});

test("o projeto não importa nenhum módulo interno do vinext para pré-gerar as fichas", async () => {
  const comImportacaoInterna = [];
  const visitar = (pasta) => {
    for (const e of readdirSync(join(raiz, pasta), { withFileTypes: true })) {
      const caminho = `${pasta}/${e.name}`;
      if (e.isDirectory()) visitar(caminho);
      else if (/\.(mjs|js|ts|tsx)$/.test(e.name) && /vinext\/internal\/|["']node_modules["'], ["']vinext["']|vinext\/dist\//.test(readFileSync(join(raiz, caminho), "utf8"))) comImportacaoInterna.push(caminho);
    }
  };
  for (const pasta of ["app", "lib", "scripts", "worker", "build"]) visitar(pasta);
  assert.deepEqual(comImportacaoInterna, []);
  // compatibilidade mínima de que o gerador depende: o Worker compilado expõe fetch() e roda em Node
  const { default: worker } = await import(new URL("../dist/server/index.js", import.meta.url).href);
  assert.equal(typeof worker.fetch, "function");
});

test("mutação: página ausente, extra, duplicada ou com caminho inválido é recusada", () => {
  const certos = [...fichas.keys()].map((c) => `/bncc/${c}`);
  assert.equal(conferirCaminhos(certos, fichas).length, fichas.size);
  assert.throws(() => conferirCaminhos(certos.slice(1), fichas), /Faltam 1 página/);
  assert.throws(() => conferirCaminhos([...certos, "/bncc/ef99xx99"], fichas), /não estão no catálogo/);
  assert.throws(() => conferirCaminhos([...certos, certos[0]], fichas), /mais de uma vez/);
  for (const ruim of ["/bncc/EF01LP01", "/bncc/../x", "/bncc/ef01lp01/", "/saeb/ef01lp01", undefined]) {
    assert.throws(() => conferirCaminhos([...certos, ruim], fichas), /fora do padrão/, String(ruim));
  }
});

test("mutação: HTML sem artigo, oculto, com canonical ou texto trocado é reprovado", () => {
  const codigo = "ef05ma07";
  const registro = fichas.get(codigo);
  const bom = html(codigo);
  assert.deepEqual(problemasDaPagina(bom, codigo, registro), []);
  const artigo = /<article class="bncc-skill-page">[\s\S]*?<\/article>/.exec(bom)[0];
  const reprova = (mutado, motivo) => {
    assert.notEqual(mutado, bom, `a mutação "${motivo}" não alterou o HTML`);
    assert.match(problemasDaPagina(mutado, codigo, registro).join("; "), motivo);
  };
  reprova(bom.replace(artigo, ""), /esperava 1 artigo/);
  reprova(bom.replace(artigo, `<div hidden="">${artigo}</div>`), /artigo oculto/);
  reprova(bom.replace(artigo, `<div aria-hidden="true">${artigo}</div>`), /artigo oculto/);
  reprova(bom.replace(artigo, `<div style="display:none">${artigo}</div>`), /artigo oculto/);
  reprova(bom.replace(artigo, `<template>${artigo}</template>`), /artigo oculto/);
  reprova(bom.replace(artigo, `<template id="B:0"></template><div class="container bncc-loading"></div>`).replace("</body>", `<div hidden id="S:0">${artigo}</div></body>`), /depende de script|artigo fora|artigo oculto/);
  reprova(bom.replace(`/bncc/${codigo}"`, `/bncc/ef05ma08"`).replace(/<link rel="canonical" href="[^"]*"/, '<link rel="canonical" href="http://localhost:3000/x"'), /canonical incorreto/);
  reprova(bom.replace(/<h1>[\s\S]*?<\/h1>/, "<h1>Outro texto</h1>"), /texto oficial diferente/);
  reprova(bom.replace('id="curriculum-title"', 'id="outro"'), /sem informações curriculares/);
});

test("mutação: publicação é tudo ou nada, e a pasta de destino não fica parcial", (t) => {
  const pasta = temporaria(t);
  const [origem, montagem, destino] = ["origem", "montagem", "destino"].map((n) => join(pasta, n));
  mkdirSync(origem);
  const hashes = {};
  for (const codigo of ["ef01lp01", "ef01lp02", "ef01lp03"]) {
    writeFileSync(join(origem, `${codigo}.html`), `<!DOCTYPE html>${codigo}`);
    hashes[codigo] = sha256(`<!DOCTYPE html>${codigo}`);
  }
  let copias = 0;
  assert.throws(() => publicar(origem, montagem, destino, hashes, (de, para) => { if (++copias === 2) throw new Error("disco cheio"); copyFileSync(de, para); }), /disco cheio/);
  assert.equal(existsSync(destino), false, "falha no meio: destino não pode existir");
  assert.throws(() => publicar(origem, montagem, destino, hashes, (de, para) => writeFileSync(para, "corrompido")), /Cópia diferente/);
  assert.equal(existsSync(destino), false);
  assert.throws(() => publicar(origem, montagem, destino, { ...hashes, ef01lp04: "x" }), /ENOENT/);
  assert.equal(existsSync(destino), false);
  publicar(origem, montagem, destino, hashes);
  assert.equal(readdirSync(destino).length, 3);
  writeFileSync(join(destino, "segredo.txt"), "não é do gerador");
  assert.throws(() => removerSaida(destino), /não é do gerador/);
  assert.ok(existsSync(join(destino, "segredo.txt")), "nada é apagado quando há arquivo estranho");
});

test("mutação: o orçamento de ativos falha ao atingir 19.000", () => {
  assert.equal(TETO_DE_ATIVOS, 19000);
  assert.equal(conferirOrcamento(17419, 1579), 18998);
  assert.throws(() => conferirOrcamento(17421, 1579), /19000 arquivos/);
  assert.throws(() => conferirOrcamento(18000, 1579), /Orçamento de ativos estourado/);
  const semFichas = contarAtivos(join(raiz, "dist", "client")) - fichas.size;
  assert.ok(semFichas + fichas.size < TETO_DE_ATIVOS);
});

// Mutações de ponta a ponta: o gerador DE VERDADE, numa cópia mínima do projeto, com um Worker falso.
const WORKER_FALSO = (defeito) => `
import { readFileSync, existsSync } from "node:fs";
const paginas = ${JSON.stringify(PAGINAS)};
export default { async fetch(request) {
  const codigo = new URL(request.url).pathname.split("/").pop();
  const arquivo = paginas + "/" + codigo + ".html";
  let status = existsSync(arquivo) ? 200 : 404;
  let html = status === 200 ? readFileSync(arquivo, "utf8") : "não encontrada";
  ${defeito}
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
} };
`;

function projetoFalso(t, worker) {
  const pasta = temporaria(t);
  for (const item of ["scripts/bncc", "lib/bncc/data.ts", "data/bncc", "package.json"]) cpSync(join(raiz, item), join(pasta, item), { recursive: true });
  for (const sub of ["app/(x)/bncc/[codigo]", "dist/server", "dist/client"]) mkdirSync(join(pasta, sub), { recursive: true });
  writeFileSync(join(pasta, "app", "(x)", "bncc", "[codigo]", "page.tsx"), "");
  writeFileSync(join(pasta, "dist", "server", "BUILD_ID"), "teste");
  if (worker !== null) writeFileSync(join(pasta, "dist", "server", "index.js"), worker);
  return pasta;
}
const gerar = (pasta) => spawnSync(process.execPath, ["scripts/bncc/gerar-paginas-estaticas.mjs"], { cwd: pasta, encoding: "utf8", timeout: 300000 });
const nadaPublicado = (pasta) => {
  for (const item of ["dist/client/bncc", "dist/server/bncc-paginas-estaticas.json", "dist/.bncc-paginas-estaticas"]) assert.equal(existsSync(join(pasta, item)), false, item);
};

test("ponta a ponta: com o Worker íntegro o gerador publica as 1.579 fichas", { timeout: 600000 }, (t) => {
  const pasta = projetoFalso(t, WORKER_FALSO(""));
  const r = gerar(pasta);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readdirSync(join(pasta, "dist", "client", "bncc")).length, fichas.size);
});

for (const [nome, defeito, mensagem] of [
  ["artigo oculto numa ficha", 'if (codigo === "ef05ma07") html = html.replace(\'<article class="bncc-skill-page">\', \'<div hidden=""><article class="bncc-skill-page">\').replace("</article>", "</article></div>");', /1 página\(s\) reprovada\(s\):[\s\S]*ef05ma07: artigo oculto/],
  ["canonical trocado", 'if (codigo === "ef05ma07") html = html.replace(\'rel="canonical" href="https://tempodocente.com.br\', \'rel="canonical" href="http://localhost:3000\');', /canonical incorreto/],
  ["texto oficial trocado", 'if (codigo === "ef05ma07") html = html.replace(/<h1>[^<]*<\\/h1>/, "<h1>outro</h1>");', /texto oficial diferente/],
  ["título fora do <head> (metadados em fluxo)", 'if (codigo === "ef05ma07") { const t = html.match(/<title>[^<]*<\\/title>/)[0]; html = html.replace(t, "").replace("</body>", t + "</body>"); }', /ef05ma07: metadados incompletos no <head>/],
  ["ficha com erro 500", 'if (codigo === "ef05ma07") status = 500;', /respondeu 500 para \/bncc\/ef05ma07/],
  ["código inexistente respondendo 200", "if (status === 404) status = 200;", /inexistente deveria dar 404/],
]) {
  test(`ponta a ponta, mutação: ${nome} → o build falha e nada é publicado`, { timeout: 600000 }, (t) => {
    const pasta = projetoFalso(t, WORKER_FALSO(defeito));
    const r = gerar(pasta);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, mensagem);
    nadaPublicado(pasta);
  });
}

test("ponta a ponta, mutação: sem build, sem fetch() ou com duas rotas, o gerador falha com mensagem clara", (t) => {
  for (const [worker, preparo, mensagem] of [
    [null, () => {}, /Saída do build incompleta/],
    ["export default {};", () => {}, /não exporta um Worker com fetch/],
    ["export default { fetch() {} };", (pasta) => { mkdirSync(join(pasta, "app", "bncc", "[codigo]"), { recursive: true }); writeFileSync(join(pasta, "app", "bncc", "[codigo]", "page.tsx"), ""); }, /encontrei 2/],
  ]) {
    const pasta = projetoFalso(t, worker);
    preparo(pasta);
    const r = gerar(pasta);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, mensagem);
    nadaPublicado(pasta);
  }
});
