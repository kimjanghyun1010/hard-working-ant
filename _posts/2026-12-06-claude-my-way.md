---
title: 클로드 내입맛대로 쓰기
description: Claude Code를 쓰며 따로따로 붙여 쓰는 다섯 가지를 하나씩 정리한다. 베이스 세션 복제(cbase), /q 대기열, /goal, /loop, ponytail 플러그인이 각각 어떤 문제를 풀고 어떻게 설치하는지 쓴다.
date: 2026-12-06 09:00:00 +0900
series: Claude Code
tags: [claude-code, hooks, plugin, ponytail]
scripts: [figures/claude-way.js]
hero_figure: claude-queue-overview
---

## 전체 구조

다섯 가지는 서로 묶인 기능이 아니다. 각각 다른 문제를 풀고 필요한 것만 골라 쓴다.

- **베이스 세션 복제 (cbase)**: 세션 하나를 오래 쓰면 느려지고 답이 흐려진다.
- **/q 대기열**: 작업 중에 다음 지시를 입력하면 하던 작업에 섞인다.
- **/goal**: 테스트가 통과할 때까지 "계속"을 여러 번 쳐야 한다.
- **/loop**: 배포 상태처럼 주기적으로 볼 것을 사람이 계속 물어봐야 한다.
- **ponytail**: Claude가 요청보다 많은 코드를 짓는다.

- **세션**: Claude Code를 한 번 열어 주고받은 대화 전체. `~/.claude/projects/<폴더>/<세션ID>.jsonl`에 쌓인다.
- **턴**: 지시 하나를 받고 Claude가 멈출 때까지의 한 바퀴.

## 베이스 세션 복제 (cbase)

세션 하나를 오래 쓰면 대화가 쌓여 답이 느려지고 앞의 내용이 요약되면서 답의 질도 떨어진다. 그렇다고 새로 열면 프로젝트 규칙과 구조를 처음부터 다시 읽혀야 한다.

인프라로 치면 베이스 세션은 도커 이미지다. 프로젝트 규칙과 구조를 읽혀 둔 세션을 하나 만들어 두고 일할 때마다 그 세션을 복제한 새 세션을 컨테이너처럼 띄워 쓰고 버린다.

Claude Code는 `--resume <세션ID> --fork-session`으로 이걸 한다. 저장된 대화를 그대로 불러오되 새 세션 ID로 시작해서, 복제본에서 무엇을 해도 베이스 대화는 바뀌지 않는다.

베이스 세션은 프로젝트 폴더에서 한 번만 만든다.

1. 프로젝트 폴더에서 `claude`를 연다.
2. 읽기만 시킨다. 예: "CLAUDE.md와 폴더 구조, 자주 쓰는 명령을 읽고 세 줄로 요약해. 파일은 고치지 마."
3. `/rename base`로 이름을 붙이고 나간다. 나갈 때 화면에 나오는 세션 ID를 적어 둔다.
4. 그 ID로 `~/.bashrc`에 `cbase` 함수를 넣는다.

```bash
# >>> cbase
cbase() {
  local name="${1:-task-$(date +%m%d-%H%M%S)}"
  claude --resume <베이스 세션 ID> --fork-session -n "$name" --dangerously-skip-permissions
}
# <<< cbase
```

- `--resume <ID> --fork-session`: 베이스 대화를 불러오고 새 세션 ID로 시작한다.
- `-n "$name"`: 새 세션의 이름이다. `cbase login-fix`처럼 이름을 주면 그 이름이 붙고 안 주면 `task-1206-143012`처럼 연 시각이 붙는다. `/resume` 목록에서 어느 작업이었는지 바로 보인다.
- `--dangerously-skip-permissions`: 권한 확인 없이 돈다. 사람 없이 이어 도는 작업이 권한 확인에서 멈추지 않게 하려는 것이다. 파일을 지우거나 명령을 그대로 실행하므로 격리된 개발 환경에서만 쓰고 아니면 `--permission-mode auto`로 바꾼다.
- `# >>> cbase`와 `# <<< cbase` 줄은 나중에 이 블록만 찾아 바꾸기 쉽게 둔 표시다.

