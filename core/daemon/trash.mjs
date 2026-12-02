import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// 将文件或目录安全移入系统废纸篓（绝不粗暴 rm -rf！）
export async function moveToTrash(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) return { ok: true, method: 'absent' };
  const abs = path.resolve(targetPath);
  if (abs === '/' || abs === os.homedir()) {
    throw new Error('Refused to trash protected root directory');
  }
  if (process.platform === 'darwin') {
    try {
      await execFileAsync(
        'osascript',
        ['-e', 'on run argv', '-e', 'tell application "Finder" to delete (POSIX file (item 1 of argv) as alias)', '-e', 'end run', abs],
        { timeout: 15000 }
      );
      if (!fs.existsSync(abs)) return { ok: true, method: 'finder-trash' };
    } catch {}
    // 兜底：直接原子移动到 ~/.Trash
    const trashDir = path.join(os.homedir(), '.Trash');
    fs.mkdirSync(trashDir, { recursive: true });
    let dest = path.join(trashDir, path.basename(abs));
    if (fs.existsSync(dest)) {
      dest = path.join(trashDir, `${path.basename(abs)}-${randomUUID()}`);
    }
    fs.renameSync(abs, dest);
    return { ok: true, method: 'trash-move', dest };
  }
  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('${abs.replace(/'/g, "''")}', 'OnlyErrorDialogs', 'SendToRecycleBin')`
      ],
      { timeout: 15000 }
    );
    return { ok: true, method: 'recycle-bin' };
  }
  const xdg = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'Trash');
  const files = path.join(xdg, 'files');
  const info = path.join(xdg, 'info');
  fs.mkdirSync(files, { recursive: true, mode: 0o700 });
  fs.mkdirSync(info, { recursive: true, mode: 0o700 });
  const name = randomUUID();
  const meta = path.join(info, name + '.trashinfo');
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  fs.writeFileSync(meta, `[Trash Info]\nPath=${abs.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${localTime}\n`, { flag: 'wx', mode: 0o600 });
  try {
    fs.renameSync(abs, path.join(files, name));
  } catch (error) {
    fs.unlinkSync(meta);
    throw error;
  }
  return { ok: true, method: 'xdg-trash', dest: path.join(files, name) };
}
