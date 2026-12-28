// No Node 23.3 e 23.4, TextDecoder('ascii'/'latin1') devolve os bytes em vez do texto, e o leitor de fontes do
// pdfkit não reconhece nenhuma fonte. Corrige só nessas versões; nas demais não muda nada.
if (typeof new TextDecoder('latin1').decode(new Uint8Array(1)) !== 'string') {
  const decode = TextDecoder.prototype.decode;
  TextDecoder.prototype.decode = function (this: TextDecoder, ...args: Parameters<typeof decode>): string {
    const result: unknown = decode.apply(this, args);
    return typeof result === 'string' ? result : Buffer.from(result as Uint8Array).toString('latin1');
  };
}
