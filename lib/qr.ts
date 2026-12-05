import QRCode from "qrcode";

/** An inline SVG QR code (ink on white). */
export async function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#10231F", light: "#FFFFFF" },
  });
}
