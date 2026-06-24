import { useCreateSession } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Brain, FileText, Link as LinkIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";

const formSchema = z.object({
  title: z.string().min(1, "Title is required"),
  sourceType: z.enum(["text", "url"]),
  sourceText: z.string().optional(),
  sourceUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
}).refine(data => {
  if (data.sourceType === 'text') return !!data.sourceText?.trim();
  if (data.sourceType === 'url') return !!data.sourceUrl?.trim();
  return false;
}, {
  message: "Please provide either text or a URL",
  path: ["sourceText"]
});

export default function NewSession() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const createSession = useCreateSession();
  
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      sourceType: "text",
      sourceText: "",
      sourceUrl: "",
    }
  });

  const sourceType = form.watch("sourceType");

  const onSubmit = (data: z.infer<typeof formSchema>) => {
    createSession.mutate({
      data: {
        title: data.title,
        sourceType: data.sourceType,
        sourceText: data.sourceType === 'text' ? data.sourceText : null,
        sourceUrl: data.sourceType === 'url' ? data.sourceUrl : null,
      }
    }, {
      onSuccess: (session) => {
        toast({ title: "Session created" });
        setLocation(`/sessions/${session.id}`);
      },
      onError: (err) => {
        toast({ title: "Error creating session", variant: "destructive" });
      }
    });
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
                      <Input placeholder="e.g. As We May Think - Engelbart" className="text-lg bg-background/50 h-12" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="space-y-4">
                <label className="text-base font-serif font-medium">Source Material</label>
                <Tabs 
                  defaultValue="text" 
                  value={sourceType} 
                  onValueChange={(val) => {
                    form.setValue("sourceType", val as any);
                    form.clearErrors("sourceText");
                  }}
                  className="w-full"
                >
                  <TabsList className="grid w-full grid-cols-2 mb-4">
                    <TabsTrigger value="text" className="gap-2"><FileText className="w-4 h-4"/> Paste Text</TabsTrigger>
                    <TabsTrigger value="url" className="gap-2"><LinkIcon className="w-4 h-4"/> Enter URL</TabsTrigger>
                  </TabsList>
                  <TabsContent value="text" className="mt-0">
                    <FormField
                      control={form.control}
                      name="sourceText"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Textarea 
                              placeholder="Paste document text here..." 
                              className="min-h-[300px] resize-y font-serif text-base leading-relaxed bg-background/50" 
                              {...field} 
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </TabsContent>
                  <TabsContent value="url" className="mt-0">
                    <FormField
                      control={form.control}
                      name="sourceUrl"
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input placeholder="https://example.com/article" className="bg-background/50 h-12" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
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
                  {createSession.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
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
