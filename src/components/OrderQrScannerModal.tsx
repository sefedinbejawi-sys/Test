import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Search, X } from 'lucide-react';
import type { Lang } from '../types';

interface OrderQrScannerModalProps {
  lang: Lang;
  onDetectedCode: (code: string) => void;
  onClose: () => void;
}

export const OrderQrScannerModal: React.FC<OrderQrScannerModalProps> = ({
  lang,
  onDetectedCode,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    let stopped = false;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          lang === 'ar'
            ? 'الكاميرا غير متاحة في هذا المتصفح. أدخل رقم الطلب يدوياً.'
            : 'Caméra indisponible. Saisissez le numéro manuellement.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          rafId = requestAnimationFrame(scanFrame);
        }
      } catch {
        setCameraError(
          lang === 'ar'
            ? 'تعذر فتح الكاميرا (تحقق من الأذونات). يمكنك إدخال رقم الطلب يدوياً أدناه.'
            : 'Impossible d’ouvrir la caméra. Saisissez le code manuellement ci-dessous.'
        );
      }
    };

    const scanFrame = () => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imgData.data, imgData.width, imgData.height, {
            inversionAttempts: 'dontInvert',
          });
          if (code?.data) {
            stopped = true;
            onDetectedCode(code.data.trim());
            return;
          }
        }
      }
      rafId = requestAnimationFrame(scanFrame);
    };

    startCamera();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [lang, onDetectedCode]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetectedCode(manualCode.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-[#120E0C] border border-white/15 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2 font-bold text-base">
            <Camera className="w-5 h-5 text-[#F59E0B]" />
            <span>{lang === 'ar' ? 'مسح QR الطلب' : 'Scanner le QR commande'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-black border border-white/10 flex items-center justify-center">
            {cameraError ? (
              <p className="px-6 text-center text-xs text-[#B8A99A]">{cameraError}</p>
            ) : (
              <>
                <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
                <div className="pointer-events-none absolute inset-8 border-2 border-[#F59E0B]/80 rounded-2xl" />
              </>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={lang === 'ar' ? 'أو اكتب رمز الطلب (مثال: MF-1024-A)' : 'Ou saisir code (ex: MF-1024-A)'}
              className="flex-1 min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 px-3.5 text-sm text-[#F7F2EC] font-mono-num focus:outline-none focus:border-[#E84A27]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#E84A27] text-white font-bold text-sm flex items-center gap-1.5"
            >
              <Search className="w-4 h-4" />
              <span>{lang === 'ar' ? 'فتح' : 'Ouvrir'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
