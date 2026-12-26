import { somarDias } from './datas.js';

export const INTERVALOS = [1, 3, 7, 15, 30, 60];

// RN-05. Resultados: 'acerto' avança; 'dificil' (ou acerto por chute) repete o intervalo; os demais recomeçam.
// O vencimento guardado é o ideal; o limite pela data da prova é aplicado na leitura (vencimentoEfetivo),
// assim uma mudança na data da prova vale também para as revisões já agendadas.
export function proximaRevisao(atual, resultado, dia, vencimento = atual?.vence) {
  if (!atual || !['acerto', 'dificil'].includes(resultado)) return { nivel: 0, vence: somarDias(dia, INTERVALOS[0]), ultima: dia };
  // Acertar antes do vencimento não avança: repetir a questão no mesmo dia não prova retenção.
  if (vencimento > dia) return { nivel: atual.nivel, vence: atual.vence, ultima: dia };
  const nivel = resultado === 'dificil' ? atual.nivel : Math.min(atual.nivel + 1, INTERVALOS.length - 1);
  return { nivel, vence: somarDias(dia, INTERVALOS[nivel]), ultima: dia };
}

// RN-06. Devolve null quando não há mais revisão útil antes da prova.
export function vencimentoEfetivo(revisao, dataProva) {
  if (!dataProva || revisao.vence < dataProva) return revisao.vence;
  const vespera = somarDias(dataProva, -1);
  return revisao.ultima < vespera ? vespera : null;
}
