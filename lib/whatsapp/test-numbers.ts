// Seed and test users get phone numbers under +999, a country code ITU has
// not assigned, so no real phone can ever receive a message meant for them.
// The real WhatsApp provider must refuse to send to these numbers.
export const TEST_PHONE_PREFIX = "+999";

export function isTestPhone(phone: string): boolean {
  return phone.startsWith(TEST_PHONE_PREFIX);
}
