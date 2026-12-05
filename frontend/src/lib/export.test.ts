import { describe, expect, it, vi } from 'vitest';
import { exportToExcelCsv, printToPdf } from './export';

describe('export utilities', () => {
  it('generates UTF-8 BOM CSV with escaped quotes, commas, and Tamil text', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const clickSpy = vi.fn();
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName === 'a') {
        el.click = clickSpy;
      }
      return el;
    });

    exportToExcelCsv(
      'daily-food',
      ['Item', 'Notes', 'Qty'],
      [
        ['இட்லி', 'Hot, "fresh"', 50],
        ['சாம்பார்', null, 12.5],
      ],
    );

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blobArg = (createObjectURL.mock.calls[0] as unknown[])[0] as Blob;
    expect(blobArg).toBeInstanceOf(Blob);
    const csvText = await blobArg.text();
    expect(csvText).toContain('Item,Notes,Qty');
    expect(csvText).toContain('இட்லி,"Hot, ""fresh""",50');
    expect(csvText).toContain('சாம்பார்,,12.5');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('calls window.print for printToPdf', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    printToPdf();
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });
});
