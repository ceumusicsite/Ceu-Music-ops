import { useEffect, useMemo, useState } from 'react';
import CrmModal from '../crm/CrmModal';
import {
  listarContatosComTelefone,
  type ContatoDisponivel,
} from '../../services/chat/conversas';

interface ChatNovaConversaProps {
  aberto: boolean;
  iniciando: boolean;
  erro?: string;
  onFechar: () => void;
  onIniciar: (contato: ContatoDisponivel) => void;
}

/** Escolhe um contato já cadastrado no CRM e abre conversa com ele. */
export default function ChatNovaConversa({
  aberto,
  iniciando,
  erro,
  onFechar,
  onIniciar,
}: ChatNovaConversaProps) {
  const [contatos, setContatos] = useState<ContatoDisponivel[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState('');
  const [escolhido, setEscolhido] = useState<ContatoDisponivel | null>(null);
  const [erroCarga, setErroCarga] = useState('');

  useEffect(() => {
    if (!aberto) return;

    setCarregando(true);
    setEscolhido(null);
    setBusca('');
    setErroCarga('');

    listarContatosComTelefone()
      .then(setContatos)
      .catch((e) => {
        console.error('Erro ao carregar contatos:', e);
        setErroCarga('Não foi possível carregar os contatos do CRM.');
      })
      .finally(() => setCarregando(false));
  }, [aberto]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return contatos.slice(0, 50);

    return contatos
      .filter((c) =>
        [c.nome, c.telefone, c.organizacao].some((campo) => campo?.toLowerCase().includes(termo))
      )
      .slice(0, 50);
  }, [contatos, busca]);

  return (
    <CrmModal
      titulo="Nova conversa"
      aberto={aberto}
      onFechar={onFechar}
      rodape={
        <>
          <button
            type="button"
            onClick={onFechar}
            className="rounded-lg px-4 py-2 text-sm text-gray-400 transition-smooth hover:bg-dark-hover hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => escolhido && onIniciar(escolhido)}
            disabled={!escolhido || iniciando}
            className="rounded-lg bg-primary-teal px-4 py-2 text-sm font-semibold text-white transition-smooth hover:opacity-90 disabled:opacity-40"
          >
            {iniciando ? 'Abrindo…' : 'Abrir conversa'}
          </button>
        </>
      }
    >
      {(erro || erroCarga) && (
        <p className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {erro || erroCarga}
        </p>
      )}

      <p className="mb-3 text-xs text-gray-500">
        Só aparecem contatos com telefone cadastrado — é por ele que o WhatsApp
        identifica a pessoa.
      </p>

      <div className="relative mb-3">
        <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, telefone ou empresa…"
          className="w-full rounded-lg border border-dark-border bg-dark-bg py-2 pl-10 pr-3 text-sm text-white placeholder-gray-600 outline-none transition-smooth focus:border-primary-teal"
        />
      </div>

      <div className="max-h-72 overflow-y-auto rounded-lg border border-dark-border">
        {carregando ? (
          <div className="p-8 text-center text-gray-500">
            <i className="ri-loader-4-line animate-spin text-xl" />
          </div>
        ) : filtrados.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-600">
            {contatos.length === 0
              ? 'Nenhum contato com telefone no CRM ainda.'
              : 'Nenhum contato encontrado.'}
          </p>
        ) : (
          <ul>
            {filtrados.map((contato) => {
              const ativo = escolhido?.person_id === contato.person_id;
              return (
                <li key={contato.person_id}>
                  <button
                    type="button"
                    onClick={() => setEscolhido(contato)}
                    className={`flex w-full items-center justify-between gap-3 border-b border-dark-border/60 px-3 py-2.5 text-left transition-smooth last:border-0 ${
                      ativo ? 'bg-primary-teal/15' : 'hover:bg-dark-hover/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm text-white">{contato.nome}</p>
                      <p className="truncate text-xs text-gray-500">
                        {contato.telefone}
                        {contato.organizacao ? ` · ${contato.organizacao}` : ''}
                      </p>
                    </div>
                    {ativo && <i className="ri-check-line shrink-0 text-primary-teal" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="mt-3 text-xs text-gray-600">
        Lembrete da Meta: se o cliente não falou com vocês nas últimas 24 horas,
        só é possível enviar um modelo de mensagem aprovado por ela.
      </p>
    </CrmModal>
  );
}
