import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalizacaoCapturada } from '../../services/ponto/registros';

interface PontoCapturaProps {
  /** Avisa a tela se já dá para bater o ponto. */
  onPronto: (pronto: boolean) => void;
  aoCapturar: (dados: { selfie: string | null; local: LocalizacaoCapturada | null }) => void;
  registrando: boolean;
}

/**
 * Prepara a câmera frontal e a localização.
 *
 * A selfie é guardada como prova fotográfica — não há reconhecimento facial.
 * Isso é deliberado: biometria é dado sensível pela LGPD (Art. 5º, II) e
 * exigiria base legal específica, desproporcional para este caso.
 */
export default function PontoCaptura({ onPronto, aoCapturar, registrando }: PontoCapturaProps) {
  const video = useRef<HTMLVideoElement>(null);
  const fluxo = useRef<MediaStream | null>(null);

  const [cameraOk, setCameraOk] = useState(false);
  const [erroCamera, setErroCamera] = useState('');
  const [local, setLocal] = useState<LocalizacaoCapturada | null>(null);
  const [erroLocal, setErroLocal] = useState('');

  useEffect(() => {
    let cancelado = false;

    const abrirCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });

        if (cancelado) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        fluxo.current = stream;
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => undefined);
        }
        setCameraOk(true);
      } catch (e) {
        console.warn('Câmera indisponível:', e);
        setErroCamera(
          'Câmera não disponível. Você ainda pode registrar, e isso ficará anotado no ponto.'
        );
      }
    };

    abrirCamera();

    navigator.geolocation?.getCurrentPosition(
      (pos) =>
        !cancelado &&
        setLocal({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          precisao: pos.coords.accuracy,
        }),
      (e) => {
        console.warn('Localização indisponível:', e);
        if (!cancelado) setErroLocal('Localização não autorizada.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    return () => {
      cancelado = true;
      fluxo.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    // A câmera é desejável, não obrigatória: travar a batida por falta de
    // permissão seria pior do que registrar com a ressalva anotada.
    onPronto(true);
  }, [onPronto]);

  const capturar = useCallback(() => {
    let selfie: string | null = null;

    if (cameraOk && video.current) {
      const canvas = document.createElement('canvas');
      canvas.width = video.current.videoWidth || 640;
      canvas.height = video.current.videoHeight || 480;
      canvas.getContext('2d')?.drawImage(video.current, 0, 0, canvas.width, canvas.height);
      selfie = canvas.toDataURL('image/jpeg', 0.8);
    }

    aoCapturar({ selfie, local });
  }, [cameraOk, local, aoCapturar]);

  return (
    <div>
      <div className="relative mx-auto aspect-[4/3] w-full max-w-sm overflow-hidden rounded-xl border border-dark-border bg-dark-bg">
        <video
          ref={video}
          playsInline
          muted
          className="h-full w-full scale-x-[-1] object-cover"
        />
        {!cameraOk && (
          <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-gray-500">
            {erroCamera || (
              <>
                <i className="ri-camera-line mr-2 text-xl" />
                Preparando a câmera…
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-xs">
        <span className={cameraOk ? 'text-green-400' : 'text-orange-300'}>
          <i className={cameraOk ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'} />{' '}
          {cameraOk ? 'Câmera pronta' : 'Sem câmera'}
        </span>
        <span className={local ? 'text-green-400' : 'text-orange-300'}>
          <i className={local ? 'ri-map-pin-line' : 'ri-error-warning-line'} />{' '}
          {local ? `Local ±${Math.round(local.precisao)} m` : erroLocal || 'Obtendo local…'}
        </span>
      </div>

      <button
        type="button"
        onClick={capturar}
        disabled={registrando}
        className="mt-5 w-full rounded-xl bg-primary-teal py-5 text-lg font-semibold text-white transition-smooth hover:opacity-90 disabled:opacity-50"
      >
        {registrando ? (
          <>
            <i className="ri-loader-4-line mr-2 animate-spin" />
            Registrando…
          </>
        ) : (
          'Confirmar'
        )}
      </button>
    </div>
  );
}
