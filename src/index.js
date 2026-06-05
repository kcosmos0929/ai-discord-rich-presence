'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');
const DEFAULT_REFRESH_SECONDS = 15;
const DEFAULT_FUN_STATE_REFRESH_MINUTES = 15;
const DEFAULT_STATUS_MAX_LENGTH = 120;
const RPC_VERSION = 1;
const OPCODE_HANDSHAKE = 0;
const OPCODE_FRAME = 1;
const OPCODE_CLOSE = 2;
const OPCODE_PING = 3;
const OPCODE_PONG = 4;
const PLACEHOLDER_CLIENT_ID = 'YOUR_DISCORD_APPLICATION_CLIENT_ID';

const DEFAULT_STATES = {
  claudeDesktop: 'Claude 작업 중',
  claudeCode: 'Claude Code 작업 중',
  aiCodingSession: 'AI coding session',
  claudeAndCodex: 'Claude + Codex 페어 프로그래밍 중',
  aiCouncil: 'AI 삼자 회의 중',
  codexDesktop: 'Codex가 설계도를 펼치는 중',
  codexCli: 'Codex가 패치를 준비하는 중',
  gptDesktop: 'ChatGPT가 아이디어를 휘젓는 중',
  gptCli: 'GPT가 초안을 굴리는 중'
};

const DEFAULT_FUN_STATES = {
  claude: [
    '문맥을 데우는 중',
    '토큰을 예쁘게 접는 중',
    '생각을 가지런히 정리하는 중',
    '답변의 모서리를 다듬는 중',
    '긴 문장을 짧게 설득하는 중'
  ],
  codex: [
    '패치를 예열하는 중',
    'diff를 반짝이게 닦는 중',
    '테스트와 협상하는 중',
    '버그의 퇴근길을 안내하는 중',
    '코드 냄새를 환기하는 중'
  ],
  combined: [
    'AI 페어 세션 가동 중',
    '두 모델이 화이트보드 앞에 선 중',
    '설계와 패치가 악수하는 중',
    '문제의 가장자리를 만져보는 중',
    '생각과 코드가 같은 박자로 걷는 중'
  ],
  gpt: [
    '아이디어를 탄산수처럼 올리는 중',
    '초안을 부드럽게 반죽하는 중',
    '문장의 온도를 맞추는 중',
    '가능성의 가지를 펼치는 중',
    '생각에 작은 조명을 켜는 중'
  ]
};

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error('config.json 파일이 없습니다. config.example.json을 복사해서 config.json을 만들어 주세요.');
  }

  const rawConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const claudeClientId = rawConfig.claudeClientId || rawConfig.clientId;
  const codexClientId = rawConfig.codexClientId || '';
  const gptClientId = rawConfig.gptClientId || '';

  if (!claudeClientId || claudeClientId === PLACEHOLDER_CLIENT_ID) {
    throw new Error('config.json의 clientId 또는 claudeClientId에 Discord Developer Application Client ID를 입력해 주세요.');
  }

  if (codexClientId && codexClientId === claudeClientId) {
    throw new Error('Claude와 Codex를 따로 표시하려면 codexClientId는 clientId와 다른 Discord Application ID여야 합니다.');
  }

  if (gptClientId && [claudeClientId, codexClientId].includes(gptClientId)) {
    throw new Error('GPT를 따로 표시하려면 gptClientId는 다른 Discord Application ID와 달라야 합니다.');
  }

  return {
    refreshIntervalSeconds: DEFAULT_REFRESH_SECONDS,
    funStateRefreshMinutes: DEFAULT_FUN_STATE_REFRESH_MINUTES,
    wikiStatusPath: '',
    statusMaxLength: DEFAULT_STATUS_MAX_LENGTH,
    ...rawConfig,
    clientId: claudeClientId,
    claudeClientId,
    codexClientId,
    gptClientId,
    states: {
      ...DEFAULT_STATES,
      ...(rawConfig.states || {})
    },
    details: {
      claude: 'Claude',
      codex: 'Codex',
      gpt: 'GPT',
      combined: 'Claude + Codex',
      ...(typeof rawConfig.details === 'object' ? rawConfig.details : { combined: rawConfig.details || 'Claude' })
    },
    largeImageKeys: {
      claude: rawConfig.largeImageKey || '',
      codex: '',
      gpt: '',
      combined: rawConfig.largeImageKey || '',
      ...(rawConfig.largeImageKeys || {})
    },
    largeImageTexts: {
      claude: rawConfig.largeImageText || 'Claude',
      codex: 'Codex',
      gpt: 'GPT',
      combined: rawConfig.largeImageText || 'Claude + Codex',
      ...(rawConfig.largeImageTexts || {})
    },
    funStates: {
      claude: DEFAULT_FUN_STATES.claude,
      codex: DEFAULT_FUN_STATES.codex,
      gpt: DEFAULT_FUN_STATES.gpt,
      combined: DEFAULT_FUN_STATES.combined,
      ...(rawConfig.funStates || {})
    }
  };
}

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

          return {
            pid: Number(match[1]),
            command: match[2],
            args: match[3] || '',
            haystack: `${match[2]} ${match[3] || ''}`.toLowerCase()
          };
        })
        .filter(Boolean);

      resolve(processes);
    });
  });
}

