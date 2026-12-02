import { supabase } from '../../lib/supabase';
import { registrosDoMes, verificarCadeia } from './registros';
import type {
  DiaDoEspelho,
  EspelhoSalvo,
  Funcionario,
  RegistroPonto,
  ResumoEspelho,
} from './types';

/** "09:00" ou "09:00:00" em minutos desde a meia-noite. */
function horaParaMinutos(hora?: string | null): number {
  if (!hora) return 0;
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + (m || 0);
}

function chaveDoDia(iso: string): string {
  const d = new Date(iso);
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function horaCurta(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** 1 = segunda … 7 = domingo, que é como dias_semana está no cadastro. */
function diaDaSemana(data: Date): number {
  return ((data.getDay() + 6) % 7) + 1;
}

/**
 * Monta o espelho do mês.
 *
 * O intervalo não é marcado — é pré-assinalado, como permite o Art. 74 §2º da
 * CLT. Por isso ele é descontado por contrato, e só quando a permanência do
 * dia justifica (mais de 6 horas), que é quando o intervalo é devido.
 */
export async function montarEspelho(
  funcionario: Funcionario,
  competencia: string // YYYY-MM
): Promise<ResumoEspelho> {
  const [registros, cadeia] = await Promise.all([
    registrosDoMes(funcionario.id, competencia),
    verificarCadeia(funcionario.id),
  ]);

  const porDia = new Map<string, RegistroPonto[]>();
  for (const registro of registros) {
    const chave = chaveDoDia(registro.momento_servidor);
    porDia.set(chave, [...(porDia.get(chave) ?? []), registro]);
  }

  const duracaoIntervalo =
    funcionario.intervalo_inicio && funcionario.intervalo_fim
      ? horaParaMinutos(funcionario.intervalo_fim) - horaParaMinutos(funcionario.intervalo_inicio)
      : 0;

  const previstoPorDiaUtil = Math.max(
    0,
    horaParaMinutos(funcionario.jornada_saida) -
      horaParaMinutos(funcionario.jornada_entrada) -
      duracaoIntervalo
  );

  const [ano, mes] = competencia.split('-').map(Number);
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const dias: DiaDoEspelho[] = [];

  for (let numero = 1; numero <= diasNoMes; numero++) {
    const data = new Date(ano, mes - 1, numero);
    const chave = `${competencia}-${String(numero).padStart(2, '0')}`;
    const doDia = (porDia.get(chave) ?? []).sort((a, b) =>
      a.momento_servidor.localeCompare(b.momento_servidor)
    );

    const semana = diaDaSemana(data);
    const ehDiaUtil = funcionario.dias_semana.includes(semana);
    const previstos = ehDiaUtil ? previstoPorDiaUtil : 0;

    // Casa entrada com saída na ordem em que aconteceram.
    let bruto = 0;
    let aberta: RegistroPonto | null = null;
    for (const registro of doDia) {
      if (registro.tipo === 'entrada') {
        aberta = registro;
      } else if (aberta) {
        bruto +=
          (new Date(registro.momento_servidor).getTime() -
            new Date(aberta.momento_servidor).getTime()) /
          60000;
        aberta = null;
      }
    }

    const descontar = bruto > 360 ? duracaoIntervalo : 0;
    const trabalhados = Math.max(0, Math.round(bruto - descontar));

    let observacao: string | undefined;
    if (aberta) observacao = 'Entrada sem saída correspondente';
    else if (ehDiaUtil && doDia.length === 0) observacao = 'Sem registro';

    dias.push({
      data: chave,
      diaSemana: semana,
      registros: doDia,
      entrada: doDia.find((r) => r.tipo === 'entrada')
        ? horaCurta(doDia.find((r) => r.tipo === 'entrada')!.momento_servidor)
        : null,
      saida: [...doDia].reverse().find((r) => r.tipo === 'saida')
        ? horaCurta([...doDia].reverse().find((r) => r.tipo === 'saida')!.momento_servidor)
        : null,
      minutosTrabalhados: trabalhados,
      minutosPrevistos: previstos,
      intervaloDescontado: descontar,
      observacao,
    });
  }

  const minutosTrabalhados = dias.reduce((s, d) => s + d.minutosTrabalhados, 0);
  const minutosPrevistos = dias.reduce((s, d) => s + d.minutosPrevistos, 0);

  return {
    competencia,
    dias,
    minutosTrabalhados,
    minutosPrevistos,
    saldoMinutos: minutosTrabalhados - minutosPrevistos,
    diasComFalta: dias.filter((d) => d.minutosPrevistos > 0 && d.minutosTrabalhados === 0).length,
    cadeiaIntegra: cadeia.integra,
  };
}

/**
 * Impressão digital do que está sendo assinado.
 *
 * Assim, se alguém questionar o espelho depois, dá para recalcular e comparar:
 * o funcionário assinou exatamente estes números, não outros.
 */
export async function calcularHashDoConteudo(resumo: ResumoEspelho): Promise<string> {
  const conteudo = JSON.stringify({
    competencia: resumo.competencia,
    trabalhados: resumo.minutosTrabalhados,
    previstos: resumo.minutosPrevistos,
    saldo: resumo.saldoMinutos,
    dias: resumo.dias.map((d) => [d.data, d.entrada, d.saida, d.minutosTrabalhados]),
  });

  const bytes = new TextEncoder().encode(conteudo);
  const digest = await crypto.subtle.digest('SHA-256', bytes);

  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buscarEspelho(
  funcionarioId: string,
  competencia: string
): Promise<EspelhoSalvo | null> {
  const { data, error } = await supabase
    .from('ponto_espelhos')
    .select('*')
    .eq('funcionario_id', funcionarioId)
    .eq('competencia', `${competencia}-01`)
    .maybeSingle();

  if (error) throw error;
  return (data as EspelhoSalvo) ?? null;
}

/** Grava a assinatura do funcionário junto do hash do conteúdo conferido. */
export async function assinarEspelho(
  funcionarioId: string,
  resumo: ResumoEspelho,
  assinaturaBase64: string,
  observacoes?: string
): Promise<void> {
  const conteudoHash = await calcularHashDoConteudo(resumo);
  const { data: sessao } = await supabase.auth.getUser();

  const linha = {
    funcionario_id: funcionarioId,
    competencia: `${resumo.competencia}-01`,
    conteudo_hash: conteudoHash,
    resumo: {
      trabalhados: resumo.minutosTrabalhados,
      previstos: resumo.minutosPrevistos,
      saldo: resumo.saldoMinutos,
      faltas: resumo.diasComFalta,
    },
    assinatura_base64: assinaturaBase64,
    assinado_em: new Date().toISOString(),
    assinado_por: sessao.user?.id ?? null,
    observacoes: observacoes?.trim() || null,
  };

  const { error } = await supabase
    .from('ponto_espelhos')
    .upsert(linha, { onConflict: 'funcionario_id,competencia' });

  if (error) throw error;
}
