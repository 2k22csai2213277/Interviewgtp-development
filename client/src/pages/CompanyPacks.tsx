import { Building2 } from "lucide-react";
import { useState } from "react";
import { PageContainer, PageHeader } from "../components/layout/PageContainer";
import { PageWrapper } from "../components/layout/PageWrapper";
import { ActiveSessionPrompt } from "../components/session/ActiveSessionPrompt";
import { Card, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { useStartPractice } from "../hooks/useStartPractice";

const PACKS = [
  { name: "Google", focus: "Algorithms, distributed systems, and scale trade-offs" },
  { name: "Amazon", focus: "Leadership Principles, ownership, and operational rigor" },
  { name: "Meta", focus: "Product architecture, frontend depth, and fast execution" },
  { name: "Microsoft", focus: "System reliability, design patterns, and collaboration" },
  { name: "Stripe", focus: "API design, idempotency, payments, and debugging" },
  { name: "Netflix", focus: "High-throughput streaming, resilience, and caching" }
];

export default function CompanyPacks() {
  const starter = useStartPractice();
  const [activePack, setActivePack] = useState<string | null>(null);

  const openPack = async (company: string) => {
    setActivePack(company);
    try {
      await starter.requestStart({ mode: "practice", companyFilter: company, questionCount: 5 });
    } finally {
      setActivePack(null);
    }
  };

  return (
    <PageWrapper className="bg-canvas text-ink">
      <PageContainer className="space-y-5">
        <PageHeader
          title="Company Packs"
          description="Start a 5-question practice set filtered to a target company."
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PACKS.map((pack) => (
            <Card key={pack.name} className="border-border-default bg-surface">
              <CardContent className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-default bg-surface-muted text-ink">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="text-base font-semibold text-ink">{pack.name}</h2>
                </div>
                <p className="flex-1 text-sm leading-5 text-muted">{pack.focus}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-[40px] w-full whitespace-nowrap"
                  loading={starter.isBusy && activePack === pack.name}
                  disabled={starter.isBusy}
                  onClick={() => void openPack(pack.name)}
                >
                  Practice {pack.name} set
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <ActiveSessionPrompt
          session={starter.pendingSession}
          startingFresh={starter.isBusy}
          onClose={starter.dismissPrompt}
          onResume={starter.resumeMatch}
          onStartFresh={starter.startFreshFromPrompt}
        />
      </PageContainer>
    </PageWrapper>
  );
}
