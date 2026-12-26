import React from 'react';
import { Camera } from 'lucide-react';
import type { Lang } from '../types';
import { T } from '../i18n';

interface DishEmptyFrameProps {
  title: string;
  lang: Lang;
  variant?: 'reel' | 'card' | 'detail';
}

export const DishEmptyFrame: React.FC<DishEmptyFrameProps> = ({ title, lang, variant = 'card' }) => {
  const isReel = variant === 'reel';
  return (
    <div className="relative w-full h-full overflow-hidden bg-[#15100E] flex flex-col items-center justify-center select-none">
      {/* Subtle Mexican geometric diamond pattern */}
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 35%, rgba(232,74,39,0.28), transparent 60%), repeating-linear-gradient(45deg, rgba(245,158,11,0.06) 0px, rgba(245,158,11,0.06) 1px, transparent 1px, transparent 18px)',
        }}
      />
      <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
        <div
          className={`${
            isReel ? 'w-20 h-20 mb-5' : 'w-12 h-12 mb-3'
          } rounded-2xl border border-[#F59E0B]/30 bg-[#1F1714]/90 flex items-center justify-center text-[#F59E0B]`}
        >
          <Camera className={isReel ? 'w-8 h-8 opacity-80' : 'w-5 h-5 opacity-80'} />
        </div>
        <p className="text-xs font-medium text-[#B8A99A]/90 tracking-wide">
          {T[lang].noPhotoYet}
        </p>
        {isReel && (
          <p className="mt-1.5 text-sm font-semibold text-[#F7F2EC]/70 max-w-xs truncate">
            {title}
          </p>
        )}
      </div>
    </div>
  );
};