function includesAny(value, needles) {
  return needles.some((needle) => value.includes(needle));
}

function detectEnvironment(processes) {
  return {
    hasClaudeDesktop: hasClaudeDesktop(processes),
    hasClaudeCli: hasClaudeCli(processes),
    hasCodeEditor: hasCodeEditor(processes),
    hasCodexDesktop: hasCodexDesktop(processes),
    hasCodexCli: hasCodexCli(processes),
    hasGptDesktop: hasGptDesktop(processes),
    hasGptCli: hasGptCli(processes)
  };
}

function processListWithoutSelf(processes) {
  return processes.filter((proc) => proc.pid !== process.pid);
}

function hasClaudeDesktop(processes) {
  return processes.some((process) =>
    includesAny(process.haystack, [
      '/applications/claude.app/',
      'claude.app/contents/macos/claude',
      'claude helper'
    ])
  );
}

function hasClaudeCli(processes) {
  return processes.some((process) => {
    const commandName = path.basename(process.command).toLowerCase();
    const isMacAppProcess = process.haystack.includes('.app/contents/');

    return (
      (commandName === 'claude' && !isMacAppProcess) ||
      process.haystack.includes('@anthropic-ai/claude-code') ||
      process.haystack.includes('claude-code') ||
      (process.haystack.includes('/.npm/_npx/') && process.haystack.includes('claude'))
    );
  });
}

function hasCodeEditor(processes) {
  return processes.some((process) =>
    includesAny(process.haystack, [
      '/visual studio code.app/',
      'visual studio code.app/contents/',
      '/cursor.app/',
      'cursor.app/contents/',
      'electron.app/contents/macos/electron'
    ]) && includesAny(process.haystack, ['code', 'cursor', 'visual studio code'])
  );
}

function hasCodexDesktop(processes) {
  return processes.some((process) =>
    includesAny(process.haystack, [
      '/applications/codex.app/',
      'codex.app/contents/',
      'codex helper'
    ])
  );
}

function hasCodexCli(processes) {
  return processes.some((process) => {
    const commandName = path.basename(process.command).toLowerCase();
    const isMacAppProcess = process.haystack.includes('.app/contents/');

    return (
      (commandName === 'codex' && !isMacAppProcess) ||
      process.haystack.includes('@openai/codex') ||
      process.haystack.includes('codex-cli')
    );
  });
}

function hasGptDesktop(processes) {
  return processes.some((process) =>
    includesAny(process.haystack, [
      '/applications/chatgpt.app/',
      'chatgpt.app/contents/',
      'chatgpt helper'
    ])
  );
}

function hasGptCli(processes) {
  return processes.some((process) => {
    const commandName = path.basename(process.command).toLowerCase();
    const isMacAppProcess = process.haystack.includes('.app/contents/');

    return (
      (['gpt', 'chatgpt'].includes(commandName) && !isMacAppProcess) ||
      process.haystack.includes('@openai/gpt') ||
      process.haystack.includes('chatgpt-cli')
    );
  });
}

function detectClaudeActivity(environment, states) {
  if (environment.hasCodeEditor && environment.hasClaudeCli) {
    return { key: 'aiCodingSession', state: states.aiCodingSession, profile: 'claude' };
  }

  if (environment.hasClaudeCli) {
    return { key: 'claudeCode', state: states.claudeCode, profile: 'claude' };
  }

  if (environment.hasClaudeDesktop) {
    return { key: 'claudeDesktop', state: states.claudeDesktop, profile: 'claude' };
  }

  return null;
}

