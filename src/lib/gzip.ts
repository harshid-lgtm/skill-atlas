export async function readGzipJson(response: Response): Promise<unknown> {
  if (!response.body) throw new Error('The compressed response was empty.');
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support gzip decompression.');
  }
  const text = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text) as unknown;
}
