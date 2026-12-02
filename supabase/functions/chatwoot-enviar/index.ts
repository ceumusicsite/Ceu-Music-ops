// Supabase Edge Function: chatwoot-enviar
//
// Envia mensagem como agente e atribui conversa. Existe para o token do
// Chatwoot nunca chegar ao navegador: a anon key é pública no bundle, e um
// token de aplicação do Chatwoot dá acesso a todas as conversas da conta.
//
// Secrets: CHATWOOT_BASE_URL, CHATWOOT_ACCOUNT_ID, CHATWOOT_API_TOKEN.

// @deno-types="https://esm.sh/@supabase/supabase-js@2"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PAPEIS_PERMITIDOS = ['admin', 'executivo', 'ar', 'producao', 'operador'];

function json(data: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      ...(init.headers || {}),
    },
  });
}

interface Corpo {
  acao?: 'enviar' | 'atribuir' | 'resolver' | 'iniciar';
  conversaId?: string;
  conteudo?: string;
  privada?: boolean;
  atribuirA?: string | null;
  status?: 'open' | 'pending' | 'resolved';
  // Para 'iniciar'
  personId?: string;
  telefone?: string;
  nome?: string;
  caixaId?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return json({ error: 'Unauthorized: missing Authorization' }, { status: 401 });
  }

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const chatwootUrl = (Deno.env.get('CHATWOOT_BASE_URL') ?? '').replace(/\/+$/, '');
  const contaId = Deno.env.get('CHATWOOT_ACCOUNT_ID') ?? '';
  const token = Deno.env.get('CHATWOOT_API_TOKEN') ?? '';

  if (!url || !serviceRoleKey) {
    return json({ error: 'Server configuration error' }, { status: 500 });
  }
  if (!chatwootUrl || !contaId || !token) {
    return json(
      { error: 'Chatwoot não configurado. Faltam CHATWOOT_BASE_URL, CHATWOOT_ACCOUNT_ID ou CHATWOOT_API_TOKEN.' },
      { status: 500 }
    );
  }

  const admin = createClient(url, serviceRoleKey);

  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const { data: { user: chamador }, error: erroChamador } = await admin.auth.getUser(jwt);
  if (erroChamador || !chamador) {
    return json({ error: 'Invalid or expired token' }, { status: 401 });
  }

  const { data: perfil } = await admin
    .from('users')
    .select('role, name, status')
    .eq('id', chamador.id)
    .single();

  if (!perfil || perfil.status !== 'approved' || !PAPEIS_PERMITIDOS.includes(perfil.role)) {
    return json({ error: 'Forbidden' }, { status: 403 });
  }

  let corpo: Corpo;
  try {
    corpo = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const base_conta = `${chatwootUrl}/api/v1/accounts/${contaId}`;
  const cabecalhos_conta = { 'Content-Type': 'application/json', api_access_token: token };

  if (corpo.acao === 'iniciar') {
    return await iniciarConversa(admin, corpo, base_conta, cabecalhos_conta, chamador.id);
  }

  if (!corpo.conversaId) {
    return json({ error: 'conversaId é obrigatório' }, { status: 400 });
  }

  const { data: conversa } = await admin
    .from('chat_conversas')
    .select('id, chatwoot_conversation_id')
    .eq('id', corpo.conversaId)
    .maybeSingle();

  if (!conversa) {
    return json({ error: 'Conversa não encontrada' }, { status: 404 });
  }

  const base = `${chatwootUrl}/api/v1/accounts/${contaId}/conversations/${conversa.chatwoot_conversation_id}`;
  const cabecalhos = { 'Content-Type': 'application/json', api_access_token: token };

  try {
    if (corpo.acao === 'atribuir') {
      const { data: agente } = await admin
        .from('chat_agentes')
        .select('chatwoot_agent_id')
        .eq('usuario_id', corpo.atribuirA ?? chamador.id)
        .maybeSingle();

      if (!agente) {
        return json(
          { error: 'Este usuário ainda não está vinculado a um agente do Chatwoot.' },
          { status: 400 }
        );
      }

      const resposta = await fetch(`${base}/assignments`, {
        method: 'POST',
        headers: cabecalhos,
        body: JSON.stringify({ assignee_id: agente.chatwoot_agent_id }),
      });

      if (!resposta.ok) {
        return json(
          { error: 'Falha ao atribuir no Chatwoot', details: await resposta.text() },
          { status: 502 }
        );
      }

      const { data: antes } = await admin
        .from('chat_conversas')
        .select('atribuida_a')
        .eq('id', conversa.id)
        .maybeSingle();

      await admin
        .from('chat_conversas')
        .update({ atribuida_a: corpo.atribuirA ?? chamador.id })
        .eq('id', conversa.id);

      // Deixa rastro na própria thread: quem abrir depois entende o histórico.
      await admin.rpc('chat_registrar_transferencia', {
        p_conversa_id: conversa.id,
        p_de: antes?.atribuida_a ?? null,
        p_para: corpo.atribuirA ?? chamador.id,
      });

      return json({ ok: true });
    }

    if (corpo.acao === 'resolver') {
      const resposta = await fetch(`${base}/toggle_status`, {
        method: 'POST',
        headers: cabecalhos,
        body: JSON.stringify({ status: corpo.status ?? 'resolved' }),
      });

      if (!resposta.ok) {
        return json(
          { error: 'Falha ao mudar status no Chatwoot', details: await resposta.text() },
          { status: 502 }
        );
      }

      const mapa: Record<string, string> = { open: 'aberta', pending: 'pendente', resolved: 'resolvida' };
      await admin
        .from('chat_conversas')
        .update({ status: mapa[corpo.status ?? 'resolved'] ?? 'resolvida' })
        .eq('id', conversa.id);

      return json({ ok: true });
    }

    // Padrão: enviar mensagem
    if (!corpo.conteudo || corpo.conteudo.trim() === '') {
      return json({ error: 'conteudo é obrigatório' }, { status: 400 });
    }

    const resposta = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify({
        content: corpo.conteudo,
        message_type: 'outgoing',
        private: corpo.privada === true,
      }),
    });

    if (!resposta.ok) {
      const detalhe = await resposta.text();
      console.error('[chatwoot-enviar] erro do Chatwoot:', resposta.status, detalhe);
      return json({ error: 'Falha ao enviar no Chatwoot', details: detalhe }, { status: 502 });
    }

    const criada = await resposta.json();

    // Grava já, sem esperar o webhook: a mensagem precisa aparecer na hora
    // para quem digitou. Se o webhook chegar depois, o upsert não duplica.
    await admin.from('chat_mensagens').upsert(
      {
        chatwoot_message_id: criada.id,
        conversa_id: conversa.id,
        direcao: 'saida',
        conteudo: corpo.conteudo,
        privada: corpo.privada === true,
        autor_nome: perfil.name ?? null,
        autor_usuario_id: chamador.id,
        enviada_em: new Date().toISOString(),
      },
      { onConflict: 'chatwoot_message_id' }
    );

    await admin
      .from('chat_conversas')
      .update({
        ultima_mensagem_em: new Date().toISOString(),
        ultima_mensagem_previa: corpo.conteudo.slice(0, 160),
      })
      .eq('id', conversa.id);

    return json({ ok: true, mensagemId: criada.id });
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : String(e);
    console.error('[chatwoot-enviar] erro:', mensagem);
    return json({ error: 'Erro ao falar com o Chatwoot', details: mensagem }, { status: 502 });
  }
});

