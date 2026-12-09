import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';
const venvPython = path.join(root, 'ai-service', '.venv', windows ? 'Scripts/python.exe' : 'bin/python');
let executable = process.env.PYTHON || (windows ? 'python' : 'python3');
try {
  await access(venvPython);
  executable = venvPython;
} catch {
  // Use the user's active Python environment when no project venv exists.
}

const args = ['-m', 'uvicorn', 'app.main:app', '--app-dir', 'ai-service', '--host', '127.0.0.1', '--port', '8000', '--reload'];
const child = spawn(executable, args, { cwd: root, stdio: 'inherit', env: process.env });
child.on('error', (error) => {
  console.error(`[AppVerse AI] Could not start the Python service with ${executable}: ${error.message}`);
  console.error('Install Python dependencies with: python -m pip install -r ai-service/requirements.txt');
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  if (signal) process.exitCode = 1;
  else process.exitCode = code ?? 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
