/**
 * @title Attachment text extraction
 * @notice Pulls readable text from common office, PDF, image, and plain-text uploads for Skill Card grounding.
 */
import { generateText } from "ai";
import JSZip from "jszip";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { getPrimaryChatModel } from "@/lib/ai/models";

export const MAX_ATTACHMENT_CHARS = 24000;
export const MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024;

function extOf(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

function clip(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim()
    .slice(0, MAX_ATTACHMENT_CHARS);
}

function looksLikeBinaryGarbage(text: string): boolean {
  if (!text) return true;
  const sample = text.slice(0, 4000);
  let bad = 0;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    if (code === 0xfffd || code < 9 || (code > 13 && code < 32)) bad += 1;
  }
  return bad / Math.max(sample.length, 1) > 0.12;
}

async function extractPdf(bytes: Uint8Array): Promise<string> {
  const { extractText } = await import("unpdf");
  const result = await extractText(bytes, { mergePages: true });
  const text = Array.isArray(result.text)
    ? result.text.join("\n\n")
    : String(result.text || "");
  const cleaned = clip(text);
  if (!cleaned) {
    throw new Error(
      "This PDF has no extractable text (likely a scan). Try OCR by exporting text, or attach screenshots of key pages.",
    );
  }
  return cleaned;
}

async function extractDocx(bytes: Uint8Array): Promise<string> {
  const result = await mammoth.extractRawText({
    arrayBuffer: bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
  });
  const cleaned = clip(result.value || "");
  if (!cleaned) throw new Error("Word document had no readable text.");
  return cleaned;
}

async function extractDoc(bytes: Uint8Array): Promise<string> {
  const WordExtractor = (await import("word-extractor")).default;
  const extractor = new WordExtractor();
  const doc = await extractor.extract(
    Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
  );
  const cleaned = clip(doc.getBody() || "");
  if (!cleaned) throw new Error("Word .doc file had no readable text.");
  return cleaned;
}

async function extractSpreadsheet(bytes: Uint8Array): Promise<string> {
  const workbook = XLSX.read(bytes, { type: "array" });
  const chunks: string[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet);
    if (csv.trim()) chunks.push(`## Sheet: ${name}\n${csv}`);
  }
  const cleaned = clip(chunks.join("\n\n"));
  if (!cleaned) throw new Error("Spreadsheet had no readable cells.");
  return cleaned;
}

async function extractPptx(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const chunks: string[] = [];
  for (const slidePath of slideFiles) {
    const xml = await zip.files[slidePath].async("text");
    const texts = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) =>
      m[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
    );
    const body = texts.join(" ").replace(/\s+/g, " ").trim();
    if (body) chunks.push(body);
  }
  const cleaned = clip(chunks.join("\n\n"));
  if (!cleaned) throw new Error("PowerPoint file had no readable text.");
  return cleaned;
}

function extractRtf(raw: string): string {
  const withoutGroups = raw
    .replace(/\\'[0-9a-fA-F]{2}/g, " ")
    .replace(/\\[a-zA-Z]+\-?\d* ?/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clip(withoutGroups);
}

async function extractImage(input: {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}): Promise<string> {
  const mediaType =
    input.mimeType && input.mimeType.startsWith("image/")
      ? input.mimeType
      : input.filename.toLowerCase().endsWith(".png")
        ? "image/png"
        : input.filename.toLowerCase().endsWith(".webp")
          ? "image/webp"
          : input.filename.toLowerCase().endsWith(".gif")
            ? "image/gif"
            : "image/jpeg";

  const { text } = await generateText({
    model: getPrimaryChatModel(),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Extract every readable word from this image for an FAQ knowledge base (OCR). Prefer verbatim text over paraphrase. If little or no text exists, summarize the useful facts visible in the image in plain English. Keep the answer under ${MAX_ATTACHMENT_CHARS} characters.`,
          },
          {
            type: "image",
            image: input.bytes,
            mediaType,
          },
        ],
      },
    ],
  });
  const cleaned = clip(text || "");
  if (!cleaned)
    throw new Error("Could not read text or facts from that image.");
  return cleaned;
}

function decodeAsText(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (!looksLikeBinaryGarbage(utf8)) return clip(utf8);
  const latin1 = new TextDecoder("latin-1", { fatal: false }).decode(bytes);
  if (!looksLikeBinaryGarbage(latin1)) return clip(latin1);
  throw new Error(
    "Could not extract text from this file. Convert it to PDF, DOCX, TXT, or paste the content as a note.",
  );
}

export async function extractFileContent(input: {
  filename: string;
  mimeType?: string;
  bytes: Uint8Array;
}): Promise<string> {
  if (input.bytes.byteLength === 0) {
    throw new Error("File was empty.");
  }
  if (input.bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      "File is larger than 12MB. Split it or attach a shorter export.",
    );
  }

  const filename = input.filename || "upload";
  const ext = extOf(filename);
  const mime = (input.mimeType || "").toLowerCase();

  if (
    ext === "pdf" ||
    mime === "application/pdf" ||
    mime === "application/x-pdf"
  ) {
    return extractPdf(input.bytes);
  }
  if (ext === "docx" || mime.includes("wordprocessingml")) {
    return extractDocx(input.bytes);
  }
  if (ext === "doc" || mime === "application/msword") {
    return extractDoc(input.bytes);
  }
  if (
    ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv"].includes(ext) ||
    mime.includes("spreadsheet") ||
    mime === "text/csv" ||
    mime === "application/vnd.ms-excel"
  ) {
    if (ext === "csv" || ext === "tsv" || mime === "text/csv") {
      return decodeAsText(input.bytes);
    }
    return extractSpreadsheet(input.bytes);
  }
  if (ext === "pptx" || mime.includes("presentationml")) {
    return extractPptx(input.bytes);
  }
  if (ext === "rtf" || mime === "application/rtf" || mime === "text/rtf") {
    return extractRtf(decodeAsText(input.bytes));
  }
  if (
    mime.startsWith("image/") ||
    [
      "png",
      "jpg",
      "jpeg",
      "webp",
      "gif",
      "bmp",
      "tif",
      "tiff",
      "heic",
    ].includes(ext)
  ) {
    return extractImage({
      filename,
      mimeType: mime || "image/jpeg",
      bytes: input.bytes,
    });
  }
  if (
    [
      "txt",
      "md",
      "markdown",
      "json",
      "html",
      "htm",
      "xml",
      "yaml",
      "yml",
      "log",
      "svg",
      "tex",
      "rst",
      "org",
      "csv",
      "tsv",
    ].includes(ext) ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml"
  ) {
    return decodeAsText(input.bytes);
  }

  // Last resort: try text decode for unknown extensions (config files, etc.)
  try {
    return decodeAsText(input.bytes);
  } catch {
    // Then try office/pdf sniffing by magic bytes
    const head = Buffer.from(input.bytes.slice(0, 5)).toString("utf8");
    if (head.startsWith("%PDF")) return extractPdf(input.bytes);
    if (head.startsWith("PK")) {
      // zip-based office
      try {
        return await extractDocx(input.bytes);
      } catch {
        try {
          return await extractPptx(input.bytes);
        } catch {
          return extractSpreadsheet(input.bytes);
        }
      }
    }
    throw new Error(
      `Could not extract text from "${filename}". Convert to PDF/DOCX/TXT or paste the content.`,
    );
  }
}