function detectCodexActivity(environment, states) {
  if (environment.hasCodexCli) {
    return { key: 'codexCli', state: states.codexCli, profile: 'codex' };
  }

  if (environment.hasCodexDesktop) {
    return { key: 'codexDesktop', state: states.codexDesktop, profile: 'codex' };
  }

  return null;
}

function detectGptActivity(environment, states) {
  if (environment.hasGptCli) {
    return { key: 'gptCli', state: states.gptCli, profile: 'gpt' };
  }

  if (environment.hasGptDesktop) {
    return { key: 'gptDesktop', state: states.gptDesktop, profile: 'gpt' };
  }

  return null;
}

function detectCombinedActivity(claudeActivity, codexActivity, gptActivity, states) {
  const activeActivities = [claudeActivity, codexActivity, gptActivity].filter(Boolean);

  if (activeActivities.length >= 3) {
    return { key: 'aiCouncil', state: states.aiCouncil, profile: 'combined' };
  }

  if (claudeActivity && codexActivity) {
    return { key: 'claudeAndCodex', state: states.claudeAndCodex, profile: 'combined' };
  }

  return activeActivities[0] || null;
}

function cleanStatusLine(line) {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s*[-*+]\s+\[[ xX-]\]\s+/, '')
    .replace(/^\s*[-*+]\s+/, '')
    .replace(/^\s*\d+[.)]\s+/, '')
    .replace(/^\s*(current|doing|status|now|현재|하는 일)\s*[:：-]\s*/i, '')
    .trim();
}

