import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { Shell } from "@/components/layout/Shell";
import Dashboard from "@/pages/dashboard";
import SessionsList from "@/pages/sessions/index";
import NewSession from "@/pages/sessions/new";
import SessionWorkspace from "@/pages/sessions/workspace";
import SessionSubstrate from "@/pages/sessions/substrate";

const queryClient = new QueryClient();

function Router() {
  return (
    <Shell>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/sessions" component={SessionsList} />
        <Route path="/sessions/new" component={NewSession} />
        <Route path="/sessions/:id" component={SessionWorkspace} />
        <Route path="/sessions/:id/substrate" component={SessionSubstrate} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