그다음부터는 프로젝트 폴더에서 `cbase`로 연다. 세션은 폴더마다 따로 저장되어서 베이스를 만든 폴더에서 실행해야 찾는다.

- `cbase`를 열 때마다 베이스의 대화를 들고 새 세션이 시작된다. 설정을 다시 읽히는 턴이 없다.
- 세션이 길어지면 미련 없이 닫고 `cbase`로 새로 연다. 이어 갈 내용은 파일이나 메모리에 남긴다.
- 프로젝트 규칙이 바뀌면 베이스 세션을 새로 만들고 함수의 ID만 바꾼다.
- 대화 안에서 지금 시점을 복제하려면 `/branch`를 쓴다.

한계가 두 가지 있다.

- **복제본이 쌓인다**: `cbase`를 열 때마다 세션 파일이 하나씩 생긴다. `settings.json`의 `cleanupPeriodDays`(기본 30일)가 지나면 지워진다.
- **베이스가 낡는다**: 베이스를 만든 뒤 바뀐 파일은 베이스 대화에 없다. 큰 변경 뒤에는 베이스를 다시 만든다.

## /q 대기열

작업 중에 다음 지시를 그냥 입력하면 하던 작업 도중에 섞인다. `/q`로 넣으면 대기열에 쌓였다가 지금 턴이 끝난 뒤 하나씩 넘어간다.

<figure class="fig" data-figure="claude-queue-overview">
  <figcaption>/q 메시지가 저장되고(파랑) 턴 끝에 Claude로 넘어가는(보라) 경로</figcaption>
</figure>

로그인 버그를 고치는 도중에 "테스트도 추가해", "커밋해"를 그냥 입력하면 아래처럼 지금 작업에 바로 끼어든다.

<figure class="fig" data-figure="claude-queue-direct">
  <figcaption>그냥 입력한 지시가 작업 1 도중에 섞인다</figcaption>
</figure>

지금 작업의 방향을 고칠 때는 이게 맞다. 하지만 끝난 뒤에 할 일을 미리 넣어 둔 것이라면 작업 1이 엉뚱하게 바뀐다.

같은 두 지시를 `/q`로 넣으면 대기열에 쌓였다가 턴이 끝날 때 하나씩 넘어간다.

<figure class="fig" data-figure="claude-queue-queued">
  <figcaption>/q로 넣은 지시가 작업 1이 끝난 뒤 한 턴씩 넘어간다</figcaption>
</figure>

작업 1은 끝까지 그대로 가고 두 지시는 각자 한 턴이 된다.

훅 두 개로 만든다.

- **UserPromptSubmit 훅**: 입력이 Claude에 가기 전에 불린다. `/q`면 메시지를 `~/.claude/queue/<세션ID>.json`에 붙이고 `decision: block`을 돌려줘 Claude에는 보내지 않는다.
- **Stop 훅**: Claude가 턴을 끝내려 할 때 불린다. 대기열에서 하나를 꺼내 `decision: block`과 함께 돌려주면 Claude는 멈추지 않고 그 메시지를 다음 지시로 받는다.
- Claude가 이미 쉬고 있을 때 넣은 `/q`는 다음 Stop이 오지 않으므로 바로 통과시킨다. Stop 훅이 대기열이 빈 채로 끝나면 `.idle` 파일을 남겨 이 상태를 표시한다.

아래 스크립트가 슬래시 명령 `/q`, `/qs`와 훅 파일을 만들고 `~/.claude/settings.json`에 훅 두 개를 더한다. 이미 있는 훅은 지우지 않고 두 번 실행해도 같은 훅을 겹쳐 넣지 않는다.

