import { useCreateSession } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRef, useState, useEffect } from "react";
import { Brain, FileText, Link as LinkIcon, Loader2, Github, Upload, X, FileUp, Check, Clock, BookOpen } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  sourceType: z.enum(["text", "url", "pdf", "github"]),
  sourceText: z.string().optional(),
  sourceUrl: z.string().optional(),
  pdfBase64: z.string().optional(),
  pdfName: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.sourceType === "text" && !data.sourceText?.trim()) {
    ctx.addIssue({ code: "custom", message: "Please paste some text", path: ["sourceText"] });
  }
  if (data.sourceType === "url" && !data.sourceUrl?.trim()) {
    ctx.addIssue({ code: "custom", message: "Please enter a URL", path: ["sourceUrl"] });
  }
  if (data.sourceType === "pdf" && !data.pdfBase64) {
    ctx.addIssue({ code: "custom", message: "Please select a PDF file", path: ["pdfBase64"] });
  }
  if (data.sourceType === "github" && !data.sourceUrl?.trim()) {
    ctx.addIssue({ code: "custom", message: "Please enter a GitHub repository URL", path: ["sourceUrl"] });
  }
});

type FormValues = z.infer<typeof formSchema>;

function isWikipediaUrl(url: string): boolean {
  return /(?:^|\.)wikipedia\.org\/wiki\//i.test(url);
}

function getSteps(sourceType: FormValues["sourceType"], sourceUrl?: string) {
  const common = [
    { id: "create", label: "Creating session" },
    { id: "extract", label: "Running extraction" },
    { id: "finalise", label: "Finalising nodes" },
  ];
  if (sourceType === "url") {
    const isWiki = isWikipediaUrl(sourceUrl ?? "");
    const fetchStep = isWiki
      ? { id: "fetch", label: "Fetching Wikipedia via structured API" }
      : { id: "fetch", label: "Fetching web page" };
    return [common[0], fetchStep, common[1], common[2]];
  }
  if (sourceType === "github") {
    return [common[0], { id: "fetch", label: "Walking repository tree" }, common[1], common[2]];
  }
  if (sourceType === "pdf") {
    return [common[0], { id: "parse", label: "Parsing document" }, common[1], common[2]];
  }
  return common;
}

const STEP_DURATIONS: Record<string, number> = {
  create: 600,
  fetch: 3500,
  parse: 1800,
  extract: 8000,
  finalise: 1000,
};

