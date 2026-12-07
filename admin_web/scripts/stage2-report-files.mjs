import PDFDocument from 'pdfkit';
import { strToU8, zipSync } from 'fflate';

const rupiah = value => `Rp ${value.toLocaleString('id-ID')}`;
const wib = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const generated = report => `${wib.format(new Date(report.generatedAt))} WIB`;
const scope = report => report.filter.unit ? `${report.unitLabel} (${report.filter.unit})` : report.unitLabel;
const rateLabel = value => value == null ? 'Tidak ada kapasitas' : `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;
const percentCell = value => value == null ? null : { value: value / 100, style: 1 };
const amountCell = value => ({ value, style: 2 });
const unitHeadings = ['Unit', 'ID unit', 'Reservasi', 'Terisi', 'Kapasitas', 'Okupansi', 'Keterangan kapasitas'];
const dailyHeadings = ['Tanggal WIB', 'Reservasi mulai', 'Terisi', 'Kapasitas', 'Okupansi', 'Keterangan kapasitas'];

function workbookSheets(report) {
  const empty = rate => rate == null ? 'Tidak ada kapasitas' : '';
  return [
    { name: 'Ringkasan', widths: [46, 42], rows: [
      ['Indikator', 'Nilai'], ['Dari (WIB)', report.filter.dari], ['Sampai (WIB)', report.filter.sampai],
      ['Unit', scope(report)], ['Dibuat', generated(report)],
      ['Reservasi terkonfirmasi', report.reservations], ['Malam unit terisi', report.occupied],
      ['Kapasitas malam unit', report.capacity], ['Okupansi', percentCell(report.occupancy)],
      ['Keterangan kapasitas', empty(report.occupancy)],
      [], ['Definisi'], ...report.notes.map(note => [note]),
    ] },
    { name: 'Per Unit', widths: [30, 16, 14, 12, 14, 14, 24], rows: [
      unitHeadings, ...report.units.map(unit => [
        unit.name, unit.id, unit.reservations, unit.occupied, unit.capacity, percentCell(unit.occupancy), empty(unit.occupancy),
      ]),
    ] },
    { name: 'Tren Harian', widths: [18, 20, 12, 14, 14, 24], rows: [
      dailyHeadings, ...report.daily.map(day => [
        day.day, day.arrivals, day.occupied, day.capacity, percentCell(day.occupancy), empty(day.occupancy),
      ]),
    ] },
    { name: 'Keuangan', widths: [42, 22, 26], rows: [
      ['Komponen', 'Nominal (Rp)', 'Pencatatan'],
      ...report.finance.recognized.map(({ label, amount }) => [label, amountCell(amount), 'Diakui']),
      ...report.finance.pending.map(({ label, amount }) => [label, amountCell(amount), 'Masih diproses']),
    ] },
  ];
}

const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escapeXml = text => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/[&<>"']/g, char => xmlEscapes[char]);

function worksheet({ rows, widths }) {
  const columns = widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('');
  const sheetRows = rows.map((row, i) => `<row r="${i + 1}">${row.map((input, j) => {
    if (input == null) return '';
    const address = String.fromCharCode(65 + j) + (i + 1);
    const style = i === 0 ? 3 : input.style ?? 0;
    const value = input.value ?? input;
    return typeof value === 'number'
      ? `<c r="${address}" s="${style}"><v>${value}</v></c>`
      : `<c r="${address}" s="${style}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;
}

function excel(sheets) {
  const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const sheetIndexes = sheets.map((_, index) => index + 1);
  const override = (path, type) => `<Override PartName="/xl/${path}" ContentType="${xlsxType}.${type}+xml"/>`;
  const relationship = (id, type, target) => `<Relationship Id="rId${id}" Type="${rel}/${type}" Target="${target}"/>`;
  const style = (numFmtId, fontId = 0) => `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`;
  const files = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${override('workbook.xml', 'sheet.main')}${override('styles.xml', 'styles')}${sheetIndexes.map(i => override(`worksheets/sheet${i}.xml`, 'worksheet')).join('')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageRel}">${relationship(1, 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map(({ name }, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageRel}">${sheetIndexes.map(i => relationship(i, 'worksheet', `worksheets/sheet${i}.xml`)).join('')}${relationship(sheets.length + 1, 'styles', 'styles.xml')}</Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">${style(0)}${style(10)}${style(3)}${style(0, 1)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheets.forEach((sheet, index) => { files[`xl/worksheets/sheet${index + 1}.xml`] = worksheet(sheet); });
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(declaration + text)])));
}

function pdf(report) {
  return new Promise((resolve, reject) => {
    const margin = 40, navy = '#17355C', gray = '#495869', soft = '#EEF3F8';
    const doc = new PDFDocument({ size: 'A4', margin, bufferPages: true, info: { Title: 'Laporan Wisma Binangkit' } });
    const buffers = [];
    doc.on('data', chunk => buffers.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    const width = doc.page.width - margin * 2;
    const limit = doc.page.height - 66;
    function space(height) {
      if (doc.y + height <= limit) return false;
      doc.addPage();
      return true;
    }
    function section(title, reserve = 42) {
      space(reserve);
      doc.font('Helvetica-Bold').fontSize(12).fillColor(navy).text(title, margin, doc.y);
      doc.moveDown(0.4);
    }
    function tableRow(values, widths, header = false) {
      const y = doc.y;
      if (header) doc.rect(margin, y, width, 20).fill(soft);
      else doc.moveTo(margin, y + 19).lineTo(margin + width, y + 19).strokeColor('#E2E8EF').lineWidth(0.5).stroke();
      let x = margin;
      doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(header ? navy : gray);
      values.forEach((value, index) => {
        doc.text(String(value), x + 6, y + 5, { width: widths[index] - 12, height: 13,
          ellipsis: true, align: index === 0 ? 'left' : 'right' });
        x += widths[index];
      });
      doc.x = margin;
      doc.y = y + 20;
    }

    doc.font('Helvetica-Bold').fontSize(22).fillColor(navy).text('Laporan Wisma Binangkit');
    doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor(gray)
      .text(`${report.filter.dari} sampai ${report.filter.sampai} WIB`)
      .text(`Filter unit   ${scope(report)}`)
      .text(`Dibuat   ${generated(report)}`);
    doc.moveDown(1);

    const metrics = [
      ['Reservasi terkonfirmasi', String(report.reservations)],
      ['Terisi / kapasitas malam', `${report.occupied} / ${report.capacity}`],
      ['Okupansi terjadwal', rateLabel(report.occupancy)],
    ];
    const boxWidth = (width - 16) / 3;
    const boxY = doc.y;
    metrics.forEach(([label, value], index) => {
      const x = margin + index * (boxWidth + 8);
      doc.roundedRect(x, boxY, boxWidth, 48, 5).fill(soft);
      doc.font('Helvetica').fontSize(9).fillColor(gray).text(label, x + 9, boxY + 9, { width: boxWidth - 18 });
      doc.font('Helvetica-Bold').fontSize(13).fillColor(navy).text(value, x + 9, boxY + 24, { width: boxWidth - 18 });
    });
    doc.x = margin;
    doc.y = boxY + 63;

    const unitWidths = [width - 290, 64, 56, 66, 104];
    const unitHeader = ['Unit', 'Reservasi', 'Terisi', 'Kapasitas', 'Okupansi'];
    section('Rincian per unit', 63);
    tableRow(unitHeader, unitWidths, true);
    if (!report.units.length) tableRow(['Tidak ada unit', '-', '-', '-', '-'], unitWidths);
    for (const unit of report.units) {
      if (space(20)) {
        section('Rincian per unit (lanjutan)');
        tableRow(unitHeader, unitWidths, true);
      }
      tableRow([unit.name, unit.reservations, unit.occupied, unit.capacity, rateLabel(unit.occupancy)], unitWidths);
    }
    doc.y += 12;

    const financeWidths = [width - 130, 130];
    for (const [title, rows] of [
      ['Keuangan periode', report.finance.recognized], ['Pengembalian masih diproses', report.finance.pending],
    ]) {
      section(title, 62);
      tableRow(['Komponen', 'Nominal'], financeWidths, true);
      for (const row of rows) {
        if (space(20)) {
          section(`${title} (lanjutan)`);
          tableRow(['Komponen', 'Nominal'], financeWidths, true);
        }
        tableRow([row.label, rupiah(row.amount)], financeWidths);
      }
      doc.y += 11;
    }

    doc.font('Helvetica').fontSize(8.5);
    const notesHeight = report.notes.reduce((height, note) => height + doc.heightOfString(note, { width, lineGap: 2 }) + 3, 0);
    section('Definisi laporan', notesHeight + 24);
    for (const note of report.notes) {
      doc.font('Helvetica').fontSize(8.5).fillColor(gray);
      space(doc.heightOfString(note, { width, lineGap: 2 }) + 4);
      doc.text(note, margin, doc.y, { width, lineGap: 2 });
      doc.y += 3;
    }
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(pages.start + i);
      doc.font('Helvetica').fontSize(8).fillColor(gray)
        .text(`Wisma Binangkit  |  ${i + 1}/${pages.count}`, margin, doc.page.height - 54,
          { width, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}

export function reportFile(report, format) {
  return format === 'PDF' ? pdf(report) : excel(workbookSheets(report));
}
