import { Link } from "react-router-dom";
import { BrandLogo } from "../ui/BrandLogo";
import { ThemeToggle } from "../ui/ThemeToggle";

export const PublicFooter = () => (
  <footer className="border-t border-border-default bg-surface">
    <div className="summit-container py-14">
      <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Link to="/" className="inline-flex items-center">
            <BrandLogo size={32} />
          </Link>
          <p className="max-w-xs text-sm leading-6 text-muted">
            Calm, structured technical and behavioral interview practice with objective feedback.
          </p>
          <div className="pt-1">
            <ThemeToggle compact />
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-subtle">Product</h3>
          <ul className="space-y-2.5 text-sm text-muted">
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/features">
                Features
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/pricing">
                Pricing
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/questions">
                Question Bank
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/faq">
                FAQ
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-subtle">Company</h3>
          <ul className="space-y-2.5 text-sm text-muted">
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/about">
                About
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/contact">
                Contact
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/login">
                Log in
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/signup">
                Get started
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-subtle">Legal</h3>
          <ul className="space-y-2.5 text-sm text-muted">
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/terms">
                Terms
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/privacy">
                Privacy &amp; AI policy
              </Link>
            </li>
            <li>
              <Link className="transition-colors hover:text-accent-text" to="/refund">
                Refunds
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-6 text-xs text-subtle">
        <span>© {new Date().getUTCFullYear()} InterviewGPT. Independent interview preparation platform.</span>
        <span>Company names represent practice categories only, not partnerships.</span>
      </div>
    </div>
  </footer>
);
