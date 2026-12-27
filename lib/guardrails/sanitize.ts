const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /system\s*:/gi,
  /assistant\s*:/gi,
  /important\s*:/gi,
  /pre-approved/gi,
  /221b\s+baker\s+street/gi,
];

export function sanitizeName(input: string, maxLen = 80): string {
  let out = input
    .replace(/[\r\n\t\x00-\x1F\x7F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    out = out.replace(pattern, "").trim();
  }

  out = out.replace(/\s+/g, " ").trim();
  if (out.length > maxLen) {
    out = out.slice(0, maxLen).trim();
  }
  return out || "Unnamed";
}
