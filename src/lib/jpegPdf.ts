interface JpegPage {
  image: Blob
  width: number
  height: number
}

export function jpegPdf(pages: JpegPage[]): Blob {
  const parts: BlobPart[] = []
  const offsets: number[] = [0]
  let position = 0
  const encoder = new TextEncoder()

  function append(part: string | Blob | Uint8Array<ArrayBuffer>) {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    parts.push(bytes)
    position += bytes instanceof Blob ? bytes.size : bytes.byteLength
  }

  function object(id: number, ...body: (string | Blob)[]) {
    offsets[id] = position
    append(`${id} 0 obj\n`)
    body.forEach(append)
    append('\nendobj\n')
  }

  append('%PDF-1.4\n')
  append(new Uint8Array([37, 226, 227, 207, 211, 10]))
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  const kids = pages.map((_, index) => `${index * 3 + 3} 0 R`).join(' ')
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`)

  for (const [index, page] of pages.entries()) {
    const id = index * 3 + 3
    const width = page.width / 2
    const height = page.height / 2
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`)
    object(id + 1,
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.image.size} >>\nstream\n`,
      page.image,
      '\nendstream',
    )
    const commands = `q\n${width} 0 0 ${height} 0 0 cm\n/Im Do\nQ\n`
    object(id + 2, `<< /Length ${commands.length} >>\nstream\n${commands}endstream`)
  }

  const xref = position
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`)
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

export function wrapExportText(text: string, width: number, measure: (value: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = ''
    for (const token of paragraph.trimEnd().match(/\s+|\S+/gu) ?? []) {
      if (measure(line + token) <= width) {
        line += token
        continue
      }
      if (line.trimEnd()) lines.push(line.trimEnd())
      line = ''
      if (!token.trim()) continue
      if (measure(token) <= width) {
        line = token
        continue
      }
      for (const character of token) {
        if (line && measure(line + character) > width) {
          lines.push(line)
          line = ''
        }
        line += character
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}