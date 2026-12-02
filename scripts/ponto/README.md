# Folha de ponto

Já aplicado no projeto `zbeygaayzhkvbgirtzne` em 2026-12-01, como a migration
`ponto_schema`. Este diretório guarda o registro versionado.

## Por que o desenho é assim

A Céu tem **1 empregado CLT**. Pelo **Art. 74 §2º da CLT** (redação da Lei
13.874/2019), o registro de ponto só é obrigatório acima de **20 trabalhadores**.
Ou seja: a empresa **não é obrigada** a registrar ponto, e por isso não precisa
de REP homologado, Atestado Técnico nem arquivo AFD.

O valor do sistema é **probatório**, não de conformidade. Daí as três escolhas
centrais:

1. **Horário vem do servidor.** O gatilho sobrescreve qualquer horário enviado
   pelo cliente. O relógio do aparelho é alterável pelo próprio funcionário; o
   horário informado pelo dispositivo é guardado à parte, só como evidência de
   divergência.
2. **Registro é imutável.** `UPDATE` e `DELETE` são barrados por gatilho.
   Correção não reescreve o passado: entra como registro novo mais um lançamento
   em `ponto_ajustes` com autor e motivo.
3. **Cadeia de hash.** Cada registro encadeia o hash do anterior. Alterar um
   registro antigo quebra todos os seguintes, e `ponto_verificar_cadeia()`
   recalcula tudo e aponta onde quebrou.

## Intervalo pré-assinalado

O funcionário marca apenas **entrada e saída**. O intervalo fica no cadastro e é
descontado nos dias com mais de 6 horas. Isso segue o próprio §2º, que diz ser
"permitida a pré-assinalação do período de repouso".

## Válvula de escape

A imutabilidade cede apenas com ato deliberado na sessão, previsto para atender
ao direito de eliminação da LGPD:

```sql
SELECT set_config('ponto.permitir_alteracao', 'on', true);
-- ... a alteração necessária ...
SELECT set_config('ponto.permitir_alteracao', 'off', true);
```

Qualquer uso disso quebra a cadeia, e a quebra fica visível no espelho.

## Selfie, não biometria

A foto é guardada como **prova fotográfica**, sem reconhecimento facial. Dado
biométrico é **dado pessoal sensível** pela LGPD (Art. 5º, II) e exigiria base
legal específica do Art. 11 — desproporcional para um funcionário, ainda mais
porque a base mais limpa ("cumprimento de obrigação legal") não está disponível
justamente por não haver obrigação de registrar ponto.

## Tabelas

| Tabela | Conteúdo |
| --- | --- |
| `rh_funcionarios` | cadastro, jornada contratada, intervalo pré-assinalado, login vinculado |
| `ponto_registros` | batidas, com selfie, GPS, horário do servidor e cadeia de hash |
| `ponto_ajustes` | correções, sempre com autor e motivo |
| `ponto_espelhos` | espelho mensal assinado, com hash do conteúdo conferido |

## Pendente de validação jurídica

Nada disto é parecer jurídico. Antes de usar com o funcionário:

- redigir o **aviso/acordo escrito** sobre o sistema (o que é coletado, para quê,
  por quanto tempo), validado por advogado;
- definir o **prazo de retenção** das selfies com o contador;
- não foi possível ler a **Portaria MTP 671/2021** (o Diário Oficial derrubou a
  conexão) nem a **Súmula 338 do TST** (site carrega por JavaScript). Passam a
  importar se a empresa ultrapassar 20 empregados.
