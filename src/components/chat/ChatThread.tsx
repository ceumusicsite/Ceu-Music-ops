import { useEffect, useRef, useState } from 'react';
import type { OpcaoUsuario } from '../../services/crm/usuarios';
import { infoCanal, ROTULO_STATUS, type ChatConversa, type ChatMensagem } from '../../services/chat/types';

interface ChatThreadProps {
  conversa: ChatConversa;
  mensagens: ChatMensagem[];
  carregando: boolean;
  enviando: boolean;
  erro?: string;
  onEnviar: (conteudo: string, privada: boolean) => void;
  onResolver: () => void;
  onAssumir: () => void;
  usuarios: OpcaoUsuario[];
  onTransferir: (usuarioId: string) => void;
}

export default function ChatThread({
  conversa,
  mensagens,
  carregando,
  enviando,
  erro,
  onEnviar,
  onResolver,
  onAssumir,
  usuarios,
  onTransferir,
}: ChatThreadProps) {
  const [texto, setTexto] = useState('');
  const [notaInterna, setNotaInterna] = useState(false);
  const [menuTransferir, setMenuTransferir] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuTransferir) return;
    const aoClicarFora = (evento: MouseEvent) => {
      if (!menuRef.current?.contains(evento.target as Node)) setMenuTransferir(false);
    };
    document.addEventListener('mousedown', aoClicarFora);
    return () => document.removeEventListener('mousedown', aoClicarFora);
  }, [menuTransferir]);

  // Rola para a última mensagem sempre que a thread muda.
  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensagens.length, conversa.id]);

  const canal = infoCanal(conversa.canal);

  const enviar = () => {
    if (texto.trim() === '' || enviando) return;
    onEnviar(texto.trim(), notaInterna);
    setTexto('');
  };

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-dark-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: `${canal.cor}22`, color: canal.cor }}
          >
            <i className={canal.icone} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">
              {conversa.contato_nome || conversa.contato_telefone || 'Sem nome'}
            </p>
            <p className="truncate text-xs text-gray-500">
              {canal.rotulo}
              {conversa.contato_telefone ? ` · ${conversa.contato_telefone}` : ''}
              {conversa.atribuida_a_nome ? ` · ${conversa.atribuida_a_nome}` : ' · sem responsável'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-dark-hover px-2 py-1 text-xs text-gray-400">
            {ROTULO_STATUS[conversa.status]}
          </span>
          {!conversa.atribuida_a && (
            <button
              type="button"
              onClick={onAssumir}
              className="rounded-lg border border-dark-border px-3 py-1.5 text-xs text-gray-300 transition-smooth hover:bg-dark-hover hover:text-white"
            >
              Assumir
            </button>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuTransferir((aberto) => !aberto)}
              className="flex items-center gap-1 rounded-lg border border-dark-border px-3 py-1.5 text-xs text-gray-300 transition-smooth hover:bg-dark-hover hover:text-white"
            >
              <i className="ri-user-shared-line" />
              Transferir
            </button>

            {menuTransferir && (
              <div className="absolute right-0 z-30 mt-2 max-h-64 w-56 overflow-y-auto rounded-lg border border-dark-border bg-dark-card p-1 shadow-2xl">
                <p className="px-2 py-1 text-[11px] uppercase tracking-wide text-gray-500">
                  Transferir para
                </p>
                {usuarios.length === 0 && (
                  <p className="px-2 py-2 text-xs text-gray-600">Nenhum usuário disponível.</p>
                )}
                {usuarios.map((usuario) => {
                  const atual = usuario.id === conversa.atribuida_a;
                  return (
                    <button
                      key={usuario.id}
                      type="button"
                      disabled={atual}
                      onClick={() => {
                        setMenuTransferir(false);
                        onTransferir(usuario.id);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm transition-smooth ${
                        atual
                          ? 'text-gray-600'
                          : 'text-gray-300 hover:bg-dark-hover hover:text-white'
                      }`}
                    >
                      <span className="truncate">{usuario.name}</span>
                      {atual && <span className="shrink-0 text-[10px]">atual</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {conversa.status !== 'resolvida' && (
            <button
              type="button"
              onClick={onResolver}
              className="rounded-lg bg-green-600/20 px-3 py-1.5 text-xs font-medium text-green-300 transition-smooth hover:bg-green-600/30"
            >
              Resolver
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {carregando ? (
          <div className="py-10 text-center text-gray-500">
            <i className="ri-loader-4-line animate-spin text-xl" />
          </div>
        ) : mensagens.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-600">Nenhuma mensagem ainda.</p>
        ) : (
          mensagens.map((mensagem) => <Balao key={mensagem.id} mensagem={mensagem} />)
        )}
        <div ref={fim} />
      </div>

      {erro && (
        <p className="mx-4 mb-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {erro}
        </p>
      )}

      <footer className="border-t border-dark-border p-3">
        <div className="mb-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNotaInterna(false)}
            className={`rounded-lg px-3 py-1 text-xs transition-smooth ${
              !notaInterna
                ? 'bg-primary-teal/15 font-medium text-primary-teal'
                : 'text-gray-400 hover:bg-dark-hover'
            }`}
          >
            Responder
          </button>
          <button
            type="button"
            onClick={() => setNotaInterna(true)}
            className={`rounded-lg px-3 py-1 text-xs transition-smooth ${
              notaInterna
                ? 'bg-orange-500/20 font-medium text-orange-300'
                : 'text-gray-400 hover:bg-dark-hover'
            }`}
          >
            Nota interna
          </button>
          {notaInterna && (
            <span className="text-xs text-gray-500">O cliente não vê esta mensagem.</span>
          )}
        </div>

        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              // Enter envia; Shift+Enter quebra linha.
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                enviar();
              }
            }}
            placeholder={notaInterna ? 'Anotação visível só para a equipe…' : 'Escreva uma mensagem…'}
            className={`flex-1 resize-none rounded-lg border bg-dark-bg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none transition-smooth ${
              notaInterna
                ? 'border-orange-500/40 focus:border-orange-400'
                : 'border-dark-border focus:border-primary-teal'
            }`}
          />
          <button
            type="button"
            onClick={enviar}
            disabled={enviando || texto.trim() === ''}
            aria-label="Enviar"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-teal text-white transition-smooth hover:opacity-90 disabled:opacity-40"
          >
            <i className={enviando ? 'ri-loader-4-line animate-spin' : 'ri-send-plane-2-line'} />
          </button>
        </div>
      </footer>
    </section>
  );
}

function Balao({ mensagem }: { mensagem: ChatMensagem }) {
  if (mensagem.direcao === 'sistema') {
    return (
      <div className="flex justify-center">
        <span className="rounded-full bg-dark-hover px-3 py-1 text-[11px] text-gray-500">
          <i className="ri-user-shared-line mr-1" />
          {mensagem.conteudo}
          {' · '}
          {new Date(mensagem.enviada_em).toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      </div>
    );
  }

  const daEquipe = mensagem.direcao === 'saida';

  return (
    <div className={`flex ${daEquipe ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[75%] rounded-xl px-3 py-2 ${
          mensagem.privada
            ? 'border border-orange-500/40 bg-orange-500/10 text-orange-100'
            : daEquipe
              ? 'bg-primary-teal text-white'
              : 'bg-dark-card text-gray-200'
        }`}
      >
        {mensagem.privada && (
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-orange-300">
            Nota interna
          </p>
        )}

        {mensagem.conteudo && (
          <p className="whitespace-pre-wrap break-words text-sm">{mensagem.conteudo}</p>
        )}

        {mensagem.anexos.length > 0 && (
          <div className="mt-1 space-y-1">
            {mensagem.anexos.map((anexo, indice) => (
              <a
                key={anexo.id ?? indice}
                href={anexo.data_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs underline opacity-90"
              >
                <i className="ri-attachment-2" />
                {anexo.file_type ?? 'Anexo'}
              </a>
            ))}
          </div>
        )}

        <p className={`mt-1 text-[10px] ${daEquipe && !mensagem.privada ? 'text-white/70' : 'text-gray-500'}`}>
          {mensagem.autor_nome ? `${mensagem.autor_nome} · ` : ''}
          {new Date(mensagem.enviada_em).toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
      </div>
    </div>
  );
}
