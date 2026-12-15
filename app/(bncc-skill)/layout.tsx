// A ficha /bncc/{codigo} vive neste grupo de rotas — e NÃO em app/bncc/[codigo] — de propósito:
// app/bncc/loading.tsx envolve tudo o que está sob app/bncc num <Suspense>, e o React só embute no HTML
// inicial um limite de Suspense pequeno (orçamento de ~12,8 KB por página); acima disso o artigo vai para um
// segmento oculto (<div hidden id="S:n">) que só aparece depois que o JavaScript o revela. O critério é o
// tamanho, não a espera: tornar a página síncrona não resolveria. O layout é o mesmo de app/bncc/layout.tsx.
export { default } from "@/app/bncc/layout";
