// A signed request travels in the part of the link after "~". Chat apps can
// re-encode links, so write only characters they leave alone and read back
// every spelling of the same request.
export const pack = (xdr) =>
  xdr.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

export function unpack(fragment) {
  let text = fragment.replace(/^#/, "");
  // Some apps encode a link twice.
  for (let i = 0; i < 2 && text.includes("%"); i++) {
    try {
      text = decodeURIComponent(text);
    } catch {
      break;
    }
  }
  const [hash, request] = text.split("~");
  if (!request) return { hash };
  const plain = request
    .trim()
    .replaceAll(" ", "+")
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .replace(/=+$/, "");
  return {
    hash,
    raw: plain.padEnd(Math.ceil(plain.length / 4) * 4, "="),
  };
}
