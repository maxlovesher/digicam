/** iPads say they are Macs, but no Mac has a touch screen. */
export const isApplePhone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isAndroid = (ua = navigator.userAgent) => /Android/.test(ua);

/** Opened from a link inside another app, such as Instagram. Android's built-in web view ignores downloads of files made in the page. */
export const inAndroidApp = (ua = navigator.userAgent) => isAndroid(ua) && /; wv\)|Instagram|FBAN|FBAV/.test(ua);

/** A link that leaves such an app and opens the page in the phone's own browser. */
export const browserLink = ({ protocol, host, pathname }: Pick<Location, 'protocol' | 'host' | 'pathname'> = location) =>
  `intent://${host}${pathname}#Intent;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;scheme=${protocol.slice(0, -1)};end`;
