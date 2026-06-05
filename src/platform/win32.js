'use strict';

const { execFile } = require('child_process');

const POWERSHELL_PROCESS_QUERY = [
  '$ErrorActionPreference = "Stop";',
  'Get-CimInstance Win32_Process |',
  'Select-Object ProcessId,Name,ExecutablePath,CommandLine |',
  'ConvertTo-Json -Compress'
].join(' ');

function listProcesses() {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', POWERSHELL_PROCESS_QUERY],
      { maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }

        try {
          const parsed = JSON.parse(stdout || '[]');
          const rows = Array.isArray(parsed) ? parsed : [parsed];
          const processes = rows
            .map((row) => normalizeProcess(row))
            .filter(Boolean);

          resolve(processes);
        } catch (parseError) {
          reject(parseError);
        }
      }
    );
  });
}

function normalizeProcess(row) {
  if (!row || !row.ProcessId) {
    return null;
  }

  const command = row.ExecutablePath || row.Name || '';
  const args = row.CommandLine || row.Name || '';

  return {
    pid: Number(row.ProcessId),
    command,
    args,
    haystack: `${command} ${args}`.toLowerCase()
  };
}

function getIpcPaths() {
  const paths = [];

  for (let index = 0; index < 10; index += 1) {
    paths.push(`\\\\?\\pipe\\discord-ipc-${index}`);
  }

  return paths;
}

module.exports = {
  getIpcPaths,
  listProcesses
};
