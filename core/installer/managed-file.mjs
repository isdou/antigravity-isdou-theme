import fs from 'node:fs';

// The first receipt owns the change across reinstalls. Keep user settings private.
export function writeManagedFile(file, original, installed) {
  const receipt = file + '.isdou-theme-install.json';
  if (original === installed) return;
  try {
    fs.writeFileSync(receipt, JSON.stringify({ original, installed }), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const first = JSON.parse(fs.readFileSync(receipt, 'utf8'));
    if (first.installed !== installed) return; // Preserve edits made since installation.
  }
  fs.writeFileSync(file, installed, { encoding: 'utf8', mode: 0o600 });
}

export function restoreManagedFile(file, merge) {
  const receipt = file + '.isdou-theme-install.json';
  if (!fs.existsSync(receipt)) return false;
  const { original, installed } = JSON.parse(fs.readFileSync(receipt, 'utf8'));
  if (typeof installed !== 'string' || (original !== null && typeof original !== 'string')) {
    throw new Error('Invalid installation receipt: ' + receipt);
  }
  if (fs.existsSync(file)) {
    const current = fs.readFileSync(file, 'utf8');
    const restored = current === installed ? original : merge(current, original, installed);
    if (restored === null) fs.unlinkSync(file);
    else if (restored !== current) fs.writeFileSync(file, restored, 'utf8');
  }
  fs.unlinkSync(receipt);
  return true;
}
