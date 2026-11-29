// Builds the example PDF that tools/pdf_to_image_converter.html shows before anyone has chosen a file.
// Three pages of three sizes (an A4 flyer, a 16:9 slide, a landscape ticket), vector only, standard
// fonts, so it stays a few kilobytes and shows how each page gets its own pixel size.
//
//   npm i --no-save pdf-lib@1.17.1
//   node util/pdf_to_image/sample.mjs > /tmp/sample.b64   # paste into the page's SAMPLE constant
import {createRequire} from 'module';
const require = createRequire(import.meta.url);
const {PDFDocument, StandardFonts, rgb} = require(process.env.PDFLIB || 'pdf-lib');

const doc = await PDFDocument.create({updateMetadata: false});
doc.setTitle('Sample'); doc.setProducer('gptgames.dev'); doc.setCreator('gptgames.dev');
const t = new Date(Date.UTC(2026, 0, 1)); doc.setCreationDate(t); doc.setModificationDate(t);
const H = await doc.embedFont(StandardFonts.Helvetica), HB = await doc.embedFont(StandardFonts.HelveticaBold);
const ink = rgb(0.13, 0.15, 0.2), mute = rgb(0.42, 0.45, 0.5);

// 1. A4 flyer, 595.28 x 841.89 pt
{
  const p = doc.addPage([595.28, 841.89]);
  p.drawRectangle({x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(0.99, 0.97, 0.92)});
  p.drawCircle({x: 470, y: 690, size: 150, color: rgb(0.96, 0.62, 0.25)});
  p.drawCircle({x: 140, y: 120, size: 90, color: rgb(0.28, 0.55, 0.45)});
  p.drawText('Spring Fair', {x: 56, y: 640, size: 64, font: HB, color: ink});
  p.drawText('Saturday 12 April  ·  10:00 – 16:00', {x: 58, y: 600, size: 20, font: H, color: ink});
  const lines = ['Plant swap & seed library', 'Bake sale (bring a tin!)', 'Bike repair corner', 'Live music on the green'];
  lines.forEach((s, i) => { p.drawCircle({x: 66, y: 516 - i * 40, size: 5, color: ink}); p.drawText(s, {x: 84, y: 509 - i * 40, size: 18, font: H, color: ink}); });
  p.drawText('Town Hall Gardens · free entry', {x: 300, y: 70, size: 14, font: H, color: mute});
}
// 2. 16:9 slide, 960 x 540 pt
{
  const p = doc.addPage([960, 540]);
  p.drawRectangle({x: 0, y: 0, width: 960, height: 540, color: rgb(1, 1, 1)});
  p.drawText('Visitors per month', {x: 60, y: 460, size: 36, font: HB, color: ink});
  p.drawText('Footfall counter at the main gate', {x: 62, y: 428, size: 16, font: H, color: mute});
  const v = [42, 55, 61, 78, 96, 120, 133, 128, 101, 84, 60, 48], m = 'JFMAMJJASOND';
  p.drawLine({start: {x: 60, y: 80}, end: {x: 900, y: 80}, thickness: 1, color: mute});
  v.forEach((n, i) => {
    const x = 80 + i * 68;
    p.drawRectangle({x, y: 80, width: 44, height: n * 2.4, color: i === 6 ? rgb(0.96, 0.62, 0.25) : rgb(0.25, 0.4, 0.7)});
    p.drawText(m[i], {x: x + 17, y: 58, size: 14, font: H, color: mute});
  });
  p.drawText('133k', {x: 80 + 6 * 68 + 2, y: 80 + 133 * 2.4 + 8, size: 14, font: HB, color: ink});
}
// 3. Landscape ticket, 432 x 216 pt (6 x 3 in)
{
  const p = doc.addPage([432, 216]);
  p.drawRectangle({x: 0, y: 0, width: 432, height: 216, color: rgb(0.25, 0.4, 0.7)});
  p.drawRectangle({x: 300, y: 0, width: 132, height: 216, color: rgb(0.2, 0.32, 0.58)});
  for (let y = 8; y < 216; y += 14) p.drawCircle({x: 300, y, size: 2.5, color: rgb(1, 1, 1)});
  p.drawText('ADMIT ONE', {x: 28, y: 150, size: 30, font: HB, color: rgb(1, 1, 1)});
  p.drawText('Spring Fair · Garden Stage', {x: 28, y: 120, size: 14, font: H, color: rgb(0.9, 0.93, 1)});
  p.drawText('12 APR  ·  14:30', {x: 28, y: 40, size: 18, font: HB, color: rgb(1, 1, 1)});
  p.drawText('No. 0417', {x: 326, y: 100, size: 18, font: HB, color: rgb(1, 1, 1)});
}
const bytes = await doc.save({useObjectStreams: true});
process.stdout.write(Buffer.from(bytes).toString('base64'));
