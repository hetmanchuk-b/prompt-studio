export function effectiveWeight(
  override: number | null,
  cardDefault: number | null,
) {
  return override ?? cardDefault ?? 1;
}

export function stepWeight(value: number, step: -0.1 | -0.05 | 0.05 | 0.1) {
  if (!Number.isFinite(value)) throw new RangeError("Invalid weight.");
  // Keep the decimal precision of direct input when stepping by hundredths.
  const [mantissa, exponent = "0"] = value.toString().split("e");
  const places = (mantissa!.split(".")[1]?.length ?? 0) - Number(exponent);
  return Number((value + step).toFixed(Math.min(100, Math.max(2, places))));
}
