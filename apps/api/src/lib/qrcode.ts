/**
 * QR code generation for onboarding links (D-15).
 * Returns a `data:image/png;base64,...` URL ready to drop into <img src>.
 */
import QRCode from 'qrcode';

export async function generateQrCode(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 256,
  });
}