function truncateForPresence(value, maxLength) {
  if (!value || value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function getStatusCandidates(config, profile) {
  // 프로필별 전용 경로 우선 (claude → wikiStatusPathClaude, codex → wikiStatusPathCodex)
  if (profile === 'claude' && config.wikiStatusPathClaude) {
    return [path.resolve(config.wikiStatusPathClaude)];
  }
  if (profile === 'codex' && config.wikiStatusPathCodex) {
    return [path.resolve(config.wikiStatusPathCodex)];
  }
  if (profile === 'gpt' && config.wikiStatusPathGpt) {
    return [path.resolve(config.wikiStatusPathGpt)];
  }
  if (config.wikiStatusPath) {
    return [path.resolve(config.wikiStatusPath)];
  }

  return [
    path.join(ROOT_DIR, 'status.md'),
    path.join(ROOT_DIR, 'status.txt'),
    path.join(ROOT_DIR, 'wiki', 'status.md'),
    path.join(ROOT_DIR, 'wiki', 'status.txt'),
    path.join(ROOT_DIR, 'docs', 'status.md'),
    path.join(ROOT_DIR, 'docs', 'status.txt')
  ];
}

function readWikiStatus(config, profile) {
  for (const statusPath of getStatusCandidates(config, profile)) {
    if (!fs.existsSync(statusPath)) {
      continue;
    }

    const lines = fs.readFileSync(statusPath, 'utf8').split(/\r?\n/);
    const currentLine = lines
      .filter((line) => /^\s*[-*+]?\s*(현재|current|doing|now|하는 일)\s*[:：-]/i.test(line))
      .map(cleanStatusLine)
      .find(Boolean);

    if (currentLine) {
      return truncateForPresence(currentLine, Number(config.statusMaxLength) || DEFAULT_STATUS_MAX_LENGTH);
    }

    const firstTask = lines
      .filter((line) => /^\s*[-*+]\s+/.test(line))
      .map(cleanStatusLine)
      .find((line) => line && !/^status\s*[:：-]/i.test(line) && !line.startsWith('---') && !line.startsWith('<!--'));

    if (firstTask) {
      return truncateForPresence(firstTask, Number(config.statusMaxLength) || DEFAULT_STATUS_MAX_LENGTH);
    }
  }

  return '';
}

function pickRandom(values, fallback) {
  if (!Array.isArray(values) || values.length === 0) {
    return fallback;
  }

  return values[Math.floor(Math.random() * values.length)] || fallback;
}

class FunStateRotator {
  constructor(config) {
    this.config = config;
    this.refreshMs = Math.max(1, Number(config.funStateRefreshMinutes) || DEFAULT_FUN_STATE_REFRESH_MINUTES) * 60 * 1000;
    this.nextRefreshAt = 0;
    this.current = {};
  }

  get(profile, fallback) {
    const now = Date.now();
    if (!this.current[profile] || now >= this.nextRefreshAt) {
      this.rotate(now);
    }

    return this.current[profile] || fallback;
  }

  rotate(now) {
    this.nextRefreshAt = now + this.refreshMs;
    for (const profile of ['claude', 'codex', 'gpt', 'combined']) {
      this.current[profile] = pickRandom(this.config.funStates[profile], DEFAULT_STATES[profile] || '');
    }
  }
}

function buildPresence(config, activity, startedAt, statusText, funState) {
  const presence = {
    details: statusText || config.details[activity.profile] || config.details.combined,
    state: funState || activity.state,
    timestamps: {
      start: Math.floor(startedAt.getTime() / 1000)
    },
    instance: false
  };

  const largeImageKey = config.largeImageKeys[activity.profile];
  if (largeImageKey) {
    presence.assets = {
      large_image: largeImageKey,
      large_text: config.largeImageTexts[activity.profile] || presence.details || activity.state
    };
  }

  return presence;
}

function encodePacket(opcode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(8);
  header.writeInt32LE(opcode, 0);
  header.writeInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function decodePackets(buffer) {
  const packets = [];
  let offset = 0;

  while (buffer.length - offset >= 8) {
    const opcode = buffer.readInt32LE(offset);
    const length = buffer.readInt32LE(offset + 4);
    const end = offset + 8 + length;

    if (buffer.length < end) {
      break;
    }

    const payload = JSON.parse(buffer.subarray(offset + 8, end).toString('utf8'));
    packets.push({ opcode, payload });
    offset = end;
  }

  return {
    packets,
    rest: buffer.subarray(offset)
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

class DiscordRpcClient {
  constructor(clientId, label) {
    this.clientId = clientId;
    this.label = label;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.pending = new Map();
    this.connected = false;
    this.readyHandler = null;
  }

  async connect() {
    const paths = getIpcPaths();
    let lastError = null;

    for (const ipcPath of paths) {
      try {
        await this.tryConnect(ipcPath);
        return;
      } catch (error) {
        lastError = error;
      }
    }

    throw new Error(`${this.label}: Discord IPC 소켓을 찾을 수 없습니다. Discord 데스크톱 앱이 실행 중인지 확인해 주세요. (${lastError.message})`);
  }

  tryConnect(ipcPath) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = net.createConnection(ipcPath);
      const done = (error) => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(readyTimeout);

        if (error) {
          socket.destroy();
          reject(error);
          return;
        }

        resolve();
      };
      const fail = (error) => done(error);
      const readyTimeout = setTimeout(() => {
        done(new Error(`${ipcPath} 연결 시간 초과`));
      }, 3000);

      this.readyHandler = (packet) => {
        if (packet.payload.evt === 'READY') {
          this.connected = true;
          this.readyHandler = null;
          done();
        }
      };

      socket.once('error', fail);
      socket.once('connect', () => {
        socket.off('error', fail);
        this.socket = socket;
        this.attachSocketHandlers();
        this.sendRaw(OPCODE_HANDSHAKE, { v: RPC_VERSION, client_id: this.clientId });
      });
    });
  }

  attachSocketHandlers() {
    this.socket.on('data', (chunk) => {
      const decoded = decodePackets(Buffer.concat([this.buffer, chunk]));
      this.buffer = decoded.rest;

      for (const packet of decoded.packets) {
        this.handlePacket(packet);
      }
    });

    this.socket.on('close', () => {
      this.connected = false;
      this.rejectPending(new Error(`${this.label}: Discord RPC 연결이 닫혔습니다.`));
    });

    this.socket.on('error', (error) => {
      this.connected = false;
      this.rejectPending(error);
      console.error(`${this.label}: Discord RPC 오류: ${error.message}`);
    });
  }

  handlePacket(packet) {
    if (packet.opcode === OPCODE_PING) {
      this.sendRaw(OPCODE_PONG, packet.payload);
      return;
    }

    if (packet.opcode === OPCODE_CLOSE) {
      this.connected = false;
      this.rejectPending(new Error(`${this.label}: Discord RPC가 종료되었습니다.`));
      return;
    }

    if (this.readyHandler) {
      this.readyHandler(packet);
    }

    const nonce = packet.payload && packet.payload.nonce;
    if (!nonce || !this.pending.has(nonce)) {
      return;
    }

    const { resolve, reject } = this.pending.get(nonce);
    this.pending.delete(nonce);

    if (packet.payload.evt === 'ERROR') {
      reject(new Error(packet.payload.data && packet.payload.data.message ? packet.payload.data.message : 'Discord RPC 명령 실패'));
      return;
    }

    resolve(packet.payload);
  }

  rejectPending(error) {
    for (const { reject } of this.pending.values()) {
      reject(error);
    }
    this.pending.clear();
  }

  sendRaw(opcode, payload) {
    this.socket.write(encodePacket(opcode, payload));
  }

  sendCommand(cmd, args) {
    if (!this.socket || !this.connected) {
      return Promise.reject(new Error(`${this.label}: Discord RPC가 연결되어 있지 않습니다.`));
    }

    const nonce = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const payload = { cmd, args, nonce };

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new Error(`${this.label}: ${cmd} 응답 시간 초과`));
      }, 5000);

      this.pending.set(nonce, {
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        }
      });

      this.sendRaw(OPCODE_FRAME, payload);
    });
  }

  setActivity(activity) {
    return this.sendCommand('SET_ACTIVITY', {
      pid: process.pid,
      activity
    });
  }

  clearActivity() {
    return this.setActivity(null);
  }
}

