export async function extractTextFromDocxArrayBuffer(buffer: ArrayBuffer): Promise<string> {
  const mammothModule = await import('mammoth');
  const mammoth = mammothModule.default || mammothModule;
  const options: any = { arrayBuffer: buffer };
  if (typeof Buffer !== 'undefined') {
    options.buffer = Buffer.from(buffer);
  }
  const result = await mammoth.extractRawText(options);
  return (result.value || '').normalize('NFC');
}
