import { supabase } from '../../lib/supabase';
import type { ChatConversa, StatusConversa } from './types';

const SELECT_CONVERSA = `
  *,
  agente:users!chat_conversas_atribuida_a_fkey ( id, name ),
  pessoa:crm_persons!chat_conversas_person_id_fkey ( id, nome ),
  lead:crm_leads!chat_conversas_lead_id_fkey ( id, titulo ),
  negocio:crm_deals!chat_conversas_deal_id_fkey ( id, titulo )
`;

function mapConversa(row: any): ChatConversa {
  return {
    id: row.id,
    chatwoot_conversation_id: row.chatwoot_conversation_id,
    chatwoot_display_id: row.chatwoot_display_id,
    canal: row.canal,
    contato_nome: row.contato_nome,
    contato_telefone: row.contato_telefone,
    contato_email: row.contato_email,
    avatar_url: row.avatar_url,
    status: row.status,
    atribuida_a: row.atribuida_a,
    atribuida_a_nome: row.agente?.name ?? null,
    nao_lidas: row.nao_lidas ?? 0,
    ultima_mensagem_em: row.ultima_mensagem_em,
    ultima_mensagem_previa: row.ultima_mensagem_previa,
    person_id: row.person_id,
    person_nome: row.pessoa?.nome ?? null,
    lead_id: row.lead_id,
    lead_titulo: row.lead?.titulo ?? null,
    deal_id: row.deal_id,
    deal_titulo: row.negocio?.titulo ?? null,
    created_at: row.created_at,
  };
}

export async function listarConversas(status?: StatusConversa | 'todas'): Promise<ChatConversa[]> {
  let consulta = supabase.from('chat_conversas').select(SELECT_CONVERSA);

  if (status && status !== 'todas') {
    consulta = consulta.eq('status', status);
  }

  const { data, error } = await consulta
    .order('ultima_mensagem_em', { ascending: false, nullsFirst: false })
    .limit(200);

  if (error) throw error;
  return (data ?? []).map(mapConversa);
}

export async function buscarConversa(id: string): Promise<ChatConversa | null> {
  const { data, error } = await supabase
    .from('chat_conversas')
    .select(SELECT_CONVERSA)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return data ? mapConversa(data) : null;
}

export async function marcarComoLida(conversaId: string): Promise<void> {
  const { error } = await supabase.rpc('chat_marcar_como_lida', { p_conversa_id: conversaId });
  if (error) throw error;
}

/** Liga a conversa a um negócio existente, para aparecer na ficha dele. */
export async function vincularNegocio(conversaId: string, dealId: string | null): Promise<void> {
  const { error } = await supabase
    .from('chat_conversas')
    .update({ deal_id: dealId })
    .eq('id', conversaId);
  if (error) throw error;
}

/**
 * Avisa quando qualquer conversa muda.
 *
 * A lista inteira é recarregada no callback em vez de aplicar o delta: são
 * poucas conversas, e recarregar evita a lista sair de ordem.
 */
export function assinarConversas(aoMudar: () => void): () => void {
  const canal = supabase
    .channel('chat-conversas')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_conversas' }, aoMudar)
    .subscribe();

  return () => {
    supabase.removeChannel(canal);
  };
}

/**
 * Conversa mais recente de uma pessoa do CRM.
 *
 * É o que liga os dois lados: a partir do negócio ou da ficha, o atendimento
 * já abre no cliente certo, sem ninguém procurar na lista.
 */
export async function buscarConversaPorPessoa(personId: string): Promise<ChatConversa | null> {
  const { data, error } = await supabase
    .from('chat_conversas')
    .select(SELECT_CONVERSA)
    .eq('person_id', personId)
    .order('ultima_mensagem_em', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data ? mapConversa(data) : null;
}

/** Conversa ligada a um negócio, quando houver. */
export async function buscarConversaPorNegocio(dealId: string): Promise<ChatConversa | null> {
  const { data, error } = await supabase
    .from('chat_conversas')
    .select(SELECT_CONVERSA)
    .eq('deal_id', dealId)
    .order('ultima_mensagem_em', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data ? mapConversa(data) : null;
}

export interface ContatoDisponivel {
  person_id: string;
  nome: string;
  telefone: string;
  organizacao?: string | null;
}

/**
 * Contatos do CRM que têm telefone — os únicos com quem dá para iniciar
 * conversa, já que o canal é WhatsApp.
 */
export async function listarContatosComTelefone(): Promise<ContatoDisponivel[]> {
  const { data, error } = await supabase
    .from('crm_person_phones')
    .select('telefone, principal, pessoa:crm_persons!crm_person_phones_person_id_fkey ( id, nome, organizacao:crm_organizations ( nome ) )')
    .not('telefone_normalizado', 'is', null)
    .order('principal', { ascending: false })
    .limit(500);

  if (error) throw error;

  // Uma pessoa pode ter vários números: fica com o principal, que vem primeiro.
  const porPessoa = new Map<string, ContatoDisponivel>();

  for (const linha of (data ?? []) as any[]) {
    const pessoa = linha.pessoa;
    if (!pessoa?.id || porPessoa.has(pessoa.id)) continue;

    porPessoa.set(pessoa.id, {
      person_id: pessoa.id,
      nome: pessoa.nome,
      telefone: linha.telefone,
      organizacao: pessoa.organizacao?.nome ?? null,
    });
  }

  return [...porPessoa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
