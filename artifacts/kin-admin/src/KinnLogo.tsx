import { useId } from "react";

export default function KinnLogo({ size = 36, className = "" }: { size?: number; className?: string }) {
  const gradientId = useId();
  return <span className={`inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }}>
    <svg width={size} height={size} viewBox="-76 -76 152 152" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="KINN">
      <defs><linearGradient id={gradientId} x1="-70" y1="0" x2="70" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#FFC629"/><stop offset="100%" stopColor="#D99D00"/></linearGradient></defs>
      <rect x="-76" y="-76" width="152" height="152" rx="28" fill="#101010"/>
      <path d="M -65.73 -50 L -65.73 50" stroke={`url(#${gradientId})`} strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M -57.34 38.11 C -51.75 15.38 -39.86 -3.85 -23.08 -17.13" stroke={`url(#${gradientId})`} strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M -43.71 11.89 C -34.97 25.87 -26.22 46.50 -12.59 46.50 C -1.75 46.50 2.80 27.62 4.20 3.15 C 4.90 -10.84 17.48 -15.73 33.22 -15.73 C 50.70 -15.73 65.73 -8.04 65.73 10.14 L 65.73 49.30" stroke={`url(#${gradientId})`} strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </span>;
}
