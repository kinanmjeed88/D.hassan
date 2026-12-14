import {
  Document,
  HorizontalPositionRelativeFrom,
  VerticalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  TextWrappingType,
} from 'docx';
import type { ClinicProfile } from '@/core/clinic';

/** A page-relative drawing cannot reflow when the reader substitutes a font.
 * Word page sizes use twips; ImageRun dimensions use 96dpi logical pixels. */
export async function packFixedPage(png: Uint8Array, clinic: ClinicProfile): Promise<Uint8Array> {
  const page = { width: 11906, height: 16838 };
  const drawing = new ImageRun({
    type: 'png',
    data: png,
    transformation: { width: page.width / 15, height: page.height / 15 },
    altText: { name: clinic.reportTitle, title: clinic.reportTitle, description: clinic.doctorName },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
      wrap: { type: TextWrappingType.NONE },
      allowOverlap: true,
      layoutInCell: false,
    },
  });
  const document = new Document({
    creator: clinic.doctorName,
    title: clinic.reportTitle,
    sections: [
      {
        properties: {
          page: { size: page, margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 } },
        },
        children: [new Paragraph({ children: [drawing], spacing: { before: 0, after: 0 } })],
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
