import JSZip from "jszip";

export interface NativeChartSpec {
  title: string;
  /** Full formula reference, e.g. "'Summary'!$A$3:$A$12". */
  categoryRange: string;
  /** Full formula reference, e.g. "'Summary'!$B$3:$B$12". */
  valueRange: string;
  categories: string[];
  values: number[];
  categoryAxisTitle: string;
  valueAxisTitle: string;
  /** 0-indexed drawing anchor cell positions. */
  anchor: { fromCol: number; fromRow: number; toCol: number; toRow: number };
}

const TITLE_FONT = `<a:latin typeface="Times New Roman"/>`;

function richTextTitleXml(text: string, size: number, rotated: boolean): string {
  const bodyPr = rotated ? `<a:bodyPr rot="-5400000" vert="horz"/>` : `<a:bodyPr/>`;
  return `<c:tx><c:rich>${bodyPr}<a:lstStyle/><a:p><a:pPr><a:defRPr b="1" sz="${size}">${TITLE_FONT}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" b="1" sz="${size}">${TITLE_FONT}</a:rPr><a:t>${escapeXml(text)}</a:t></a:r></a:p></c:rich></c:tx>`;
}

function axisTitleXml(text: string, rotated: boolean): string {
  return `<c:title>${richTextTitleXml(text, 1200, rotated)}<c:overlay val="0"/></c:title>`;
}

function dataLabelsXml(): string {
  return `<c:dLbls><c:numFmt formatCode="General" sourceLinked="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr b="1" sz="1000">${TITLE_FONT}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildBarChartXml(spec: NativeChartSpec, axId1: number, axId2: number): string {
  const n = spec.categories.length;
  const catPts = spec.categories.map((c, i) => `<c:pt idx="${i}"><c:v>${escapeXml(c)}</c:v></c:pt>`).join("");
  const valPts = spec.values.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<c:chart>
<c:title>${richTextTitleXml(spec.title, 1800, false)}<c:overlay val="0"/></c:title>
<c:autoTitleDeleted val="0"/>
<c:plotArea>
<c:layout/>
<c:barChart>
<c:barDir val="col"/>
<c:grouping val="clustered"/>
<c:varyColors val="0"/>
<c:ser>
<c:idx val="0"/>
<c:order val="0"/>
<c:tx><c:v>${escapeXml(spec.title)}</c:v></c:tx>
<c:spPr><a:solidFill><a:srgbClr val="3B6FF0"/></a:solidFill></c:spPr>
${dataLabelsXml()}
<c:cat><c:strRef><c:f>${escapeXml(spec.categoryRange)}</c:f><c:strCache><c:ptCount val="${n}"/>${catPts}</c:strCache></c:strRef></c:cat>
<c:val><c:numRef><c:f>${escapeXml(spec.valueRange)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${valPts}</c:numCache></c:numRef></c:val>
</c:ser>
<c:gapWidth val="150"/>
<c:axId val="${axId1}"/>
<c:axId val="${axId2}"/>
</c:barChart>
<c:catAx>
<c:axId val="${axId1}"/>
<c:scaling><c:orientation val="minMax"/></c:scaling>
<c:delete val="0"/>
<c:axPos val="b"/>
${axisTitleXml(spec.categoryAxisTitle, false)}
<c:txPr><a:bodyPr rot="-2700000" vert="horz"/><a:lstStyle/><a:p><a:pPr><a:defRPr/></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>
<c:crossAx val="${axId2}"/>
</c:catAx>
<c:valAx>
<c:axId val="${axId2}"/>
<c:scaling><c:orientation val="minMax"/></c:scaling>
<c:delete val="0"/>
<c:axPos val="l"/>
<c:majorGridlines/>
${axisTitleXml(spec.valueAxisTitle, true)}
<c:crossAx val="${axId1}"/>
</c:valAx>
</c:plotArea>
<c:plotVisOnly val="1"/>
</c:chart>
<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></c:spPr>
</c:chartSpace>`;
}

interface ChartEntry {
  fileName: string;
  relId: string;
  id: number;
  name: string;
  anchor: NativeChartSpec["anchor"];
}

function anchorPos(col: number, row: number): string {
  return `<xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff>`;
}

