import { afterEach, expect, it, vi } from 'vitest'
import { renderDayPdf } from './exportDayPdf'
import { canvasBlob, renderCardCanvas } from './exportCard'
import { wrapExportText } from './jpegPdf'
import { readMemoryPhoto } from './memoryPhotos'
import { emptyDay } from './storage'

vi.mock('./exportCard', () => ({
  canvasBlob: vi.fn(),
  renderCardCanvas: vi.fn(),
}))
vi.mock('./memoryPhotos', () => ({ readMemoryPhoto: vi.fn() }))

afterEach(() => vi.unstubAllGlobals())

it('preserves paragraph breaks and wraps long words without losing text', () => {
  const measure = (line: string) => Array.from(line).length
  expect(wrapExportText('Добрый день  \n\n☀️звезда', 6, measure)).toEqual([
    'Добрый', 'день', '', '☀️звез', 'да',
  ])
  expect(wrapExportText('A🪐B', 2, measure)).toEqual(['A🪐', 'B'])
})

it('starts each star on its own page and keeps long text and photos with their entries', async () => {
  const drawImage = vi.fn()
  const fillRect = vi.fn()
  const fonts = new Map<string, string>()
  const fillText = vi.fn((text: string) => fonts.set(text, drawing.font))
  const measureText = (line: string) => ({ width: line.length * 16 })
  const drawing = { drawImage, fillRect, fillText, measureText, font: '' }
  const canvas = { getContext: () => drawing }
  vi.stubGlobal('document', { createElement: () => canvas })

  const image = new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' })
  const bitmap = { width: 800, height: 1000, close: vi.fn() }
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  vi.mocked(readMemoryPhoto).mockResolvedValue(image)
  vi.mocked(renderCardCanvas).mockResolvedValue({ width: 1080, height: 1350 } as HTMLCanvasElement)
  const pageText: string[][] = []
  let firstDraw = 0
  vi.mocked(canvasBlob).mockImplementation(async () => {
    pageText.push(fillText.mock.calls.slice(firstDraw).map(([text]) => text))
    firstDraw = fillText.mock.calls.length
    return image
  })

  const firstEntryLines = Array.from({ length: 35 }, (_, index) => `Строка ${index + 1} длинной записи`)
  const photoEntry = ['Запись 5', ...Array<string>(11).fill('Текст под фото')].join('\n')
  const day = {
    ...emptyDay('2026-12-03'),
    entries: [firstEntryLines.join('\n'), 'Запись 2', 'Запись 3', 'Запись 4', photoEntry]
      .map((text, index) => ({
        id: String(index),
        text,
        minutes: 345 + index,
        createdAt: index,
        ...(index === 4 ? { photoId: 'photo-5' } : {}),
      })),
  }
  const pdf = await renderDayPdf(day)
  const drawnText = fillText.mock.calls.map(([line]) => line)
  const pdfStructure = await pdf.text()
  const pageTitles = pageText.slice(1).map(page => page.find(line => line.startsWith('Звезда ')))
  expect(pageTitles).toEqual(['Звезда 1', 'Звезда 1', 'Звезда 2', 'Звезда 3', 'Звезда 4', 'Звезда 5'])
  expect(pageText[2]).toContain('Продолжение')
  for (const [index, page] of pageText.slice(3).entries()) {
    expect(page.filter(line => line.startsWith('Запись '))).toEqual(['Запись ' + (index + 2)])
  }

  expect(renderCardCanvas).toHaveBeenCalledWith(day, false)
  expect(drawnText.filter(text => text.startsWith('Строка '))).toEqual(firstEntryLines)
  expect(drawnText.filter(text => text.startsWith('Запись '))).toEqual(['Запись 2', 'Запись 3', 'Запись 4', 'Запись 5'])
  expect(readMemoryPhoto).toHaveBeenCalledWith('photo-5')
  expect(fonts.get('Запись 2')).toContain('57px')
  expect(fonts.get('Строка 1 длинной записи')).toContain('35px')
  expect(fonts.get('Звезда 2')).toContain('24px')
  expect(drawImage).toHaveBeenCalledWith(bitmap, 102, 824, 318, 398)
  expect(bitmap.close).toHaveBeenCalledOnce()
  expect(pdf.type).toBe('application/pdf')
  expect(pdfStructure).toContain('/Type /Pages /Count 7')
})