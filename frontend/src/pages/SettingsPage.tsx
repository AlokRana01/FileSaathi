import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ChevronUp, Save, SlidersHorizontal, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { Badge, Button, Card, Input, PageHeader, Select, SparkWrapper } from "@/components/ui/primitives";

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
    return <div className="p-8 text-sm text-[#94A3B8]">Loading your settings...</div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Connections"
        description="Choose which AI assistant generates answers and review your workspace connection status."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <form onSubmit={handleSave} className="space-y-5" noValidate>
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">AI Assistant Preferences</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Sensible defaults are pre-selected. You only need to change these if you want a specific AI provider.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-provider" className="mb-1 block text-xs font-medium text-[#F8FAFC]">AI Provider</label>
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
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                API keys are stored securely in your local <code className="text-indigo-300">.env</code> file.
              </p>
            </div>

            <div>
              <label htmlFor="settings-model" className="mb-1 block text-xs font-medium text-[#F8FAFC]">
                Specific Model <span className="text-[#94A3B8] font-normal">(Optional)</span>
              </label>
              <Input
                id="settings-model"
                value={form.llm_model}
                onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                placeholder="Leave blank for recommended default"
              />
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Only fill this in if you want a custom model name.
              </p>
            </div>

            <div>
              <label htmlFor="settings-topk" className="mb-1 block text-xs font-medium text-[#F8FAFC]">Reading Depth per Question</label>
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
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Number of document sections checked for each answer (default: 6).
              </p>
            </div>
          </div>

          {/* Optional Advanced Section */}
          <div className="border-t border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-[#0B0D12] px-3.5 py-2.5 text-xs font-medium text-[#F8FAFC] hover:border-slate-700"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#6366F1]" />
                Advanced Search &amp; Document Splitting Options (Optional)
              </span>
              {showAdvanced ? <ChevronUp className="h-4 w-4 text-[#94A3B8]" /> : <ChevronDown className="h-4 w-4 text-[#94A3B8]" />}
            </button>

            {showAdvanced && (
              <div className="mt-4 grid grid-cols-1 gap-4 rounded-lg border border-slate-800/80 bg-[#0B0D12]/60 p-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-strategy" className="mb-1 block text-xs text-[#94A3B8]">Default Splitting Method</label>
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
                  <label htmlFor="settings-alpha" className="mb-1 block text-xs text-[#94A3B8]">Meaning vs. Keyword Balance (0–1)</label>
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
                  <label htmlFor="settings-chunk-size" className="mb-1 block text-xs text-[#94A3B8]">Section Size / Overlap (Characters)</label>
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
                  <label className="flex items-center gap-2 text-xs text-[#F8FAFC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.reranker_enabled}
                      onChange={(e) => setForm({ ...form, reranker_enabled: e.target.checked })}
                      className="accent-[#6366F1]"
                    />
                    Extra Accuracy Re-ranking
                  </label>
                </div>
              </div>
            )}
          </div>

          {validationError && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {validationError}
            </div>
          )}

          <SparkWrapper disabled={saveMut.isPending}>
            <Button type="submit" disabled={saveMut.isPending}>
              <Save className="h-4 w-4" />
              Save Settings
            </Button>
          </SparkWrapper>
          </form>
        </Card>

        <Card className="p-5 space-y-4 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">System Status</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">Live check of your local tools and connected AI accounts.</p>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-[#0B0D12] p-3">
              <span className="text-[#94A3B8]">Active AI Engine</span>
              <Badge tone="accent">{PROVIDER_LABELS[settings?.active_provider ?? ""] ?? settings?.active_provider}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#0B0D12] p-3">
              <span className="text-[#94A3B8]">History Storage</span>
              <Badge tone={settings?.database_backend === "postgresql" ? "success" : "neutral"}>
                {settings?.database_backend === "postgresql" ? "PostgreSQL Connected" : "Local Storage Active"}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#0B0D12] p-3">
              <span className="text-[#94A3B8]">Document Search Index</span>
              <Badge tone="success">Ready ({settings?.qdrant_mode})</Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#0B0D12] p-3">
              <span className="text-[#94A3B8]">Scanned Image Reader (OCR)</span>
              <Badge tone={settings?.ocr_available ? "success" : "warning"}>
                {settings?.ocr_available ? "Installed" : "Optional (Not Installed)"}
              </Badge>
            </div>
          </div>

          <div className="pt-2">
            <div className="mb-2 text-xs font-semibold uppercase text-[#94A3B8]">
              Connected AI Keys (.env)
            </div>
            <div className="space-y-1.5 text-xs">
              {settings?.providers.map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0D12] px-3 py-2">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-[#F8FAFC]">{PROVIDER_LABELS[p.name] ?? p.name.toUpperCase()}</span>
                    {p.env_var && <span className="ml-2 text-[#94A3B8]">({p.env_var})</span>}
                  </div>
                  {p.configured ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[#22C55E]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[#94A3B8]">
                      <XCircle className="h-3.5 w-3.5" /> Not set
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