```bash
#!/usr/bin/env bash
# Claude Code /q 대기열을 한 번에 설치한다.
set -e
mkdir -p ~/.claude/commands ~/.claude/hooks

cat > ~/.claude/commands/q.md <<'MD'
---
description: 턴이 끝나면 보낼 메시지를 대기열에 넣는다
argument-hint: <메시지>
---
[[QUEUE]] $ARGUMENTS
MD

cat > ~/.claude/commands/qs.md <<'MD'
---
description: 대기열에 쌓인 메시지를 본다
---
[[QUEUE_STATUS]]
MD

cat > ~/.claude/hooks/queue.py <<'PY'
#!/usr/bin/env python3
# capture(UserPromptSubmit)는 /q를 저장하고 deliver(Stop)는 턴이 끝날 때 하나씩 보낸다.
import json, os, sys

DIR = os.path.expanduser("~/.claude/queue")
MARKS = ("[[QUEUE]]", "/q ")


def path(sid, ext):
    return os.path.join(DIR, f"{sid}.{ext}")


def load(sid):
    try:
        return json.load(open(path(sid, "json"), encoding="utf-8"))
    except (OSError, ValueError):
        return []


def save(sid, items):
    os.makedirs(DIR, exist_ok=True)
    json.dump(items, open(path(sid, "json"), "w", encoding="utf-8"), ensure_ascii=False)


def reply(reason):
    print(json.dumps({"decision": "block", "reason": reason}, ensure_ascii=False))
    sys.exit(0)


event = json.load(sys.stdin)
sid = event.get("session_id", "default")
idle = path(sid, "idle")

if sys.argv[1] == "capture":
    prompt = event.get("prompt", "").strip()
    if prompt.startswith(("[[QUEUE_STATUS]]", "/qs")):
        items = load(sid)
        reply(f"대기 {len(items)}개" + "".join(f"\n- {m}" for m in items))
    mark = next((m for m in MARKS if prompt.startswith(m)), None)
    if mark and not os.path.exists(idle):
        items = load(sid) + [prompt[len(mark):].strip()]
        save(sid, items)
        reply(f"대기열에 넣었다 ({len(items)}번째)")
    if os.path.exists(idle):
        os.remove(idle)  # Claude가 쉬고 있었으면 /q도 지금 바로 보낸다
        if mark:
            print("Claude가 쉬고 있어 이 /q 메시지를 바로 보낸다.")
    sys.exit(0)

if sys.argv[1] == "deliver":
    items = load(sid)
    if not items:
        os.makedirs(DIR, exist_ok=True)
        open(idle, "w").close()  # 다음 /q는 기다리지 않고 바로 보낸다
        sys.exit(0)
    save(sid, items[1:])
    reply(f"대기열에 있던 사용자 메시지다. 이어서 처리한다: {items[0]}")
PY

python3 - <<'PY'
import json, os
p = os.path.expanduser("~/.claude/settings.json")
s = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
hooks = s.setdefault("hooks", {})
for event, mode in (("UserPromptSubmit", "capture"), ("Stop", "deliver")):
    cmd = f"PYTHONUTF8=1 python3 ~/.claude/hooks/queue.py {mode}"
    entries = hooks.setdefault(event, [])
    if not any(h.get("command") == cmd for e in entries for h in e.get("hooks", [])):
        entries.append({"hooks": [{"type": "command", "command": cmd}]})
json.dump(s, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("설치 끝. Claude Code를 다시 시작한다.")
PY
```

`PYTHONUTF8=1`은 Windows 콘솔(cp949)에서 한글이 깨지지 않게 한다. 설치 뒤 Claude Code를 다시 시작하고 작업을 하나 시킨 채 `/q 테스트`를 넣어 작업 직후 "테스트"가 이어지면 된 것이다.

대기열 메시지는 앞 작업의 결과를 보기 전에 넣은 지시다. 앞 작업이 실패해도 다음 메시지가 그대로 실행되므로 파일을 지우거나 배포하는 지시는 넣지 않는다.

## /goal

테스트가 통과할 때까지 고쳐 달라고 해도 Claude는 한 번 고치고 멈춘다. 그러면 사람이 결과를 보고 "계속"을 다시 쳐야 한다. `/goal`은 Claude Code에 들어 있는 명령이다(v2.1.139 이상). 조건을 주면 Claude가 그 조건이 맞을 때까지 턴을 이어서 돈다.

