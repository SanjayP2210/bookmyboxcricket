import { SaxesParser } from 'saxes';

export interface XmlHandlers {
  /** Element names have any namespace prefix removed ("x:row" → "row"); attribute names keep theirs. */
  open?: (name: string, attributes: Record<string, string>) => void;
  close?: (name: string) => void;
  text?: (text: string) => void;
}

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

/**
 * Streams an XML document to the handlers. DOCTYPE declarations are refused, so no entity can be defined or
 * expanded (no XXE or "billion laughs"). Throws on malformed XML.
 */
export function parseXml(xml: string, handlers: XmlHandlers): void {
  const parser = new SaxesParser<{ xmlns: false; position: false }>({ xmlns: false, position: false });
  let failure: Error | undefined;

  parser.on('doctype', () => {
    failure ??= new Error('XML DOCTYPE declarations are not allowed');
  });
  parser.on('error', (error) => {
    failure ??= error;
  });
  const { open, close, text } = handlers;
  if (open) parser.on('opentag', (tag) => open(localName(tag.name), tag.attributes));
  if (close) parser.on('closetag', (tag) => close(localName(tag.name)));
  if (text) {
    parser.on('text', text);
    parser.on('cdata', text);
  }

  parser.write(xml).close();
  if (failure) throw failure;
}

const XML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Characters allowed in XML 1.0 documents; others (most control characters, lone surrogates) are dropped. */
function isXmlCharacter(codePoint: number): boolean {
  return (
    codePoint === 0x9 ||
    codePoint === 0xa ||
    codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  );
}

/** Escapes text for XML content or attributes, dropping characters XML 1.0 cannot represent. */
export function escapeXml(text: string): string {
  return Array.from(text)
    .filter((character) => isXmlCharacter(character.codePointAt(0) ?? 0))
    .join('')
    .replace(/[&<>"']/g, (character) => XML_ESCAPES[character] ?? character);
}
