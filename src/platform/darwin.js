'use strict';

const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

function listProcesses() {
  return new Promise((resolve, reject) => {
    execFile('ps', ['axo', 'pid=,comm=,args='], { maxBuffer: 1024 * 1024 }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }

      const processes = stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const match = line.match(/^(\d+)\s+(\S+)\s*(.*)$/);
          if (!match) {
            return null;
          }

          return normalizeProcess(Number(match[1]), match[2], match[3] || '');
        })
        .filter(Boolean);

      resolve(processes);
    });
  });
}

function normalizeProcess(pid, command, args) {
  return {
    pid,
    command,
    args,
    haystack: `${command} ${args}`.toLowerCase()
  };
}

function getIpcPaths() {
  const bases = [
    process.env.XDG_RUNTIME_DIR,
    process.env.TMPDIR,
    os.tmpdir(),
    '/tmp',
    '/var/tmp',
    '/usr/tmp'
  ].filter(Boolean);

  const uniqueBases = [...new Set(bases.map((base) => base.replace(/\/$/, '')))];
  const paths = [];

  for (const base of uniqueBases) {
    for (let index = 0; index < 10; index += 1) {
      paths.push(path.join(base, `discord-ipc-${index}`));
    }
  }

  return paths;
}

module.exports = {
  getIpcPaths,
  listProcesses
};
