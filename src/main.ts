import { mapAlarmRow } from "./transform";
import { buildOutputWorkbook, readFirstSheet, validateRequiredColumns, WorkbookError } from "./workbook";

const dropZone = document.getElementById("drop-zone") as HTMLDivElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const fileNameEl = document.getElementById("file-name") as HTMLParagraphElement;
const processBtn = document.getElementById("process-btn") as HTMLButtonElement;
const statusEl = document.getElementById("status") as HTMLDivElement;
const downloadLink = document.getElementById("download-link") as HTMLAnchorElement;

let selectedFile: File | null = null;
let lastObjectUrl: string | null = null;

function setStatus(message: string, kind: "" | "error" | "success" = "") {
  statusEl.textContent = message;
  statusEl.className = `status ${kind}`.trim();
}

function selectFile(file: File | null) {
  if (file && !file.name.toLowerCase().endsWith(".xlsx")) {
    setStatus("Please choose a .xlsx file.", "error");
    selectedFile = null;
    processBtn.disabled = true;
    fileNameEl.textContent = "";
    return;
  }

  selectedFile = file;
  fileNameEl.textContent = file ? file.name : "";
  processBtn.disabled = !file;
  downloadLink.hidden = true;
  setStatus("");
}

dropZone.addEventListener("click", () => fileInput.click());

dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropZone.classList.add("drag-over");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("drag-over");
});

dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropZone.classList.remove("drag-over");
  const file = event.dataTransfer?.files?.[0] ?? null;
  selectFile(file);
});

fileInput.addEventListener("change", () => {
  selectFile(fileInput.files?.[0] ?? null);
});

processBtn.addEventListener("click", async () => {
  if (!selectedFile) return;

  processBtn.disabled = true;
  downloadLink.hidden = true;
  setStatus("Processing...");

  try {
    const { headers, rows } = await readFirstSheet(selectedFile);
    validateRequiredColumns(headers);

    const now = new Date();
    const outputRows = rows.map((row) => mapAlarmRow(row, now));

    const blob = await buildOutputWorkbook(outputRows);

    if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl);
    lastObjectUrl = URL.createObjectURL(blob);
    downloadLink.href = lastObjectUrl;
    downloadLink.hidden = false;

    setStatus(`Done. Processed ${outputRows.length} row(s).`, "success");
  } catch (error) {
    const message = error instanceof WorkbookError ? error.message : "Something went wrong while processing the file. Please check the file and try again.";
    setStatus(message, "error");
    console.error(error);
  } finally {
    processBtn.disabled = !selectedFile;
  }
});
