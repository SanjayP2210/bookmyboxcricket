/** Makes `matchMedia` answer like a desktop or a phone. The test setup returns to a phone after every test. */
export function setScreen(size: 'desktop' | 'phone'): void {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: size === 'desktop',
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) satisfies MediaQueryList;
}
