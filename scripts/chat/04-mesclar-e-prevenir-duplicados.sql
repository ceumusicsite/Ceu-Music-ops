-- ============================================================================
-- Mesclagem de fichas duplicadas e prevenção de novas
--
-- JÁ APLICADO em 2026-11-03 no projeto zbeygaayzhkvbgirtzne, como as migrations
-- crm_mesclar_pessoas e crm_prevenir_pessoas_duplicadas. Fica como registro.
--
-- Contexto: duas fichas de "Elz" e duas de "Murillo Henrique", cada par com o
-- mesmo telefone e criadas com menos de um segundo de diferença — sintoma dos
-- gatilhos de sincronização criando pessoa a partir do título.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Mesclagem
--
-- A ordem importa: das nove referências a crm_persons, seis são ON DELETE
-- CASCADE. Apagar a ficha duplicada antes de mover levaria junto atividades,
-- notas, arquivos, e-mails e telefones dela.
--
-- Uso: SELECT crm_mesclar_pessoas('<id que fica>', '<id que sai>');
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_mesclar_pessoas(p_manter UUID, p_remover UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  movidos JSONB := '{}'::jsonb;
  n INT;
BEGIN
  IF p_manter = p_remover THEN
    RAISE EXCEPTION 'A ficha a manter e a remover são a mesma.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_persons WHERE id = p_manter) THEN
    RAISE EXCEPTION 'Ficha a manter não existe: %', p_manter;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.crm_persons WHERE id = p_remover) THEN
    RAISE EXCEPTION 'Ficha a remover não existe: %', p_remover;
  END IF;

  UPDATE public.crm_deals      SET person_id = p_manter WHERE person_id = p_remover;
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('negocios', n);
  UPDATE public.crm_leads      SET person_id = p_manter WHERE person_id = p_remover;
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('leads', n);
  UPDATE public.crm_activities SET person_id = p_manter WHERE person_id = p_remover;
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('atividades', n);
  UPDATE public.crm_notes      SET person_id = p_manter WHERE person_id = p_remover;
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('notas', n);
  UPDATE public.crm_files      SET person_id = p_manter WHERE person_id = p_remover;
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('arquivos', n);
  UPDATE public.chat_conversas SET person_id = p_manter WHERE person_id = p_remover;
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('conversas', n);

  -- A chave é (deal_id, person_id): mover direto colide quando as duas fichas
  -- participam do mesmo negócio.
  INSERT INTO public.crm_deal_participants (deal_id, person_id)
  SELECT deal_id, p_manter FROM public.crm_deal_participants WHERE person_id = p_remover
  ON CONFLICT DO NOTHING;
  DELETE FROM public.crm_deal_participants WHERE person_id = p_remover;

  UPDATE public.crm_person_phones ph
  SET person_id = p_manter, principal = FALSE
  WHERE ph.person_id = p_remover
    AND NOT EXISTS (
      SELECT 1 FROM public.crm_person_phones m
      WHERE m.person_id = p_manter
        AND m.telefone_normalizado IS NOT DISTINCT FROM ph.telefone_normalizado
    );
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('telefones', n);
  DELETE FROM public.crm_person_phones WHERE person_id = p_remover;

  UPDATE public.crm_person_emails e
  SET person_id = p_manter, principal = FALSE
  WHERE e.person_id = p_remover
    AND NOT EXISTS (
      SELECT 1 FROM public.crm_person_emails m
      WHERE m.person_id = p_manter AND lower(m.email) = lower(e.email)
    );
  GET DIAGNOSTICS n = ROW_COUNT; movidos := movidos || jsonb_build_object('emails', n);
  DELETE FROM public.crm_person_emails WHERE person_id = p_remover;

  INSERT INTO public.crm_entity_labels (label_id, entidade, entidade_id)
  SELECT label_id, entidade, p_manter
  FROM public.crm_entity_labels WHERE entidade = 'pessoa' AND entidade_id = p_remover
  ON CONFLICT DO NOTHING;
  DELETE FROM public.crm_entity_labels WHERE entidade = 'pessoa' AND entidade_id = p_remover;

  UPDATE public.crm_persons manter
  SET
    organizacao_id = COALESCE(manter.organizacao_id, remover.organizacao_id),
    dono_id        = COALESCE(manter.dono_id,        remover.dono_id),
    cargo          = COALESCE(NULLIF(manter.cargo, ''),  NULLIF(remover.cargo, '')),
    cidade         = COALESCE(NULLIF(manter.cidade, ''), NULLIF(remover.cidade, '')),
    estado         = COALESCE(NULLIF(manter.estado, ''), NULLIF(remover.estado, '')),
    aniversario    = COALESCE(manter.aniversario, remover.aniversario),
    observacoes    = NULLIF(concat_ws(E'\n', NULLIF(manter.observacoes, ''), NULLIF(remover.observacoes, '')), ''),
    custom_fields  = remover.custom_fields || manter.custom_fields
  FROM public.crm_persons remover
  WHERE manter.id = p_manter AND remover.id = p_remover;

  DELETE FROM public.crm_persons WHERE id = p_remover;

  RETURN movidos || jsonb_build_object('mantida', p_manter, 'removida', p_remover);
