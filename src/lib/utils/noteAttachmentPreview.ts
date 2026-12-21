import markdownStyles from "./noteAttachmentMarkdown.css?raw";

export interface NoteAttachment {
  name: string;
  data_url: string;
  mime_type?: string;
}

export type AttachmentPreview =
  | { kind: "pdf" | "image" | "page"; url: string }
  | { kind: "text"; text: string }
  | { kind: "sections"; sections: { title: string; lines: string[] }[] }
  | { kind: "unsupported" };

const textExtensions = new Set(["txt", "csv", "tsv", "json", "log"]);
const markdownExtensions = new Set(["md", "markdown"]);
const htmlExtensions = new Set(["html", "htm"]);
const markdownTypes = new Set(["text/markdown", "text/x-markdown"]);
const imageTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", avif: "image/avif",
};

export async function previewNoteAttachment(file: NoteAttachment, signal: AbortSignal): Promise<AttachmentPreview> {
  const header = /^data:([\w.+/-]*)(?:;[^;,]+)*;base64,/i.exec(file.data_url);
  if (!header) throw new Error("El adjunto no se pudo leer.");

  const extension = /\.([^.]+)$/.exec(file.name.toLowerCase())?.[1] ?? "";
  const dataType = header[1].toLowerCase();
  const type = file.mime_type?.split(";", 1)[0].trim().toLowerCase() || dataType;
  const imageType = type.startsWith("image/") ? type
    : dataType.startsWith("image/") ? dataType : imageTypes[extension];
  const isPdf = type === "application/pdf" || dataType === "application/pdf" || extension === "pdf";
  const isMarkdown = markdownExtensions.has(extension) || markdownTypes.has(type) || markdownTypes.has(dataType);
  const isHtml = htmlExtensions.has(extension) || type === "text/html" || dataType === "text/html";
  const isText = textExtensions.has(extension) || type.startsWith("text/") || type === "application/json";
  const isArchive = ["docx", "xlsx", "pptx", "zip"].includes(extension);
  if (!imageType && !isPdf && !isMarkdown && !isHtml && !isText && !isArchive) return { kind: "unsupported" };

  const response = await fetch(file.data_url, { signal });
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  if (isPdf || imageType) {
    if (isPdf && !new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
      throw new Error("El archivo no contiene un PDF válido.");
    }
    const blob = new Blob([bytes], { type: isPdf ? "application/pdf" : imageType });
    return { kind: isPdf ? "pdf" : "image", url: URL.createObjectURL(blob) };
  }
  if (isArchive) return { kind: "sections", sections: await readArchivePreview(bytes, extension, signal) };
  const text = decodeText(bytes);
  if (!isMarkdown && !isHtml) return { kind: "text", text };
  if (!text.trim()) return { kind: "text", text: "" };

  if (isMarkdown && !htmlExtensions.has(extension)) {
    const { marked } = await import("marked");
    signal.throwIfAborted();
    const content = marked.parse(text, { async: false });
    const html = `<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${markdownStyles}</style><main>${content}</main>`;
    return { kind: "page", url: createPageUrl(html) };
  }
  return { kind: "page", url: createPageUrl(text) };
}

function createPageUrl(html: string): string {
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)?.[0];
  // Put the policy before attachment content and use a blob URL as its document base.
  const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https:; img-src data: https:; font-src data: https:; media-src data: https:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">`;
  const page = new Blob([doctype ?? "<!doctype html>", policy, html.slice(doctype?.length ?? 0)], { type: "text/html;charset=utf-8" });
  return URL.createObjectURL(page);
}

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

interface ZipEntry {
  name: string;
  method: number;
  flags: number;
  offset: number;
  compressedSize: number;
  size: number;
}

