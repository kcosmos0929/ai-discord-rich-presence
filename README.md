# AI Discord Rich Presence

macOS와 Windows에서 Claude, Claude Code, Codex, ChatGPT/GPT 작업 상태를 Discord Rich Presence로 보여주는 작은 Node.js CLI 유틸리티입니다.

Discord 사용자 계정 토큰은 절대 사용하지 않습니다. Discord Developer Portal에서 만든 Application의 Client ID만 사용하고, 로컬 Discord 데스크톱 앱의 RPC IPC에만 연결합니다.

비공식 개인용 도구입니다. Discord, Anthropic, OpenAI, Claude, Codex, ChatGPT와 제휴하거나 공식 인증을 받은 프로젝트가 아닙니다.

## 기능

- Claude Desktop 실행 감지
- `claude` CLI 또는 Claude Code 실행 감지
- VS Code/Cursor와 `claude` CLI가 함께 실행 중이면 AI coding session으로 표시
- Codex Desktop 또는 Codex CLI 실행 감지
- ChatGPT Desktop 또는 GPT 계열 CLI 실행 감지
- Claude, Codex, GPT를 각각 별도 Discord Application으로 표시 가능
- Claude + Codex가 같이 실행 중일 때 combined Application으로 묶어서 표시 가능
- 15초마다 프로세스 상태 갱신
- 감지 대상이 꺼지면 Rich Presence clear
- 앱 종료 시 `SIGINT`, `SIGTERM`, `SIGHUP`, 예외 상황에서 Rich Presence clear
- 15분마다 랜덤한 재미있는 상태 문구로 회전
- Markdown/text status 파일에서 현재 작업을 읽어 세부 활동에 표시

## 요구사항

- macOS 또는 Windows 10/11
- Node.js 18 이상
- Discord 데스크톱 앱

브라우저에서 열린 Discord만으로는 동작하지 않습니다. Rich Presence IPC는 Discord 데스크톱 앱이 켜져 있어야 합니다.

## 설치

이 프로젝트는 외부 npm 패키지를 사용하지 않습니다.

```bash
git clone <THIS_REPOSITORY_URL>
cd presence-for-discord
```

Node.js가 없다면 설치합니다.

macOS:

```bash
brew install node
```

Windows:

