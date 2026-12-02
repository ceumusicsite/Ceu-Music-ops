import { supabase } from '../../lib/supabase';
import type { Funcionario } from './types';

export async function listarFuncionarios(): Promise<Funcionario[]> {
  const { data, error } = await supabase
    .from('rh_funcionarios')
    .select('*')
    .order('ativo', { ascending: false })
    .order('nome');

  if (error) throw error;
  return (data ?? []) as Funcionario[];
}

/**
 * O funcionário ligado ao usuário logado.
 *
 * Devolve null para quem não é funcionário CLT — gestor sem vínculo, por
 * exemplo. A tela usa isso para decidir se mostra o botão de bater ponto.
 */
export async function meuFuncionario(): Promise<Funcionario | null> {
  const { data: sessao } = await supabase.auth.getUser();
  if (!sessao.user) return null;

  const { data, error } = await supabase
    .from('rh_funcionarios')
    .select('*')
    .eq('usuario_id', sessao.user.id)
    .maybeSingle();

  if (error) throw error;
  return (data as Funcionario) ?? null;
}

export async function souGestor(): Promise<boolean> {
  const { data, error } = await supabase.rpc('ponto_usuario_gestor');
  if (error) return false;
  return data === true;
}

export type EntradaFuncionario = Omit<Funcionario, 'id'>;

export async function salvarFuncionario(
  entrada: Partial<EntradaFuncionario>,
  id?: string
): Promise<void> {
  const limpo: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(entrada)) {
    limpo[chave] = valor === '' ? null : valor;
  }

  const { error } = id
    ? await supabase.from('rh_funcionarios').update(limpo).eq('id', id)
    : await supabase.from('rh_funcionarios').insert(limpo);

  if (error) throw error;
}