class PresenceSlot {
  constructor(client, config, startedAt, rotator) {
    this.client = client;
    this.config = config;
    this.startedAt = startedAt;
    this.rotator = rotator;
    this.lastActivityKey = null;
    this.lastPresenceText = null;
  }

  async update(activity, statusText) {
    if (!this.client.connected) {
      return;
    }

    if (!activity) {
      if (this.lastActivityKey !== null) {
        await this.client.clearActivity();
        this.lastActivityKey = null;
        this.lastPresenceText = null;
        console.log(`${this.client.label}: 감지 대상 없음. Rich Presence를 clear했습니다.`);
      }
      return;
    }

    const funState = this.rotator.get(activity.profile, activity.state);
    const presenceText = `${statusText || ''}|${funState}`;

    await this.client.setActivity(buildPresence(this.config, activity, this.startedAt, statusText, funState));

    if (this.lastActivityKey !== activity.key || this.lastPresenceText !== presenceText) {
      this.lastActivityKey = activity.key;
      this.lastPresenceText = presenceText;
      console.log(`${this.client.label}: Rich Presence 갱신: ${statusText || this.config.details[activity.profile]} / ${funState}`);
    }
  }

  async updatePair(claudeActivity, codexActivity, claudeStatus, codexStatus) {
    if (!this.client.connected) {
      return;
    }

    if (!claudeActivity || !codexActivity) {
      if (this.lastActivityKey !== null) {
        await this.client.clearActivity();
        this.lastActivityKey = null;
        this.lastPresenceText = null;
        console.log(`${this.client.label}: 단일 모드. combined Rich Presence clear.`);
      }
      return;
    }

    const details = claudeStatus ? `Claude: ${claudeStatus}` : 'Claude 작업 중';
    const state = codexStatus ? `Codex: ${codexStatus}` : 'Codex 작업 중';
    const presenceText = `${details}|${state}`;

    const presence = {
      details,
      state,
      timestamps: { start: Math.floor(this.startedAt.getTime() / 1000) },
      instance: false
    };

    const largeImageKey = this.config.largeImageKeys.combined;
    if (largeImageKey) {
      presence.assets = {
        large_image: largeImageKey,
        large_text: this.config.largeImageTexts.combined || 'Claude + Codex'
      };
    }

    await this.client.setActivity(presence);

    if (this.lastActivityKey !== 'pair' || this.lastPresenceText !== presenceText) {
      this.lastActivityKey = 'pair';
      this.lastPresenceText = presenceText;
      console.log(`${this.client.label}: combined Rich Presence 갱신: ${details} / ${state}`);
    }
  }

  async clear() {
    if (!this.client.connected) {
      return;
    }

    await this.client.clearActivity();
    this.lastActivityKey = null;
    this.lastPresenceText = null;
  }
}

