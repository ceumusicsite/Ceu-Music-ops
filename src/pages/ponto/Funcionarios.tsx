import { useCallback, useEffect, useState } from 'react';
import MainLayout from '../../components/layout/MainLayout';
import CrmModal from '../../components/crm/CrmModal';
import {
  listarFuncionarios,
  salvarFuncionario,
  souGestor,
  type EntradaFuncionario,
} from '../../services/ponto/funcionarios';
import { listarUsuarios, type OpcaoUsuario } from '../../services/crm/usuarios';
import type { Funcionario } from '../../services/ponto/types';

const CAMPO =
  'w-full rounded-lg border border-dark-border bg-dark-bg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none transition-smooth focus:border-primary-teal';
const ROTULO = 'mb-1 block text-xs font-medium uppercase tracking-wide text-gray-500';

const DIAS = [
  { valor: 1, nome: 'Seg' }, { valor: 2, nome: 'Ter' }, { valor: 3, nome: 'Qua' },
  { valor: 4, nome: 'Qui' }, { valor: 5, nome: 'Sex' }, { valor: 6, nome: 'Sáb' },
  { valor: 7, nome: 'Dom' },
];

const VAZIO: Partial<EntradaFuncionario> = {
  nome: '',
  cpf: '',
  cargo: '',
  usuario_id: null,
  admissao: null,
  jornada_entrada: '09:00',
  jornada_saida: '18:00',
  intervalo_inicio: '12:00',
  intervalo_fim: '13:00',
  carga_semanal_horas: 44,
  dias_semana: [1, 2, 3, 4, 5],
  ativo: true,
};

