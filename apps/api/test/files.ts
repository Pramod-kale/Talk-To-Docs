import JSZip from "jszip";

export interface PdfPage {
  /** x and y in points from the top left. The size defaults to 10. */
  texts?: { x: number; y: number; text: string; size?: number }[];
  lines?: [x0: number, y0: number, x1: number, y1: number][];
  /** Fills the page with a picture, like a scan. */
  scan?: boolean;
}

const [WIDTH, HEIGHT] = [600, 800];

/** Writes a small PDF, so that the tests know exactly what is on each page. */
export function pdf(pages: PdfPage[], { locked = false } = {}): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body);
  const pageIds = pages.map((_, i) => 5 + i * 2);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add(stream("/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8", "\x80"));
  pages.forEach(({ texts = [], lines = [], scan }, i) => {
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Contents ${pageIds[i]! + 1} 0 R ` +
        "/Resources << /Font << /F 3 0 R >> /XObject << /I 4 0 R >> >> >>",
    );
    add(
      stream(
        "",
        [
          scan ? `q ${WIDTH} 0 0 ${HEIGHT} 0 0 cm /I Do Q` : "",
          ...lines.map(([x0, y0, x1, y1]) => `${x0} ${HEIGHT - y0} m ${x1} ${HEIGHT - y1} l S`),
          ...texts.map(
            (t) =>
              `BT /F ${t.size ?? 10} Tf ${t.x} ${HEIGHT - t.y} Td (${t.text.replace(/[\\()]/g, "\\$&")}) Tj ET`,
          ),
        ].join("\n"),
      ),
    );
  });
  const encryption = `/Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${"ab".repeat(32)}> /U <${"cd".repeat(32)}> >> /ID [<00> <00>]`;

  let file = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const start = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer << /Size ${objects.length + 1} /Root 1 0 R ${locked ? encryption : ""} >>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(file, "latin1");
}

const stream = (dictionary: string, content: string) =>
  `<< ${dictionary} /Length ${content.length} >>\nstream\n${content}\nendstream`;

/** Draws a table with borders around every cell. */
export function borderedTable(left: number, top: number, columns: number[], rows: string[][]): PdfPage {
  const height = 20;
  const edges = columns.reduce((xs, width) => [...xs, xs.at(-1)! + width], [left]);
  const bottom = top + rows.length * height;
  return {
    texts: rows.flatMap((row, r) =>
      row.flatMap((text, c) => (text ? [{ x: edges[c]! + 4, y: top + r * height + 14, text }] : [])),
    ),
    lines: [
      ...edges.map((x): [number, number, number, number] => [x, top, x, bottom]),
      ...[...rows, []].map((_, r): [number, number, number, number] => [
        left,
        top + r * height,
        edges.at(-1)!,
        top + r * height,
      ]),
    ],
  };
}

export function docx(body: string): Promise<Buffer> {
  const zip = new JSZip();
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const types = "http://schemas.openxmlformats.org/package/2006";
  zip.file(
    "[Content_Types].xml",
    `${xml}<Types xmlns="${types}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `${xml}<Relationships xmlns="${types}/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `${xml}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}
