import { afterEach } from 'vitest';
import { i18n } from '../../src/renderer/i18n';

// Tests render the app's default locale (Korean), so assertions match what users see by default.
await i18n.changeLanguage('ko');

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'heterarchyDesktop');
});
