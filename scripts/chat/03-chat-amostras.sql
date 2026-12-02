-- ============================================================================
-- Conversas de amostra — para ver a tela de Atendimento funcionando antes de
-- o Chatwoot estar no ar.
--
-- Tudo marcado com [Amostra]. Para remover, rode o 99-remover-amostras.sql.
-- Rode DEPOIS do 01 e do 02.
-- ============================================================================

INSERT INTO chat_caixas (chatwoot_inbox_id, nome, canal)
VALUES
  (9001, '[Amostra] WhatsApp Comercial', 'whatsapp'),
  (9002, '[Amostra] Instagram',          'instagram')
ON CONFLICT (chatwoot_inbox_id) DO NOTHING;

-- Conversas. O telefone da primeira é de propósito igual ao de uma pessoa
-- existente, se houver: é assim que se vê o vínculo automático funcionando.
WITH caixa_whats AS (SELECT id FROM chat_caixas WHERE chatwoot_inbox_id = 9001),
     caixa_insta AS (SELECT id FROM chat_caixas WHERE chatwoot_inbox_id = 9002)
INSERT INTO chat_conversas (
  chatwoot_conversation_id, chatwoot_display_id, caixa_id, canal,
  contato_nome, contato_telefone, status, nao_lidas,
  ultima_mensagem_em, ultima_mensagem_previa, person_id
)
SELECT
  c.chatwoot_id, c.display_id,
  CASE WHEN c.canal = 'whatsapp' THEN (SELECT id FROM caixa_whats) ELSE (SELECT id FROM caixa_insta) END,
  c.canal, c.nome, c.telefone, c.status, c.nao_lidas,
  NOW() - (c.minutos_atras || ' minutes')::interval,
  c.previa,
  public.crm_pessoa_por_telefone(c.telefone)
FROM (VALUES
  (9101, 101, 'whatsapp',  '[Amostra] Bruna Teixeira', '+55 11 98877-1122', 'aberta',   2, 4,    'Oi! Vi o trabalho de vocês e queria um orçamento de gravação.'),
  (9102, 102, 'whatsapp',  '[Amostra] Festival Luz',   '+55 31 99654-3321', 'aberta',   1, 55,   'Fechamos a data do palco principal?'),
  (9103, 103, 'instagram', '[Amostra] Léo Andrade',    '+55 21 98111-7788', 'pendente', 0, 300,  'Perfeito, aguardo a proposta então.'),
  (9104, 104, 'whatsapp',  '[Amostra] Rádio Manhã FM', '+55 11 93333-4455', 'resolvida',0, 2880, 'Obrigado pelo atendimento!')
) AS c(chatwoot_id, display_id, canal, nome, telefone, status, nao_lidas, minutos_atras, previa)
ON CONFLICT (chatwoot_conversation_id) DO NOTHING;

-- Mensagens
INSERT INTO chat_mensagens (
  chatwoot_message_id, conversa_id, direcao, conteudo, privada, autor_nome, enviada_em
)
SELECT
  m.msg_id, conv.id, m.direcao, m.conteudo, m.privada, m.autor,
  NOW() - (m.minutos_atras || ' minutes')::interval
FROM (VALUES
  (91001, 9101, 'entrada', 'Oi! Vi o trabalho de vocês no Instagram.',                        FALSE, '[Amostra] Bruna Teixeira', 12),
  (91002, 9101, 'saida',   'Oi Bruna, tudo bem? Que bom que chegou até a gente!',             FALSE, 'Atendimento Céu',          10),
  (91003, 9101, 'entrada', 'Queria um orçamento de gravação pra uma banda de 4 integrantes.', FALSE, '[Amostra] Bruna Teixeira', 6),
  (91004, 9101, 'saida',   'Cliente parece quente. Vale mandar a tabela de diárias.',         TRUE,  'Atendimento Céu',          5),
  (91005, 9101, 'entrada', 'Oi! Vi o trabalho de vocês e queria um orçamento de gravação.',   FALSE, '[Amostra] Bruna Teixeira', 4),

  (91010, 9102, 'entrada', 'Bom dia! Fechamos a data do palco principal?',                    FALSE, '[Amostra] Festival Luz',   55),

  (91020, 9103, 'saida',   'Boa tarde! Consigo te mandar a proposta ainda hoje.',             FALSE, 'Atendimento Céu',          320),
  (91021, 9103, 'entrada', 'Perfeito, aguardo a proposta então.',                             FALSE, '[Amostra] Léo Andrade',    300),

  (91030, 9104, 'entrada', 'Obrigado pelo atendimento!',                                      FALSE, '[Amostra] Rádio Manhã FM', 2880)
) AS m(msg_id, conversa_chatwoot_id, direcao, conteudo, privada, autor, minutos_atras)
JOIN chat_conversas conv ON conv.chatwoot_conversation_id = m.conversa_chatwoot_id
ON CONFLICT (chatwoot_message_id) DO NOTHING;

SELECT
  (SELECT count(*) FROM chat_caixas)    AS caixas,
  (SELECT count(*) FROM chat_conversas) AS conversas,
  (SELECT count(*) FROM chat_mensagens) AS mensagens,
  (SELECT count(*) FROM chat_conversas WHERE person_id IS NOT NULL) AS ja_vinculadas_ao_crm;
