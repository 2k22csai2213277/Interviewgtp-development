import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Plus, Search } from "lucide-react";
import toast from "react-hot-toast";
import { AdminPageHeader, AdminReasonModal } from "../../components/admin/AdminUi";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardContent } from "../../components/ui/Card";
import { DataState } from "../../components/ui/DataState";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { Skeleton } from "../../components/ui/Skeleton";
import { adminService } from "../../services/admin";

const PAGE_SIZE = 20;

export default function AdminQuestions() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [isPublished, setIsPublished] = useState("");
  const [offset, setOffset] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [transitionTarget, setTransitionTarget] = useState<{
    id: string;
    title: string;
    toStatus: "draft" | "review" | "published" | "archived";
  } | null>(null);

  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [expectedAnswer, setExpectedAnswer] = useState("");
  const [newDifficulty, setNewDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [companyTags, setCompanyTags] = useState("");
  const [isPremium, setIsPremium] = useState(false);
  const [editionYear, setEditionYear] = useState(String(new Date().getFullYear()));
  const [createReason, setCreateReason] = useState("");

  const categoriesQuery = useQuery({
    queryKey: ["admin", "questions", "categories"],
    queryFn: () => adminService.listCategories(),
    staleTime: 60_000
  });

  const questionsQuery = useQuery({
    queryKey: ["admin", "questions", search, difficulty, isPublished, offset],
    queryFn: () =>
      adminService.listQuestions({
        limit: PAGE_SIZE,
        offset,
        q: search.trim() || undefined,
        difficulty: difficulty || undefined,
        isPublished: isPublished || undefined
      }),
    staleTime: 15_000
  });

  const createMutation = useMutation({
    mutationFn: adminService.createQuestion,
    onSuccess: async () => {
      toast.success("Question created as draft and audited.");
      setCreateOpen(false);
      setTitle("");
      setBody("");
      setExpectedAnswer("");
      setCompanyTags("");
      setCreateReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "questions"] });
    }
  });

  const transitionMutation = useMutation({
    mutationFn: (v: {
      id: string;
      toStatus: "draft" | "review" | "published" | "archived";
      reason: string;
    }) => adminService.transitionQuestion(v.id, v.toStatus, v.reason),
    onSuccess: async () => {
      toast.success("Question status updated and audited.");
      setTransitionTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "questions"] });
    }
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const chosenCat = categoryId || categoriesQuery.data?.items[0]?.id || "";
    if (!chosenCat) {
      toast.error("Please select a category.");
      return;
    }
    if (createReason.trim().length < 5) {
      toast.error("Enter an audit reason (min 5 characters).");
      return;
    }
    createMutation.mutate({
      categoryId: chosenCat,
      title: title.trim(),
      body: body.trim(),
      expectedAnswer: expectedAnswer.trim(),
      difficulty: newDifficulty,
      companyTags: companyTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      isPremium,
      editionYear: Number(editionYear) || new Date().getFullYear(),
      reason: createReason.trim()
    });
  };

  const items = questionsQuery.data?.items ?? [];
  const total = questionsQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Question Bank CMS"
        description="Create draft questions, review submissions, and manage publish/archive lifecycle with full audit trails."
        actions={
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
            New Question
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Search question titles..."
            className="h-10 w-full rounded-lg border border-border-default bg-surface pl-9 pr-3 text-sm text-ink"
          />
        </div>
        <select
          aria-label="Filter by difficulty"
          value={difficulty}
          onChange={(e) => {
            setDifficulty(e.target.value);
            setOffset(0);
          }}
          className="h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
        >
          <option value="">All difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <select
          aria-label="Filter by publish state"
          value={isPublished}
          onChange={(e) => {
            setIsPublished(e.target.value);
            setOffset(0);
          }}
          className="h-10 rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
        >
          <option value="">All states</option>
          <option value="true">Published</option>
          <option value="false">Draft / Unpublished</option>
        </select>
      </div>

      <DataState
        isLoading={questionsQuery.isLoading}
        isError={questionsQuery.isError}
        error={questionsQuery.error}
        errorTitle="Unable to load questions"
        onRetry={() => void questionsQuery.refetch()}
        isEmpty={items.length === 0}
        loadingFallback={
          <div className="space-y-3 rounded-2xl border border-border-default bg-surface p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        }
        emptyProps={{
          icon: BookOpen,
          title: "No questions match your filters",
          description: "Reset filters or create a new draft question.",
          actionLabel: "Reset filters",
          onAction: () => {
            setSearch("");
            setDifficulty("");
            setIsPublished("");
            setOffset(0);
          }
        }}
      >
        <Card className="overflow-hidden border-border-default bg-surface shadow-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-border-default bg-surface-muted/60 text-xs font-semibold uppercase tracking-wide text-subtle">
                  <tr>
                    <th className="px-5 py-3">Title</th>
                    <th className="px-4 py-3">Difficulty</th>
                    <th className="px-4 py-3">Tags</th>
                    <th className="px-4 py-3">Access</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Workflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {items.map((q) => (
                    <tr key={q.id} className="hover:bg-surface-muted/40">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-ink">{q.title}</p>
                        <p className="text-xs text-muted">
                          {q.edition_year ? `Edition ${q.edition_year}` : "Standard"} · {q.attempt_count ?? 0}{" "}
                          attempts
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            q.difficulty === "easy" ? "emerald" : q.difficulty === "medium" ? "amber" : "red"
                          }
                        >
                          {q.difficulty}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {(q.company_tags ?? []).slice(0, 3).join(", ") || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={q.is_premium ? "indigo" : "gray"}>{q.is_premium ? "Pro" : "Free"}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={q.is_published ? "emerald" : "amber"}>
                          {q.is_published ? "Published" : "Draft"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {!q.is_published ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                setTransitionTarget({ id: q.id, title: q.title, toStatus: "published" })
                              }
                            >
                              Publish
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setTransitionTarget({ id: q.id, title: q.title, toStatus: "draft" })
                              }
                            >
                              Unpublish
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setTransitionTarget({ id: q.id, title: q.title, toStatus: "archived" })
                            }
                          >
                            Archive
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {total > PAGE_SIZE ? (
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </DataState>

      <Modal open={createOpen} title="Create Draft Question" onClose={() => setCreateOpen(false)}>
        <form className="space-y-3" onSubmit={handleCreate}>
          <div>
            <label htmlFor="admin-q-category" className="mb-1 block text-xs font-semibold text-ink">
              Category
            </label>
            <select
              id="admin-q-category"
              required
              value={categoryId || categoriesQuery.data?.items[0]?.id || ""}
              onChange={(e) => setCategoryId(e.target.value)}
              className="h-10 w-full rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
            >
              {(categoriesQuery.data?.items ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.type})
                </option>
              ))}
            </select>
          </div>
          <Input label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <div>
            <label htmlFor="admin-q-body" className="mb-1 block text-xs font-semibold text-ink">
              Prompt body
            </label>
            <textarea
              id="admin-q-body"
              required
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-surface p-2.5 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="admin-q-expected" className="mb-1 block text-xs font-semibold text-ink">
              Expected answer / rubric
            </label>
            <textarea
              id="admin-q-expected"
              required
              rows={3}
              value={expectedAnswer}
              onChange={(e) => setExpectedAnswer(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-surface p-2.5 text-sm text-ink"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="admin-q-difficulty" className="mb-1 block text-xs font-semibold text-ink">
                Difficulty
              </label>
              <select
                id="admin-q-difficulty"
                value={newDifficulty}
                onChange={(e) => setNewDifficulty(e.target.value as "easy" | "medium" | "hard")}
                className="h-10 w-full rounded-lg border border-border-default bg-surface px-3 text-sm text-ink"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <Input
              label="Edition year"
              type="number"
              value={editionYear}
              onChange={(e) => setEditionYear(e.target.value)}
            />
          </div>
          <Input
            label="Company tags (comma-separated)"
            placeholder="Google, Amazon, Stripe"
            value={companyTags}
            onChange={(e) => setCompanyTags(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={isPremium}
              onChange={(e) => setIsPremium(e.target.checked)}
              className="h-4 w-4 accent-[#3158EB]"
            />
            Pro / Premium question
          </label>
          <Input
            label="Audit reason (min 5 chars)"
            required
            minLength={5}
            value={createReason}
            onChange={(e) => setCreateReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Create Draft
            </Button>
          </div>
        </form>
      </Modal>

      <AdminReasonModal
        open={Boolean(transitionTarget)}
        title={`Move question to ${transitionTarget?.toStatus ?? ""}`}
        description={`"${transitionTarget?.title ?? ""}" will transition to ${transitionTarget?.toStatus ?? ""}.`}
        confirmVariant={transitionTarget?.toStatus === "archived" ? "danger" : "primary"}
        confirmLabel="Confirm transition"
        loading={transitionMutation.isPending}
        onClose={() => setTransitionTarget(null)}
        onConfirm={(reason) => {
          if (!transitionTarget) return;
          transitionMutation.mutate({
            id: transitionTarget.id,
            toStatus: transitionTarget.toStatus,
            reason
          });
        }}
      />
    </div>
  );
}
