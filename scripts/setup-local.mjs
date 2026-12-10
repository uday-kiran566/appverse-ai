import { copyFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  ['server/.env.example', 'server/.env'],
  ['ai-service/.env.example', 'ai-service/.env'],
];

for (const [template, target] of files) {
  const targetPath = path.join(root, target);
  try {
    await access(targetPath);
    console.log(`[AppVerse] Kept existing ${target}`);
  } catch {
    await copyFile(path.join(root, template), targetPath);
    console.log(`[AppVerse] Created ${target} from ${template}`);
  }
}

try {
  await access(path.join(root, 'client/.env'));
  console.log('[AppVerse] Kept client/.env (Firebase Web configuration is already present).');
} catch {
  await copyFile(path.join(root, 'client/.env.example'), path.join(root, 'client/.env'));
  console.log('[AppVerse] Created client/.env. Add your Firebase Web configuration before real sign-in.');
}

console.log('\nNext steps:');
console.log('1. Run npm install.');
console.log('2. Configure MySQL and Firebase Admin in server/.env when ready.');
console.log('3. Configure GEMINI_API_KEY in ai-service/.env for general Gemini chat.');
console.log('4. Install Python dependencies: python -m pip install -r ai-service/requirements.txt');
console.log('5. Run npm run dev (frontend + Express), or npm run dev:all after Python dependencies are installed.');
