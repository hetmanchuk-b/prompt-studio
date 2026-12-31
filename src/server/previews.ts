import { crc32 } from "node:zlib";
import sharp from "sharp";
import {
  maxPreviewBytes,
  maxPreviewPixels,
  previewFormat,
} from "../shared/preview.js";
import { CardError } from "./cards.js";

export interface Preview {
  image: Buffer;
  thumbnail: Buffer;
}

export const encodedLimit = 4 * Math.ceil(maxPreviewBytes / 3);

// A decoder can recover all pixels from a truncated container without a warning.
function completeContainer(
  input: Buffer,
  format: NonNullable<ReturnType<typeof previewFormat>>,
) {
  if (format === "webp") return input.readUInt32LE(4) + 8 === input.length;
  if (format === "jpeg") return input.at(-2) === 0xff && input.at(-1) === 0xd9;
  let offset = 8;
  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (
      end > input.length ||
      crc32(input.subarray(offset + 4, end - 4)) !== input.readUInt32BE(end - 4)
    )
      return false;
    if (input.readUInt32BE(offset + 4) === 0x49454e44)
      return length === 0 && end === input.length; // IEND
    offset = end;
  }
  return false;
}

export async function preparePreview(
  value: string | null | undefined,
): Promise<Preview | null | undefined> {
  if (value == null) return value;
  const input = Buffer.from(value, "base64");
  const format = previewFormat(input);
  if (
    !format ||
    input.length > maxPreviewBytes ||
    input.toString("base64") !== value ||
    !completeContainer(input, format)
  )
    throw new CardError(400, "Invalid preview image.");
  try {
    const source = sharp(input, {
      limitInputPixels: maxPreviewPixels,
      failOn: "warning",
      pages: 1,
    });
    const metadata = await source.metadata();
    if (metadata.format !== format) throw new Error();
    // Use only oriented pixels. Direct PNG conversion can preserve source density.
    const { data, info } = await source
      .autoOrient()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const pixels = sharp(data, {
      raw: { width, height, channels },
      limitInputPixels: maxPreviewPixels,
    });
    const image = await pixels.clone().png().toBuffer();
    const thumbnail = await pixels
      .resize(480, 320, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    return { image, thumbnail };
  } catch {
    throw new CardError(400, "Cannot decode preview image.");
  }
}
