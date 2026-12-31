export const maxPreviewBytes = 16 * 1024 * 1024;
export const maxPreviewPixels = 32_000_000;

// Reject unrelated formats before handing the input to an image decoder.
// The decoder is still responsible for verifying the entire file.
export function previewFormat(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b))
    return "png";
  if (
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  )
    return "webp";
  return null;
}

export function previewUrl(id: string, thumbnail = false) {
  return (
    "/api/previews/" + encodeURIComponent(id) + (thumbnail ? "/thumbnail" : "")
  );
}
