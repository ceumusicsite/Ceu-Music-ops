import { useCallback, useEffect, useRef, useState } from 'react';
import MainLayout from '../../components/layout/MainLayout';
import SignaturePad from '../../components/estudio/SignaturePad';
import { listarFuncionarios, meuFuncionario, souGestor } from '../../services/ponto/funcionarios';
import { assinarEspelho, buscarEspelho, montarEspelho } from '../../services/ponto/espelho';
import {
  minutosParaHoras,
  NOMES_DIA,
  type EspelhoSalvo,
  type Funcionario,
  type ResumoEspelho,
} from '../../services/ponto/types';

function competenciaAtual(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
}

export default function EspelhoPage() {
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [funcionario, setFuncionario] = useState<Funcionario | null>(null);
  const [gestor, setGestor] = useState(false);

  const [competencia, setCompetencia] = useState(competenciaAtual());
  const [resumo, setResumo] = useState<ResumoEspelho | null>(null);
  const [salvo, setSalvo] = useState<EspelhoSalvo | null>(null);

  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [assinatura, setAssinatura] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [assinando, setAssinando] = useState(false);

  const folha = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const iniciar = async () => {
      try {
        const [eu, ehGestor] = await Promise.all([meuFuncionario(), souGestor()]);
        setGestor(ehGestor);

        if (ehGestor) {
          const lista = await listarFuncionarios();
          setFuncionarios(lista);
          setFuncionario(eu ?? lista[0] ?? null);
        } else {
          setFuncionario(eu);
        }
      } catch (e) {
        console.error('Erro ao carregar funcionários:', e);
        setErro('Não foi possível carregar os dados do funcionário.');
      }
    };
    iniciar();
  }, []);

  const carregar = useCallback(async () => {
    if (!funcionario) return;
    setCarregando(true);
    setErro('');
    try {
      const [montado, existente] = await Promise.all([
        montarEspelho(funcionario, competencia),
        buscarEspelho(funcionario.id, competencia),
      ]);
      setResumo(montado);
      setSalvo(existente);
      setObservacoes(existente?.observacoes ?? '');
    } catch (e) {
      console.error('Erro ao montar o espelho:', e);
      setErro('Não foi possível montar o espelho do mês.');
    } finally {
      setCarregando(false);
    }
  }, [funcionario, competencia]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const assinar = async () => {
    if (!funcionario || !resumo || !assinatura) return;
    setAssinando(true);
    setErro('');
    try {
      await assinarEspelho(funcionario.id, resumo, assinatura, observacoes);
      setAssinatura('');
      await carregar();
    } catch (e) {
      console.error('Erro ao assinar o espelho:', e);
      setErro(e instanceof Error ? e.message : 'Não foi possível assinar o espelho.');
    } finally {
      setAssinando(false);
    }
  };

  const baixarPdf = async () => {
    if (!folha.current) return;
    const html2pdf = (await import('html2pdf.js')).default;
    await html2pdf()
      .set({
        margin: 10,
        filename: `espelho-ponto-${funcionario?.nome ?? ''}-${competencia}.pdf`.replace(/\s+/g, '-'),
        html2canvas: { scale: 2, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(folha.current)
      .save();
  };

  const assinado = Boolean(salvo?.assinado_em);

  return (
    <MainLayout>
      <div className="mx-auto max-w-4xl p-4 md:p-8">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">Espelho de ponto</h1>
            <p className="text-sm text-gray-500">Confira o mês e assine para confirmar</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gestor && funcionarios.length > 1 && (
              <select
                value={funcionario?.id ?? ''}
                onChange={(e) =>
                  setFuncionario(funcionarios.find((f) => f.id === e.target.value) ?? null)
                }
                aria-label="Funcionário"
                className="rounded-lg border border-dark-border bg-dark-card px-3 py-2 text-sm text-white outline-none focus:border-primary-teal"
              >
                {funcionarios.map((f) => (
                  <option key={f.id} value={f.id}>{f.nome}</option>
                ))}
              </select>
            )}
            <input
              type="month"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              aria-label="Competência"
              className="rounded-lg border border-dark-border bg-dark-card px-3 py-2 text-sm text-white outline-none focus:border-primary-teal"
            />
            <button
              type="button"
              onClick={baixarPdf}
              disabled={!resumo}
              className="rounded-lg border border-dark-border px-3 py-2 text-sm text-gray-300 transition-smooth hover:bg-dark-hover hover:text-white disabled:opacity-40"
            >
              <i className="ri-download-2-line mr-1.5" />
              PDF
            </button>
          </div>
        </header>

        {erro && (
          <p className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {erro}
          </p>
        )}

        {carregando || !resumo || !funcionario ? (
          <div className="rounded-xl border border-dark-border bg-dark-card p-10 text-center text-gray-500">
            <i className="ri-loader-4-line animate-spin text-2xl" />
          </div>
        ) : (
          <>
            {!resumo.cadeiaIntegra && (
              <p className="mb-4 rounded-lg border border-red-500/50 bg-red-500/15 px-4 py-3 text-sm text-red-200">
                <i className="ri-alert-line mr-1.5" />
                A cadeia de integridade deste funcionário apresenta divergência. Algum registro foi
                alterado fora do fluxo normal. Não assine antes de apurar.
              </p>
            )}

            <div className="mb-4 grid gap-3 sm:grid-cols-4">
              <Cartao rotulo="Trabalhado" valor={minutosParaHoras(resumo.minutosTrabalhados)} />
              <Cartao rotulo="Previsto" valor={minutosParaHoras(resumo.minutosPrevistos)} />
              <Cartao
                rotulo="Saldo"
                valor={minutosParaHoras(resumo.saldoMinutos)}
                cor={resumo.saldoMinutos >= 0 ? 'text-green-400' : 'text-orange-300'}
              />
              <Cartao rotulo="Dias sem registro" valor={String(resumo.diasComFalta)} />
            </div>

            {/* Fundo branco: é o que vai para o PDF e para o papel */}
            <div ref={folha} className="rounded-xl bg-white p-6 text-gray-900">
              <h2 className="text-lg font-bold">Espelho de ponto</h2>
              <p className="mt-1 text-sm">
                <strong>{funcionario.nome}</strong>
                {funcionario.cargo ? ` — ${funcionario.cargo}` : ''}
              </p>
              <p className="text-sm">
                Competência: {competencia} · Jornada {funcionario.jornada_entrada.slice(0, 5)} às{' '}
                {funcionario.jornada_saida.slice(0, 5)}
              </p>
              {funcionario.intervalo_inicio && funcionario.intervalo_fim && (
                <p className="text-xs text-gray-600">
                  Intervalo pré-assinalado: {funcionario.intervalo_inicio.slice(0, 5)} às{' '}
                  {funcionario.intervalo_fim.slice(0, 5)} (CLT, Art. 74 §2º)
                </p>
              )}

              <table className="mt-4 w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-gray-300 text-left">
                    <th className="py-1.5">Dia</th>
                    <th className="py-1.5">Entrada</th>
                    <th className="py-1.5">Saída</th>
                    <th className="py-1.5 text-right">Trabalhado</th>
                    <th className="py-1.5 text-right">Previsto</th>
                    <th className="py-1.5">Observação</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.dias.map((dia) => {
                    const fimDeSemana = dia.diaSemana >= 6;
                    return (
                      <tr
                        key={dia.data}
                        className={`border-b border-gray-200 ${fimDeSemana ? 'text-gray-400' : ''}`}
                      >
                        <td className="py-1">
                          {dia.data.slice(8)}/{dia.data.slice(5, 7)} {NOMES_DIA[dia.diaSemana]}
                        </td>
                        <td className="py-1">{dia.entrada ?? '—'}</td>
                        <td className="py-1">{dia.saida ?? '—'}</td>
                        <td className="py-1 text-right">
                          {dia.minutosTrabalhados > 0 ? minutosParaHoras(dia.minutosTrabalhados) : '—'}
                        </td>
                        <td className="py-1 text-right">
                          {dia.minutosPrevistos > 0 ? minutosParaHoras(dia.minutosPrevistos) : '—'}
                        </td>
                        <td className="py-1 text-[10px]">{dia.observacao ?? ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-300 font-bold">
                    <td className="py-1.5" colSpan={3}>Total</td>
                    <td className="py-1.5 text-right">{minutosParaHoras(resumo.minutosTrabalhados)}</td>
                    <td className="py-1.5 text-right">{minutosParaHoras(resumo.minutosPrevistos)}</td>
                    <td className="py-1.5">Saldo {minutosParaHoras(resumo.saldoMinutos)}</td>
                  </tr>
                </tfoot>
              </table>

              {salvo?.observacoes && (
                <p className="mt-3 text-xs"><strong>Observações:</strong> {salvo.observacoes}</p>
              )}

              {assinado && salvo?.assinatura_base64 && (
                <div className="mt-6 border-t border-gray-300 pt-4">
                  <img
                    src={salvo.assinatura_base64}
                    alt="Assinatura do funcionário"
                    className="h-20 object-contain"
                  />
                  <p className="mt-1 text-xs">
                    {funcionario.nome} — assinado em{' '}
                    {new Date(salvo.assinado_em!).toLocaleString('pt-BR')}
                  </p>
                  <p className="mt-1 break-all font-mono text-[9px] text-gray-500">
                    Verificação: {salvo.conteudo_hash}
                  </p>
                </div>
              )}
            </div>

            {assinado ? (
              <p className="mt-4 rounded-lg border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm text-green-300">
                <i className="ri-checkbox-circle-line mr-1.5" />
                Espelho assinado em {new Date(salvo!.assinado_em!).toLocaleString('pt-BR')}. Para
                reassinar depois de uma correção, basta assinar de novo — fica registrado.
              </p>
            ) : (
              <section className="mt-5 rounded-xl border border-dark-border bg-dark-card p-5">
                <h2 className="mb-1 text-sm font-semibold text-white">Assinatura do funcionário</h2>
                <p className="mb-3 text-xs text-gray-500">
                  Ao assinar, você confirma que os horários acima conferem.
                </p>

                <label className="mb-1 block text-xs uppercase tracking-wide text-gray-500" htmlFor="ponto-obs">
                  Observações (opcional)
                </label>
                <textarea
                  id="ponto-obs"
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex.: dia 12 houve falta justificada por atestado"
                  className="mb-4 w-full rounded-lg border border-dark-border bg-dark-bg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none focus:border-primary-teal"
                />

                <SignaturePad onSave={setAssinatura} />

                <button
                  type="button"
                  onClick={assinar}
                  disabled={!assinatura || assinando}
                  className="mt-4 w-full rounded-lg bg-primary-teal py-3 text-sm font-semibold text-white transition-smooth hover:opacity-90 disabled:opacity-40"
                >
                  {assinando ? 'Assinando…' : 'Assinar espelho'}
                </button>
              </section>
            )}
          </>
        )}
      </div>
    </MainLayout>
  );
}

function Cartao({ rotulo, valor, cor = 'text-white' }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div className="rounded-xl border border-dark-border bg-dark-card p-4">
      <p className="text-xs uppercase tracking-wide text-gray-500">{rotulo}</p>
      <p className={`mt-1 text-xl font-semibold ${cor}`}>{valor}</p>
    </div>
  );
}
