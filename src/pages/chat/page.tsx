import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MainLayout from '../../components/layout/MainLayout';
import ChatListaConversas from '../../components/chat/ChatListaConversas';
import ChatThread from '../../components/chat/ChatThread';
import ChatPainelCrm from '../../components/chat/ChatPainelCrm';
import {
  assinarConversas,
  buscarConversa,
  buscarConversaPorPessoa,
  listarConversas,
  marcarComoLida,
  vincularNegocio,
} from '../../services/chat/conversas';
import {
  assinarMensagens,
  atribuirConversa,
  enviarMensagem,
  iniciarConversa,
  listarMensagens,
  mudarStatus,
} from '../../services/chat/mensagens';
import ChatNovaConversa from '../../components/chat/ChatNovaConversa';
import { listarUsuarios, type OpcaoUsuario } from '../../services/crm/usuarios';
import type { ContatoDisponivel } from '../../services/chat/conversas';
import { criarNegocio, listarEtapas, listarPipelines } from '../../services/crm/deals';
import type { ChatConversa, ChatMensagem, StatusConversa } from '../../services/chat/types';

export default function ChatPage() {
  const [parametros, setParametros] = useSearchParams();
  const [conversas, setConversas] = useState<ChatConversa[]>([]);
  const [avisoVindoDoCrm, setAvisoVindoDoCrm] = useState('');
  const [selecionada, setSelecionada] = useState<ChatConversa | null>(null);
  const [mensagens, setMensagens] = useState<ChatMensagem[]>([]);

  const [carregandoLista, setCarregandoLista] = useState(true);
  const [carregandoThread, setCarregandoThread] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [criandoNegocio, setCriandoNegocio] = useState(false);
  const [usuarios, setUsuarios] = useState<OpcaoUsuario[]>([]);
  const [novaAberta, setNovaAberta] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [erroNova, setErroNova] = useState('');

  const [erroLista, setErroLista] = useState('');
  const [erroThread, setErroThread] = useState('');

  const [filtro, setFiltro] = useState<StatusConversa | 'todas'>('aberta');
  const [busca, setBusca] = useState('');

  const carregarLista = useCallback(async () => {
    try {
      setConversas(await listarConversas(filtro));
      setErroLista('');
    } catch (e) {
      console.error('Erro ao carregar conversas:', e);
      setErroLista('Não foi possível carregar as conversas.');
    } finally {
      setCarregandoLista(false);
    }
  }, [filtro]);

  useEffect(() => {
    setCarregandoLista(true);
    carregarLista();
  }, [carregarLista]);

  // Lista de usuários para transferir. Falhar aqui não pode travar a tela.
  useEffect(() => {
    listarUsuarios()
      .then(setUsuarios)
      .catch((e) => console.warn('Não foi possível carregar os usuários:', e));
  }, []);

  // Qualquer mudança em conversas recarrega a lista: mensagem nova muda a
  // prévia, a ordem e o contador, e recarregar mantém tudo coerente.
  useEffect(() => assinarConversas(carregarLista), [carregarLista]);

  // Mensagens da conversa aberta, em tempo real.
  useEffect(() => {
    if (!selecionada) return;

    return assinarMensagens(selecionada.id, (mensagem) => {
      setMensagens((atuais) =>
        atuais.some((m) => m.id === mensagem.id) ? atuais : [...atuais, mensagem]
      );
    });
  }, [selecionada]);

  /**
   * Abre direto a conversa quando a tela foi chamada pelo CRM.
   *
   * Aceita ?conversa=<id> e ?pessoa=<id>. No segundo caso procura a conversa
   * mais recente daquela pessoa — é o "reconhecer o cliente automaticamente".
   */
  useEffect(() => {
    const idConversa = parametros.get('conversa');
    const idPessoa = parametros.get('pessoa');
    if (!idConversa && !idPessoa) return;

    let cancelado = false;

    const abrirDoCrm = async () => {
      try {
        const alvo = idConversa
          ? await buscarConversa(idConversa)
          : await buscarConversaPorPessoa(idPessoa!);

        if (cancelado) return;

        if (alvo) {
          // Garante que a conversa apareça na lista mesmo se o filtro atual
          // a esconder (resolvida, por exemplo).
          setFiltro('todas');
          await abrirConversa(alvo);
        } else {
          setAvisoVindoDoCrm(
            'Este contato ainda não tem conversa. Ela aparece aqui assim que ele mandar a primeira mensagem.'
          );
        }
      } catch (e) {
        console.error('Erro ao abrir conversa vinda do CRM:', e);
        setAvisoVindoDoCrm('Não foi possível abrir a conversa deste contato.');
      } finally {
        // Limpa a URL para um F5 não reabrir sempre a mesma conversa.
        if (!cancelado) setParametros({}, { replace: true });
      }
    };

    abrirDoCrm();
    return () => {
      cancelado = true;
    };
    // Só precisa rodar quando a tela recebe os parâmetros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirConversa = async (conversa: ChatConversa) => {
    setSelecionada(conversa);
    setMensagens([]);
    setErroThread('');
    setCarregandoThread(true);

    try {
      setMensagens(await listarMensagens(conversa.id));

      if (conversa.nao_lidas > 0) {
        await marcarComoLida(conversa.id);
        await carregarLista();
      }
    } catch (e) {
      console.error('Erro ao abrir conversa:', e);
      setErroThread('Não foi possível carregar as mensagens.');
    } finally {
      setCarregandoThread(false);
    }
  };

  const recarregarSelecionada = async () => {
    if (!selecionada) return;
    const atualizada = await buscarConversa(selecionada.id);
    if (atualizada) setSelecionada(atualizada);
  };

  const enviar = async (conteudo: string, privada: boolean) => {
    if (!selecionada) return;
    setEnviando(true);
    setErroThread('');

    try {
      await enviarMensagem(selecionada.id, conteudo, privada);
      setMensagens(await listarMensagens(selecionada.id));
    } catch (e) {
      console.error('Erro ao enviar mensagem:', e);
      // A Edge Function devolve o motivo real (Chatwoot fora do ar, janela de
      // 24h fechada, token invalido). Esconder isso atrapalha quem atende.
      setErroThread(e instanceof Error ? e.message : 'Não foi possível enviar a mensagem.');
    } finally {
      setEnviando(false);
    }
  };

  const assumir = async () => {
    if (!selecionada) return;
    try {
      await atribuirConversa(selecionada.id);
      await recarregarSelecionada();
      await carregarLista();
    } catch (e) {
      console.error('Erro ao assumir conversa:', e);
      setErroThread(e instanceof Error ? e.message : 'Não foi possível assumir a conversa.');
    }
  };

  const transferir = async (usuarioId: string) => {
    if (!selecionada) return;
    try {
      await atribuirConversa(selecionada.id, usuarioId);
      await recarregarSelecionada();
      await carregarLista();
      setMensagens(await listarMensagens(selecionada.id));
    } catch (e) {
      console.error('Erro ao transferir conversa:', e);
      setErroThread(e instanceof Error ? e.message : 'Não foi possível transferir a conversa.');
    }
  };

  const abrirNovaConversa = async (contato: ContatoDisponivel) => {
    setIniciando(true);
    setErroNova('');
    try {
      const conversaId = await iniciarConversa({
        personId: contato.person_id,
        telefone: contato.telefone,
        nome: contato.nome,
      });

      setNovaAberta(false);
      await carregarLista();

      const aberta = await buscarConversa(conversaId);
      if (aberta) {
        setFiltro('todas');
        await abrirConversa(aberta);
      }
    } catch (e) {
      console.error('Erro ao iniciar conversa:', e);
      setErroNova(e instanceof Error ? e.message : 'Não foi possível iniciar a conversa.');
    } finally {
      setIniciando(false);
    }
  };

  const resolver = async () => {
    if (!selecionada) return;
    try {
      await mudarStatus(selecionada.id, 'resolved');
      await recarregarSelecionada();
      await carregarLista();
    } catch (e) {
      console.error('Erro ao resolver conversa:', e);
      setErroThread(e instanceof Error ? e.message : 'Não foi possível resolver a conversa.');
    }
  };

  /** Cria o negócio na primeira etapa do funil e já amarra à conversa. */
  const criarNegocioDaConversa = async () => {
    if (!selecionada?.person_id) return;
    setCriandoNegocio(true);
    setErroThread('');

    try {
      const funis = await listarPipelines();
      if (funis.length === 0) throw new Error('Nenhum funil cadastrado no CRM.');

      const etapas = await listarEtapas(funis[0].id);
      if (etapas.length === 0) throw new Error('O funil não tem etapas.');

      const negocio = await criarNegocio({
        titulo: selecionada.contato_nome || selecionada.contato_telefone || 'Negócio do chat',
        valor: 0,
        moeda: 'BRL',
        pipeline_id: funis[0].id,
        stage_id: etapas[0].id,
        person_id: selecionada.person_id,
        origem: selecionada.canal ?? 'Chat',
      });

      await vincularNegocio(selecionada.id, negocio.id);
      await recarregarSelecionada();
      await carregarLista();
    } catch (e) {
      console.error('Erro ao criar negócio:', e);
      setErroThread(e instanceof Error ? e.message : 'Não foi possível criar o negócio.');
    } finally {
      setCriandoNegocio(false);
    }
  };

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return conversas;

    return conversas.filter((conversa) =>
      [conversa.contato_nome, conversa.contato_telefone, conversa.contato_email, conversa.person_nome]
        .some((campo) => campo?.toLowerCase().includes(termo))
    );
  }, [conversas, busca]);

  return (
    <MainLayout>
      <div className="flex h-screen flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-dark-border px-4 py-3 md:px-6">
          <div>
            <h1 className="text-lg font-semibold text-white">Atendimento</h1>
            <p className="text-sm text-gray-500">
              WhatsApp, Instagram e demais canais, com o CRM ao lado
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setErroNova('');
              setNovaAberta(true);
            }}
            className="flex items-center gap-2 rounded-lg bg-primary-teal px-4 py-2.5 text-sm font-semibold text-white transition-smooth hover:opacity-90"
          >
            <i className="ri-chat-new-line text-base" />
            Nova conversa
          </button>
        </header>

        {avisoVindoDoCrm && (
          <p className="m-4 rounded-lg border border-primary-teal/40 bg-primary-teal/10 px-4 py-3 text-sm text-primary-teal">
            {avisoVindoDoCrm}
          </p>
        )}

        {erroLista && (
          <p className="m-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {erroLista}
          </p>
        )}

        <div className="flex min-h-0 flex-1">
          <ChatListaConversas
            conversas={filtradas}
            selecionada={selecionada?.id}
            carregando={carregandoLista}
            filtro={filtro}
            busca={busca}
            onFiltroChange={setFiltro}
            onBuscaChange={setBusca}
            onSelecionar={abrirConversa}
          />

          {selecionada ? (
            <>
              <ChatThread
                conversa={selecionada}
                mensagens={mensagens}
                carregando={carregandoThread}
                enviando={enviando}
                erro={erroThread}
                onEnviar={enviar}
                onResolver={resolver}
                onAssumir={assumir}
                usuarios={usuarios}
                onTransferir={transferir}
              />
              <ChatPainelCrm
                conversa={selecionada}
                criandoNegocio={criandoNegocio}
                onCriarNegocio={criarNegocioDaConversa}
              />
            </>
          ) : (
            <div className="hidden flex-1 items-center justify-center p-10 text-center text-gray-600 md:flex">
              <div>
                <i className="ri-chat-3-line mb-2 block text-4xl text-gray-700" />
                <p className="text-sm">Escolha uma conversa à esquerda.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <ChatNovaConversa
        aberto={novaAberta}
        iniciando={iniciando}
        erro={erroNova}
        onFechar={() => setNovaAberta(false)}
        onIniciar={abrirNovaConversa}
      />
    </MainLayout>
  );
}
