import type { ReactNode } from "react";

export const PageWrapper = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <main className={className}>{children}</main>
);
