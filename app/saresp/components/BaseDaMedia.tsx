import { reducedBaseNotice, schoolsWithData } from "@/lib/saresp/labels";

// Vai ao lado de toda média calculada pelo Tempo Docente: quantas escolas a formam e, no caso
// confirmado de base reduzida, a cautela. O número vem da mesma contagem que calculou a média.
export default function BaseDaMedia({ count, period, serieAno, year }: { count: number; period: string; serieAno: string; year: number }) {
  const notice = reducedBaseNotice(period, serieAno, year, count);
  return (
    <>
      <small className="mean-base">{schoolsWithData(count)}</small>
      {notice && <small className="mean-caution">{notice}</small>}
    </>
  );
}
