-- ============================================================================
-- Normalização de telefone — pré-requisito do chat omnichannel
--
-- Hoje o mesmo contato pode estar gravado de três jeitos:
--   a interface grava  "(11) 98815-2635"
--   os gatilhos gravam "11988152635"
--   o WhatsApp entrega "+5511988152635"
--
-- Sem um formato único não há como saber que um número que chegou pelo
-- WhatsApp é alguém que já existe no CRM — e cada mensagem criaria uma
-- pessoa nova. Esta é a peça que faz "o lead do WhatsApp cair no CRM certo".
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Função de normalização para o padrão E.164 brasileiro (só dígitos)
--
-- IMMUTABLE porque é usada em coluna gerada: o Postgres exige essa garantia.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_normalizar_telefone(entrada TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  digitos TEXT;
BEGIN
  IF entrada IS NULL THEN
    RETURN NULL;
  END IF;

  digitos := regexp_replace(entrada, '[^0-9]', '', 'g');

  -- Sai cedo no que claramente não é telefone (ramal, lixo, campo meio vazio).
  IF length(digitos) < 10 THEN
    RETURN NULL;
  END IF;

  -- Já vem com código do país: 55 + DDD (2) + número (8 ou 9).
  IF left(digitos, 2) = '55' AND length(digitos) IN (12, 13) THEN
    RETURN digitos;
  END IF;

  -- Número nacional: DDD (2) + número (8 ou 9). Assume Brasil.
  IF length(digitos) IN (10, 11) THEN
    RETURN '55' || digitos;
  END IF;

  -- Estrangeiro ou fora do padrão: preserva como veio, sem inventar país.
  RETURN digitos;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Coluna gerada + índice
--
-- Coluna gerada, e não gatilho, para o valor nunca sair de sincronia com o
-- telefone digitado. O índice NÃO é único de propósito: pode haver duplicata
-- legítima hoje, e falhar aqui travaria a migração inteira. O bloco 4 mostra
-- as duplicatas para você decidir o que fazer.
-- ----------------------------------------------------------------------------
ALTER TABLE public.crm_person_phones
  ADD COLUMN IF NOT EXISTS telefone_normalizado TEXT
  GENERATED ALWAYS AS (public.crm_normalizar_telefone(telefone)) STORED;

CREATE INDEX IF NOT EXISTS idx_crm_person_phones_normalizado
  ON public.crm_person_phones (telefone_normalizado)
  WHERE telefone_normalizado IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Busca de pessoa por telefone — usada pela integração do chat
--
-- SECURITY DEFINER para a Edge Function poder resolver o contato mesmo antes
-- de existir qualquer sessão de usuário na requisição do webhook.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_pessoa_por_telefone(numero TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.person_id
  FROM public.crm_person_phones p
  WHERE p.telefone_normalizado = public.crm_normalizar_telefone(numero)
  ORDER BY p.principal DESC, p.created_at
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.crm_pessoa_por_telefone(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_pessoa_por_telefone(TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Conferência: quais números hoje apontam para mais de uma pessoa
--
-- Rode e olhe o resultado. Vazio = base limpa. Com linhas = são contatos
-- duplicados que valem uma mesclagem antes de ligar o WhatsApp, senão a
-- conversa vai cair numa das pessoas e a outra fica órfã.
-- ----------------------------------------------------------------------------
SELECT
  telefone_normalizado,
  count(DISTINCT person_id) AS pessoas_distintas,
  array_agg(DISTINCT person_id)  AS ids
FROM public.crm_person_phones
WHERE telefone_normalizado IS NOT NULL
GROUP BY telefone_normalizado
HAVING count(DISTINCT person_id) > 1
ORDER BY pessoas_distintas DESC;
