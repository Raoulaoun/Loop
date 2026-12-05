import { TEST_PHONE_PREFIX } from "@/lib/whatsapp/test-numbers";

// Phone numbers are stored in E.164 ("+96171234567"). Lebanon (+961) is the default:
// "71 234 567", "03 123 456", "0096171234567" and "+961 71 234 567" all normalise.

export const DEFAULT_COUNTRY = "961";

/** Normalise user input to E.164, or null if it can't be a valid number. */
export function normalizePhone(input: string): string | null {
  let s = input.trim().replace(/[\s\-().]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (!s.startsWith("+")) {
    if (!/^\d+$/.test(s)) return null;
    if (s.startsWith(DEFAULT_COUNTRY) && s.length >= 10) s = "+" + s;
    else s = "+" + DEFAULT_COUNTRY + s.replace(/^0/, "");
  }
  if (!/^\+\d{8,15}$/.test(s)) return null;
  if (s.startsWith(TEST_PHONE_PREFIX)) return s; // seed and test numbers
  if (s.startsWith("+961")) {
    // Lebanese numbers: 7 digits for 03 lines (3xxxxxx), 8 digits for 70/71/76/78/79/81 mobiles.
    const local = s.slice(4).replace(/^0/, "");
    if (!/^(3\d{6}|(7[0-9]|8[0-9])\d{6})$/.test(local)) return null;
    return "+961" + local;
  }
  return s;
}

/** "+96171234567" → "+961 71 234 567" for display. */
export function formatPhone(e164: string): string {
  if (e164.startsWith(TEST_PHONE_PREFIX)) {
    const rest = e164.slice(TEST_PHONE_PREFIX.length);
    return `${TEST_PHONE_PREFIX} ${rest.startsWith("961") ? formatPhone("+" + rest).slice(1) : rest}`;
  }
  const m = e164.match(/^\+961(\d)(\d{3})(\d{3})$/) ?? e164.match(/^\+961(\d{2})(\d{3})(\d{3})$/);
  if (m) return `+961 ${m[1]} ${m[2]} ${m[3]}`;
  return e164;
}

/** wa.me link for a number. */
export function whatsappLink(e164: string, text?: string): string {
  return `https://wa.me/${e164.replace(/^\+/, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
