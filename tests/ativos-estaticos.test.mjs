import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Ícone do site e robots.txt como arquivos estáticos (Rodada 51, Etapa 1 da mitigação do erro 1102).
// Antes, app/icon.png virava base64 dentro do código do Worker (decodificado a cada requisição) e
// app/robots.ts era uma rota dinâmica. Aqui se testa o comportamento e o resultado do build, não nomes
// de arquivos com hash.

const RAIZ = new URL("../", import.meta.url);
const caminho = (p) => new URL(p, RAIZ);
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

// Bytes do ícone antes da mudança (o arquivo foi apenas movido de app/ para public/).
const ICONE_SHA256 = "90bc3b525ab934770412febe5161452e8d8daaecae39dda3a880619896dbf6de";
const ICONE_BYTES = 223134;
// robots.txt que o Worker devolvia, byte a byte (a regra é "tudo permitido" e o sitemap).
const ROBOTS_ANTES = "User-Agent: *\nAllow: /\n\nSitemap: https://tempodocente.com.br/sitemap.xml\n";
const ROBOTS_SHA256 = "93f8cbb9dbd8d2af27be6de044e17b37c0eabd07f8299298fd774239a05bd030";

function listar(pasta) {
  const saida = [];
  for (const nome of readdirSync(pasta)) {
    const completo = join(pasta, nome);
    if (statSync(completo).isDirectory()) saida.push(...listar(completo));
    else saida.push(completo);
  }
  return saida;
}

const dist = (p) => new URL(`dist/${p}`, RAIZ);

test("o ícone do site é um arquivo estático em public/, com os mesmos bytes de antes", () => {
  assert.equal(existsSync(caminho("app/icon.png")), false, "app/icon.png faria o build embutir o ícone no Worker");
  const bytes = readFileSync(caminho("public/icon.png"));
  assert.equal(bytes.length, ICONE_BYTES);
  assert.equal(sha256(bytes), ICONE_SHA256);
  // PNG 512 x 512, o que o <link rel="icon"> declara
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(bytes.readUInt32BE(16), 512);
  assert.equal(bytes.readUInt32BE(20), 512);
});

test("o layout aponta o ícone para o arquivo estático /icon.png, com tipo e tamanho", () => {
  const layout = readFileSync(caminho("app/layout.tsx"), "utf8");
  assert.match(layout, /icons:\s*\{\s*icon:\s*\[\{\s*url:\s*"\/icon\.png",\s*type:\s*"image\/png",\s*sizes:\s*"512x512"\s*\}\]\s*\}/);
});

test("o build serve o ícone como ativo, sem duplicar nem embutir no Worker", () => {
  const ativo = dist("client/icon.png");
  assert.ok(existsSync(ativo), "dist/client/icon.png ausente: rode o build");
  assert.equal(sha256(readFileSync(ativo)), ICONE_SHA256);

  // nenhuma outra cópia do ícone entre os ativos
  const copias = listar(fileURLToPath(new URL("dist/client", RAIZ)))
    .filter((arquivo) => /\.png$/i.test(arquivo) && statSync(arquivo).size === ICONE_BYTES)
    .filter((arquivo) => sha256(readFileSync(arquivo)) === ICONE_SHA256);
  assert.equal(copias.length, 1, `esperava uma única cópia do ícone nos ativos, achei ${copias.length}`);

  // o código do Worker (e o do cliente) não carrega o ícone em base64 nem em bytes
  const base64 = readFileSync(caminho("public/icon.png")).toString("base64");
  const worker = readFileSync(dist("server/index.js"), "utf8");
  assert.equal(worker.includes(base64.slice(0, 400)), false, "o ícone continua embutido em dist/server/index.js");
  assert.doesNotMatch(worker, /fileDataBase64/, "o Worker não deve mais ter rota de metadado com arquivo embutido");
  assert.doesNotMatch(worker, /servedUrl:`\/icon\.png`/, "o ícone não pode ser rota de metadado do Worker");
});

