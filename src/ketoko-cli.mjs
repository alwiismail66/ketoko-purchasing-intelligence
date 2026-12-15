#!/usr/bin/env node
/**
 * Handler for meta/utility commands of `ketoko` CLI:
 *   list | ls | help [cmd] | status [--date ...] | completion [bash|zsh] | --version | unknown
 */

import { spawn, spawnSync } from 'node:child_process';
import {
  CLI_VERSION,
  findCommand,
  renderAlurGuide,
  renderCommandHelp,
  renderCommandList,
  renderCompletionScript,
  renderInputCatalog,
  renderPromptTemplates,
  runStatus,
  suggestCommand,
} from './cli-meta.mjs';

function hasBinary(cmd) {
  const check = spawnSync('which', [cmd], { stdio: 'ignore' });
  return !check.error && check.status === 0;
}

function copyToClipboard(text) {
  const candidates = [
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
    ['xsel', ['--clipboard', '--input']],
    ['pbcopy', []],
  ];
  for (const [cmd, args] of candidates) {
    if (!hasBinary(cmd)) continue;
    try {
      // Gunakan detached + stdio ignore pada stdout/stderr agar proses daemon clipboard Linux
      // (xclip/wl-copy) tidak membuat terminal hang menunggu pipa output tertutup.
      const child = spawn(cmd, args, {
        detached: true,
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      child.stdin.end(text);
      child.unref();
      return cmd;
    } catch {
      // coba kandidat berikutnya
    }
  }
  return null;
}

async function main() {
  const [, , subcmd = 'list', ...rest] = process.argv;

  if (subcmd === '--version' || subcmd === '-v' || subcmd === 'version') {
    console.log(`ketoko v${CLI_VERSION}`);
    return;
  }

  if (subcmd === 'list' || subcmd === 'ls') {
    console.log(renderCommandList());
    return;
  }

  if (['alur', 'workflow', 'sop', 'panduan'].includes(subcmd)) {
    console.log(renderAlurGuide());
    return;
  }

  if (['input', 'inputs', 'laporan'].includes(subcmd)) {
    console.log(renderInputCatalog());
    return;
  }

  if (['prompt', 'prompts', 'ai'].includes(subcmd)) {
    let topic = '';
    let dateStr;
    let supplierName = '';
    let doCopy = false;
    let raw = false;
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '--date' && rest[i + 1]) dateStr = rest[++i].trim();
      else if ((a === '--name' || a === '--supplier') && rest[i + 1]) supplierName = rest[++i].trim();
      else if (a === '--copy' || a === '-c') doCopy = true;
      else if (a === '--raw') raw = true;
      else if (!a.startsWith('-') && !topic) topic = a.trim();
    }
    const opts = { ...(dateStr ? { dateStr } : {}), supplierName };
    console.log(renderPromptTemplates(topic, { ...opts, raw }));
    if (doCopy) {
      const plain = renderPromptTemplates(topic, { ...opts, raw: true, useColor: false });
      const used = copyToClipboard(plain);
      if (used) {
        console.error(`\n[OK] Prompt tersalin ke clipboard (via ${used}) — tinggal Ctrl+V di chat baru Antigravity!`);
      } else {
        console.error('\n[INFO] Tool clipboard (wl-copy/xclip/xsel/pbcopy) tidak ditemukan — silakan copas teks di atas.');
      }
    }
    return;
  }

  if (subcmd === 'help' || subcmd === '-h' || subcmd === '--help') {
    const target = rest[0];
    if (!target || target.startsWith('-')) {
      console.log(renderCommandList());
      return;
    }
    const detail = renderCommandHelp(target);
    if (!detail) {
      const hint = suggestCommand(target);
      console.error(`Perintah tidak dikenal: "${target}".`);
      if (hint) console.error(`Maksud Anda: ketoko help ${hint} ?`);
      console.error(`Ketik 'ketoko list' untuk melihat semua perintah.`);
      process.exit(2);
    }
    console.log(detail);
    return;
  }

  if (subcmd === 'status') {
    let dateArg;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--date' && rest[i + 1]) {
        dateArg = rest[++i].trim();
      } else if (!rest[i].startsWith('-') && !dateArg) {
        dateArg = rest[i].trim();
      }
    }
    console.log(await runStatus(dateArg));
    return;
  }

  if (subcmd === 'completion') {
    const shell = (rest[0] || 'bash').toLowerCase();
    if (shell !== 'bash' && shell !== 'zsh') {
      console.error(`Shell tidak didukung: "${shell}". Gunakan: ketoko completion bash  atau  ketoko completion zsh`);
      process.exit(2);
    }
    process.stdout.write(renderCompletionScript(shell));
    return;
  }

  // Fallback: unknown command -> suggest closest match + exit code 2
  const matched = findCommand(subcmd);
  if (matched) {
    console.log(renderCommandHelp(matched.name));
    return;
  }
  const hint = suggestCommand(subcmd);
  console.error(`Perintah tidak dikenal: "${subcmd}".`);
  if (hint) {
    console.error(`Maksud Anda: ketoko ${hint} ?`);
  }
  console.error(`Ketik 'ketoko list' untuk melihat seluruh perintah & contohnya.`);
  process.exit(2);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
