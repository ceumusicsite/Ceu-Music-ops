-- ============================================================================
-- Chat omnichannel — espelho local do Chatwoot
--
-- O Chatwoot continua sendo a fonte da verdade: ele guarda a conversa, a
-- mídia e a sessão do canal. Estas tabelas são um espelho, alimentado por
-- webhook, que existe por dois motivos:
--   1. permitir a tela de atendimento dentro do sistema, com Realtime;
--   2. ligar cada conversa à pessoa, ao lead e ao negócio do CRM.
--
-- Se o espelho se perder, nada se perde no Chatwoot: basta ressincronizar.
-- Rode DEPOIS do 01-normalizar-telefones.sql.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Caixas de entrada (uma por canal conectado no Chatwoot)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_caixas (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  chatwoot_inbox_id INTEGER NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  canal TEXT NOT NULL,          -- whatsapp, instagram, telegram, email, widget…
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- Agentes: liga o usuário do sistema ao agente do Chatwoot
--
-- Sem este vínculo não dá para atribuir conversa nem saber quem respondeu.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_agentes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  usuario_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chatwoot_agent_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (usuario_id),
  UNIQUE (chatwoot_agent_id)
);

-- ----------------------------------------------------------------------------
-- Conversas
--
-- person_id/lead_id/deal_id são o ponto de encontro com o CRM. São
-- preenchidos pela Edge Function na chegada da primeira mensagem, resolvendo
-- o contato PELO TELEFONE — nunca pelo nome.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_conversas (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  chatwoot_conversation_id INTEGER NOT NULL UNIQUE,
  chatwoot_display_id INTEGER,
  caixa_id UUID REFERENCES chat_caixas(id) ON DELETE SET NULL,
  canal TEXT,

  contato_nome TEXT,
  contato_telefone TEXT,
  contato_email TEXT,
  chatwoot_contact_id INTEGER,
  avatar_url TEXT,

  status TEXT NOT NULL DEFAULT 'aberta'
    CHECK (status IN ('aberta', 'pendente', 'adiada', 'resolvida')),
  atribuida_a UUID REFERENCES users(id) ON DELETE SET NULL,
  nao_lidas INTEGER NOT NULL DEFAULT 0,
  ultima_mensagem_em TIMESTAMPTZ,
  ultima_mensagem_previa TEXT,

  person_id UUID REFERENCES crm_persons(id) ON DELETE SET NULL,
  lead_id   UUID REFERENCES crm_leads(id)   ON DELETE SET NULL,
  deal_id   UUID REFERENCES crm_deals(id)   ON DELETE SET NULL,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_conversas_recentes ON chat_conversas(ultima_mensagem_em DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_chat_conversas_status   ON chat_conversas(status, ultima_mensagem_em DESC);
CREATE INDEX IF NOT EXISTS idx_chat_conversas_person   ON chat_conversas(person_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversas_deal     ON chat_conversas(deal_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversas_agente   ON chat_conversas(atribuida_a, status);

-- ----------------------------------------------------------------------------
-- Mensagens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_mensagens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  chatwoot_message_id INTEGER NOT NULL UNIQUE,
  conversa_id UUID NOT NULL REFERENCES chat_conversas(id) ON DELETE CASCADE,

  -- 'entrada' = cliente escreveu; 'saida' = equipe respondeu
  direcao TEXT NOT NULL CHECK (direcao IN ('entrada', 'saida', 'sistema')),
  conteudo TEXT,
  -- Nota interna: visível só para a equipe, nunca entregue ao cliente.
  privada BOOLEAN NOT NULL DEFAULT FALSE,
  anexos JSONB NOT NULL DEFAULT '[]'::jsonb,

  autor_nome TEXT,
  autor_usuario_id UUID REFERENCES users(id) ON DELETE SET NULL,

  enviada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_mensagens_conversa ON chat_mensagens(conversa_id, enviada_em);

-- ----------------------------------------------------------------------------
-- Eventos recebidos — idempotência
--
-- O Chatwoot reenvia webhook em caso de falha. Sem esta trava, uma reentrega
-- duplicaria mensagens na tela.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_eventos (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  chave TEXT NOT NULL UNIQUE,   -- X-Chatwoot-Delivery, ou evento + id do objeto
  evento TEXT NOT NULL,
  payload JSONB,
  processado_em TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_eventos_data ON chat_eventos(processado_em DESC);

-- ----------------------------------------------------------------------------
-- RLS, triggers e Realtime
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  tabelas TEXT[] := ARRAY['chat_caixas', 'chat_agentes', 'chat_conversas', 'chat_mensagens', 'chat_eventos'];
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);

    EXECUTE format('DROP POLICY IF EXISTS "chat_select_autenticados" ON %I', t);
    EXECUTE format('CREATE POLICY "chat_select_autenticados" ON %I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "chat_insert_autenticados" ON %I', t);
    EXECUTE format('CREATE POLICY "chat_insert_autenticados" ON %I FOR INSERT TO authenticated WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "chat_update_autenticados" ON %I', t);
    EXECUTE format('CREATE POLICY "chat_update_autenticados" ON %I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "chat_delete_autenticados" ON %I', t);
    EXECUTE format('CREATE POLICY "chat_delete_autenticados" ON %I FOR DELETE TO authenticated USING (true)', t);

    -- O webhook chega sem sessão: quem escreve é a Edge Function com service role.
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['chat_caixas', 'chat_agentes', 'chat_conversas'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON %I', t);
    EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION crm_set_updated_at()', t);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- Contador de não lidas
--
-- Incremento no banco, e não lendo-somando-gravando na função, para duas
-- mensagens que chegam juntas não se sobrescreverem.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_incrementar_nao_lidas(p_conversa_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.chat_conversas
  SET nao_lidas = nao_lidas + 1
  WHERE id = p_conversa_id;
$$;

REVOKE ALL ON FUNCTION public.chat_incrementar_nao_lidas(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_incrementar_nao_lidas(UUID) TO service_role;

-- Zera ao abrir a conversa na tela.
CREATE OR REPLACE FUNCTION public.chat_marcar_como_lida(p_conversa_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  UPDATE public.chat_conversas
  SET nao_lidas = 0
  WHERE id = p_conversa_id;
$$;

REVOKE ALL ON FUNCTION public.chat_marcar_como_lida(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_marcar_como_lida(UUID) TO authenticated;

-- Sem isto a tela não recebe mensagem nova sem dar F5.
-- Condicional porque ADD TABLE falha se a tabela já estiver na publicação, e
-- um erro aqui abortaria a execução inteira numa segunda rodada.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['chat_conversas', 'chat_mensagens'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