```text
/goal test/auth의 테스트가 모두 통과하고 lint가 깨끗하다
/goal          # 지금 목표, 걸린 시간, 돈 턴 수를 본다
/goal clear    # 목표를 지운다
```

- 턴이 끝날 때마다 작은 모델(기본 Haiku)이 조건과 대화를 읽고 맞음, 아직, 불가능 중 하나를 고른다.
- 판정 모델은 도구를 쓰지 않고 대화에 드러난 것만 본다. 그래서 조건은 "`npm test`가 0으로 끝난다"처럼 출력으로 확인되는 말로 쓴다.
- "20턴이 지나면 멈춘다" 같은 상한을 조건에 같이 적을 수 있다.
- 세션당 목표는 하나다. 권한 모드는 바꾸지 않으므로 사람 없이 돌리려면 auto 모드와 같이 쓴다.
- 판정 모델의 호출 비용이 본 작업 비용에 더해진다.

## /loop

배포 상태나 PR 댓글처럼 주기적으로 봐야 하는 것은 사람이 때마다 물어봐야 한다. `/loop`는 같은 지시를 주기마다 다시 돌리는 명령이다.

```text
/loop 5m 배포 상태를 확인해       # 5분마다
/loop 배포 상태를 확인해          # 간격을 Claude가 1분에서 1시간 사이로 정한다
/loop 20m /review-pr 1234         # 슬래시 명령도 돌린다
```

- 세션이 열려 있고 쉬고 있을 때만 돈다. 터미널을 닫으면 멈춘다.
- 놓친 회차는 몰아서 돌지 않는다.
- 간격을 정한 루프는 `Esc`로 멈추지 않는다. "배포 확인 루프 취소해"처럼 말로 끈다.
- 반복 작업은 만든 지 30일이 지나면 사라지고 세션당 50개까지다.

## ponytail

Claude는 요청을 받으면 넉넉하게 짓는 편이라 옵션, 추상화, 쓰지 않을 코드가 붙는다. ponytail은 코드를 쓰기 전에 더 작은 방법이 있는지 먼저 따지게 하는 플러그인이다.

ponytail은 쓰기 전에 아래 순서로 묻고 처음 성립하는 단계에서 멈춘다.

1. 꼭 있어야 하나
2. 이미 코드베이스에 있나
3. 표준 라이브러리로 되나
4. 플랫폼 기본 기능으로 되나
5. 설치된 의존성으로 되나
6. 한 줄로 되나
7. 그다음에야 동작하는 최소한의 코드를 쓴다. 분기나 반복이 있으면 작은 테스트를 하나 남긴다.

검증, 데이터 손실 처리, 보안, 접근성은 줄이지 않는다. 답의 끝에는 건너뛴 것과 확인하지 않은 위험을 한두 줄로 남긴다.

설치는 Claude Code 안에서 두 번 나눠 입력한다. 훅이 Node.js로 돌아서 `node`가 PATH에 있어야 한다.

```text
/plugin marketplace add DietrichGebert/ponytail
```

```text
/plugin install ponytail@ponytail
```

- 설치하면 `~/.claude/settings.json`의 `enabledPlugins`에 `"ponytail@ponytail": true`가 생긴다.
- 강도는 `/ponytail lite`, `/ponytail full`(기본), `/ponytail ultra`로 바꾸고 `/ponytail off`로 끈다.
- `/ponytail-review`는 지금 diff를, `/ponytail-audit`는 저장소 전체를 같은 기준으로 검토한다.

## 참고

- [Claude Code — Hooks reference](https://code.claude.com/docs/en/hooks)
- [Claude Code — Keep Claude working toward a goal](https://code.claude.com/docs/en/goal)
- [Claude Code — Run prompts on a schedule](https://code.claude.com/docs/en/scheduled-tasks)
- [Claude Code — Install and manage plugins](https://code.claude.com/docs/en/plugins/install)
- [Claude Code — CLI reference (--resume, --fork-session)](https://code.claude.com/docs/en/cli-reference)
- [ponytail](https://github.com/DietrichGebert/ponytail)
