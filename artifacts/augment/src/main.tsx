import { createRoot } from "react-dom/client";
import App from "./App";
import { setBaseUrl } from "@workspace/api-client-react";
import "./index.css";

const desktopApiBaseUrl = (window as Window & typeof globalThis & {
	xananodeAugment?: { apiBaseUrl?: string };
}).xananodeAugment?.apiBaseUrl;
if (desktopApiBaseUrl) {
	setBaseUrl(desktopApiBaseUrl);
}

createRoot(document.getElementById("root")!).render(<App />);
