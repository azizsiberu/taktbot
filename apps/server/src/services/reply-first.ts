/**
 * Detects when an agent writes ONLY a short opening promise (e.g. "Baik, saya akan mengecek..."
 * or "Let me inspect...") and prematurely ends its turn before invoking any tools.
 */
export function isDeferredActionPromise(contentMd: string): boolean {
  const trimmed = contentMd.trim();
  if (!trimmed || trimmed.length > 480) return false;
  // Ignore responses that already contain code blocks, bullet lists of results, or questions asking the user for input
  if (trimmed.includes('```') || /\?\s*$/.test(trimmed)) return false;

  const normalized = trimmed.replace(/\s+/g, ' ');
  const hasIntentOpener =
    /\b(saya akan|aku akan|akan saya|gua akan|gue akan|sekarang saya|mari saya|coba saya|izinkan saya|sebentar,?\s*(?:saya|gue|gua|aku)|(?:oke|baik|siap),?\s*(?:saya|gue|gua|aku)|(?:saya|gue|gua|aku)\s+(?:langsung|coba|bantu)|i will|i'll|i am going to|i'm going to|let me)\b/i.test(
      normalized
    );
  if (!hasIntentOpener) return false;

  const hasActionVerb =
    /\b(cek|mengecek|periksa|memeriksa|pelajari|mempelajari|baca|membaca|lihat|melihat|analisis|menganalisis|menugaskan|delegasi|mendelegasikan|riset|meriset|cari|mencari|jalankan|menjalankan|ekstrak|buatkan|membuat|check|inspect|read|examine|analyze|delegate|assign|research|search|run|execute|look into)\b/i.test(
      normalized
    );

  return hasActionVerb;
}
