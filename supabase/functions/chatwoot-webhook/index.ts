// Supabase Edge Function: chatwoot-webhook
//
// Recebe os eventos do Chatwoot e mantém o espelho local em chat_*.
//
// Roda com verify_jwt = false: o Chatwoot não tem como enviar um JWT do
// Supabase. A fronteira de segurança aqui é a assinatura HMAC que o próprio
// Chatwoot manda no cabeçalho, conferida antes de qualquer escrita.
//
// Secrets: CHATWOOT_WEBHOOK_SECRET e SUPABASE_SERVICE_ROLE_KEY (automático).

// @deno-types="https://esm.sh/@supabase/supabase-js@2"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

/** Tolerância de relógio para o timestamp assinado, em segundos. */
const JANELA_DE_REPLAY = 5 * 60;

function json(data: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}

/** Comparação em tempo constante: evita vazar a assinatura por timing. */
function iguaisEmTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

async function hmacSha256(segredo: string, mensagem: string): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const assinatura = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(mensagem));
  return Array.from(new Uint8Array(assinatura))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Só dígitos, com 55 na frente quando o número vier sem código de país. */
function normalizarTelefone(entrada?: string | null): string | null {
  if (!entrada) return null;
  const digitos = entrada.replace(/\D/g, '');
  if (digitos.length < 10) return null;
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) return digitos;
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return digitos;
}

/**
 * O Chatwoot é inconsistente aqui: a documentação mostra message_type como
 * texto no exemplo e como inteiro no schema. Aceita os dois.
 */
function direcaoDaMensagem(tipo: unknown): 'entrada' | 'saida' | 'sistema' {
  if (tipo === 'incoming' || tipo === 0) return 'entrada';
  if (tipo === 'outgoing' || tipo === 1) return 'saida';
  return 'sistema';
}

const STATUS_CHATWOOT: Record<string, string> = {
  open: 'aberta',
  pending: 'pendente',
  snoozed: 'adiada',
  resolved: 'resolvida',
};

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const segredo = Deno.env.get('CHATWOOT_WEBHOOK_SECRET') ?? '';

  if (!url || !serviceRoleKey) {
    return json({ error: 'Server configuration error' }, { status: 500 });
  }
  if (!segredo) {
    // Sem segredo não há como distinguir o Chatwoot de qualquer outro POST.
    console.error('[chatwoot-webhook] CHATWOOT_WEBHOOK_SECRET não configurado');
    return json({ error: 'Webhook secret not configured' }, { status: 500 });
  }

  // O corpo cru precisa ser lido antes do parse: a assinatura cobre os bytes.
  const corpoCru = await req.text();

  const assinatura = req.headers.get('X-Chatwoot-Signature') ?? '';
  const timestamp = req.headers.get('X-Chatwoot-Timestamp') ?? '';

  if (!assinatura || !timestamp) {
    return json({ error: 'Missing signature headers' }, { status: 401 });
  }

  const idade = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(idade) || idade > JANELA_DE_REPLAY) {
    return json({ error: 'Stale timestamp' }, { status: 401 });
  }

  const esperada = await hmacSha256(segredo, `${timestamp}.${corpoCru}`);
  const recebida = assinatura.replace(/^sha256=/, '');

  if (!iguaisEmTempoConstante(esperada, recebida)) {
    console.warn('[chatwoot-webhook] assinatura inválida');
    return json({ error: 'Invalid signature' }, { status: 401 });
  }

  let evento: Record<string, any>;
  try {
    evento = JSON.parse(corpoCru);
  } catch {
    return json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const nomeDoEvento = evento.event as string;
  const supabase = createClient(url, serviceRoleKey);

  // Idempotência: o Chatwoot reenvia em caso de falha de entrega.
  const chave =
    req.headers.get('X-Chatwoot-Delivery') ??
    `${nomeDoEvento}:${evento.id ?? evento.conversation?.id ?? crypto.randomUUID()}`;

  const { error: erroEvento } = await supabase
    .from('chat_eventos')
    .insert({ chave, evento: nomeDoEvento, payload: evento });

  if (erroEvento) {
    if (erroEvento.code === '23505') {
      // Já processado: responder 200 para o Chatwoot parar de reenviar.
      return json({ ok: true, duplicado: true });
    }
    console.error('[chatwoot-webhook] erro ao registrar evento:', erroEvento.message);
  }

  try {
    switch (nomeDoEvento) {
      case 'conversation_created':
      case 'conversation_updated':
      case 'conversation_status_changed':
        await sincronizarConversa(supabase, evento);
        break;

      case 'message_created':
      case 'message_updated':
        await sincronizarMensagem(supabase, evento);
        break;

      default:
        // typing_on/off e webwidget_triggered não interessam ao espelho.
        break;
    }
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : String(e);
    console.error(`[chatwoot-webhook] falha ao processar ${nomeDoEvento}:`, mensagem);
    // 500 faz o Chatwoot reenviar, e a trava de idempotência cuida do resto.
    return json({ error: 'Processing failed', details: mensagem }, { status: 500 });
  }

  return json({ ok: true });
});

