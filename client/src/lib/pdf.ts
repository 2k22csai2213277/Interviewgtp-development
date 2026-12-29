const escapePdfText = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/\r?\n/g, " ");

const wrapLine = (value: string, maxChars: number) => {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }

  if (current) lines.push(current);
  return lines.length ? lines : [""];
};

export const createTextPdfBlob = (input: { title: string; lines: string[] }) => {
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 44;
  const lineHeight = 15;
  const maxChars = 92;
  const usableLines = Math.floor((pageHeight - margin * 2 - 34) / lineHeight);

  const wrapped = input.lines.flatMap((line) => (line.trim() ? wrapLine(line, maxChars) : [""]));
  const pages: string[][] = [];
  for (let index = 0; index < wrapped.length; index += usableLines) {
    pages.push(wrapped.slice(index, index + usableLines));
  }
  if (!pages.length) pages.push(["No report data available."]);

  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  const pageRefs: string[] = [];
  pages.forEach((pageLines, index) => {
    const pageObject = 4 + index * 2;
    const contentObject = pageObject + 1;
    pageRefs.push(`${pageObject} 0 R`);

    const content: string[] = [
      "BT",
      "/F1 18 Tf",
      `${margin} ${pageHeight - margin} Td`,
      `(${escapePdfText(index === 0 ? input.title : `${input.title} continued`)}) Tj`,
      "ET"
    ];

    pageLines.forEach((line, lineIndex) => {
      const y = pageHeight - margin - 34 - lineIndex * lineHeight;
      content.push("BT", "/F1 10 Tf", `${margin} ${y} Td`, `(${escapePdfText(line)}) Tj`, "ET");
    });

    const stream = content.join("\n");
    objects[pageObject] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`;
    objects[contentObject] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  objects[2] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pages.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let objectNumber = 1; objectNumber < objects.length; objectNumber += 1) {
    offsets[objectNumber] = pdf.length;
    pdf += `${objectNumber} 0 obj\n${objects[objectNumber]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let objectNumber = 1; objectNumber < objects.length; objectNumber += 1) {
    pdf += `${String(offsets[objectNumber]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
};

export const downloadTextPdf = (input: { filename: string; title: string; lines: string[] }) => {
  const blob = createTextPdfBlob(input);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = input.filename;
  link.click();
  URL.revokeObjectURL(url);
};

export const openTextPdf = (input: { title: string; lines: string[] }) => {
  const blob = createTextPdfBlob(input);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
