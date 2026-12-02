import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ChatConversa } from '../../services/chat/types';

interface ChatPainelCrmProps {
  conversa: ChatConversa;
  criandoNegocio: boolean;
  onCriarNegocio: () => void;
}

/**
 * Contexto do CRM ao lado da conversa.
 *
 * É o motivo de atender aqui em vez de no Chatwoot: quem responde vê na
 * mesma tela quem é a pessoa, se já virou lead e se existe negócio aberto.
 */
export default function ChatPainelCrm({
  conversa,
  criandoNegocio,
  onCriarNegocio,
}: ChatPainelCrmProps) {
  const [aberto, setAberto] = useState(true);

  return (
    <aside className="hidden w-72 shrink-0 border-l border-dark-border lg:block">
      <header className="flex items-center justify-between border-b border-dark-border px-4 py-3">
        <h2 className="text-sm font-semibold text-white">CRM</h2>
        <button
          type="button"
          onClick={() => setAberto((valor) => !valor)}
          aria-label={aberto ? 'Recolher' : 'Expandir'}
          className="rounded p-1 text-gray-500 transition-smooth hover:bg-dark-hover hover:text-white"
        >
          <i className={aberto ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} />
        </button>
      </header>

      {aberto && (
        <div className="space-y-4 p-4 text-sm">
          <Bloco rotulo="Contato">
            <p className="text-gray-200">
              {conversa.contato_nome || <span className="text-gray-600">Sem nome</span>}
            </p>
            {conversa.contato_telefone && (
              <a
                href={`tel:${conversa.contato_telefone}`}
                className="mt-0.5 block text-xs text-primary-teal hover:underline"
              >
                {conversa.contato_telefone}
              </a>
            )}
            {conversa.contato_email && (
              <a
                href={`mailto:${conversa.contato_email}`}
                className="mt-0.5 block truncate text-xs text-primary-teal hover:underline"
              >
                {conversa.contato_email}
              </a>
            )}
          </Bloco>

          <Bloco rotulo="Pessoa no CRM">
            {conversa.person_id ? (
              <Link
                to="/crm/contatos/pessoas"
                className="text-primary-teal hover:underline"
              >
                {conversa.person_nome || 'Abrir ficha'}
              </Link>
            ) : (
              <p className="text-xs text-gray-600">
                Ainda não vinculada. O vínculo acontece pelo telefone quando chega a
                primeira mensagem.
              </p>
            )}
          </Bloco>

          <Bloco rotulo="Lead">
            {conversa.lead_id ? (
              <Link to="/crm/leads" className="text-primary-teal hover:underline">
                {conversa.lead_titulo || 'Abrir lead'}
              </Link>
            ) : (
              <p className="text-xs text-gray-600">Sem lead.</p>
            )}
          </Bloco>

          <Bloco rotulo="Negócio">
            {conversa.deal_id ? (
              <Link
                to={`/crm/negocios/${conversa.deal_id}`}
                className="text-primary-teal hover:underline"
              >
                {conversa.deal_titulo || 'Abrir negócio'}
              </Link>
            ) : (
              <>
                <p className="mb-2 text-xs text-gray-600">
                  Esta conversa ainda não virou negócio.
                </p>
                <button
                  type="button"
                  onClick={onCriarNegocio}
                  disabled={criandoNegocio || !conversa.person_id}
                  title={
                    conversa.person_id
                      ? 'Cria um negócio na primeira etapa do funil'
                      : 'É preciso ter uma pessoa vinculada'
                  }
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary-teal px-3 py-2 text-xs font-semibold text-white transition-smooth hover:opacity-90 disabled:opacity-40"
                >
                  <i className={criandoNegocio ? 'ri-loader-4-line animate-spin' : 'ri-add-line'} />
                  {criandoNegocio ? 'Criando…' : 'Criar negócio'}
                </button>
              </>
            )}
          </Bloco>
        </div>
      )}
    </aside>
  );
}

function Bloco({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs uppercase tracking-wide text-gray-500">{rotulo}</p>
      {children}
    </div>
  );
}
