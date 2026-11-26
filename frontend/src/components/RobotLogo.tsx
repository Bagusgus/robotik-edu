export default function RobotLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="22" y="2" width="4" height="8" rx="2" fill="#F97316" />
      <circle cx="24" cy="3" r="3" fill="#F97316" />
      <rect x="6" y="10" width="36" height="28" rx="10" fill="#4F46E5" />
      <rect x="11" y="16" width="26" height="14" rx="7" fill="#E0E7FF" />
      <circle cx="18" cy="23" r="3.2" fill="#06B6D4" />
      <circle cx="30" cy="23" r="3.2" fill="#06B6D4" />
      <rect x="2" y="20" width="4" height="10" rx="2" fill="#F59E0B" />
      <rect x="42" y="20" width="4" height="10" rx="2" fill="#F59E0B" />
      <rect x="16" y="40" width="16" height="6" rx="3" fill="#10B981" />
    </svg>
  );
}
