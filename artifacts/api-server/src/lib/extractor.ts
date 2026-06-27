import { logger } from "./logger";
import pdfParse from "pdf-parse";

export interface ExtractedCandidate {
  kind: "node" | "relationship";
  nodeType?: string;
  relationshipType?: string;
  title: string;
  summary?: string;
  sourceFragment?: string;
  confidence: number;
  fromTitle?: string;
  toTitle?: string;
}

export function isWikipediaUrl(url: string): boolean {
  return /(?:^|\.)wikipedia\.org\/wiki\//i.test(url);
}

export function isWikipediaFileUrl(url: string): boolean {
  return /(?:^|\.)wikipedia\.org\/wiki\/File:/i.test(url);
}

interface WikiPage {
  title?: string;
  missing?: string;
  extract?: string;
  links?: Array<{ title: string }>;
  categories?: Array<{ title: string }>;
}

interface WikiApiResponse {
  query?: { pages?: Record<string, WikiPage> };
}

interface WikiImageInfoPage {
  title?: string;
  missing?: string;
  imageinfo?: Array<{
    url?: string;
    descriptionurl?: string;
    descriptionshorturl?: string;
    mime?: string;
    extmetadata?: Record<string, { value?: string }>;
  }>;
}

interface WikiImageInfoResponse {
  query?: { pages?: Record<string, WikiImageInfoPage> };
}

