import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import MainLayout from '../../components/layout/MainLayout';
import PontoCaptura from '../../components/ponto/PontoCaptura';
import { meuFuncionario, souGestor } from '../../services/ponto/funcionarios';
import {
  baterPonto,
  registrosDeHoje,
  ultimoRegistro,
  type LocalizacaoCapturada,
} from '../../services/ponto/registros';
import type { Funcionario, RegistroPonto, TipoRegistro } from '../../services/ponto/types';

export default function PontoPage() {
  const [funcionario, setFuncionario] = useState<Funcionario | null>(null);
  const [gestor, setGestor] = useState(false);
  const [hoje, setHoje] = useState<RegistroPonto[]>([]);
  const [proximo, setProximo] = useState<TipoRegistro>('entrada');

  const [carregando, setCarregando] = useState(true);
  const [registrando, setRegistrando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [capturando, setCapturando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const [eu, ehGestor] = await Promise.all([meuFuncionario(), souGestor()]);
      setFuncionario(eu);
      setGestor(ehGestor);

      if (eu) {
        const [doDia, ultimo] = await Promise.all([
          registrosDeHoje(eu.id),
          ultimoRegistro(eu.id),
        ]);
        setHoje(doDia);
        // Alterna: depois de uma entrada vem saída, e vice-versa.
        setProximo(ultimo?.tipo === 'entrada' ? 'saida' : 'entrada');
      }
    } catch (e) {
      console.error('Erro ao carregar o ponto:', e);
      setErro('Não foi possível carregar seu ponto.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const registrar = async (dados: {
    selfie: string | null;
    local: LocalizacaoCapturada | null;
  }) => {
    if (!funcionario) return;
    setRegistrando(true);
    setErro('');

    try {
      await baterPonto(funcionario, proximo, dados.selfie, dados.local);
      setSucesso(`${proximo === 'entrada' ? 'Entrada' : 'Saída'} registrada.`);
      setCapturando(false);
      await carregar();
      setTimeout(() => setSucesso(''), 4000);
    } catch (e) {
      console.error('Erro ao registrar ponto:', e);
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o ponto.');
    } finally {
      setRegistrando(false);
    }
  };

  const hora = (iso: string) =>
    new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  return (
    <MainLayout>
      <div className="mx-auto max-w-2xl p-4 md:p-8">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold text-white">Ponto</h1>
          <p className="text-sm text-gray-500">
            {new Date().toLocaleDateString('pt-BR', {
              weekday: 'long',
              day: '2-digit',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </header>

        {erro && (
          <p className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {erro}
          </p>
        )}
        {sucesso && (
          <p className="mb-4 rounded-lg border border-green-500/40 bg-green-500/10 px-4 py-3 text-sm text-green-300">
            <i className="ri-checkbox-circle-line mr-1.5" />
            {sucesso}
          </p>
        )}

        {carregando ? (
          <div className="rounded-xl border border-dark-border bg-dark-card p-10 text-center text-gray-500">
            <i className="ri-loader-4-line animate-spin text-2xl" />
          </div>
        ) : !funcionario ? (
          <div className="rounded-xl border border-dark-border bg-dark-card p-8 text-center">
            <i className="ri-time-line mb-2 block text-3xl text-gray-600" />
            <p className="text-sm text-gray-400">
              Seu usuário não está vinculado a um cadastro de funcionário.
            </p>
            {gestor && (
              <Link
                to="/ponto/funcionarios"
                className="mt-3 inline-block text-sm text-primary-teal hover:underline"
              >
                Cadastrar funcionários
              </Link>
            )}
          </div>
        ) : (
          <>
            <section className="mb-4 rounded-xl border border-dark-border bg-dark-card p-5">
              <div className="mb-4 flex items-baseline justify-between">
                <div>
                  <p className="text-sm text-gray-400">{funcionario.nome}</p>
                  <p className="text-xs text-gray-600">
                    Jornada {funcionario.jornada_entrada.slice(0, 5)} às{' '}
                    {funcionario.jornada_saida.slice(0, 5)}
                    {funcionario.intervalo_inicio && funcionario.intervalo_fim && (
                      <>
                        {' '}· intervalo {funcionario.intervalo_inicio.slice(0, 5)}–
                        {funcionario.intervalo_fim.slice(0, 5)} (pré-assinalado)
                      </>
                    )}
                  </p>
                </div>
              </div>

              {!capturando ? (
                <button
                  type="button"
                  onClick={() => {
                    setSucesso('');
                    setCapturando(true);
                  }}
                  className={`w-full rounded-xl py-6 text-xl font-semibold text-white transition-smooth hover:opacity-90 ${
                    proximo === 'entrada' ? 'bg-green-600' : 'bg-primary-brown'
                  }`}
                >
                  <i
                    className={`mr-2 ${
                      proximo === 'entrada' ? 'ri-login-circle-line' : 'ri-logout-circle-line'
                    }`}
                  />
                  Registrar {proximo === 'entrada' ? 'entrada' : 'saída'}
                </button>
              ) : (
                <>
                  <p className="mb-3 text-center text-sm text-gray-400">
                    Enquadre o rosto e confirme a{' '}
                    {proximo === 'entrada' ? 'entrada' : 'saída'}.
                  </p>
                  <PontoCaptura
                    onPronto={() => undefined}
                    aoCapturar={registrar}
                    registrando={registrando}
                  />
                  <button
                    type="button"
                    onClick={() => setCapturando(false)}
                    disabled={registrando}
                    className="mt-2 w-full rounded-lg py-2 text-sm text-gray-500 transition-smooth hover:text-white disabled:opacity-40"
                  >
                    Cancelar
                  </button>
                </>
              )}
            </section>

            <section className="rounded-xl border border-dark-border bg-dark-card p-5">
              <h2 className="mb-3 text-sm font-semibold text-white">Hoje</h2>
              {hoje.length === 0 ? (
                <p className="text-sm text-gray-600">Nenhum registro ainda.</p>
              ) : (
                <ul className="space-y-2">
                  {hoje.map((registro) => (
                    <li
                      key={registro.id}
                      className="flex items-center gap-3 rounded-lg border border-dark-border px-3 py-2"
                    >
                      <i
                        className={`text-lg ${
                          registro.tipo === 'entrada'
                            ? 'ri-login-circle-line text-green-400'
                            : 'ri-logout-circle-line text-primary-light'
                        }`}
                      />
                      <span className="text-sm text-white">
                        {registro.tipo === 'entrada' ? 'Entrada' : 'Saída'}
                      </span>
                      <span className="ml-auto font-mono text-sm text-gray-300">
                        {hora(registro.momento_servidor)}
                      </span>
                      {registro.selfie_key && (
                        <i className="ri-camera-line text-xs text-gray-600" title="Com selfie" />
                      )}
                      {registro.latitude && (
                        <i className="ri-map-pin-line text-xs text-gray-600" title="Com local" />
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <Link
                to="/ponto/espelho"
                className="mt-4 flex items-center justify-center gap-1.5 rounded-lg border border-dark-border py-2.5 text-sm text-gray-300 transition-smooth hover:bg-dark-hover hover:text-white"
              >
                <i className="ri-file-list-3-line" />
                Ver espelho do mês
              </Link>
            </section>
          </>
        )}
      </div>
    </MainLayout>
  );
}
