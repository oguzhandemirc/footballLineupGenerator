// Bildirim sesini mobil projelere koyar: `pnpm cap:sounds` (cap:sync de çağırır).
//   resources/sounds/kadrom_whistle.wav
//     → ios/App/App/kadrom_whistle.caf          (afconvert, Xcode projesine kaynak olarak eklenir)
//     → android/app/src/main/res/raw/kadrom_whistle.wav
// Kaynak yoksa uyarı yazıp çıkar (hata vermez): bildirimler o zaman varsayılan sesle çalar.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const NAME = 'kadrom_whistle'; // server/push.js SOUND_NAME ile aynı
const src = join(root, 'resources/sounds', `${NAME}.wav`);

if (!existsSync(src)) {
  console.warn(`sounds: ${src} yok; atlandı (bildirimler varsayılan sesle çalar).`);
  process.exit(0);
}

// ---------- Android: res/raw ----------
const androidRes = join(root, 'android/app/src/main/res/raw');
if (existsSync(join(root, 'android'))) {
  mkdirSync(androidRes, { recursive: true });
  copyFileSync(src, join(androidRes, `${NAME}.wav`));
  console.log(`sounds: android/app/src/main/res/raw/${NAME}.wav`);
}

// ---------- iOS: .caf + Xcode kaynağı ----------
const iosApp = join(root, 'ios/App/App');
if (existsSync(iosApp)) {
  const caf = join(iosApp, `${NAME}.caf`);
  try {
    // iOS bildirim sesi: en çok 30 sn, doğrusal PCM / IMA4 / µLaw / aLaw.
    execFileSync('afconvert', ['-f', 'caff', '-d', 'LEI16@44100', '-c', '1', src, caf], { stdio: 'inherit' });
    console.log(`sounds: ios/App/App/${NAME}.caf`);
    addToXcode(join(root, 'ios/App/App.xcodeproj/project.pbxproj'), `${NAME}.caf`);
  } catch (e) {
    console.warn(`sounds: afconvert çalışmadı (${e.message}); iOS sesi atlandı. macOS'ta çalıştır.`);
  }
}

/** Dosyayı App grubuna ve "Copy Bundle Resources" aşamasına ekler (zaten varsa dokunmaz). */
function addToXcode(pbxPath, file) {
  let s = readFileSync(pbxPath, 'utf8');
  if (s.includes(`/* ${file} */`)) return;
  const FILE_REF = 'C0FFEE0A1B2C3D4E5F600001';
  const BUILD_FILE = 'C0FFEE0A1B2C3D4E5F600002';
  const steps = [
    [
      '/* End PBXBuildFile section */',
      `\t\t${BUILD_FILE} /* ${file} in Resources */ = {isa = PBXBuildFile; fileRef = ${FILE_REF} /* ${file} */; };\n/* End PBXBuildFile section */`,
    ],
    [
      '/* End PBXFileReference section */',
      `\t\t${FILE_REF} /* ${file} */ = {isa = PBXFileReference; lastKnownFileType = file; path = ${file}; sourceTree = "<group>"; };\n/* End PBXFileReference section */`,
    ],
    [
      '\t\t\t\t50B271D01FEDC1A000F3C39B /* public */,\n',
      `\t\t\t\t50B271D01FEDC1A000F3C39B /* public */,\n\t\t\t\t${FILE_REF} /* ${file} */,\n`,
    ],
    [
      '\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,\n',
      `\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,\n\t\t\t\t${BUILD_FILE} /* ${file} in Resources */,\n`,
    ],
  ];
  for (const [find, replace] of steps) {
    if (!s.includes(find)) {
      console.warn(`sounds: Xcode projesinde beklenen satır yok; ${file} dosyasını Xcode'da App grubuna elle ekle.`);
      return;
    }
    s = s.replace(find, replace);
  }
  writeFileSync(pbxPath, s);
  console.log(`sounds: ${file} Xcode projesine eklendi (${dirname(pbxPath)})`);
}