1. [Node.js 공식 사이트](https://nodejs.org/)에서 LTS 버전을 설치합니다.
2. 새 PowerShell 또는 명령 프롬프트를 엽니다.
3. 아래 명령으로 설치를 확인합니다.

확인:

```bash
node --version
npm --version
```

## Discord Application 만들기

1. [Discord Developer Portal](https://discord.com/developers/applications)에 접속합니다.
2. **New Application**을 누릅니다.
3. Application 이름을 정합니다.
4. **General Information**에서 **Application ID**를 복사합니다.
5. 복사한 값을 `config.json`의 `clientId`에 넣습니다.

Application 이름은 Discord에 표시되는 이름입니다. `Claude` 같은 이름은 Discord에서 막힐 수 있습니다. 그런 경우 아래처럼 조금 바꿔 쓰면 됩니다.

```txt
Sonnet Desk
AI Workbench
Code Companion
Patch Pilot
GPT Desk
AI Session
```

## 설정

`config.example.json`을 복사해서 `config.json`을 만든 뒤 수정합니다. `config.json`은 `.gitignore`에 들어 있으므로 개인 Client ID를 넣어도 실수로 커밋되지 않습니다.

```bash
cp config.example.json config.json
```

가장 단순한 설정:

```json
{
  "clientId": "YOUR_DISCORD_APPLICATION_CLIENT_ID",
  "codexClientId": "",
  "gptClientId": "",
  "combinedClientId": ""
}
```

Client ID 의미:

- `clientId`: 기본 Application. Claude용으로 쓰는 것을 권장합니다.
- `codexClientId`: Codex를 별도 Discord 활동으로 표시하고 싶을 때 넣습니다.
- `gptClientId`: GPT/ChatGPT를 별도 Discord 활동으로 표시하고 싶을 때 넣습니다.
- `combinedClientId`: Claude + Codex가 동시에 실행 중일 때 묶어서 보여줄 별도 Application입니다.

각 Client ID는 서로 달라야 합니다. 여러 개를 따로 표시하려면 Discord Developer Portal에서 Application도 여러 개 만들어야 합니다.

## 실행

Discord 데스크톱 앱을 켠 뒤 실행합니다.

```bash
npm start
```

`npm`을 쓰지 않고 직접 실행해도 됩니다.

```bash
node src/index.js
```

OS별 실행 스크립트도 들어 있습니다.

macOS:

```bash
chmod +x run-macos.sh
./run-macos.sh
```

Windows:

```bat
run-windows.bat
```

정상 연결되면 터미널에 Discord RPC 연결 로그가 표시됩니다.

## 상태 문구 커스터마이징

`config.json`의 `states`에서 감지별 기본 문구를 바꿀 수 있습니다.

```json
{
  "states": {
    "claudeDesktop": "Claude 작업 중",
    "claudeCode": "Claude Code 작업 중",
    "aiCodingSession": "AI coding session",
    "claudeAndCodex": "Claude + Codex 페어 프로그래밍 중",
    "aiCouncil": "AI 삼자 회의 중",
    "codexDesktop": "Codex가 설계도를 펼치는 중",
    "codexCli": "Codex가 패치를 준비하는 중",
    "gptDesktop": "ChatGPT가 아이디어를 휘젓는 중",
    "gptCli": "GPT가 초안을 굴리는 중"
  }
}
```

`funStates`는 Discord Rich Presence의 상태 줄에 랜덤으로 표시됩니다. 기본적으로 15분마다 새 문구를 고릅니다.

```json
{
  "funStateRefreshMinutes": 15,
  "funStates": {
    "claude": [
      "문맥을 데우는 중",
      "토큰을 예쁘게 접는 중"
    ],
    "codex": [
      "패치를 예열하는 중",
      "diff를 반짝이게 닦는 중"
    ],
    "gpt": [
      "아이디어를 탄산수처럼 올리는 중",
      "초안을 부드럽게 반죽하는 중"
    ],
    "combined": [
      "AI 페어 세션 가동 중",
      "설계와 패치가 악수하는 중"
    ]
  }
}
```

## Status 파일 연동

Markdown 또는 텍스트 파일에서 현재 작업을 읽어 Rich Presence의 세부 활동(`details`)에 표시할 수 있습니다.

```json
{
  "wikiStatusPath": "/Users/you/Documents/My Wiki/status.md"
}
```

프로필별로 다른 status 파일을 쓰고 싶다면 아래처럼 지정합니다.

```json
{
  "wikiStatusPathClaude": "/Users/you/Documents/My Wiki/tasks/claude.md",
  "wikiStatusPathCodex": "/Users/you/Documents/My Wiki/tasks/codex.md",
  "wikiStatusPathGpt": "/Users/you/Documents/My Wiki/tasks/gpt.md"
}
```

파일에서는 맨 위의 `현재:`, `Current:`, `Doing:`, `Now:` 줄을 우선 읽습니다.

예:

```md
# Work State

- 현재: README 배포 문서 다듬는 중
- Next: 친구에게 설정 방법 공유
```

표시 예:

```txt
README 배포 문서 다듬는 중
패치를 예열하는 중
```

`wikiStatusPath`가 비어 있으면 프로젝트 폴더 안의 아래 파일을 자동으로 찾아봅니다.

```txt
status.md
status.txt
wiki/status.md
wiki/status.txt
docs/status.md
docs/status.txt
```

## Rich Presence 이미지

이미지를 쓰고 싶다면 Discord Developer Portal에서 Application을 열고 **Rich Presence > Art Assets**에 이미지를 올립니다.

업로드한 asset key를 `config.json`에 넣습니다.

```json
{
  "largeImageKeys": {
    "claude": "sonnet",
    "codex": "patch",
    "gpt": "gpt",
    "combined": "ai-session"
  }
}
```

이미지 설정은 선택 사항입니다. 비워도 동작합니다.

## 감지 방식

이 유틸리티는 운영체제별 프로세스 목록을 읽어 실행 중인 앱을 판단합니다.

- macOS: `ps axo pid=,comm=,args=`
- Windows: PowerShell `Get-CimInstance Win32_Process`

Discord RPC 연결도 OS별 경로를 사용합니다.

- macOS: `/tmp/discord-ipc-0` 계열 Unix socket
- Windows: `\\?\pipe\discord-ipc-0` 계열 named pipe

감지 대상:

- Claude Desktop
- `claude` CLI
- VS Code/Cursor + `claude` CLI
- Codex Desktop
- `codex` CLI
- ChatGPT Desktop
- `gpt`, `chatgpt`, `chatgpt-cli` 계열 CLI

브라우저에서 열린 ChatGPT 탭은 Chrome/Safari 프로세스만으로 안정적으로 구분하기 어려워 자동 감지하지 않습니다.

## 보안

- Discord 사용자 계정 토큰은 넣지 마세요.
- 이 유틸리티는 Discord Application Client ID만 사용합니다.
- Client ID는 비밀 토큰은 아니지만, 개인 설정 파일에는 들어가므로 public repo에는 커밋하지 않는 편이 깔끔합니다.
- 작업 상태는 Discord 데스크톱 앱의 로컬 RPC로만 전달됩니다.
- 외부 서버로 데이터를 전송하지 않습니다.
- status 파일에 민감한 내용을 적으면 Discord 상태로 노출될 수 있습니다.

## OS별 릴리즈 파일

GitHub Releases를 만든다면 아래처럼 OS별 압축 파일을 올리는 것을 권장합니다.

- `ai-discord-rich-presence-macos.tar.gz`
- `ai-discord-rich-presence-windows.zip`

두 파일 모두 같은 소스 코드를 담고 있지만, macOS 사용자는 `run-macos.sh`, Windows 사용자는 `run-windows.bat`로 시작할 수 있습니다.

## 문제 해결

`Discord IPC 소켓을 찾을 수 없습니다`

Discord 데스크톱 앱이 켜져 있는지 확인하세요. 브라우저 Discord만 열려 있으면 안 됩니다.

Windows에서 같은 오류가 나면 Discord 데스크톱 앱을 완전히 종료한 뒤 다시 실행해보세요. Microsoft Store 버전과 일반 설치 버전이 섞여 있으면 named pipe가 예상과 다르게 뜰 수 있습니다.

`config.json의 clientId에 ... 입력해 주세요`

`clientId`가 비어 있거나 `YOUR_DISCORD_APPLICATION_CLIENT_ID` 그대로입니다. Discord Developer Portal에서 Application ID를 복사해서 넣으세요.

상태가 안 사라집니다

터미널에서 `Ctrl+C`로 종료하면 clear를 시도합니다. 강제 종료나 시스템 종료처럼 프로세스가 정리할 시간을 받지 못한 경우 Discord 쪽에서 잠시 남아 보일 수 있습니다.

Claude/Codex/GPT를 동시에 각각 띄우고 싶습니다

각각 다른 Discord Application을 만들고 `clientId`, `codexClientId`, `gptClientId`에 서로 다른 Application ID를 넣으세요. Discord가 여러 활동을 실제 UI에 어떻게 보여줄지는 Discord 클라이언트 정책에 따라 달라질 수 있습니다.

## 라이선스

MIT
