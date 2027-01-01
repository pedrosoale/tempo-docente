import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// As páginas /bncc/{codigo} saem do build como arquivos estáticos em
// dist/client/bncc/{codigo}.html. Expectativas derivadas DIRETAMENTE dos JSONs do catálogo (data/bncc),
// sem reutilizar o código da página. Exige `npm run build` feito antes (o `npm test` já faz).

const RAIZ = new URL("../", import.meta.url);
const raiz = fileURLToPath(RAIZ);
const ATIVOS = join(raiz, "dist", "client");
const PAGINAS = join(ATIVOS, "bncc");
const BASE = "https://tempodocente.com.br";
const LIMITE_SEGURO = 19000;
const LIMITE_OFICIAL = 20000;

const sha256 = (dados) => createHash("sha256").update(dados).digest("hex");
// O React escapa & < > " ' desta forma no HTML.
const esc = (texto) => texto.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

// Rótulo de exibição aprovado para a seção "Fonte primária" das fichas do Ensino Médio
// (app/(bncc-skill)/bncc/[codigo]/page.tsx, `fonteLabelMedio`): o documento citado em
// `versao_fonte` nomeia só Educação Infantil e Ensino Fundamental, mas o PDF consolidado também
// cobre o Ensino Médio (confirmado no sumário do próprio PDF). Só essa etapa troca o valor
// literal do campo pelo rótulo; as demais continuam exigindo o texto de `versao_fonte` tal como
// importado do catálogo.
const ROTULO_FONTE_ENSINO_MEDIO = "BNCC (documento consolidado) — Ensino Médio";

const fonte = readFileSync(new URL("lib/bncc/data.ts", RAIZ), "utf8");
const arquivosDoCatalogo = [...fonte.matchAll(/from "@\/data\/bncc\/([^"]+\.json)"/g)].map((m) => m[1]);
const registros = arquivosDoCatalogo.flatMap((arquivo) => JSON.parse(readFileSync(new URL(`data/bncc/${arquivo}`, RAIZ), "utf8")).registros);
const comPagina = registros.filter((r) => r.codigo && (r.tipo === "habilidade" || r.tipo === "objetivo_aprendizagem"));
const esperados = comPagina.map((r) => r.codigo.toLowerCase()).sort();
const porCodigo = new Map(comPagina.map((r) => [r.codigo.toLowerCase(), r]));
const html = (codigo) => readFileSync(join(PAGINAS, `${codigo}.html`), "utf8");

function listar(pasta) {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listar(join(pasta, e.name)) : [join(pasta, e.name)]));
}

function tituloEsperado(r) {
  if (r.tipo === "objetivo_aprendizagem") return `${r.codigo} — Objetivo de aprendizagem e desenvolvimento da BNCC (Educação Infantil) | Tempo Docente`;
  if (r.etapa === "Ensino Médio") return `${r.codigo} — Habilidade BNCC de ${r.componente} (Ensino Médio) | Tempo Docente`;
  return `${r.codigo} — Habilidade BNCC de ${r.componente} do ${r.ano} | Tempo Docente`;
}

test("o catálogo gera 1 página por habilidade e objetivo, sem códigos repetidos nem internos", () => {
  assert.ok(esperados.length > 1000);
  assert.equal(new Set(esperados).size, esperados.length, "código repetido no catálogo");
  const semPagina = registros.filter((r) => !comPagina.includes(r));
  assert.ok(semPagina.every((r) => !r.codigo), "registro com código e sem página no catálogo");
});

test("dist/client/bncc tem exatamente as páginas do catálogo: nenhuma ausente, nenhuma extra, só .html", () => {
  assert.ok(existsSync(PAGINAS), "dist/client/bncc ausente: rode o build");
  const arquivos = readdirSync(PAGINAS).sort();
  assert.ok(arquivos.every((nome) => /^[a-z0-9]+\.html$/.test(nome)), "arquivo fora do padrão {codigo}.html");
  const gerados = arquivos.map((nome) => nome.replace(/\.html$/, ""));
  assert.deepEqual(gerados.filter((c) => !esperados.includes(c)), [], "páginas extras");
  assert.deepEqual(esperados.filter((c) => !gerados.includes(c)), [], "páginas ausentes");
  assert.equal(gerados.length, esperados.length);
  // nada de .rsc, de 404.html nem de página das outras rotas BNCC
  const todos = listar(ATIVOS);
  assert.equal(todos.filter((c) => c.endsWith(".rsc")).length, 0);
  assert.equal(existsSync(join(ATIVOS, "404.html")), false);
  assert.deepEqual(todos.filter((c) => c.endsWith(".html") && !c.startsWith(PAGINAS)), [], "HTML estático fora de /bncc/{codigo}");
});