function decodeHtmlEntities(value: string): string {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

const WIKI_META_PREFIXES = [
  "Wikipedia:",
  "Help:",
  "File:",
  "Template:",
  "Category:",
  "Special:",
  "Portal:",
  "Talk:",
  "User:",
  "WP:",
];

export async function fetchWikipediaText(url: string): Promise<string> {
  const match = url.match(/(?:([a-z]{2,3})\.)?wikipedia\.org\/wiki\/([^#?]+)/i);
  if (!match) {
    throw new Error("Not a valid Wikipedia article URL");
  }

  const lang = match[1] ?? "en";
  const rawTitle = decodeURIComponent(match[2]).replace(/_/g, " ");
  const apiBase = `https://${lang}.wikipedia.org/w/api.php`;

  const params = new URLSearchParams({
    action: "query",
    titles: rawTitle,
    prop: "extracts|links|categories",
    explaintext: "1",
    exsectionformat: "plain",
    pllimit: "500",
    cllimit: "150",
    format: "json",
    redirects: "1",
  });

  const resp = await fetch(`${apiBase}?${params}`, {
    headers: { "User-Agent": "XanaNodeAugment/1.0 (https://xananode.com)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) {
    throw new Error(`Wikipedia API error ${resp.status}`);
  }

  const data = (await resp.json()) as WikiApiResponse;
  const pages = data.query?.pages ?? {};
  const page = Object.values(pages)[0];
  if (!page || "missing" in page) {
    throw new Error(`Wikipedia article not found: ${rawTitle}`);
  }

  const title = page.title ?? rawTitle;
  const links = (page.links ?? [])
    .map((link) => link.title)
    .filter((value) => !WIKI_META_PREFIXES.some((prefix) => value.startsWith(prefix)));

  const hiddenPrefixes = [
    "Articles ",
    "CS1 ",
    "All ",
    "Pages ",
    "Webarchive ",
    "Use ",
    "Good articles",
    "Featured articles",
  ];

  const categories = (page.categories ?? [])
    .map((category) => category.title.replace(/^Category:/, ""))
    .filter((value) => !hiddenPrefixes.some((prefix) => value.startsWith(prefix)));

  const parts: string[] = [`Wikipedia Article: ${title}`, `URL: ${url}`];
  if (categories.length > 0) {
    parts.push(`Categories: ${categories.slice(0, 25).join(" | ")}`);
  }
  parts.push("", "=== Article Text ===", (page.extract ?? "").slice(0, 200_000));
  if (links.length > 0) {
    parts.push("", "=== Related Articles (Wikipedia Internal Links) ===");
    parts.push(links.slice(0, 300).join("\n"));
  }

  const combined = parts.join("\n");
  logger.info(
    { title, lang, chars: combined.length, links: links.length, cats: categories.length },
    "Wikipedia article fetched via API"
  );
  return combined.slice(0, 400_000);
}

function stripWikiHtml(value: string | undefined): string {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+\n/g, "\n")
    .replace(/\n\s+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function wikiMetadataValue(extmetadata: Record<string, { value?: string }> | undefined, key: string): string {
  return stripWikiHtml(extmetadata?.[key]?.value);
}

async function fetchWikiImageInfo(apiBase: string, title: string): Promise<WikiImageInfoPage | null> {
  const params = new URLSearchParams({
    action: "query",
    titles: title,
    prop: "imageinfo",
    iiprop: "url|mime|extmetadata",
    format: "json",
    redirects: "1"
  });

  const resp = await fetch(`${apiBase}?${params}`, {
    headers: { "User-Agent": "XanaNodeAugment/1.0 (https://xananode.com)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) {
    throw new Error(`Wikipedia file API error ${resp.status}`);
  }

  const data = (await resp.json()) as WikiImageInfoResponse;
  const pages = data.query?.pages ?? {};
  const page = Object.values(pages)[0];
  if (!page || "missing" in page) return null;
  return page;
}

async function fetchOpenGraphImage(pageUrl: string): Promise<string> {
  const response = await fetch(pageUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; XanaNodeAugment/1.0; +https://xananode.com)" },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) return "";
  const html = await response.text();
  const propertyMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  if (propertyMatch?.[1]) return decodeHtmlEntities(propertyMatch[1]);
  const nameMatch = html.match(/<meta[^>]+name=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  return decodeHtmlEntities(nameMatch?.[1] || "");
}

export async function fetchWikipediaFileText(url: string): Promise<string> {
  const match = url.match(/(?:([a-z]{2,3})\.)?wikipedia\.org\/wiki\/(File:[^#?]+)/i);
  if (!match) {
    throw new Error("Not a valid Wikipedia file URL");
  }

  const lang = match[1] ?? "en";
  const rawTitle = decodeURIComponent(match[2]).replace(/_/g, " ");
  const apiBase = `https://${lang}.wikipedia.org/w/api.php`;

  let page = await fetchWikiImageInfo(apiBase, rawTitle);
  if (!page || "missing" in page) {
    throw new Error(`Wikipedia file not found: ${rawTitle}`);
  }

  let info = page.imageinfo?.[0];
  let extmetadata = info?.extmetadata || {};
  let mediaUrl = info?.url || "";
  let mime = info?.mime || "";
  let pageUrl = info?.descriptionurl || url;

  if (!mediaUrl) {
    try {
      const commonsPage = await fetchWikiImageInfo("https://commons.wikimedia.org/w/api.php", rawTitle);
      const commonsInfo = commonsPage?.imageinfo?.[0];
      if (commonsPage && commonsInfo) {
        page = commonsPage;
        info = commonsInfo;
        extmetadata = commonsInfo.extmetadata || extmetadata;
        mediaUrl = commonsInfo.url || mediaUrl;
        mime = commonsInfo.mime || mime;
        pageUrl = commonsInfo.descriptionurl || pageUrl;
      }
    } catch (error) {
      logger.warn({ title: rawTitle, error: String(error) }, "Commons fallback for Wikipedia file metadata failed");
    }
  }

  if (!mediaUrl && pageUrl) {
    try {
      mediaUrl = await fetchOpenGraphImage(pageUrl);
    } catch (error) {
      logger.warn({ title: rawTitle, error: String(error) }, "Open Graph image fallback for Wikipedia file metadata failed");
    }
  }

  const objectName = wikiMetadataValue(extmetadata, "ObjectName") || page.title || rawTitle;
  const description = wikiMetadataValue(extmetadata, "ImageDescription");
  const artist = wikiMetadataValue(extmetadata, "Artist");
  const credit = wikiMetadataValue(extmetadata, "Credit");
  const date = wikiMetadataValue(extmetadata, "DateTimeOriginal") || wikiMetadataValue(extmetadata, "DateTime");
  const copyrightHolder = wikiMetadataValue(extmetadata, "Copyrighted");
  const license = wikiMetadataValue(extmetadata, "LicenseShortName") || wikiMetadataValue(extmetadata, "UsageTerms");
  const licenseUrl = wikiMetadataValue(extmetadata, "LicenseUrl");
  const dimensions = info?.width && info?.height ? `${info.width} x ${info.height}` : "";
  const fileSize = Number.isFinite(info?.size) ? String(info.size) : "";

  const parts: string[] = [
    `Wikipedia File: ${objectName}`,
    `File Page URL: ${pageUrl}`,
    `Media URL: ${mediaUrl}`,
    `MIME Type: ${mime}`
  ];
  if (dimensions) parts.push(`Dimensions: ${dimensions}`);
  if (fileSize) parts.push(`File Size: ${fileSize}`);
  if (artist) parts.push(`Creator: ${artist}`);
  if (copyrightHolder) parts.push(`Copyright Holder: ${copyrightHolder}`);
  if (date) parts.push(`Date: ${date}`);
  if (credit) parts.push(`Source: ${credit}`);
  if (credit) parts.push(`Credit: ${credit}`);
  if (license) parts.push(`License: ${license}`);
  if (licenseUrl) parts.push(`License URL: ${licenseUrl}`);
  if (description) {
    parts.push("", "=== File Description ===", description);
  }

  const combined = parts.join("\n");
  logger.info(
    { title: objectName, lang, mime, hasMediaUrl: Boolean(mediaUrl), chars: combined.length },
    "Wikipedia file metadata fetched via API"
  );
  return combined.slice(0, 120_000);
}

export async function fetchUrlText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; XanaNodeAugment/1.0; +https://xananode.com)",
      Accept: "text/html,text/plain",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch URL: ${response.status} ${response.statusText}`);
  }

  const html = await response.text();
  const text = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return text.slice(0, 200_000);
}

export interface AcceptedNodeSummary {
  id: number;
  title: string;
  nodeType: string;
  summary: string | null;
}

export interface SuggestedRelationship {
  fromId: number;
  toId: number;
  relationshipType: string;
  title: string;
  summary: string;
  confidence: number;
}

export async function parsePdfText(base64: string): Promise<string> {
  const buffer = Buffer.from(base64, "base64");
  const data = await pdfParse(buffer);
  const text = data.text.replace(/\s+/g, " ").trim();
  logger.info({ pages: data.numpages, chars: text.length }, "PDF parsed");
  return text.slice(0, 300_000);
}

const DOC_EXTS = new Set([".md", ".txt", ".rst", ".adoc", ".mdx"]);
const CODE_EXTS = new Set([
  ".js",
  ".ts",
  ".jsx",
  ".tsx",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".c",
  ".cpp",
  ".h",
  ".rb",
  ".php",
  ".swift",
  ".kt",
  ".cs",
  ".ex",
  ".exs",
  ".elm",
]);
const CONFIG_NAMES = new Set([
  "package.json",
  "openapi.yaml",
  "openapi.json",
  "pyproject.toml",
  "cargo.toml",
  "go.mod",
  "gemfile",
  "requirements.txt",
]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "vendor",
  "__pycache__",
  ".next",
  "coverage",
  ".turbo",
  "target",
  "out",
  ".cache",
]);

const TOTAL_BUDGET = 400_000;
const FILE_BUDGET = 10_000;
const MAX_FILES = 100;

function filePriority(path: string): number {
  const basename = path.split("/").pop()!.toLowerCase();
  const ext = basename.includes(".") ? `.${basename.split(".").pop()!}` : "";
  if (basename === "readme.md") return 0;
  if (DOC_EXTS.has(ext)) return 1;
  if (CONFIG_NAMES.has(basename)) return 2;
  if (CODE_EXTS.has(ext)) return 3;
  return 99;
}

export async function fetchGithubText(repoUrl: string): Promise<string> {
  const match = repoUrl.match(/github\.com\/([^/]+)\/([^/?#]+)/);
  if (!match) {
    throw new Error("Not a valid GitHub repository URL (expected github.com/owner/repo)");
  }
  const [, owner, rawRepo] = match;
  const repo = rawRepo.replace(/\.git$/, "");
  const apiBase = `https://api.github.com/repos/${owner}/${repo}`;
  const headers: Record<string, string> = {
    "User-Agent": "XanaNodeAugment/1.0",
    Accept: "application/vnd.github.v3+json",
  };

  const infoRes = await fetch(apiBase, { headers, signal: AbortSignal.timeout(10000) });
  if (!infoRes.ok) {
    throw new Error(`GitHub API error ${infoRes.status}: repository not found or not accessible`);
  }
  const info = (await infoRes.json()) as {
    full_name: string;
    description?: string;
    language?: string;
    topics?: string[];
    default_branch: string;
  };

  const parts: string[] = [
    `Repository: ${info.full_name}\nDescription: ${info.description ?? "(none)"}\nLanguage: ${info.language ?? "(unknown)"}\nTopics: ${(info.topics ?? []).join(", ") || "(none)"}`,
  ];

  const branch = info.default_branch || "main";
  const treeRes = await fetch(`${apiBase}/git/trees/${branch}?recursive=1`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!treeRes.ok) {
    throw new Error(`GitHub tree API error ${treeRes.status}`);
  }
  const treeData = (await treeRes.json()) as {
    tree: Array<{ path: string; type: string; size?: number }>;
    truncated?: boolean;
  };

  if (treeData.truncated) {
    logger.warn({ owner, repo }, "GitHub tree was truncated (very large repo)");
  }

  const candidates = (treeData.tree ?? [])
    .filter((file) => {
      if (file.type !== "blob" || !file.path) return false;
      if (file.size && file.size > 150_000) return false;
      const segments = file.path.split("/");
      if (segments.some((segment) => SKIP_DIRS.has(segment.toLowerCase()))) return false;
      const basename = segments.pop()!.toLowerCase();
      const ext = basename.includes(".") ? `.${basename.split(".").pop()!}` : "";
      return DOC_EXTS.has(ext) || CODE_EXTS.has(ext) || CONFIG_NAMES.has(basename);
    })
    .sort((a, b) => filePriority(a.path) - filePriority(b.path) || (a.size ?? 0) - (b.size ?? 0))
    .slice(0, MAX_FILES);

  const rawBase = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}`;
  let totalChars = parts[0].length;

  const fetches = candidates.map(async (file) => {
    try {
      const response = await fetch(`${rawBase}/${file.path}`, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) return null;
      const text = await response.text();
      return `\n\n--- ${file.path} ---\n${text.slice(0, FILE_BUDGET)}`;
    } catch {
      return null;
    }
  });

  const results = await Promise.all(fetches);
  for (const section of results) {
    if (!section) continue;
    if (totalChars + section.length > TOTAL_BUDGET) break;
    parts.push(section);
    totalChars += section.length;
  }

  const combined = parts.join("\n");
  logger.info(
    { owner, repo, branch, fileCount: candidates.length, chars: combined.length, truncated: treeData.truncated },
    "GitHub repo fetched"
  );
  return combined.slice(0, TOTAL_BUDGET);
}
