/** Which way leads to the installed app here. Only read on this device; nothing about it is stored or sent. */

export type Way =
  | 'ios-safari'
  | 'ios-other'
  | 'in-app'
  | 'android-chrome'
  | 'android-samsung'
  | 'android-firefox'
  | 'mac-safari'
  | 'mac-safari-old'
  | 'desktop-chrome'
  | 'desktop-edge'
  | 'desktop-firefox'
  | 'unknown';

export interface Device {
  name: 'iPhone' | 'iPad' | 'Android' | 'Mac' | 'Windows' | 'Linux' | 'Dieses Gerät';
  way: Way;
  /** Messages while the app is closed: on Apple phones only as an installed app from 16.4 on. */
  push: 'yes' | 'installed' | 'no';
}

export function deviceOf(ua: string, platform = '', touchPoints = 0): Device {
  const ipad = /iPad/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
  const ios = ipad || /iPhone|iPod/.test(ua);
  const inApp = /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|; wv\)/.test(ua);
  if (ios) {
    // An iPad that asks for desktop pages names the version of Safari only.
    const [, major, minor] = /OS (\d+)_(\d+)/.exec(ua) ?? /Version\/(\d+)\.(\d+)/.exec(ua) ?? [];
    const v = Number(major ?? 0) + Number(minor ?? 0) / 100;
    const other = /CriOS|EdgiOS|FxiOS|OPT\/|DuckDuckGo|GSA\//.test(ua);
    // Before 16.4 only Safari could put a page on the home screen.
    return { name: ipad ? 'iPad' : 'iPhone', way: inApp || (other && v && v < 16.04) || /GSA\//.test(ua) ? 'in-app' : other ? 'ios-other' : 'ios-safari', push: !v || v >= 16.04 ? 'installed' : 'no' };
  }
  if (/Android/.test(ua)) return { name: 'Android', way: inApp ? 'in-app' : /SamsungBrowser/.test(ua) ? 'android-samsung' : /Firefox/.test(ua) ? 'android-firefox' : 'android-chrome', push: 'yes' };
  const name = /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : /Linux|CrOS/.test(ua) ? 'Linux' : 'Dieses Gerät';
  if (/Edg\//.test(ua)) return { name, way: 'desktop-edge', push: 'yes' };
  if (/Firefox\//.test(ua)) return { name, way: 'desktop-firefox', push: 'yes' };
  if (/Chrome\//.test(ua)) return { name, way: 'desktop-chrome', push: 'yes' };
  if (name === 'Mac' && /Safari\//.test(ua)) return { name, way: Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) >= 17 ? 'mac-safari' : 'mac-safari-old', push: 'yes' };
  return { name, way: 'unknown', push: 'no' };
}
