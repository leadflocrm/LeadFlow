import { expect } from 'vitest';
import * as matchers from '@testing-library/jest-dom/matchers';

// Vitest 5 can give each test file its own global `expect`, separate from the imported one:
// register the jest-dom matchers on both.
expect.extend(matchers);
if (globalThis.expect && globalThis.expect !== expect) globalThis.expect.extend(matchers);

// jsdom does not implement matchMedia; components read it for theme and motion preferences.
// jsdom has no scrolling.
window.scrollTo = () => {};

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  });
}