/**
 * Garante a conversa no espelho e devolve o id local.
 *
 * É aqui que o CRM entra: a pessoa é resolvida PELO TELEFONE, nunca pelo nome.
 * Casar por nome juntaria dois clientes homônimos na mesma ficha.
 */
async function sincronizarConversa(supabase: any, evento: Record<string, any>): Promise<string> {
  const conversa = evento.conversation ?? evento;
  const chatwootId = conversa.id ?? conversa.conversation_id;
  if (!chatwootId) throw new Error('Evento sem id de conversa');

  const contato = conversa.meta?.sender ?? evento.contact ?? {};
  const telefone = contato.phone_number ?? null;

  const { data: existente } = await supabase
    .from('chat_conversas')
    .select('id, person_id, lead_id')
    .eq('chatwoot_conversation_id', chatwootId)
    .maybeSingle();

  const vinculo = existente?.person_id
    ? { person_id: existente.person_id, lead_id: existente.lead_id }
    : await vincularAoCrm(supabase, contato, telefone, conversa.channel ?? null);

  const linha = {
    chatwoot_conversation_id: chatwootId,
    chatwoot_display_id: conversa.display_id ?? null,
    chatwoot_contact_id: contato.id ?? null,
    canal: conversa.channel ?? null,
    contato_nome: contato.name ?? null,
    contato_telefone: telefone,
    contato_email: contato.email ?? null,
    avatar_url: contato.thumbnail ?? null,
    status: STATUS_CHATWOOT[conversa.status] ?? 'aberta',
    ...vinculo,
  };

  const { data, error } = await supabase
    .from('chat_conversas')
    .upsert(linha, { onConflict: 'chatwoot_conversation_id' })
    .select('id')
    .single();

  if (error) throw error;
  return data.id;
}

/**
 * Procura a pessoa pelo telefone. Não achando, cria pessoa, telefone e lead.
 *
 * O person_id vai preenchido no lead de propósito: o gatilho de unificação do
 * CRM só casa por nome quando person_id vem nulo, e para WhatsApp isso daria
 * resultado errado.
 */
async function vincularAoCrm(
  supabase: any,
  contato: Record<string, any>,
  telefone: string | null,
  canal: string | null
): Promise<{ person_id: string | null; lead_id: string | null }> {
  if (!telefone) return { person_id: null, lead_id: null };

  const normalizado = normalizarTelefone(telefone);
  if (!normalizado) return { person_id: null, lead_id: null };

  const { data: encontrado } = await supabase.rpc('crm_pessoa_por_telefone', { numero: telefone });
  if (encontrado) return { person_id: encontrado, lead_id: null };

  const nome = contato.name?.trim() || telefone;
  const origem = canal ? `WhatsApp/${canal}` : 'WhatsApp';

  const { data: pessoa, error: erroPessoa } = await supabase
    .from('crm_persons')
    .insert({ nome, observacoes: `Primeiro contato por ${origem}` })
    .select('id')
    .single();

  if (erroPessoa) throw erroPessoa;

  const { error: erroTelefone } = await supabase
    .from('crm_person_phones')
    .insert({ person_id: pessoa.id, telefone, rotulo: 'celular', principal: true });

  if (erroTelefone) throw erroTelefone;

  const { data: lead, error: erroLead } = await supabase
    .from('crm_leads')
    .insert({
      titulo: nome,
      origem,
      person_id: pessoa.id,
      observacoes: 'Lead criado automaticamente pela primeira mensagem recebida.',
    })
    .select('id')
    .single();

  if (erroLead) throw erroLead;

  return { person_id: pessoa.id, lead_id: lead.id };
}

async function sincronizarMensagem(supabase: any, evento: Record<string, any>): Promise<void> {
  const chatwootMessageId = evento.id;
  if (!chatwootMessageId) throw new Error('Evento de mensagem sem id');

  const conversaId = await sincronizarConversa(supabase, evento);
  const direcao = direcaoDaMensagem(evento.message_type);
  const conteudo = evento.content ?? null;
  const enviadaEm = evento.created_at
    ? new Date(
        // O Chatwoot manda ora epoch em segundos, ora ISO.
        typeof evento.created_at === 'number' ? evento.created_at * 1000 : evento.created_at
      ).toISOString()
    : new Date().toISOString();

  const { error } = await supabase.from('chat_mensagens').upsert(
    {
      chatwoot_message_id: chatwootMessageId,
      conversa_id: conversaId,
      direcao,
      conteudo,
      privada: evento.private === true,
      anexos: evento.attachments ?? [],
      autor_nome: evento.sender?.name ?? null,
      enviada_em: enviadaEm,
    },
    { onConflict: 'chatwoot_message_id' }
  );

  if (error) throw error;

  // Prévia e contador alimentam a lista de conversas sem precisar de subconsulta.
  const { error: erroResumo } = await supabase
    .from('chat_conversas')
    .update({
      ultima_mensagem_em: enviadaEm,
      ultima_mensagem_previa: conteudo?.slice(0, 160) ?? null,
    })
    .eq('id', conversaId);

  if (erroResumo) throw erroResumo;

  if (direcao === 'entrada' && evento.private !== true) {
    await supabase.rpc('chat_incrementar_nao_lidas', { p_conversa_id: conversaId });
  }
}
