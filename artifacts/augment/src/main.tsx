import { createRoot } from "react-dom/client";
import { setExtraHeadersGetter } from "@workspace/api-client-react";
import App from "./App";
import "./index.css";

setExtraHeadersGetter(() => {
  const key = localStorage.getItem("xana_api_key") ?? "";
  const headers: Record<string, string> = {};
  if (key) headers["x-api-key"] = key;
  return headers;
});

createRoot(document.getElementById("root")!).render(<App />);
