import React from 'react';

interface BrandMarkProps {
  logoUrl?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

export const BrandMark: React.FC<BrandMarkProps> = ({ logoUrl, name, size = 'md' }) => {
  const dims =
    size === 'lg' ? 'w-20 h-20' : size === 'sm' ? 'w-9 h-9' : 'w-12 h-12';

  if (logoUrl) {
    return (
      <div className={`${dims} rounded-2xl overflow-hidden bg-[#1A1412] border border-white/10 shrink-0`}>
        <img
          src={logoUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} rounded-2xl bg-[#1A1412] border border-[#E84A27]/35 flex items-center justify-center shrink-0 shadow-lg shadow-black/40`}
      aria-label={name}
    >
      <svg viewBox="0 0 64 64" className="w-3/4 h-3/4" fill="none">
        <circle cx="32" cy="32" r="27" stroke="#F59E0B" strokeWidth="1.75" strokeDasharray="3 3" />
        <path
          d="M16 37C16 27 23 20 32 20C41 20 48 27 48 37"
          stroke="#E84A27"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M12 37H52C52 42 44 46 32 46C20 46 12 42 12 37Z"
          fill="#E84A27"
          fillOpacity="0.2"
          stroke="#F7F2EC"
          strokeWidth="2"
        />
        <text
          x="32"
          y="33.5"
          textAnchor="middle"
          fill="#F59E0B"
          fontSize="11"
          fontWeight="800"
          fontFamily="Outfit, sans-serif"
        >
          39
        </text>
      </svg>
    </div>
  );
};