test("o HTML publicado referencia /icon.png (arquivo estático) e mantém um único <link rel=\"icon\">", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `ativos-${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const resposta = await worker.fetch(new Request("http://localhost/sobre", { headers: { accept: "text/html" } }), { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } }, { waitUntil() {}, passThroughOnException() {} });
  assert.equal(resposta.status, 200);
  const html = await resposta.text();
  const links = [...html.matchAll(/<link rel="icon"[^>]*>/g)].map((m) => m[0]);
  assert.equal(links.length, 1, `esperava um <link rel="icon">, achei ${links.length}`);
  assert.match(links[0], /href="\/icon\.png"/);
  assert.match(links[0], /type="image\/png"/);
  assert.match(links[0], /sizes="512x512"/);
  // o ícone dos metadados não vira data URL
  assert.doesNotMatch(html, /data:image\/png;base64/);
});

test("robots.txt é um arquivo estático, idêntico byte a byte ao que o Worker devolvia", () => {
  assert.equal(existsSync(caminho("app/robots.ts")), false, "app/robots.ts recriaria a rota dinâmica");
  assert.equal(existsSync(caminho("app/robots.tsx")), false);
  const bytes = readFileSync(caminho("public/robots.txt"));
  assert.equal(bytes.toString("utf8"), ROBOTS_ANTES);
  assert.equal(sha256(bytes), ROBOTS_SHA256);
  assert.equal(bytes.includes(13), false, "robots.txt deve usar só LF, como antes");
});

test("a política do robots.txt não mudou: tudo permitido, sem bloqueios, com o sitemap oficial", () => {
  const texto = readFileSync(caminho("public/robots.txt"), "utf8");
  assert.match(texto, /^User-Agent: \*$/m);
  assert.match(texto, /^Allow: \/$/m);
  assert.doesNotMatch(texto, /^Disallow:/im, "nenhuma busca, filtro ou página pode ser bloqueada nesta rodada");
  assert.equal([...texto.matchAll(/^Sitemap: (\S+)$/gm)].map((m) => m[1]).join(), "https://tempodocente.com.br/sitemap.xml");
  const linhas = texto.trimEnd().split("\n");
  assert.equal(linhas.length, 4, "apenas as quatro linhas anteriores (regra, permissão, linha em branco e sitemap)");
});

// M70: com core.autocrlf=true (padrão do Git no Windows) um checkout gravaria public/robots.txt com CRLF
// (77 bytes) e o teste de bytes acima falharia. A regra abaixo fixa LF só para esse arquivo.
test(".gitattributes fixa LF para public/robots.txt com uma única regra, sem tocar nas demais", () => {
  const linhas = readFileSync(caminho(".gitattributes"), "utf8").split(/\r?\n/);
  const regras = linhas.filter((linha) => !linha.trimStart().startsWith("#") && linha.includes("robots"));
  assert.deepEqual(regras, ["public/robots.txt text eol=lf"], "esperava exatamente uma regra, para o caminho exato");
  // nenhuma regra ampla que renormalize outros arquivos de texto ou os dados
  const amplas = linhas.filter((linha) => /^\s*(\*|\*\.txt|public\/\*|public\/\*\*)\s/.test(linha));
  assert.deepEqual(amplas, [], "não deve haver regra global nem para todos os .txt ou toda a pasta public/");
});

test("o atributo é aplicado ao arquivo: text definido e eol=lf, independentemente do core.autocrlf da máquina", () => {
  // git check-attr só lê os atributos; não depende de core.autocrlf nem altera o repositório
  const saida = execFileSync("git", ["check-attr", "text", "eol", "--", "public/robots.txt"], { cwd: fileURLToPath(RAIZ), encoding: "utf8" });
  assert.match(saida, /public\/robots\.txt: text: set/);
  assert.match(saida, /public\/robots\.txt: eol: lf/);
});

test("o build serve robots.txt como ativo e o Worker não tem mais a rota dinâmica", () => {
  const ativo = dist("client/robots.txt");
  assert.ok(existsSync(ativo), "dist/client/robots.txt ausente: rode o build");
  assert.equal(sha256(readFileSync(ativo)), ROBOTS_SHA256);
  const worker = readFileSync(dist("server/index.js"), "utf8");
  assert.doesNotMatch(worker, /type:`robots`/, "o Worker ainda declara a rota de metadado robots");
  assert.doesNotMatch(worker, /servedUrl:`\/robots\.txt`/);
});

test("o Worker já não responde /icon.png nem /robots.txt: quem atende é a plataforma de ativos", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `ativos-rotas-${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  for (const rota of ["/icon.png", "/robots.txt"]) {
    // Com o binding de ativos simulado sem arquivos, o Worker não tem mais o que devolver: antes ele
    // respondia 200 com o ícone (base64 decodificado) e com o texto gerado.
    const resposta = await worker.fetch(new Request(`http://localhost${rota}`), { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } }, { waitUntil() {}, passThroughOnException() {} });
    assert.equal(resposta.status, 404, `${rota}: o Worker não deve gerar esta resposta`);
    assert.notEqual(resposta.headers.get("content-type"), "image/png");
    assert.notEqual(resposta.headers.get("content-type"), "text/plain");
  }
});

test("o sitemap continua dinâmico e inalterado nesta rodada, e referenciado pelo robots.txt", () => {
  const sitemap = readFileSync(caminho("app/sitemap.ts"), "utf8");
  assert.match(sitemap, /export default function sitemap/);
  const worker = readFileSync(dist("server/index.js"), "utf8");
  assert.match(worker, /type:`sitemap`/);
  assert.match(worker, /servedUrl:`\/sitemap\.xml`/);
});

test("o conjunto de ativos de public/ chega ao build sem arquivos a mais nem a menos", () => {
  const publico = readdirSync(caminho("public")).filter((nome) => statSync(caminho(`public/${nome}`)).isFile()).sort();
  assert.deepEqual(publico, ["icon.png", "logo-tempo-docente.png", "mark-light.png", "mark.png", "og.jpg", "robots.txt"]);
  for (const nome of publico) {
    assert.ok(existsSync(dist(`client/${nome}`)), `dist/client/${nome} ausente`);
    assert.equal(sha256(readFileSync(dist(`client/${nome}`))), sha256(readFileSync(caminho(`public/${nome}`))), `${nome} mudou no build`);
  }
});

test("a quantidade de ativos fica bem abaixo do limite do plano gratuito (20.000 arquivos por versão)", () => {
  const total = listar(fileURLToPath(new URL("dist/client", RAIZ))).length;
  assert.ok(total < 20000, `ativos: ${total}`);
});
