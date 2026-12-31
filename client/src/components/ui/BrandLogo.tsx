import { cn } from "../../lib/utils";

interface BrandLogoProps {
  showWordmark?: boolean;
  size?: number;
  className?: string;
}

export const BrandLogo = ({ showWordmark = true, size = 35, className }: BrandLogoProps) => (
  <span className={cn("inline-flex items-center gap-2.5", className)}>
    <img
      src="/logo.svg"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className="shrink-0 select-none"
      style={{ width: size, height: size }}
    />
    {showWordmark ? (
      <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-ink">InterviewGPT</span>
    ) : null}
  </span>
);
