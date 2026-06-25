import { createRoot } from "react-dom/client";
import { setExtraHeadersGetter } from "@workspace/api-client-react";
import App from "./App";
import "./index.css";

setExtraHeadersGetter(() => {
  const key = localStorage.getItem("xana_api_key") ?? "";
  return key ? { "x-api-key": key } : {};
});

createRoot(document.getElementById("root")!).render(<App />);
