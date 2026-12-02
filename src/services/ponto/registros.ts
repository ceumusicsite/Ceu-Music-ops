import { supabase } from '../../lib/supabase';
import { uploadToR2 } from '../../lib/r2';
import type { Funcionario, RegistroPonto, TipoRegistro } from './types';

export interface LocalizacaoCapturada {
  latitude: number;
  longitude: number;
  precisao: number;
}

/** Converte o base64 da selfie em File, para subir ao R2 como os demais anexos. */
function base64ParaArquivo(base64: string, nome: string): File {
  const [cabecalho, dados] = base64.split(',');
  const tipo = /data:(.*?);/.exec(cabecalho)?.[1] ?? 'image/jpeg';
  const binario = atob(dados);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new File([bytes], nome, { type: tipo });
}

/**
 * Registra a batida.
 *
 * Note o que NÃO é enviado: o horário. Ele é carimbado pelo servidor no
 * gatilho, porque o relógio do aparelho é alterável pelo próprio funcionário.
 * O horário do dispositivo vai junto apenas como evidência de divergência.
 */
export async function baterPonto(
  funcionario: Funcionario,
  tipo: TipoRegistro,
  selfieBase64?: string | null,
  local?: LocalizacaoCapturada | null
): Promise<void> {
  let selfieKey: string | null = null;

  if (selfieBase64) {
    const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
    const arquivo = base64ParaArquivo(selfieBase64, `${carimbo}.jpg`);
    const enviado = await uploadToR2(arquivo, { folder: `ponto/${funcionario.id}` });
    selfieKey = enviado.key;
  }

  const { data: sessao } = await supabase.auth.getUser();

  const { error } = await supabase.from('ponto_registros').insert({
    funcionario_id: funcionario.id,
    tipo,
    momento_dispositivo: new Date().toISOString(),
    latitude: local?.latitude ?? null,
    longitude: local?.longitude ?? null,
    precisao_metros: local?.precisao ?? null,
    selfie_key: selfieKey,
    registrado_por: sessao.user?.id ?? null,
    user_agent: navigator.userAgent.slice(0, 500),
  });

  if (error) throw error;
}

/** Último registro do funcionário — define se o próximo botão é entrada ou saída. */
export async function ultimoRegistro(funcionarioId: string): Promise<RegistroPonto | null> {
  const { data, error } = await supabase
    .from('ponto_registros')
    .select('*')
    .eq('funcionario_id', funcionarioId)
    .order('momento_servidor', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return (data as RegistroPonto) ?? null;
}

export async function registrosDoMes(
  funcionarioId: string,
  competencia: string // YYYY-MM
): Promise<RegistroPonto[]> {
  const inicio = `${competencia}-01T00:00:00`;
  const [ano, mes] = competencia.split('-').map(Number);
  const fim = new Date(ano, mes, 1).toISOString();

  const { data, error } = await supabase
    .from('ponto_registros')
    .select('*')
    .eq('funcionario_id', funcionarioId)
    .gte('momento_servidor', inicio)
    .lt('momento_servidor', fim)
    .order('momento_servidor');

  if (error) throw error;
  return (data ?? []) as RegistroPonto[];
}

export async function registrosDeHoje(funcionarioId: string): Promise<RegistroPonto[]> {
  const agora = new Date();
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).toISOString();

  const { data, error } = await supabase
    .from('ponto_registros')
    .select('*')
    .eq('funcionario_id', funcionarioId)
    .gte('momento_servidor', inicio)
    .order('momento_servidor');

  if (error) throw error;
  return (data ?? []) as RegistroPonto[];
}

/** Recalcula a cadeia no banco e diz se algum registro foi adulterado. */
export async function verificarCadeia(
  funcionarioId: string
): Promise<{ total: number; integra: boolean }> {
  const { data, error } = await supabase.rpc('ponto_verificar_cadeia', {
    p_funcionario_id: funcionarioId,
  });

  if (error) throw error;

  const linha = Array.isArray(data) ? data[0] : data;
  return { total: linha?.total ?? 0, integra: linha?.integra ?? true };
}

export async function lancarAjuste(
  funcionarioId: string,
  tipo: 'inclusao' | 'desconsideracao' | 'observacao',
  motivo: string,
  momentoReferencia?: string | null,
  registroId?: string | null
): Promise<void> {
  const { data: sessao } = await supabase.auth.getUser();

  const { error } = await supabase.from('ponto_ajustes').insert({
    funcionario_id: funcionarioId,
    registro_id: registroId ?? null,
    tipo_ajuste: tipo,
    momento_referencia: momentoReferencia ?? null,
    motivo: motivo.trim(),
    autor_id: sessao.user?.id ?? null,
  });

  if (error) throw error;
}
