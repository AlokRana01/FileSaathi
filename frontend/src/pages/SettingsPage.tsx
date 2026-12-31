import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ChevronUp, Save, SlidersHorizontal, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card, Input, PageHeader, Select, SparkWrapper } from "@/components/ui/primitives";
import { SkeletonCard } from "@/components/ui/Skeleton";

const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  groq: "Groq",
  nvidia: "NVIDIA NIM",
  anthropic: "Anthropic Claude",
  ollama: "Local Ollama",
  extractive: "Built-in Offline Mode",
};

export const SettingsPage: React.FC = () => {
  const qc = useQueryClient();
  const showToast = useAppStore((s) => s.showToast);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [validationError, setValidationError] = useState("");

  const { data: settings, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const [form, setForm] = useState({
    llm_provider: "auto",
    llm_model: "",
    retrieval_top_k: 6,
    similarity_threshold: 0.15,
    hybrid_alpha: 0.6,
    reranker_enabled: true,
    chunking_strategy: "structure_aware",
    chunk_size: 700,
    chunk_overlap: 120,
  });

  useEffect(() => {
    if (settings) {
      setForm({
        llm_provider: settings.llm_provider,
        llm_model: settings.llm_model,
        retrieval_top_k: settings.retrieval_top_k,
        similarity_threshold: settings.similarity_threshold,
        hybrid_alpha: settings.hybrid_alpha,
        reranker_enabled: settings.reranker_enabled,
        chunking_strategy: settings.chunking_strategy,
        chunk_size: settings.chunk_size,
        chunk_overlap: settings.chunk_overlap,
      });
    }
  }, [settings]);

  const saveMut = useMutation({
    mutationFn: () => api.updateSettings(form),
    onSuccess: () => {
      setValidationError("");
      qc.invalidateQueries({ queryKey: ["settings"] });
      showToast("Your settings have been saved.", "success");
    },
    onError: (err) => showToast(err instanceof Error ? err.message : "Could not save settings.", "error"),
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError("");
    if (!Number.isFinite(form.retrieval_top_k) || form.retrieval_top_k < 1 || form.retrieval_top_k > 20) {
      setValidationError("Reading depth must be between 1 and 20 sections.");
      return;
    }
    if (!Number.isFinite(form.hybrid_alpha) || form.hybrid_alpha < 0 || form.hybrid_alpha > 1) {
      setValidationError("Meaning vs. Keyword balance must be between 0 and 1.");
      return;
    }
    if (!Number.isFinite(form.chunk_size) || form.chunk_size < 150 || form.chunk_size > 3000) {
      setValidationError("Section size must be between 150 and 3000 characters.");
      return;
    }
    if (!Number.isFinite(form.chunk_overlap) || form.chunk_overlap < 0 || form.chunk_overlap > 600) {
      setValidationError("Section overlap must be between 0 and 600 characters.");
      return;
    }
    if (form.chunk_overlap >= form.chunk_size) {
      setValidationError("Section overlap must be smaller than section size.");
      return;
    }
    saveMut.mutate();
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Settings & Connections"
          description="Choose which AI assistant generates answers and review your workspace connection status."
        />
        <div className="fs-grid items-start">
          <SkeletonCard lines={6} className="col-span-full lg:col-span-7" />
          <SkeletonCard lines={6} className="col-span-full lg:col-span-5" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Connections"
        description="Choose which AI assistant generates answers and review your workspace connection status."
      />

      <div className="fs-grid items-start">
        <Card className="col-span-full p-4 sm:p-6 lg:col-span-7">
          <form onSubmit={handleSave} className="space-y-6" noValidate>
          <div>
            <h2 className="fs-h3 text-text-primary">AI Assistant Preferences</h2>
            <p className="fs-caption mt-1 text-text-muted">
              Sensible defaults are pre-selected. You only need to change these if you want a specific AI provider.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-provider" className="fs-label mb-1 block text-text-secondary">AI Provider</label>
              <Select
                id="settings-provider"
                className="w-full"
                value={form.llm_provider}
                onChange={(e) => setForm({ ...form, llm_provider: e.target.value })}
              >
                <option value="auto">Automatic (Use Best Connected Key)</option>
                <option value="groq">Groq (Fast Cloud AI)</option>
                <option value="nvidia">NVIDIA NIM</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="ollama">Local Ollama (On Your PC)</option>
                <option value="extractive">Offline Quote-Only Mode</option>
              </Select>
              <p className="fs-caption mt-1 text-text-muted">
                API keys are stored securely in your local <code className="text-brand-bright">.env</code> file.
              </p>
            </div>

            <div>
              <label htmlFor="settings-model" className="fs-label mb-1 block text-text-secondary">
                Specific Model <span className="font-normal text-text-muted">(Optional)</span>
              </label>
              <Input
                id="settings-model"
                value={form.llm_model}
                onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                placeholder="Leave blank for recommended default"
              />
              <p className="fs-caption mt-1 text-text-muted">
                Only fill this in if you want a custom model name.
              </p>
            </div>

            <div>
              <label htmlFor="settings-topk" className="fs-label mb-1 block text-text-secondary">Reading Depth per Question</label>
              <Input
                id="settings-topk"
                type="number"
                min={1}
                max={20}
                value={Number.isFinite(form.retrieval_top_k) ? form.retrieval_top_k : ""}
                onChange={(e) => {
                  const val = e.target.value === "" ? Number.NaN : Number(e.target.value);
                  setForm({ ...form, retrieval_top_k: val });
                }}
              />
              <p className="fs-caption mt-1 text-text-muted">
                Number of document sections checked for each answer (default: 6).
              </p>
            </div>
          </div>

          {/* Optional Advanced Section */}
          <div className="border-t border-subtle pt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="flex w-full items-center justify-between rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-xs font-medium text-text-primary transition-colors hover:border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-brand-bright" aria-hidden="true" />
                Advanced Search &amp; Document Splitting Options (Optional)
              </span>
              {showAdvanced ? <ChevronUp className="h-4 w-4 text-text-muted" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />}
            </button>

            {showAdvanced && (
              <div className="mt-4 grid grid-cols-1 gap-4 rounded-lg border border-subtle bg-canvas/60 p-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-strategy" className="mb-1 block text-xs text-text-muted">Default Splitting Method</label>
                  <Select
                    id="settings-strategy"
                    className="w-full"
                    value={form.chunking_strategy}
                    onChange={(e) => setForm({ ...form, chunking_strategy: e.target.value })}
                  >
                    <option value="structure_aware">Smart Sections (Recommended)</option>
                    <option value="recursive">Balanced Paragraphs</option>
                    <option value="heading_based">By Headings</option>
                    <option value="semantic">By Topic Shifts</option>
                    <option value="fixed_size">Equal-Size Blocks</option>
                  </Select>
                </div>

                <div>
                  <label htmlFor="settings-alpha" className="mb-1 block text-xs text-text-muted">Meaning vs. Keyword Balance (0–1)</label>
                  <Input
                    id="settings-alpha"
                    type="number"
                    step="0.05"
                    min={0}
                    max={1}
                    value={Number.isFinite(form.hybrid_alpha) ? form.hybrid_alpha : ""}
                    onChange={(e) => {
                      const val = e.target.value === "" ? Number.NaN : Number(e.target.value);
                      setForm({ ...form, hybrid_alpha: val });
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="settings-chunk-size" className="mb-1 block text-xs text-text-muted">Section Size / Overlap (Characters)</label>
                  <div className="flex gap-2">
                    <Input
                      id="settings-chunk-size"
                      aria-label="Section size in characters"
                      type="number"
                      min={150}
                      max={3000}
                      value={Number.isFinite(form.chunk_size) ? form.chunk_size : ""}
                      onChange={(e) => {
                        const parsed = e.target.value === "" ? Number.NaN : Number(e.target.value);
                        setForm({ ...form, chunk_size: parsed });
                      }}
                    />
                    <Input
                      id="settings-chunk-overlap"
                      aria-label="Section overlap in characters"
                      type="number"
                      min={0}
                      max={600}
                      value={Number.isFinite(form.chunk_overlap) ? form.chunk_overlap : ""}
                      onChange={(e) => {
                        const parsed = e.target.value === "" ? Number.NaN : Number(e.target.value);
                        setForm({ ...form, chunk_overlap: parsed });
                      }}
                    />
                  </div>
                </div>

                <div className="flex items-center pt-4">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-text-primary">
                    <input
                      type="checkbox"
                      checked={form.reranker_enabled}
                      onChange={(e) => setForm({ ...form, reranker_enabled: e.target.checked })}
                      className="[accent-color:var(--fs-brand)]"
                    />
                    Extra Accuracy Re-ranking
                  </label>
                </div>
              </div>
            )}
          </div>

          {validationError && (
            <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger-text">
              {validationError}
            </div>
          )}

          <SparkWrapper disabled={saveMut.isPending}>
            <Button type="submit" disabled={saveMut.isPending} loading={saveMut.isPending}>
              {!saveMut.isPending && <Save className="h-4 w-4" aria-hidden="true" />}
              Save Settings
            </Button>
          </SparkWrapper>
          </form>
        </Card>

        <Card className="col-span-full space-y-4 p-4 sm:p-6 lg:col-span-5">
          <div>
            <h2 className="fs-h3 text-text-primary">System Status</h2>
            <p className="fs-caption mt-1 text-text-muted">Live check of your local tools and connected AI accounts.</p>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-canvas p-3">
              <span className="text-text-muted">Active AI Engine</span>
              <Badge tone="accent">{PROVIDER_LABELS[settings?.active_provider ?? ""] ?? settings?.active_provider}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-canvas p-3">
              <span className="text-text-muted">History Storage</span>
              <Badge tone={settings?.database_backend === "postgresql" ? "success" : "neutral"}>
                {settings?.database_backend === "postgresql" ? "PostgreSQL Connected" : "Local Storage Active"}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-canvas p-3">
              <span className="text-text-muted">Document Search Index</span>
              <Badge tone="success">Ready ({settings?.qdrant_mode})</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-canvas p-3">
              <span className="text-text-muted">Scanned Image Reader (OCR)</span>
              <Badge tone={settings?.ocr_available ? "success" : "warning"}>
                {settings?.ocr_available ? "Installed" : "Optional (Not Installed)"}
              </Badge>
            </div>
          </div>

          <div className="pt-2">
            <div className="fs-eyebrow mb-2 text-text-muted">
              Connected AI Keys (.env)
            </div>
            <div className="space-y-2 text-xs">
              {settings?.providers.map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas px-4 py-2">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-text-primary">{PROVIDER_LABELS[p.name] ?? p.name.toUpperCase()}</span>
                    {p.env_var && <span className="ml-2 text-text-muted">({p.env_var})</span>}
                  </div>
                  {p.configured ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-success-text">
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" /> Connected
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-text-muted">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Not set
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