async function connectSlots(config, startedAt) {
  const rotator = new FunStateRotator(config);
  const slots = {
    claude: null,
    codex: null,
    gpt: null,
    combined: null,
    pair: null
  };

  const claudeClient = new DiscordRpcClient(config.claudeClientId, 'Claude');
  await claudeClient.connect();

  const hasCodexClient = config.codexClientId && config.codexClientId !== PLACEHOLDER_CLIENT_ID;
  const hasGptClient = config.gptClientId && config.gptClientId !== PLACEHOLDER_CLIENT_ID;

  if (hasCodexClient || hasGptClient) {
    slots.claude = new PresenceSlot(claudeClient, config, startedAt, rotator);
  }

  if (hasCodexClient) {
    const codexClient = new DiscordRpcClient(config.codexClientId, 'Codex');
    await codexClient.connect();
    slots.codex = new PresenceSlot(codexClient, config, startedAt, rotator);
  }

  if (hasGptClient) {
    const gptClient = new DiscordRpcClient(config.gptClientId, 'GPT');
    await gptClient.connect();
    slots.gpt = new PresenceSlot(gptClient, config, startedAt, rotator);
  }

  if (hasCodexClient || hasGptClient) {
    if (hasCodexClient && config.combinedClientId && config.combinedClientId !== PLACEHOLDER_CLIENT_ID) {
      const pairClient = new DiscordRpcClient(config.combinedClientId, 'CnC');
      await pairClient.connect();
      slots.pair = new PresenceSlot(pairClient, config, startedAt, rotator);
      console.log('Discord RPC 연결됨. Claude / Codex / GPT / combined Application으로 표시합니다.');
    } else {
      console.log('Discord RPC 연결됨. Claude / Codex / GPT를 가능한 별도 Application으로 표시합니다.');
    }
    return slots;
  }

  slots.combined = new PresenceSlot(claudeClient, config, startedAt, rotator);
  console.log('Discord RPC 연결됨. Claude/Codex 상태를 하나의 Application으로 표시합니다.');
  return slots;
}

async function main() {
  const config = loadConfig();
  const refreshMs = Math.max(5, Number(config.refreshIntervalSeconds) || DEFAULT_REFRESH_SECONDS) * 1000;
  const startedAt = new Date();
  const slots = await connectSlots(config, startedAt);
  let isShuttingDown = false;

  async function clearAllPresence() {
    const activeSlots = [slots.claude, slots.codex, slots.gpt, slots.combined, slots.pair].filter(Boolean);
    await Promise.allSettled(activeSlots.map((slot) => slot.clear()));
  }

  function shutdown(signalOrReason) {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    console.log(`${signalOrReason}: Rich Presence를 정리하고 종료합니다.`);
    clearAllPresence()
      .catch((error) => {
        console.error(`종료 정리 실패: ${error.message}`);
      })
      .finally(() => {
        process.exit(0);
      });
  }

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGHUP', () => shutdown('SIGHUP'));
  process.once('uncaughtException', (error) => {
    console.error(error);
    shutdown('uncaughtException');
  });
  process.once('unhandledRejection', (reason) => {
    console.error(reason);
    shutdown('unhandledRejection');
  });

  console.log(`${refreshMs / 1000}초마다 작업 상태를 확인합니다.`);

  async function refreshPresence() {
    try {
      const processes = processListWithoutSelf(await listProcesses());
      const environment = detectEnvironment(processes);
      const claudeActivity = detectClaudeActivity(environment, config.states);
      const codexActivity = detectCodexActivity(environment, config.states);
      const gptActivity = detectGptActivity(environment, config.states);

      if (slots.claude && (slots.codex || slots.gpt)) {
        const claudeStatusText = readWikiStatus(config, 'claude');
        const codexStatusText = slots.codex ? readWikiStatus(config, 'codex') : '';
        const gptStatusText = slots.gpt ? readWikiStatus(config, 'gpt') : '';

        if (slots.pair && claudeActivity && codexActivity) {
          // Claude와 Codex가 둘 다 실행 중이고 combined Application이 있으면 CnC만 표시
          await slots.claude.update(null, null);
          if (slots.codex) await slots.codex.update(null, null);
          if (slots.gpt) await slots.gpt.update(gptActivity, gptStatusText);
          await slots.pair.updatePair(claudeActivity, codexActivity, claudeStatusText, codexStatusText);
        } else {
          await slots.claude.update(claudeActivity, claudeStatusText);
          if (slots.codex) await slots.codex.update(codexActivity, codexStatusText);
          if (slots.gpt) await slots.gpt.update(gptActivity, gptStatusText);
          if (slots.pair) await slots.pair.update(null, null);
        }
        return;
      }

      const statusText = readWikiStatus(config, 'combined');
      await slots.combined.update(detectCombinedActivity(claudeActivity, codexActivity, gptActivity, config.states), statusText);
    } catch (error) {
      console.error(`상태 갱신 실패: ${error.message}`);
    }
  }

  await refreshPresence();
  setInterval(refreshPresence, refreshMs);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
