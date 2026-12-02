-- Remove as conversas de amostra do atendimento.
DELETE FROM chat_mensagens
WHERE conversa_id IN (SELECT id FROM chat_conversas WHERE contato_nome LIKE '[Amostra]%');

DELETE FROM chat_conversas WHERE contato_nome LIKE '[Amostra]%';
DELETE FROM chat_caixas    WHERE nome LIKE '[Amostra]%';

SELECT
  (SELECT count(*) FROM chat_caixas)    AS caixas,
  (SELECT count(*) FROM chat_conversas) AS conversas,
  (SELECT count(*) FROM chat_mensagens) AS mensagens;
