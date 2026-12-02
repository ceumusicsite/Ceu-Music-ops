export type StatusConversa = 'aberta' | 'pendente' | 'adiada' | 'resolvida';
export type DirecaoMensagem = 'entrada' | 'saida' | 'sistema';

export interface ChatConversa {
  id: string;
  chatwoot_conversation_id: number;
  chatwoot_display_id?: number | null;
  canal?: string | null;

  contato_nome?: string | null;
  contato_telefone?: string | null;
  contato_email?: string | null;
  avatar_url?: string | null;

  status: StatusConversa;
  atribuida_a?: string | null;
  atribuida_a_nome?: string | null;
  nao_lidas: number;
  ultima_mensagem_em?: string | null;
  ultima_mensagem_previa?: string | null;

  person_id?: string | null;
  person_nome?: string | null;
  lead_id?: string | null;
  lead_titulo?: string | null;
  deal_id?: string | null;
  deal_titulo?: string | null;

  created_at: string;
}

export interface ChatAnexo {
  id?: number;
  file_type?: string;
  data_url?: string;
  thumb_url?: string;
}

export interface ChatMensagem {
  id: string;
  chatwoot_message_id: number;
  conversa_id: string;
  direcao: DirecaoMensagem;
  conteudo?: string | null;
  privada: boolean;
  anexos: ChatAnexo[];
  autor_nome?: string | null;
  autor_usuario_id?: string | null;
  enviada_em: string;
}

/** Ícone e rótulo de cada canal, para a lista não ficar só com texto. */
export const CANAIS: Record<string, { rotulo: string; icone: string; cor: string }> = {
  whatsapp: { rotulo: 'WhatsApp', icone: 'ri-whatsapp-line', cor: '#25D366' },
  instagram: { rotulo: 'Instagram', icone: 'ri-instagram-line', cor: '#E1306C' },
  facebook: { rotulo: 'Facebook', icone: 'ri-facebook-circle-line', cor: '#1877F2' },
  telegram: { rotulo: 'Telegram', icone: 'ri-telegram-line', cor: '#229ED9' },
  email: { rotulo: 'E-mail', icone: 'ri-mail-line', cor: '#967a70' },
  widget: { rotulo: 'Site', icone: 'ri-chat-3-line', cor: '#10767c' },
};

export function infoCanal(canal?: string | null) {
  if (!canal) return { rotulo: 'Outro', icone: 'ri-chat-1-line', cor: '#6b7280' };

  // O Chatwoot manda coisas como "Channel::Whatsapp"; normaliza para a chave.
  const chave = canal.toLowerCase().replace(/^channel::/, '').replace(/[^a-z]/g, '');
  return CANAIS[chave] ?? { rotulo: canal, icone: 'ri-chat-1-line', cor: '#6b7280' };
}

export const ROTULO_STATUS: Record<StatusConversa, string> = {
  aberta: 'Aberta',
  pendente: 'Pendente',
  adiada: 'Adiada',
  resolvida: 'Resolvida',
};
