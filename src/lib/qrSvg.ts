// Drawing a QR code as one SVG path. The QR matrix itself comes from the uqr library, which
// is loaded only when a code is shown (see components/QrCode).

/** An SVG path that fills one unit square for each dark module (true) of a QR matrix. */
export function qrPath(modules: readonly (readonly boolean[])[]): string {
  const parts: string[] = []
  modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x} ${y}h1v1h-1z`)
    })
  })
  return parts.join('')
}
