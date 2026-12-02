export type TipoRegistro = 'entrada' | 'saida';

export interface Funcionario {
  id: string;
  usuario_id?: string | null;
  nome: string;
  cpf?: string | null;
  cargo?: string | null;
  admissao?: string | null;
  demissao?: string | null;
  jornada_entrada: string;
  jornada_saida: string;
  intervalo_inicio?: string | null;
  intervalo_fim?: string | null;
  carga_semanal_horas: number;
  dias_semana: number[];
  ativo: boolean;
}

export interface RegistroPonto {
  id: string;
  funcionario_id: string;
  tipo: TipoRegistro;
  momento_servidor: string;
  momento_dispositivo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  precisao_metros?: number | null;
  selfie_key?: string | null;
  hash: string;
  hash_anterior?: string | null;
  observacao?: string | null;
}

export interface AjustePonto {
  id: string;
  funcionario_id: string;
  registro_id?: string | null;
  tipo_ajuste: 'inclusao' | 'desconsideracao' | 'observacao';
  momento_referencia?: string | null;
  motivo: string;
  autor_nome?: string | null;
  created_at: string;
}

/** Um dia do espelho, já com os pares casados e o saldo calculado. */
export interface DiaDoEspelho {
  data: string;                 // YYYY-MM-DD
  diaSemana: number;            // 1 = segunda … 7 = domingo
  registros: RegistroPonto[];
  entrada?: string | null;      // HH:MM
  saida?: string | null;        // HH:MM
  minutosTrabalhados: number;
  minutosPrevistos: number;
  intervaloDescontado: number;
  observacao?: string;
}

export interface ResumoEspelho {
  competencia: string;          // YYYY-MM
  dias: DiaDoEspelho[];
  minutosTrabalhados: number;
  minutosPrevistos: number;
  saldoMinutos: number;         // positivo = hora extra
  diasComFalta: number;
  cadeiaIntegra: boolean;
}

export interface EspelhoSalvo {
  id: string;
  funcionario_id: string;
  competencia: string;
  conteudo_hash: string;
  resumo: Record<string, unknown>;
  assinatura_base64?: string | null;
  assinado_em?: string | null;
  observacoes?: string | null;
}

export function minutosParaHoras(minutos: number): string {
  const sinal = minutos < 0 ? '-' : '';
  const total = Math.abs(Math.round(minutos));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${sinal}${h}h${String(m).padStart(2, '0')}`;
}

export const NOMES_DIA = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
