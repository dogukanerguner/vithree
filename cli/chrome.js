// Chrome'un yeri ve GL bayrakları: CLI ile sınama koşucusu aynı listeyi kullanır.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

/** Bakılan yerler, sırayla: CHROME_PATH, sonra işletim sisteminin alışılmış kurulum yolları (Chrome, Chromium, en son Edge). */
export function chromeCandidates(env = process.env, platform = process.platform) {
  const list = [env.CHROME_PATH];
  if (platform === 'win32') {
    // Kurulum makine geneline (Program Files) ya da kullanıcıya (LOCALAPPDATA) yapılır; klasörler ortam değişkenlerinden okunur.
    const bases = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA, 'C:\\Program Files', 'C:\\Program Files (x86)'].filter(Boolean);
    for (const tail of ['Google\\Chrome\\Application\\chrome.exe', 'Chromium\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'])
      for (const base of bases) list.push(join(base, tail));
  } else if (platform === 'darwin') {
    for (const base of ['/Applications', join(homedir(), 'Applications')])
      list.push(`${base}/Google Chrome.app/Contents/MacOS/Google Chrome`, `${base}/Chromium.app/Contents/MacOS/Chromium`);
    list.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    list.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge');
  }
  return [...new Set(list.filter(Boolean))];
}

export function findChrome() {
  const found = chromeCandidates().find((p) => existsSync(p));
  if (!found) {
    const hint = process.platform === 'win32' ? ' (PowerShell: $env:CHROME_PATH = "C:\\path\\to\\chrome.exe")' : '';
    throw new Error(`Chrome not found: the pictures are drawn with it. Install Google Chrome (or Chromium or Edge), or set CHROME_PATH to the browser you have${hint}${process.env.CHROME_PATH ? `; there is nothing at CHROME_PATH=${process.env.CHROME_PATH}` : ''}.`);
  }
  return found;
}

/** GPU'suz makinelerde (CI, sunucu) yazılımsal GL: VITHREE_GL=software. ANGLE + SwiftShader üç işletim sisteminde de aynı bayraklarla açılır. */
export const softwareGL = () => process.env.VITHREE_GL === 'software';
export const SOFTWARE_GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