function ProgressSteps({
  steps,
  activeStep,
}: {
  steps: { id: string; label: string }[];
  activeStep: number;
}) {
  return (
    <div className="space-y-2.5 py-2">
      {steps.map((step, i) => {
        const done = i < activeStep;
        const active = i === activeStep;
        return (
          <div key={step.id} className="flex items-center gap-3">
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center flex-none transition-all duration-300"
              style={{
                background: done
                  ? "var(--xana-accent)"
                  : active
                  ? "rgba(85,214,190,0.15)"
                  : "var(--xana-surface-elevated)",
                border: active ? "1.5px solid var(--xana-accent)" : "1.5px solid transparent",
              }}
            >
              {done ? (
                <Check className="w-3 h-3" style={{ color: "#04201a" }} />
              ) : active ? (
                <Loader2 className="w-3 h-3 animate-spin" style={{ color: "var(--xana-accent)" }} />
              ) : (
                <Clock className="w-3 h-3" style={{ color: "var(--xana-text-muted)", opacity: 0.4 }} />
              )}
            </div>
            <span
              className="text-sm transition-all duration-300"
              style={{
                color: done
                  ? "var(--xana-accent)"
                  : active
                  ? "var(--xana-text)"
                  : "var(--xana-text-muted)",
                opacity: i > activeStep ? 0.4 : 1,
                fontWeight: active ? 500 : 400,
              }}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const KNOWN_SITES: Record<string, string> = {
  "wikipedia.org": "Wikipedia",
  "github.com": "GitHub",
  "arxiv.org": "arXiv",
  "medium.com": "Medium",
  "substack.com": "Substack",
  "nytimes.com": "New York Times",
  "theguardian.com": "The Guardian",
  "nature.com": "Nature",
  "scholar.google.com": "Google Scholar",
  "jstor.org": "JSTOR",
  "pubmed.ncbi.nlm.nih.gov": "PubMed",
  "reddit.com": "Reddit",
  "stackoverflow.com": "Stack Overflow",
  "youtube.com": "YouTube",
  "youtu.be": "YouTube",
};

function suggestTitleFromUrl(url: string): string | null {
  if (!url.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
  } catch {
    return null;
  }

  const hostname = parsed.hostname.replace(/^www\./, "");
  const siteName =
    Object.entries(KNOWN_SITES).find(([domain]) => hostname === domain || hostname.endsWith(`.${domain}`))?.[1]
    ?? hostname.split(".").slice(-2, -1)[0]?.replace(/^./, (c) => c.toUpperCase())
    ?? hostname;

  // Wikipedia: /wiki/Article_Title
  const wikiMatch = parsed.pathname.match(/\/wiki\/([^#?]+)/);
  if (wikiMatch) {
    const articleTitle = decodeURIComponent(wikiMatch[1]).replace(/_/g, " ");
    return `Wikipedia — ${articleTitle}`;
  }

  // GitHub: /owner/repo
  const ghMatch = hostname === "github.com" && parsed.pathname.match(/^\/([^/]+)\/([^/]+)/);
  if (ghMatch) {
    return `GitHub — ${ghMatch[1]}/${ghMatch[2]}`;
  }

  // arXiv: /abs/2301.XXXXX
  const arxivMatch = parsed.pathname.match(/\/abs\/([^/]+)/);
  if (arxivMatch) {
    return `arXiv — ${arxivMatch[1]}`;
  }

  // Generic: use last meaningful path segment
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length > 0) {
    const last = decodeURIComponent(segments[segments.length - 1])
      .replace(/[-_]/g, " ")
      .replace(/\.[a-z]{2,4}$/, "")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
    if (last.length > 2) return `${siteName} — ${last}`;
  }

  return siteName ? `${siteName} — scrape` : null;
}

export default function NewSession() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const createSession = useCreateSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const lastAutoTitle = useRef<string>("");

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      sourceType: "text",
      sourceText: "",
      sourceUrl: "",
      pdfBase64: "",
      pdfName: "",
    },
  });

  const sourceType = form.watch("sourceType");
  const pdfName = form.watch("pdfName");
  const isPending = createSession.isPending;
  const sourceUrl = form.watch("sourceUrl");
  const steps = getSteps(sourceType, sourceUrl);

  // Auto-populate title from URL — only overwrite if empty or matches last auto-generated value
  useEffect(() => {
    if (sourceType !== "url" && sourceType !== "github") return;
    const suggested = suggestTitleFromUrl(sourceUrl ?? "");
    if (!suggested) return;
    const currentTitle = form.getValues("title");
    if (!currentTitle || currentTitle === lastAutoTitle.current) {
      form.setValue("title", suggested, { shouldValidate: false });
      lastAutoTitle.current = suggested;
    }
  }, [sourceUrl, sourceType]);

  useEffect(() => {
    if (!isPending) {
      setProgressStep(0);
      return;
    }
    setProgressStep(0);
    let current = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const advance = () => {
      current++;
      if (current < steps.length) {
        setProgressStep(current);
        const delay = STEP_DURATIONS[steps[current]?.id ?? ""] ?? 2000;
        timers.push(setTimeout(advance, delay));
      }
    };

    const first = STEP_DURATIONS[steps[0]?.id ?? ""] ?? 600;
    timers.push(setTimeout(advance, first));
    return () => timers.forEach(clearTimeout);
  }, [isPending]);

  const readPdfAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(",")[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handlePdfFile = async (file: File) => {
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!extension || !["pdf", "epub", "docx"].includes(extension)) {
      toast({ title: "Please select a PDF, EPUB, or DOCX file", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "Document must be under 10 MB", variant: "destructive" });
      return;
    }
    const base64 = await readPdfAsBase64(file);
    form.setValue("pdfBase64", base64);
    form.setValue("pdfName", file.name);
    form.clearErrors("pdfBase64");
    if (!form.getValues("title")) {
      form.setValue("title", file.name.replace(/\.(?:pdf|epub|docx)$/i, ""));
    }
  };

  const onSubmit = async (data: FormValues) => {
    let sourceText: string | null = null;
    let sourceUrl: string | null = null;
    if (data.sourceType === "text") sourceText = data.sourceText ?? null;
    if (data.sourceType === "url") sourceUrl = data.sourceUrl ?? null;
    const documentType = data.pdfName?.split(".").pop()?.toLowerCase();
    const resolvedSourceType = data.sourceType === "pdf" && ["epub", "docx"].includes(documentType ?? "")
      ? documentType as "epub" | "docx"
      : data.sourceType;
    if (data.sourceType === "pdf") sourceText = data.pdfBase64 ?? null;
    if (data.sourceType === "github") sourceUrl = data.sourceUrl ?? null;

    createSession.mutate(
      { data: { title: data.title, sourceType: resolvedSourceType, sourceText, sourceUrl } },
      {
        onSuccess: (session) => {
          setLocation(`/sessions/${session.id}`);
        },
        onError: () => {
          toast({ title: "Error creating session", variant: "destructive" });
        },
      }
    );
  };

  return (
    <div className="max-w-3xl mx-auto p-6 md:p-10 w-full animate-in fade-in duration-500">
      <div className="mb-8">
        <h1
          className="text-4xl font-bold tracking-tight"
          style={{ fontFamily: "var(--app-font-serif)" }}
        >
          New Analysis
        </h1>
        <p className="mt-2 text-sm" style={{ color: "var(--xana-text-muted)" }}>
          Provide a document to extract structured knowledge nodes.
        </p>
      </div>

      <div
        className="rounded-2xl border p-6 md:p-8 relative overflow-hidden"
        style={{
          background: "var(--xana-surface)",
          borderColor: "var(--xana-panel-border)",
        }}
      >
        {/* Progress overlay while pending */}
        {isPending && (
          <div
            className="absolute inset-0 z-10 flex flex-col justify-center px-10 animate-in fade-in duration-300"
            style={{ background: "var(--xana-surface)" }}
          >
            <p
              className="text-lg font-semibold mb-1"
              style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
            >
              {form.getValues("title") || "Analysing document"}
            </p>
            <p className="text-sm mb-6" style={{ color: "var(--xana-text-muted)" }}>
              This may take a moment — hang tight.
            </p>
            <ProgressSteps steps={steps} activeStep={progressStep} />

            {/* Animated progress bar */}
            <div
              className="mt-8 h-1 rounded-full overflow-hidden"
              style={{ background: "var(--xana-surface-elevated)" }}
            >
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${((progressStep + 1) / steps.length) * 100}%`,
                  background: "var(--xana-accent)",
                }}
              />
            </div>
          </div>
        )}

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-8"
            style={{ opacity: isPending ? 0 : 1, pointerEvents: isPending ? "none" : "auto", transition: "opacity 0.2s" }}
          >
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel
                    className="text-base"
                    style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
                  >
                    Session Title
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. As We May Think — Engelbart"
                      className="h-12 text-lg"
                      style={{
                        background: "var(--xana-surface-elevated)",
                        borderColor: "var(--xana-panel-border)",
                        color: "var(--xana-text)",
                      }}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="space-y-4">
              <label
                className="text-base font-medium"
                style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-text)" }}
              >
                Source Material
              </label>
              <Tabs
                value={sourceType}
                onValueChange={(val) => {
                  form.setValue("sourceType", val as FormValues["sourceType"]);
                  form.clearErrors();
                }}
                className="w-full"
              >
                <TabsList
                  className="grid w-full grid-cols-4 mb-4"
                  style={{
                    background: "var(--xana-surface-elevated)",
                    borderColor: "var(--xana-panel-border)",
                  }}
                >
                  <TabsTrigger value="text" className="gap-1.5 text-xs sm:text-sm">
                    <FileText className="w-3.5 h-3.5" /> Paste Text
                  </TabsTrigger>
                  <TabsTrigger value="url" className="gap-1.5 text-xs sm:text-sm">
                    <LinkIcon className="w-3.5 h-3.5" /> Web URL
                  </TabsTrigger>
                  <TabsTrigger value="pdf" className="gap-1.5 text-xs sm:text-sm">
                    <FileUp className="w-3.5 h-3.5" /> Document
                  </TabsTrigger>
                  <TabsTrigger value="github" className="gap-1.5 text-xs sm:text-sm">
                    <Github className="w-3.5 h-3.5" /> GitHub
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="text" className="mt-0">
                  <FormField
                    control={form.control}
                    name="sourceText"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Textarea
                            placeholder="Paste document text here…"
                            className="min-h-[280px] resize-y text-base leading-relaxed"
                            style={{
                              fontFamily: "var(--app-font-serif)",
                              background: "var(--xana-surface-elevated)",
                              borderColor: "var(--xana-panel-border)",
                              color: "var(--xana-text)",
                            }}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </TabsContent>

                <TabsContent value="url" className="mt-0 space-y-2">
                  <FormField
                    control={form.control}
                    name="sourceUrl"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            placeholder="https://example.com/article or https://en.wikipedia.org/wiki/…"
                            className="h-12"
                            style={{
                              background: "var(--xana-surface-elevated)",
                              borderColor: isWikipediaUrl(field.value ?? "") ? "var(--xana-accent-border)" : "var(--xana-panel-border)",
                              color: "var(--xana-text)",
                              transition: "border-color 0.2s",
                            }}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {isWikipediaUrl(sourceUrl ?? "") ? (
                    <div
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium animate-in fade-in duration-200"
                      style={{
                        background: "var(--xana-accent-soft)",
                        border: "1px solid var(--xana-accent-border)",
                        color: "var(--xana-accent)",
                      }}
                    >
                      <BookOpen className="w-3.5 h-3.5 flex-none" />
                      Wikipedia detected — will use structured MediaWiki API for clean text, internal links, and categories.
                    </div>
                  ) : (
                    <p className="text-xs" style={{ color: "var(--xana-text-muted)" }}>
                      The page will be fetched and its text extracted server-side. Wikipedia URLs are handled via structured API automatically.
                    </p>
                  )}
                </TabsContent>

                <TabsContent value="pdf" className="mt-0">
                  <FormField
                    control={form.control}
                    name="pdfBase64"
                    render={() => (
                      <FormItem>
                        <FormControl>
                          <div
                            className="relative flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-10 transition-all cursor-pointer"
                            style={{
                              borderColor: isDragging ? "var(--xana-accent)" : "var(--xana-panel-border)",
                              background: isDragging ? "var(--xana-accent-soft)" : "var(--xana-surface-elevated)",
                            }}
                            onClick={() => fileInputRef.current?.click()}
                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={async (e) => {
                              e.preventDefault();
                              setIsDragging(false);
                              const file = e.dataTransfer.files[0];
                              if (file) await handlePdfFile(file);
                            }}
                          >
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept=".pdf,.epub,.docx,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (file) await handlePdfFile(file);
                              }}
                            />
                            {pdfName ? (
                              <div className="flex items-center gap-3">
                                <FileText className="w-8 h-8" style={{ color: "var(--xana-accent)" }} />
                                <div>
                                  <p className="font-medium text-sm" style={{ color: "var(--xana-text)" }}>{pdfName}</p>
                                  <p className="text-xs" style={{ color: "var(--xana-text-muted)" }}>Click to replace</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    form.setValue("pdfBase64", "");
                                    form.setValue("pdfName", "");
                                    if (fileInputRef.current) fileInputRef.current.value = "";
                                  }}
                                  className="ml-2 rounded-full p-1"
                                  style={{ color: "var(--xana-text-muted)" }}
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <Upload className="w-10 h-10 mb-3" style={{ color: "var(--xana-text-muted)" }} />
                                <p className="text-sm font-medium" style={{ color: "var(--xana-text)" }}>
                                  Drop a PDF, EPUB, or DOCX here or click to browse
                                </p>
                                <p className="text-xs mt-1" style={{ color: "var(--xana-text-muted)" }}>Up to 10 MB</p>
                              </>
                            )}
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </TabsContent>

                <TabsContent value="github" className="mt-0 space-y-2">
                  <FormField
                    control={form.control}
                    name="sourceUrl"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            placeholder="https://github.com/owner/repository"
                            className="h-12"
                            style={{
                              background: "var(--xana-surface-elevated)",
                              borderColor: "var(--xana-panel-border)",
                              color: "var(--xana-text)",
                            }}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <p className="text-xs" style={{ color: "var(--xana-text-muted)" }}>
                    Walks the full repository tree — docs, source files, configs — up to 60 files. Public repos only.
                  </p>
                </TabsContent>
              </Tabs>
            </div>

            <div
              className="flex justify-end pt-4 border-t"
              style={{ borderColor: "var(--xana-panel-border)" }}
            >
              <button
                type="submit"
                disabled={isPending}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60"
                style={{
                  background: "var(--xana-accent)",
                  color: "#04201a",
                }}
              >
                <Brain className="w-4 h-4" />
                Create & Extract
              </button>
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}
