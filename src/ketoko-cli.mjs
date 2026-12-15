#!/usr/bin/env node
/**
 * Handler for meta/utility commands of `ketoko` CLI:
 *   list | ls | help [cmd] | status [--date ...] | completion [bash|zsh] | --version | unknown
 */

import {
  CLI_VERSION,
  findCommand,
  renderAlurGuide,
  renderCommandHelp,
  renderCommandList,
  renderCompletionScript,
  renderInputCatalog,
  runStatus,
  suggestCommand,
} from './cli-meta.mjs';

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