export default function FuncionariosPage() {
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [usuarios, setUsuarios] = useState<OpcaoUsuario[]>([]);
  const [gestor, setGestor] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Funcionario | null>(null);
  const [form, setForm] = useState<Partial<EntradaFuncionario>>(VAZIO);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [ehGestor, lista] = await Promise.all([souGestor(), listarFuncionarios()]);
      setGestor(ehGestor);
      setFuncionarios(lista);
    } catch (e) {
      console.error('Erro ao carregar funcionários:', e);
      setErro('Não foi possível carregar os funcionários.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    listarUsuarios()
      .then(setUsuarios)
      .catch((e) => console.warn('Não foi possível carregar usuários:', e));
  }, [carregar]);

  const alterar = (campo: keyof EntradaFuncionario, valor: unknown) =>
    setForm((atual) => ({ ...atual, [campo]: valor }));

  const abrirNovo = () => {
    setEditando(null);
    setForm(VAZIO);
    setAberto(true);
  };

  const abrirEdicao = (f: Funcionario) => {
    setEditando(f);
    setForm({ ...f });
    setAberto(true);
  };

  const salvar = async () => {
    if (!form.nome?.trim()) {
      setErro('O nome é obrigatório.');
      return;
    }
    setSalvando(true);
    setErro('');
    try {
      await salvarFuncionario(form, editando?.id);
      setAberto(false);
      await carregar();
    } catch (e) {
      console.error('Erro ao salvar funcionário:', e);
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <MainLayout>
      <div className="mx-auto max-w-3xl p-4 md:p-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">Funcionários</h1>
            <p className="text-sm text-gray-500">Jornada contratada e intervalo pré-assinalado</p>
          </div>
          {gestor && (
            <button
              type="button"
              onClick={abrirNovo}
              className="flex items-center gap-2 rounded-lg bg-primary-teal px-4 py-2.5 text-sm font-semibold text-white transition-smooth hover:opacity-90"
            >
              <i className="ri-add-line" />
              Funcionário
            </button>
          )}
        </header>

        {erro && (
          <p className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {erro}
          </p>
        )}

        <div className="overflow-hidden rounded-xl border border-dark-border bg-dark-card">
          {carregando ? (
            <div className="p-10 text-center text-gray-500">
              <i className="ri-loader-4-line animate-spin text-2xl" />
            </div>
          ) : funcionarios.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-600">
              <i className="ri-user-line mb-2 block text-3xl text-gray-700" />
              Nenhum funcionário cadastrado.
            </div>
          ) : (
            <ul>
              {funcionarios.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-wrap items-center gap-3 border-b border-dark-border/60 px-4 py-3 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className={f.ativo ? 'text-sm text-white' : 'text-sm text-gray-500'}>
                      {f.nome}
                      {!f.ativo && <span className="ml-2 text-xs text-gray-600">inativo</span>}
                      {!f.usuario_id && (
                        <span className="ml-2 rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] text-orange-300">
                          sem login vinculado
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500">
                      {f.cargo ? `${f.cargo} · ` : ''}
                      {f.jornada_entrada.slice(0, 5)}–{f.jornada_saida.slice(0, 5)}
                      {f.intervalo_inicio && ` · intervalo ${f.intervalo_inicio.slice(0, 5)}–${f.intervalo_fim?.slice(0, 5)}`}
                    </p>
                  </div>
                  {gestor && (
                    <button
                      type="button"
                      onClick={() => abrirEdicao(f)}
                      className="rounded-lg border border-dark-border px-3 py-1.5 text-xs text-gray-300 transition-smooth hover:bg-dark-hover hover:text-white"
                    >
                      Editar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="mt-3 text-xs text-gray-600">
          O <strong className="text-gray-500">login vinculado</strong> é o que permite ao
          funcionário bater o próprio ponto e ver só os registros dele.
        </p>
      </div>

      <CrmModal
        titulo={editando ? 'Editar funcionário' : 'Novo funcionário'}
        aberto={aberto}
        onFechar={() => setAberto(false)}
        rodape={
          <>
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="rounded-lg px-4 py-2 text-sm text-gray-400 transition-smooth hover:bg-dark-hover hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvar}
              disabled={salvando}
              className="rounded-lg bg-primary-teal px-4 py-2 text-sm font-semibold text-white transition-smooth hover:opacity-90 disabled:opacity-50"
            >
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className={ROTULO} htmlFor="f-nome">Nome *</label>
            <input id="f-nome" className={CAMPO} value={form.nome ?? ''} onChange={(e) => alterar('nome', e.target.value)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-cargo">Cargo</label>
            <input id="f-cargo" className={CAMPO} value={form.cargo ?? ''} onChange={(e) => alterar('cargo', e.target.value)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-cpf">CPF</label>
            <input id="f-cpf" className={CAMPO} value={form.cpf ?? ''} onChange={(e) => alterar('cpf', e.target.value)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-usuario">Login vinculado</label>
            <select
              id="f-usuario"
              className={CAMPO}
              value={form.usuario_id ?? ''}
              onChange={(e) => alterar('usuario_id', e.target.value || null)}
            >
              <option value="">—</option>
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-admissao">Admissão</label>
            <input id="f-admissao" type="date" className={CAMPO} value={form.admissao ?? ''} onChange={(e) => alterar('admissao', e.target.value || null)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-entrada">Entrada</label>
            <input id="f-entrada" type="time" className={CAMPO} value={(form.jornada_entrada ?? '').slice(0, 5)} onChange={(e) => alterar('jornada_entrada', e.target.value)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-saida">Saída</label>
            <input id="f-saida" type="time" className={CAMPO} value={(form.jornada_saida ?? '').slice(0, 5)} onChange={(e) => alterar('jornada_saida', e.target.value)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-int-ini">Intervalo — início</label>
            <input id="f-int-ini" type="time" className={CAMPO} value={(form.intervalo_inicio ?? '').slice(0, 5)} onChange={(e) => alterar('intervalo_inicio', e.target.value || null)} />
          </div>

          <div>
            <label className={ROTULO} htmlFor="f-int-fim">Intervalo — fim</label>
            <input id="f-int-fim" type="time" className={CAMPO} value={(form.intervalo_fim ?? '').slice(0, 5)} onChange={(e) => alterar('intervalo_fim', e.target.value || null)} />
          </div>

          <div className="md:col-span-2">
            <span className={ROTULO}>Dias de trabalho</span>
            <div className="flex flex-wrap gap-1.5">
              {DIAS.map((dia) => {
                const ativo = (form.dias_semana ?? []).includes(dia.valor);
                return (
                  <button
                    key={dia.valor}
                    type="button"
                    onClick={() =>
                      alterar(
                        'dias_semana',
                        ativo
                          ? (form.dias_semana ?? []).filter((d) => d !== dia.valor)
                          : [...(form.dias_semana ?? []), dia.valor].sort()
                      )
                    }
                    className={`rounded-lg border px-3 py-1.5 text-sm transition-smooth ${
                      ativo
                        ? 'border-primary-teal bg-primary-teal/15 font-medium text-primary-teal'
                        : 'border-dark-border text-gray-400 hover:bg-dark-hover'
                    }`}
                  >
                    {dia.nome}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 md:col-span-2">
            <input
              id="f-ativo"
              type="checkbox"
              checked={form.ativo ?? true}
              onChange={(e) => alterar('ativo', e.target.checked)}
              className="h-4 w-4 accent-primary-teal"
            />
            <label htmlFor="f-ativo" className="text-sm text-gray-300">Funcionário ativo</label>
          </div>
        </div>

        <p className="mt-4 text-xs text-gray-600">
          O intervalo não é batido pelo funcionário: ele fica pré-assinalado aqui e é descontado
          nos dias com mais de 6 horas, como permite o Art. 74 §2º da CLT.
        </p>
      </CrmModal>
    </MainLayout>
  );
}