test("o manifesto do build confere com os arquivos e com o BUILD_ID", () => {
  const manifesto = JSON.parse(readFileSync(join(raiz, "dist", "server", "bncc-paginas-estaticas.json"), "utf8"));
  assert.equal(manifesto.padrao, "/bncc/:codigo");
  assert.equal(manifesto.buildId, readFileSync(join(raiz, "dist", "server", "BUILD_ID"), "utf8").trim());
  assert.equal(manifesto.total, esperados.length);
  assert.deepEqual(Object.keys(manifesto.paginas).sort(), esperados);
  for (const codigo of esperados) assert.equal(manifesto.paginas[codigo], sha256(readFileSync(join(PAGINAS, `${codigo}.html`))), `${codigo}: hash diferente do manifesto`);
});

test("cada página tem código, texto oficial, campos curriculares, título, descrição e canonical corretos", () => {
  for (const codigo of esperados) {
    const r = porCodigo.get(codigo);
    const doc = html(codigo);
    assert.match(doc, /^<!DOCTYPE html>/i, `${codigo}: sem doctype`);
    assert.equal((doc.match(/<h1[ >]/g) ?? []).length, 1, `${codigo}: deve haver um único h1`);
    assert.ok(doc.includes(`<h1>${esc(r.texto)}</h1>`), `${codigo}: texto oficial diferente`);
    assert.ok(doc.includes(`<code>${r.codigo}</code>`), `${codigo}: código ausente`);
    assert.ok(doc.includes(`<title>${esc(tituloEsperado(r))}</title>`), `${codigo}: título diferente`);
    assert.match(doc, /<meta name="description" content="[^"]{20,}"/, `${codigo}: description ausente`);
    assert.ok(doc.includes(`<link rel="canonical" href="${BASE}/bncc/${codigo}"`), `${codigo}: canonical incorreto`);
    assert.equal(doc.includes("localhost") || doc.includes("127.0.0.1"), false, `${codigo}: endereço local no HTML`);
    assert.ok(doc.includes(`<span aria-current="page">${r.codigo}</span>`), `${codigo}: aria-current ausente`);
    assert.ok(doc.includes('aria-label="Breadcrumb"'), `${codigo}: breadcrumb ausente`);
    if (r.pagina_fonte !== undefined && r.pagina_fonte !== null && String(r.pagina_fonte) !== "") assert.ok(doc.includes(esc(String(r.pagina_fonte))), `${codigo}: página da fonte`);
    for (const campo of ["etapa", "componente", "ano", "unidade_tematica", "campo_atuacao", "campo_experiencia", "faixa_etaria"]) {
      if (typeof r[campo] === "string" && r[campo]) assert.ok(doc.includes(esc(r[campo])), `${codigo}: ${campo} ausente`);
    }
    // versao_fonte: rótulo aprovado no Ensino Médio, valor literal do catálogo nas demais etapas.
    if (r.etapa === "Ensino Médio") {
      assert.ok(doc.includes(esc(ROTULO_FONTE_ENSINO_MEDIO)), `${codigo}: rótulo da fonte do Ensino Médio ausente`);
    } else if (typeof r.versao_fonte === "string" && r.versao_fonte) {
      assert.ok(doc.includes(esc(r.versao_fonte)), `${codigo}: versao_fonte ausente`);
    }
    if (r.objeto_conhecimento) for (const linha of r.objeto_conhecimento.split("\n")) assert.ok(doc.includes(esc(linha)), `${codigo}: objeto de conhecimento`);
  }
});

test("todo link interno /bncc/{codigo} das páginas estáticas leva a outra página estática existente", () => {
  const existentes = new Set(esperados);
  for (const codigo of esperados) {
    for (const [, alvo] of html(codigo).matchAll(/href="\/bncc\/((?:ei|ef|em)[0-9][0-9a-z]*)"/g)) assert.ok(existentes.has(alvo), `${codigo} aponta para ${alvo}, sem página`);
  }
});

