import { supabase } from '../../lib/supabase';
import type { ChatMensagem } from './types';

function mapMensagem(row: any): ChatMensagem {
  return {
    id: row.id,
    chatwoot_message_id: row.chatwoot_message_id,
    conversa_id: row.conversa_id,
    direcao: row.direcao,
    conteudo: row.conteudo,
    privada: row.privada ?? false,
    anexos: Array.isArray(row.anexos) ? row.anexos : [],
    autor_nome: row.autor_nome,
    autor_usuario_id: row.autor_usuario_id,
    enviada_em: row.enviada_em,
  };
}

export async function listarMensagens(conversaId: string): Promise<ChatMensagem[]> {
  const { data, error } = await supabase
    .from('chat_mensagens')
    .select('*')
    .eq('conversa_id', conversaId)
    .order('enviada_em')
    .limit(500);

  if (error) throw error;
  return (data ?? []).map(mapMensagem);
}

interface RespostaEnvio {
  ok?: boolean;
  error?: string;
  details?: string;
}

/**
 * Envia pela Edge Function, nunca direto ao Chatwoot.
 *
 * O token do Chatwoot dá acesso a todas as conversas da conta e não pode
 * existir no bundle, que é público.
 */
export async function enviarMensagem(
  conversaId: string,
  conteudo: string,
  privada = false
): Promise<void> {
  const { data, error } = await supabase.functions.invoke<RespostaEnvio>('chatwoot-enviar', {
    body: { acao: 'enviar', conversaId, conteudo, privada },
  });

  if (error) throw new Error(data?.error || error.message);
  if (data?.error) throw new Error(data.error);
}

export async function atribuirConversa(conversaId: string, usuarioId?: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<RespostaEnvio>('chatwoot-enviar', {
    body: { acao: 'atribuir', conversaId, atribuirA: usuarioId ?? null },
  });

  if (error) throw new Error(data?.error || error.message);
  if (data?.error) throw new Error(data.error);
}

export async function mudarStatus(
  conversaId: string,
  status: 'open' | 'pending' | 'resolved'
): Promise<void> {
  const { data, error } = await supabase.functions.invoke<RespostaEnvio>('chatwoot-enviar', {
    body: { acao: 'resolver', conversaId, status },
  });

  if (error) throw new Error(data?.error || error.message);
  if (data?.error) throw new Error(data.error);
}

/** Mensagens novas de UMA conversa, para a thread aberta na tela. */
export function assinarMensagens(
  conversaId: string,
  aoChegar: (mensagem: ChatMensagem) => void
): () => void {
  const canal = supabase
    .channel(`chat-mensagens-${conversaId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_mensagens',
        filter: `conversa_id=eq.${conversaId}`,
      },
      (payload) => aoChegar(mapMensagem(payload.new))
    )
    .subscribe();

  return () => {
    supabase.removeChannel(canal);
  };
}

/**
 * Abre conversa com um contato do CRM.
 *
 * Devolve o id da conversa no espelho local, para a tela já abrir nela.
 */
export async function iniciarConversa(contato: {
  personId: string;
  telefone: string;
  nome: string;
}): Promise<string> {
  const { data, error } = await supabase.functions.invoke<RespostaEnvio & { conversaId?: string }>(
    'chatwoot-enviar',
    {
      body: {
        acao: 'iniciar',
        personId: contato.personId,
        telefone: contato.telefone,
        nome: contato.nome,
      },
    }
  );

  if (error) throw new Error(data?.error || error.message);
  if (data?.error) throw new Error(data.error);
  if (!data?.conversaId) throw new Error('O Chatwoot não devolveu a conversa criada.');

  return data.conversaId;
}
