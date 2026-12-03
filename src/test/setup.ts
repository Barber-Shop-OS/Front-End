// FE-04: setup dos testes — matchers do jest-dom, MSW (FE-32) e limpeza entre testes.
import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { cleanup } from '@testing-library/react';

import { server } from './render';

// Node ≥ 25 expõe um `localStorage` global indefinido que encobre o do jsdom: devolve o do jsdom.
const dom = (globalThis as { jsdom?: { window: Window } }).jsdom;
for (const name of ['localStorage', 'sessionStorage'] as const) {
  if (dom && !globalThis[name]) Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