/**
 * Abre uma conversa com um contato que já existe no CRM.
 *
 * O Chatwoot não "cria conversa" sozinho: é preciso ter o contato na inbox e
 * então abrir a conversa apontando para ele. Procura antes de criar, para não
 * duplicar contato a cada tentativa.
 */
async function iniciarConversa(
  admin: any,
  corpo: Corpo,
  baseConta: string,
  cabecalhos: Record<string, string>,
  usuarioId: string
): Promise<Response> {
  const telefone = corpo.telefone?.trim();
  if (!telefone) {
    return json({ error: 'telefone é obrigatório para iniciar uma conversa' }, { status: 400 });
  }

  // E.164 é o formato que o Chatwoot espera no phone_number.
  const digitos = telefone.replace(/\D/g, '');
  const e164 =
    digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)
      ? `+${digitos}`
      : digitos.length === 10 || digitos.length === 11
        ? `+55${digitos}`
        : `+${digitos}`;

  const { data: caixa } = await admin
    .from('chat_caixas')
    .select('chatwoot_inbox_id, canal')
    .eq(corpo.caixaId ? 'id' : 'ativa', corpo.caixaId ?? true)
    .order('created_at')
    .limit(1)
    .maybeSingle();

  if (!caixa) {
    return json(
      { error: 'Nenhuma caixa de entrada configurada. Conecte um canal no Chatwoot primeiro.' },
      { status: 400 }
    );
  }

  try {
    // 1. Procura o contato pelo telefone
    const busca = await fetch(
      `${baseConta}/contacts/search?q=${encodeURIComponent(e164)}`,
      { headers: cabecalhos }
    );
    const encontrados = busca.ok ? await busca.json() : { payload: [] };
    let contatoId: number | undefined = encontrados?.payload?.[0]?.id;

    // 2. Não achou: cria
    if (!contatoId) {
      const criacao = await fetch(`${baseConta}/contacts`, {
        method: 'POST',
        headers: cabecalhos,
        body: JSON.stringify({
          inbox_id: caixa.chatwoot_inbox_id,
          name: corpo.nome ?? e164,
          phone_number: e164,
        }),
      });

      if (!criacao.ok) {
        return json(
          { error: 'Falha ao criar o contato no Chatwoot', details: await criacao.text() },
          { status: 502 }
        );
      }

      const criado = await criacao.json();
      contatoId = criado?.payload?.contact?.id ?? criado?.id;
    }

    if (!contatoId) {
      return json({ error: 'Não foi possível obter o contato no Chatwoot' }, { status: 502 });
    }

    // 3. Abre a conversa
    const aberta = await fetch(`${baseConta}/conversations`, {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify({
        inbox_id: caixa.chatwoot_inbox_id,
        contact_id: contatoId,
        source_id: e164,
      }),
    });

    if (!aberta.ok) {
      return json(
        { error: 'Falha ao abrir a conversa no Chatwoot', details: await aberta.text() },
        { status: 502 }
      );
    }

    const conversaChatwoot = await aberta.json();

    const { data: espelho, error } = await admin
      .from('chat_conversas')
      .upsert(
        {
          chatwoot_conversation_id: conversaChatwoot.id,
          chatwoot_display_id: conversaChatwoot.display_id ?? null,
          chatwoot_contact_id: contatoId,
          canal: caixa.canal,
          contato_nome: corpo.nome ?? e164,
          contato_telefone: e164,
          status: 'aberta',
          atribuida_a: usuarioId,
          person_id: corpo.personId ?? null,
        },
        { onConflict: 'chatwoot_conversation_id' }
      )
      .select('id')
      .single();

    if (error) throw error;

    return json({ ok: true, conversaId: espelho.id });
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : String(e);
    console.error('[chatwoot-enviar] erro ao iniciar conversa:', mensagem);
    return json({ error: 'Erro ao iniciar a conversa', details: mensagem }, { status: 502 });
  }
}
