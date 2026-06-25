import { useCreateSession } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRef, useState } from "react";
import { Brain, FileText, Link as LinkIcon, Loader2, Github, Upload, X, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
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
    <div className="max-w-3xl mx-auto p-8 w-full animate-in fade-in duration-500">
      <div className="mb-8">
        <h1 className="text-4xl font-serif font-medium text-foreground tracking-tight">New Analysis</h1>
        <p className="text-muted-foreground mt-2 font-sans">
          Provide a document to extract structured knowledge nodes.
        </p>
      </div>

      <Card className="bg-card border-border/50 shadow-sm">
        <CardContent className="pt-6">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-base font-serif">Session Title</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. As We May Think — Engelbart"
                        className="text-lg bg-background/50 h-12"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="space-y-4">
                <label className="text-base font-serif font-medium">Source Material</label>
                <Tabs
                  value={sourceType}
                  onValueChange={(val) => {
                    form.setValue("sourceType", val as FormValues["sourceType"]);
                    form.clearErrors();
                  }}
                  className="w-full"
                >
                  <TabsList className="grid w-full grid-cols-4 mb-4">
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

                  {/* TEXT */}
                  <TabsContent value="text" className="mt-0">
                    <FormField
                      control={form.control}
                      name="sourceText"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Textarea
                              placeholder="Paste document text here…"
                              className="min-h-[280px] resize-y font-serif text-base leading-relaxed bg-background/50"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </TabsContent>

                  {/* URL */}
                  <TabsContent value="url" className="mt-0 space-y-2">
                    <FormField
                      control={form.control}
                      name="sourceUrl"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              placeholder="https://example.com/article"
                              className="bg-background/50 h-12"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <p className="text-xs text-muted-foreground">
                      The page will be fetched and its text extracted server-side.
                    </p>
                  </TabsContent>

                  {/* PDF */}
                  <TabsContent value="pdf" className="mt-0">
                    <FormField
                      control={form.control}
                      name="pdfBase64"
                      render={() => (
                        <FormItem>
                          <FormControl>
                            <div
                              className={`relative flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-10 transition-colors cursor-pointer ${
                                isDragging
                                  ? "border-primary bg-primary/5"
                                  : "border-border hover:border-primary/50 hover:bg-muted/30"
                              }`}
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
                                  <FileText className="w-8 h-8 text-primary" />
                                  <div>
                                    <p className="font-medium text-sm">{pdfName}</p>
                                    <p className="text-xs text-muted-foreground">Click to replace</p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      form.setValue("pdfBase64", "");
                                      form.setValue("pdfName", "");
                                      if (fileInputRef.current) fileInputRef.current.value = "";
                                    }}
                                    className="ml-2 rounded-full p-1 hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <Upload className="w-10 h-10 text-muted-foreground mb-3" />
                                  <p className="text-sm font-medium">Drop a PDF here or click to browse</p>
                                  <p className="text-xs text-muted-foreground mt-1">Up to 10 MB</p>
                                </>
                              )}
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </TabsContent>

                  {/* GITHUB */}
                  <TabsContent value="github" className="mt-0 space-y-2">
                    <FormField
                      control={form.control}
                      name="sourceUrl"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              placeholder="https://github.com/owner/repository"
                              className="bg-background/50 h-12"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <p className="text-xs text-muted-foreground">
                      Fetches the README and top-level markdown files from a public repository.
                    </p>
                  </TabsContent>
                </Tabs>
              </div>

              <div className="flex justify-end pt-4 border-t">
                <Button
                  type="submit"
                  size="lg"
                  className="gap-2 font-medium"
                  disabled={createSession.isPending}
                >
                  {createSession.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Brain className="w-4 h-4" />
                  )}
                  Create & Extract
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
