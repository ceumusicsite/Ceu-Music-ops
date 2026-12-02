# Chat omnichannel — scripts de banco

Rode no SQL Editor do Supabase, nesta ordem:

1. `01-normalizar-telefones.sql` — cria o formato único de telefone (E.164) e a
   busca de pessoa por número. **Olhe o resultado da última consulta**: ela lista
   telefones que hoje apontam para mais de uma pessoa. Vale mesclar esses
   contatos antes de ligar o WhatsApp.
2. `02-chat-schema.sql` — cria as tabelas do chat, RLS e Realtime.
3. `03-chat-amostras.sql` — opcional: conversas de exemplo para ver a tela
   funcionando antes de o Chatwoot estar no ar. Remove com `99-remover-amostras.sql`.
4. `04-mesclar-e-prevenir-duplicados.sql` — mesclagem de fichas repetidas e as
   travas que impedem novas. Já aplicado; fica como registro e para reuso.

## Por que telefone normalizado vem primeiro

É o que liga o WhatsApp ao CRM. Quando chega mensagem de `+55 11 98815-2635`,
a integração normaliza para `5511988152635` e procura em `crm_person_phones`.
Achou, é cliente conhecido e a conversa entra na ficha dele. Não achou, vira
pessoa nova + lead com origem do canal.

## Um detalhe que importa

Os gatilhos de unificação do CRM (`crm_leads_sincronizar_before`) casam pessoa
pelo **nome** e só rodam quando `person_id` vem nulo. Para WhatsApp isso seria
errado: dois clientes homônimos virariam a mesma pessoa.

Por isso a integração **sempre resolve a pessoa pelo telefone e preenche
`person_id` antes de inserir o lead** — assim esse trecho do gatilho não
dispara. Não mexa nessa ordem sem entender o efeito.
