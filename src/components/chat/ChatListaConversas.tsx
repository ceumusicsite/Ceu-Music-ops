import { infoCanal, type ChatConversa, type StatusConversa } from '../../services/chat/types';

const FILTROS: { valor: StatusConversa | 'todas'; rotulo: string }[] = [
  { valor: 'aberta', rotulo: 'Abertas' },
  { valor: 'pendente', rotulo: 'Pendentes' },
  { valor: 'resolvida', rotulo: 'Resolvidas' },
  { valor: 'todas', rotulo: 'Todas' },
];

interface ChatListaConversasProps {
  conversas: ChatConversa[];
  selecionada?: string | null;
  carregando: boolean;
  filtro: StatusConversa | 'todas';
  busca: string;
  onFiltroChange: (filtro: StatusConversa | 'todas') => void;
  onBuscaChange: (busca: string) => void;
  onSelecionar: (conversa: ChatConversa) => void;
}

export default function ChatListaConversas({
  conversas,
  selecionada,
  carregando,
  filtro,
  busca,
  onFiltroChange,
  onBuscaChange,
  onSelecionar,
}: ChatListaConversasProps) {
  return (
    <aside className="flex w-full flex-col border-r border-dark-border md:w-80 lg:w-96">
      <div className="border-b border-dark-border p-3">
        <div className="relative">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            value={busca}
            onChange={(e) => onBuscaChange(e.target.value)}
            placeholder="Buscar por nome ou telefone…"
            className="w-full rounded-lg border border-dark-border bg-dark-bg py-2 pl-10 pr-3 text-sm text-white placeholder-gray-500 outline-none transition-smooth focus:border-primary-teal"
          />
        </div>

        <div className="mt-2 flex gap-1 overflow-x-auto">
          {FILTROS.map((item) => (
            <button
              key={item.valor}
              type="button"
              onClick={() => onFiltroChange(item.valor)}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs transition-smooth ${
                filtro === item.valor
                  ? 'bg-primary-teal/15 font-medium text-primary-teal'
                  : 'text-gray-400 hover:bg-dark-hover hover:text-white'
              }`}
            >
              {item.rotulo}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {carregando ? (
          <div className="p-8 text-center text-gray-500">
            <i className="ri-loader-4-line animate-spin text-xl" />
          </div>
        ) : conversas.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-600">
            <i className="ri-inbox-line mb-2 block text-3xl text-gray-700" />
            Nenhuma conversa neste filtro.
          </div>
        ) : (
          <ul>
            {conversas.map((conversa) => {
              const canal = infoCanal(conversa.canal);
              const ativa = conversa.id === selecionada;

              return (
                <li key={conversa.id}>
                  <button
                    type="button"
                    onClick={() => onSelecionar(conversa)}
                    className={`flex w-full items-start gap-3 border-b border-dark-border/60 px-3 py-3 text-left transition-smooth ${
                      ativa ? 'bg-primary-teal/10' : 'hover:bg-dark-hover/60'
                    }`}
                  >
                    <span
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm"
                      style={{ backgroundColor: `${canal.cor}22`, color: canal.cor }}
                      title={canal.rotulo}
                    >
                      <i className={canal.icone} />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium text-white">
                          {conversa.contato_nome || conversa.contato_telefone || 'Sem nome'}
                        </span>
                        {conversa.ultima_mensagem_em && (
                          <span className="shrink-0 text-[11px] text-gray-500">
                            {horaCurta(conversa.ultima_mensagem_em)}
                          </span>
                        )}
                      </div>

                      <p className="mt-0.5 truncate text-xs text-gray-500">
                        {conversa.ultima_mensagem_previa || 'Sem mensagens'}
                      </p>

                      {(conversa.person_nome || conversa.lead_id) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {conversa.lead_id && !conversa.deal_id && (
                            <span className="rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-medium text-orange-300">
                              Lead
                            </span>
                          )}
                          {conversa.deal_id && (
                            <span className="rounded bg-primary-teal/15 px-1.5 py-0.5 text-[10px] font-medium text-primary-teal">
                              Negócio
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {conversa.nao_lidas > 0 && (
                      <span className="mt-1 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-teal px-1.5 text-[11px] font-semibold text-white">
                        {conversa.nao_lidas}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}

/** Hoje mostra a hora; outros dias, a data curta. */
function horaCurta(iso: string): string {
  const data = new Date(iso);
  const hoje = new Date();
  const mesmoDia =
    data.getDate() === hoje.getDate() &&
    data.getMonth() === hoje.getMonth() &&
    data.getFullYear() === hoje.getFullYear();

  return mesmoDia
    ? data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
