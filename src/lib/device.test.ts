import { describe, expect, it } from 'vitest';
import { browserLink, inAndroidApp, isAndroid } from './device';

const CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const SAMSUNG = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36';
const INSTAGRAM =
  'Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 400.0.0.0 Android';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.0';

describe('device', () => {
  it('tells browsers on Android from pages opened inside an app', () => {
    expect([CHROME, SAMSUNG, INSTAGRAM, IPHONE].map((ua) => isAndroid(ua))).toEqual([true, true, true, false]);
    expect([CHROME, SAMSUNG, INSTAGRAM, IPHONE].map((ua) => inAndroidApp(ua))).toEqual([false, false, true, false]);
  });

  it('links to the same page in the browser', () => {
    expect(browserLink({ protocol: 'https:', host: 'example.com', pathname: '/' })).toBe(
      'intent://example.com/#Intent;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;scheme=https;end',
    );
  });
});
