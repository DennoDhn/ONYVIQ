import { describe, expect, it } from 'vitest';
import { deviceOf } from '../../src/app/installEnv';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const IPHONE = (os: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)`;
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';

/** The guide must not show steps that do not exist on the device. Texts of real browsers, not real devices. */
describe('Installationshilfe erkennt den Weg', () => {
  it.each([
    [`${IPHONE('18_1')} Version/18.1 Mobile/15E148 Safari/604.1`, 'iPhone', 0, 'iPhone', 'ios-safari', 'installed'],
    [`${IPHONE('16_3')} Version/16.3 Mobile/15E148 Safari/604.1`, 'iPhone', 0, 'iPhone', 'ios-safari', 'no'],
    [`${IPHONE('18_1')} CriOS/140.0 Mobile/15E148 Safari/604.1`, 'iPhone', 0, 'iPhone', 'ios-other', 'installed'],
    [`${IPHONE('16_1')} CriOS/140.0 Mobile/15E148 Safari/604.1`, 'iPhone', 0, 'iPhone', 'in-app', 'no'],
    [`${IPHONE('18_1')} Mobile/15E148 Instagram 350.0`, 'iPhone', 0, 'iPhone', 'in-app', 'installed'],
    [`${MAC} Version/18.1 Safari/605.1.15`, 'MacIntel', 5, 'iPad', 'ios-safari', 'installed'],
    [`${MAC} Version/18.1 Safari/605.1.15`, 'MacIntel', 0, 'Mac', 'mac-safari', 'yes'],
    [`${MAC} Version/16.1 Safari/605.1.15`, 'MacIntel', 0, 'Mac', 'mac-safari-old', 'yes'],
    [`Mozilla/5.0 (Linux; Android 15; Pixel 9) ${CHROME} Mobile Safari/537.36`, 'Linux', 5, 'Android', 'android-chrome', 'yes'],
    [`Mozilla/5.0 (Linux; Android 15; SM-S921B) SamsungBrowser/27.0 ${CHROME} Mobile Safari/537.36`, 'Linux', 5, 'Android', 'android-samsung', 'yes'],
    ['Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', 'Linux', 5, 'Android', 'android-firefox', 'yes'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/140.0.0.0`, 'Win32', 0, 'Windows', 'desktop-edge', 'yes'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`, 'Win32', 0, 'Windows', 'desktop-chrome', 'yes'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Linux', 0, 'Linux', 'desktop-firefox', 'yes'],
    ['etwas ganz anderes', '', 0, 'Dieses Gerät', 'unknown', 'no'],
  ] as const)('%s', (ua, platform, touch, name, way, push) => {
    expect(deviceOf(ua, platform, touch)).toEqual({ name, way, push });
  });
});