function buildDrawingXml(entries: ChartEntry[]): string {
  const anchorsXml = entries
    .map(
      (e) => `<xdr:twoCellAnchor>
<xdr:from>${anchorPos(e.anchor.fromCol, e.anchor.fromRow)}</xdr:from>
<xdr:to>${anchorPos(e.anchor.toCol, e.anchor.toRow)}</xdr:to>
<xdr:graphicFrame macro="">
<xdr:nvGraphicFramePr><xdr:cNvPr id="${e.id}" name="${escapeXml(e.name)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${e.relId}"/></a:graphicData></a:graphic>
</xdr:graphicFrame>
<xdr:clientData/>
</xdr:twoCellAnchor>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${anchorsXml}</xdr:wsDr>`;
}

function buildDrawingRelsXml(entries: ChartEntry[]): string {
  const rels = entries
    .map(
      (e) =>
        `<Relationship Id="${e.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/${e.fileName}"/>`
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`;
}

function buildWorksheetRelsXml(drawingRelId: string, drawingFileName: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="${drawingRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${drawingFileName}"/></Relationships>`;
}

function findSheetTarget(workbookXml: string, workbookRelsXml: string, sheetName: string): string {
  const sheetTagMatch = workbookXml.match(new RegExp(`<sheet\\b[^>]*name="${escapeRegExp(sheetName)}"[^>]*/>`));
  if (!sheetTagMatch) throw new Error(`Sheet "${sheetName}" not found in workbook.xml`);

  const ridMatch = sheetTagMatch[0].match(/r:id="([^"]+)"/);
  if (!ridMatch) throw new Error(`Sheet "${sheetName}" has no r:id attribute`);
  const rid = ridMatch[1];

  const relMatch = workbookRelsXml.match(new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*/>`));
  if (!relMatch) throw new Error(`Relationship "${rid}" not found in workbook.xml.rels`);

  const targetMatch = relMatch[0].match(/Target="([^"]+)"/);
  if (!targetMatch) throw new Error(`Relationship "${rid}" has no Target attribute`);
  return targetMatch[1];
}

/**
 * Post-processes an ExcelJS-produced .xlsx buffer to inject native, editable
 * Excel bar charts (not images) onto the given sheet, bound to real cell
 * ranges. ExcelJS itself has no API for writing chart parts, so this works
 * directly with the underlying OOXML zip structure via JSZip.
 */
export async function addNativeBarCharts(buffer: ArrayBuffer, sheetName: string, charts: NativeChartSpec[]): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(buffer);

  const workbookXml = await zip.file("xl/workbook.xml")!.async("text");
  const workbookRelsXml = await zip.file("xl/_rels/workbook.xml.rels")!.async("text");
  const target = findSheetTarget(workbookXml, workbookRelsXml, sheetName); // e.g. "worksheets/sheet3.xml"

  const worksheetPath = `xl/${target}`;
  const worksheetFileName = target.split("/").pop()!;
  const worksheetRelsPath = `xl/worksheets/_rels/${worksheetFileName}.rels`;

  const existingDrawingNums = Object.keys(zip.files)
    .map((p) => p.match(/^xl\/drawings\/drawing(\d+)\.xml$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => Number(m[1]));
  const drawingNum = existingDrawingNums.length > 0 ? Math.max(...existingDrawingNums) + 1 : 1;
  const drawingFileName = `drawing${drawingNum}.xml`;

  const existingChartNums = Object.keys(zip.files)
    .map((p) => p.match(/^xl\/charts\/chart(\d+)\.xml$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => Number(m[1]));
  let nextChartNum = existingChartNums.length > 0 ? Math.max(...existingChartNums) + 1 : 1;

  const entries: ChartEntry[] = charts.map((spec, i) => {
    const chartNum = nextChartNum++;
    const fileName = `chart${chartNum}.xml`;
    const axId1 = 100000000 + chartNum * 2;
    const axId2 = axId1 + 1;
    zip.file(`xl/charts/${fileName}`, buildBarChartXml(spec, axId1, axId2));
    return { fileName, relId: `rId${i + 1}`, id: 100 + i, name: spec.title, anchor: spec.anchor };
  });

  zip.file(`xl/drawings/${drawingFileName}`, buildDrawingXml(entries));
  zip.file(`xl/drawings/_rels/${drawingFileName}.rels`, buildDrawingRelsXml(entries));

  const existingWorksheetRelsFile = zip.file(worksheetRelsPath);
  let worksheetDrawingRelId = "rId1";
  if (existingWorksheetRelsFile) {
    const existingRelsXml = await existingWorksheetRelsFile.async("text");
    const usedIds = [...existingRelsXml.matchAll(/Id="rId(\d+)"/g)].map((m) => Number(m[1]));
    const nextId = usedIds.length > 0 ? Math.max(...usedIds) + 1 : 1;
    worksheetDrawingRelId = `rId${nextId}`;
    const updated = existingRelsXml.replace(
      "</Relationships>",
      `<Relationship Id="${worksheetDrawingRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${drawingFileName}"/></Relationships>`
    );
    zip.file(worksheetRelsPath, updated);
  } else {
    zip.file(worksheetRelsPath, buildWorksheetRelsXml(worksheetDrawingRelId, drawingFileName));
  }

  const worksheetXml = await zip.file(worksheetPath)!.async("text");
  if (worksheetXml.includes("<drawing ")) {
    throw new Error(`Worksheet "${sheetName}" already references a drawing; this injector doesn't support merging into it.`);
  }
  zip.file(worksheetPath, worksheetXml.replace("</worksheet>", `<drawing r:id="${worksheetDrawingRelId}"/></worksheet>`));

  const contentTypesXml = await zip.file("[Content_Types].xml")!.async("text");
  const newOverrides =
    entries.map((e) => `<Override PartName="/xl/charts/${e.fileName}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join("") +
    `<Override PartName="/xl/drawings/${drawingFileName}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
  zip.file("[Content_Types].xml", contentTypesXml.replace("</Types>", `${newOverrides}</Types>`));

  return zip.generateAsync({ type: "arraybuffer" });
}
