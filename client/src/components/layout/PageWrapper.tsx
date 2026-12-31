import type { CSSProperties, ReactNode } from "react";

export const PageWrapper = ({
  children,
  className = "",
  style
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) => (
  <main className={className} style={style}>
    {children}
  </main>
);
