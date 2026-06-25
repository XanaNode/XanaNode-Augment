import { useCreateSession } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRef, useState } from "react";
import { Brain, FileText, Link as LinkIcon, Loader2, Github, Upload, X, FileUp } from "lucide-react";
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

export default function NewSession() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const createSession = useCreateSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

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
    if (!file.type.includes("pdf")) {
      toast({ title: "Please select a PDF file", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "PDF must be under 10 MB", variant: "destructive" });
      return;
    }
    const base64 = await readPdfAsBase64(file);
    form.setValue("pdfBase64", base64);
    form.setValue("pdfName", file.name);
    form.clearErrors("pdfBase64");
    if (!form.getValues("title")) {
      form.setValue("title", file.name.replace(/\.pdf$/i, ""));
    }
  };

  const onSubmit = async (data: FormValues) => {
    let sourceText: string | null = null;
    let sourceUrl: string | null = null;
    if (data.sourceType === "text") sourceText = data.sourceText ?? null;
    if (data.sourceType === "url") sourceUrl = data.sourceUrl ?? null;
    if (data.sourceType === "pdf") sourceText = data.pdfBase64 ?? null;
    if (data.sourceType === "github") sourceUrl = data.sourceUrl ?? null;

    createSession.mutate(
      { data: { title: data.title, sourceType: data.sourceType, sourceText, sourceUrl } },
      {
        onSuccess: (session) => {
          toast({ title: "Session created — extracting now…" });
          setLocation(`/sessions/${session.id}`);
        },
        onError: () => {
          toast({ title: "Error creating session", variant: "destructive" });
        },
      }
    );
  };

  return (
    <div
      className="max-w-3xl mx-auto p-6 md:p-10 w-full animate-in fade-in duration-500"
    >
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
        className="rounded-2xl border p-6 md:p-8"
        style={{
          background: "var(--xana-surface)",
          borderColor: "var(--xana-panel-border)",
        }}
      >
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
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
                    <FileUp className="w-3.5 h-3.5" /> PDF File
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
                            placeholder="https://example.com/article"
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
                    The page will be fetched and its text extracted server-side.
                  </p>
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
                              accept=".pdf,application/pdf"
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
                                  Drop a PDF here or click to browse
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
                disabled={createSession.isPending}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60"
                style={{
                  background: "var(--xana-accent)",
                  color: "#04201a",
                }}
              >
                {createSession.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Brain className="w-4 h-4" />
                )}
                Create & Extract
              </button>
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}