function zipDirectory(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const invalid = () => new Error("No se pudo leer la estructura del archivo.");
  let end = bytes.length - 22;
  const lowerBound = Math.max(0, end - 65_535);
  while (end >= lowerBound && (view.getUint32(end, true) !== 0x06054b50 ||
    end + 22 + view.getUint16(end + 20, true) !== bytes.length)) end--;
  if (end < lowerBound || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw invalid();

  const count = view.getUint16(end + 10, true);
  const directorySize = view.getUint32(end + 12, true);
  let offset = view.getUint32(end + 16, true);
  const limit = offset + directorySize;
  if (limit > end || count > 10_000) throw invalid();
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (offset + 46 > limit || view.getUint32(offset, true) !== 0x02014b50) throw invalid();
    const nameEnd = offset + 46 + view.getUint16(offset + 28, true);
    const next = nameEnd + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    if (next > limit) throw invalid();
    entries.push({
      name: decodeText(bytes.subarray(offset + 46, nameEnd)),
      flags: view.getUint16(offset + 8, true),
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      size: view.getUint32(offset + 24, true),
      offset: view.getUint32(offset + 42, true),
    });
    offset = next;
  }
  return entries;
}

async function readArchivePreview(bytes: Uint8Array, extension: string, signal: AbortSignal) {
  const entries = zipDirectory(bytes);
  if (extension === "zip") return [{ title: "Contenido del ZIP", lines: entries.map(entry => entry.name) }];

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let remainingBytes = 8 * 1024 * 1024;
  async function readXml(entry: ZipEntry): Promise<Document> {
    signal.throwIfAborted();
    const offset = entry.offset;
    if ((entry.flags & 1) || offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50 ||
      (entry.method !== 0 && entry.method !== 8)) throw new Error("El documento está protegido o no se puede leer.");
    if (entry.size > remainingBytes) throw new Error("El documento es demasiado grande para la vista previa.");
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    const end = start + entry.compressedSize;
    if (end > bytes.length) throw new Error("El documento está incompleto.");
    const content = bytes.slice(start, end);
    let decoded = content;
    if (entry.method === 8) {
      const reader = new Blob([content]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const abort = () => { void reader.cancel().catch(() => {}); };
      signal.addEventListener("abort", abort, { once: true });
      try {
        decoded = new Uint8Array(entry.size);
        let written = 0;
        for (;;) {
          const chunk = await reader.read();
          signal.throwIfAborted();
          if (chunk.done) break;
          if (written + chunk.value.length > decoded.length) throw new Error("El documento excede el tamaño declarado.");
          decoded.set(chunk.value, written);
          written += chunk.value.length;
        }
        if (written !== decoded.length) throw new Error("El documento está incompleto.");
      } finally {
        signal.removeEventListener("abort", abort);
        await reader.cancel().catch(() => {});
      }
    } else if (content.length !== entry.size) {
      throw new Error("El documento está incompleto.");
    }
    remainingBytes -= decoded.length;
    const xml = new DOMParser().parseFromString(decodeText(decoded), "application/xml");
    if (xml.doctype || xml.getElementsByTagName("parsererror").length) throw new Error("No se pudo leer el documento.");
    return xml;
  }

  const elements = (parent: Document | Element, name: string) => Array.from(parent.getElementsByTagNameNS("*", name));
  const text = (element: Element) => elements(element, "t").map(node => node.textContent ?? "").join("");
  if (extension === "docx") {
    const main = entries.find(entry => entry.name === "word/document.xml");
    if (!main) throw new Error("No se encontró el contenido del documento.");
    return [{ title: "", lines: elements(await readXml(main), "p").map(text) }];
  }
  if (extension === "pptx") {
    const slides = entries.filter(entry => /^ppt\/slides\/slide\d+\.xml$/.test(entry.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const sections = [];
    for (const [index, slide] of slides.entries()) {
      sections.push({ title: `Diapositiva ${index + 1}`, lines: elements(await readXml(slide), "p").map(text) });
    }
    return sections;
  }

  const shared = entries.find(entry => entry.name === "xl/sharedStrings.xml");
  const strings = shared ? elements(await readXml(shared), "si").map(text) : [];
  const sheets = entries.filter(entry => /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const sections = [];
  for (const [index, sheet] of sheets.entries()) {
    const lines = elements(await readXml(sheet), "row").map(row => elements(row, "c").map(cell => {
      const value = elements(cell, "v")[0]?.textContent ?? "";
      const type = cell.getAttribute("t");
      if (type === "s") return strings[Number(value)] ?? "";
      if (type === "inlineStr") return text(cell);
      return value;
    }).join("\t"));
    sections.push({ title: `Hoja ${index + 1}`, lines });
  }
  return sections;
}