test("a rota de código inexistente continua sendo atendida pelo Worker e responde 404", async () => {
  const { default: worker } = await import(new URL("dist/server/index.js", RAIZ).href);
  const env = { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  for (const rota of ["/bncc/ef99xx99", "/bncc/zzz", "/bncc/ef05ma07x"]) {
    const resposta = await worker.fetch(new Request(`${BASE}${rota}`), env, ctx);
    assert.equal(resposta.status, 404, rota);
  }
  const existente = await worker.fetch(new Request(`${BASE}/bncc/ef05ma07`), env, ctx);
  assert.equal(existente.status, 200, "o Worker ainda responde a habilidade (fallback), como antes");
});

test("o sitemap tem exatamente uma URL por ficha estática, sem parâmetros", async () => {
  const { default: worker } = await import(new URL("dist/server/index.js", RAIZ).href);
  const env = { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } };
  const xml = await (await worker.fetch(new Request(`${BASE}/sitemap.xml`), env, { waitUntil() {}, passThroughOnException() {} })).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const codigo of esperados) assert.equal(urls.filter((u) => u === `${BASE}/bncc/${codigo}`).length, 1, `${codigo} no sitemap`);
  assert.ok(urls.every((u) => !u.includes("?")));
});

test("a quantidade de ativos fica abaixo de 19.000 e do limite de 20.000 do plano gratuito (regra do Wrangler)", () => {
  const ignorados = new Set([".assetsignore", "_redirects", "_headers"]);
  const padroes = readFileSync(join(ATIVOS, ".assetsignore"), "utf8").split("\n").filter(Boolean);
  const total = listar(ATIVOS).map((c) => c.slice(ATIVOS.length + 1).replaceAll("\\", "/")).filter((r) => !ignorados.has(r) && !padroes.some((p) => r === p || r.startsWith(`${p}/`))).length;
  assert.ok(total < LIMITE_SEGURO, `ativos: ${total}`);
  assert.ok(total < LIMITE_OFICIAL);
});

test("o build roda o gerador depois do vinext build, e o gerador só toca a rota /bncc/:codigo", () => {
  const pacote = JSON.parse(readFileSync(new URL("package.json", RAIZ), "utf8"));
  assert.match(pacote.scripts.build, /vinext build && node scripts\/bncc\/gerar-paginas-estaticas\.mjs$/);
  const gerador = readFileSync(new URL("scripts/bncc/gerar-paginas-estaticas.mjs", RAIZ), "utf8");
  const regras = readFileSync(new URL("scripts/bncc/paginas-estaticas-lib.mjs", RAIZ), "utf8");
  assert.match(regras, /export const PADRAO = "\/bncc\/:codigo"/);
  assert.match(gerador, /import \{[^}]*\bPADRAO\b[^}]*\} from "\.\/paginas-estaticas-lib\.mjs"/);
  assert.match(gerador, /pedir\(`\/bncc\/\$\{codigo\}`\)/);
  assert.equal(/--prerender-all|runPrerender|injectPregenerated|prerenderApp|appRouter/.test(gerador.replace(/\/\/.*$/gm, "")), false);
});

test("duas execuções do gerador sobre o mesmo build dão a mesma lista e o mesmo conteúdo", { timeout: 600000 }, (t) => {
  // Roda numa cópia temporária do que o gerador lê, para não mexer em dist/ enquanto outros arquivos de teste o leem.
  const sombra = mkdtempSync(join(tmpdir(), "bncc-determinismo-"));
  t.after(() => rmSync(sombra, { recursive: true, force: true }));
  for (const item of ["app", "lib", "data/bncc", "scripts/bncc", "dist/server", "dist/client/.assetsignore", "package.json"]) {
    cpSync(join(raiz, item), join(sombra, item), { recursive: true });
  }
  rmSync(join(sombra, "dist", "server", "bncc-paginas-estaticas.json"));
  execFileSync(process.execPath, ["scripts/bncc/gerar-paginas-estaticas.mjs"], { cwd: sombra, stdio: "pipe" });
  const manifesto = (base) => readFileSync(join(base, "dist", "server", "bncc-paginas-estaticas.json"), "utf8");
  assert.equal(manifesto(sombra), manifesto(raiz));
  assert.equal(readdirSync(join(sombra, "dist", "client", "bncc")).length, esperados.length);
});
