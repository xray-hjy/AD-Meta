import { useId } from 'react';
import brandLogo from './assets/microbrain-logo.svg';
import './brand-loader.css';

export default function BrandLoader() {
  const gradientId = useId();

  return (
    <span className="brand-loader" aria-hidden="true">
      <svg className="brand-loader__ring" viewBox="0 0 100 100" fill="none" focusable="false">
        <defs>
          <linearGradient id={gradientId} x1="100%" y1="50%" x2="56%" y2="99%">
            <stop stopColor="currentColor" stopOpacity=".08" />
            <stop offset="1" stopColor="currentColor" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="45" stroke="currentColor" opacity=".18" />
        <circle className="brand-loader__arc" cx="50" cy="50" r="45" pathLength="100"
          stroke={`url(#${gradientId})`} strokeWidth="2.8" strokeDasharray="24 76" strokeLinecap="round" />
      </svg>
      <img className="brand-loader__logo" src={brandLogo} alt="" />
    </span>
  );
}