END;
$$;

REVOKE ALL ON FUNCTION public.crm_mesclar_pessoas(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_mesclar_pessoas(UUID, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Causa raiz: resolver a pessoa PELO TELEFONE antes de tentar pelo nome
--
-- Os gatilhos antigos casavam só por nome, o que junta homônimos, e extraíam
-- dígitos do título criando fichas chamadas "21 99243-6929".
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_resolver_pessoa(
  p_titulo TEXT, p_organizacao_id UUID, p_dono_id UUID, p_origem TEXT, p_contexto TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_person_id UUID;
  v_digitos TEXT;
  v_normalizado TEXT;
BEGIN
  IF p_titulo IS NULL OR trim(p_titulo) = '' THEN
    RETURN NULL;
  END IF;

  v_digitos := regexp_replace(p_titulo, '[^0-9]', '', 'g');
  v_normalizado := public.crm_normalizar_telefone(p_titulo);

  IF v_normalizado IS NOT NULL THEN
    v_person_id := public.crm_pessoa_por_telefone(p_titulo);
    IF v_person_id IS NOT NULL THEN
      RETURN v_person_id;
    END IF;
  END IF;

  IF length(v_digitos) < 8 THEN
    SELECT id INTO v_person_id
    FROM public.crm_persons
    WHERE lower(trim(nome)) = lower(trim(p_titulo))
    LIMIT 1;
    IF v_person_id IS NOT NULL THEN
      RETURN v_person_id;
    END IF;
  END IF;

  INSERT INTO public.crm_persons (nome, organizacao_id, dono_id, observacoes)
  VALUES (p_titulo, p_organizacao_id, p_dono_id,
          COALESCE('Origem: ' || p_origem, 'Cadastrado via ' || p_contexto))
  RETURNING id INTO v_person_id;

  IF v_normalizado IS NOT NULL THEN
    INSERT INTO public.crm_person_phones (person_id, telefone, rotulo, principal)
    VALUES (v_person_id, v_digitos, 'celular', TRUE)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN v_person_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.crm_deals_sincronizar_before()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.person_id IS NULL THEN
    NEW.person_id := public.crm_resolver_pessoa(
      NEW.titulo, NEW.organizacao_id, NEW.dono_id, NEW.origem, 'Negócios');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.crm_leads_sincronizar_before()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.person_id IS NULL THEN
    NEW.person_id := public.crm_resolver_pessoa(
      NEW.titulo, NEW.organizacao_id, NEW.dono_id, NEW.origem, 'Leads');
  END IF;
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Trava: um telefone pertence a uma ficha só
--
-- Exceção com mensagem legível em vez de índice único, para quem cadastra
-- saber QUAL ficha já tem aquele número.
--
-- Se precisar permitir um número compartilhado (telefone fixo de escritório,
-- por exemplo), desative o gatilho:
--   ALTER TABLE crm_person_phones DISABLE TRIGGER trg_crm_impedir_telefone_duplicado;
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_impedir_telefone_duplicado()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_normalizado TEXT; v_dono UUID; v_nome TEXT;
BEGIN
  v_normalizado := public.crm_normalizar_telefone(NEW.telefone);
  IF v_normalizado IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT ph.person_id, p.nome INTO v_dono, v_nome
  FROM public.crm_person_phones ph
  JOIN public.crm_persons p ON p.id = ph.person_id
  WHERE ph.telefone_normalizado = v_normalizado
    AND ph.person_id <> NEW.person_id
    AND (TG_OP = 'INSERT' OR ph.id <> NEW.id)
  LIMIT 1;

  IF v_dono IS NOT NULL THEN
    RAISE EXCEPTION 'O telefone % já pertence a "%". Use essa ficha ou mescle as duas.',
      NEW.telefone, v_nome USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_crm_impedir_telefone_duplicado ON public.crm_person_phones;
CREATE TRIGGER trg_crm_impedir_telefone_duplicado
  BEFORE INSERT OR UPDATE ON public.crm_person_phones
  FOR EACH ROW EXECUTE FUNCTION public.crm_impedir_telefone_duplicado();

-- ----------------------------------------------------------------------------
-- 4. Conferência contínua: rode quando quiser para ver se voltou a duplicar
-- ----------------------------------------------------------------------------
SELECT telefone_normalizado, count(DISTINCT person_id) AS pessoas, array_agg(DISTINCT person_id) AS ids
FROM public.crm_person_phones
WHERE telefone_normalizado IS NOT NULL
GROUP BY telefone_normalizado
HAVING count(DISTINCT person_id) > 1;
