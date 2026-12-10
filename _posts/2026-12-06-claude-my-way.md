---
title: 클로드 편하게 쓰기
description: Claude Code를 쓰며 붙여 쓰는 여섯 가지를 정리한다. /goal, /loop, /q 대기열, 베이스 세션 복제, ponytail, /subtask의 동작과 쓰는 법을 다룬다.
date: 2026-12-06 09:00:00 +0900
series: Claude Code
tags: [claude-code, hooks, plugin, ponytail, subtask]
scripts: [figures/claude-way.js, figures/claude-way-v.js]
hero_figure: claude-goal-auto
---

## /goal

테스트가 통과할 때까지 고쳐 달라고 해도 Claude는 한 번 고치고 멈춘다. 지시 하나를 받고 Claude가 멈출 때까지의 한 바퀴를 턴이라고 한다.

같은 테스트 수정을 `/goal` 없이 시킬 때와 `/goal`로 시킬 때를 비교한다. 두 그림 모두 Claude가 일하는 턴은 세 번이다.

<figure class="fig" data-figure="claude-goal-manual">
  <figcaption>턴이 끝날 때마다 사람이 결과를 보고 다시 입력해야 한다</figcaption>
</figure>

턴이 끝나면 Claude는 멈춘다. 다음 턴은 사람이 결과를 읽고 다시 입력해야 시작된다. 사람이 자리를 비우면 그동안 아무것도 돌지 않는다.

<figure class="fig" data-figure="claude-goal-auto">
  <figcaption>턴이 끝날 때마다 판정 모델이 조건을 보고 이어 갈지 정한다</figcaption>
</figure>

`/goal`은 Claude Code에 들어 있는 명령이다(v2.1.139 이상). 턴이 끝날 때마다 작은 모델(기본 Haiku)이 조건과 대화를 읽고 맞음, 아직, 불가능 중 하나를 고른다. 아직이면 Claude가 다음 턴을 이어서 돈다. 맞으면 멈춘다. 즉, 사람 입력은 처음 한 번으로 끝난다.

```text
/goal test/auth의 테스트가 모두 통과하고 lint가 깨끗하다
/goal          # 지금 목표, 걸린 시간, 돈 턴 수를 본다
/goal clear    # 목표를 지운다
```

- 판정 모델은 도구를 쓰지 않고 대화에 드러난 것만 본다. 그래서 조건은 "`npm test`가 0으로 끝난다"처럼 출력으로 확인되는 말로 쓴다.
- "20턴이 지나면 멈춘다" 같은 상한을 조건에 같이 적을 수 있다.
- 세션당 목표는 하나다. 권한 모드는 바꾸지 않으므로 사람 없이 돌리려면 auto 모드와 같이 쓴다.
- 판정 모델의 호출 비용이 본 작업 비용에 더해진다.

## /loop

배포 상태나 PR 댓글처럼 주기적으로 봐야 하는 것은 사람이 때마다 물어봐야 한다. `/loop`는 같은 지시를 주기마다 다시 돌리는 명령이다.

<figure class="fig" data-figure="claude-loop-ticks">
  <figcaption>5분마다 배포 확인이 돈다. Claude가 다른 작업 중이면 끝날 때까지 기다린다</figcaption>
</figure>

반복 작업은 Claude가 대기 중일 때만 돈다. 10분 시점처럼 다른 작업이 돌고 있으면 그 턴이 끝난 뒤에 돈다. 놓친 회차는 몰아서 돌지 않는다.

```text
/loop 5m 배포 끝났는지 확인해줘   # 5분마다
/loop 배포 끝났는지 확인해줘      # 간격을 Claude가 1분에서 1시간 사이로 정한다
/loop 20m /review-pr 1234         # 슬래시 명령도 돌린다
```

- 세션이 열려 있어야 돈다. 터미널을 닫으면 멈춘다.
- 간격을 정한 루프는 `Esc`로 멈추지 않는다. "배포 확인 루프 취소해"처럼 말로 끈다.
- 반복 작업은 만든 지 30일이 지나면 사라지고 세션당 50개까지다.

## /q Queue

Claude Code에도 대기열이 있다. Claude가 일하는 중에 입력한 메시지는 대기열에 들어간다. 다만 그 메시지는 턴이 끝날 때가 아니라 지금 돌고 있는 도구 호출 하나가 끝나는 시점에 꺼내져 진행 중인 턴에 끼어든다. 즉, 끝난 뒤에 할 일을 미리 넣어 둘 방법이 없다.

`/q`는 이 빈자리를 채우려고 직접 만드는 명령이다. 메시지를 따로 쌓아 두었다가 턴이 완전히 끝난 뒤에 하나씩 넘긴다. 훅 두 개로 만든다.

로그인 버그를 고치는 도중에 "테스트도 추가해줘", "끝나면 커밋해줘"를 그냥 입력할 때와 `/q`로 넣을 때를 비교한다.

<figure class="fig" data-figure="claude-queue-direct">
  <figcaption>그냥 입력한 지시가 버그 수정 턴 도중에 섞인다</figcaption>
</figure>

그냥 입력한 지시도 대기열에 들어가지만 파일 읽기나 수정 같은 도구 호출이 하나 끝나면 바로 꺼내져 지금 턴에 섞인다. 지금 작업의 방향을 고칠 때는 이게 맞다. 하지만 끝난 뒤에 할 일을 미리 넣은 것이라면 버그를 다 고치기 전에 커밋이 실행될 수 있다.

<figure class="fig" data-figure="claude-queue-queued">
  <figcaption>/q로 넣은 지시는 대기열에 쌓였다가 턴이 끝날 때 하나씩 넘어간다</figcaption>
</figure>

버그 수정은 끝까지 그대로 가고 두 지시는 각자 한 턴이 된다. 넣는 쪽과 꺼내는 쪽은 훅 두 개다.

- **UserPromptSubmit 훅**: 입력이 Claude에 가기 전에 불린다. `/q`면 메시지를 `~/.claude/queue/<세션ID>.json`에 붙이고 `decision: block`을 돌려줘 Claude에는 보내지 않는다.
- **Stop 훅**: Claude가 턴을 끝내려 할 때 불린다. 대기열에서 하나를 꺼내 `decision: block`과 함께 돌려주면 Claude는 멈추지 않고 그 메시지를 다음 지시로 받는다.
- Claude가 이미 대기 중일 때 넣은 `/q`는 다음 Stop이 오지 않으므로 바로 통과시킨다. Stop 훅이 대기열이 빈 채로 끝나면 `.idle` 파일을 남겨 이 상태를 표시한다.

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
echo "명령 생성: ~/.claude/commands/q.md, qs.md"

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
        os.remove(idle)  # Claude가 대기 중이었으면 /q도 지금 바로 보낸다
        if mark:
            print("Claude가 대기 중이어서 이 /q 메시지를 바로 보낸다.")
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
echo "훅 생성: ~/.claude/hooks/queue.py"

python3 - <<'PY'
import json, os
p = os.path.expanduser("~/.claude/settings.json")
s = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
hooks = s.setdefault("hooks", {})
for event, mode in (("UserPromptSubmit", "capture"), ("Stop", "deliver")):
    cmd = f"PYTHONUTF8=1 python3 ~/.claude/hooks/queue.py {mode}"
    entries = hooks.setdefault(event, [])
    if any(h.get("command") == cmd for e in entries for h in e.get("hooks", [])):
        print(f"훅 등록: {event} 이미 있음")
    else:
        entries.append({"hooks": [{"type": "command", "command": cmd}]})
        print(f"훅 등록: {event} 추가")
json.dump(s, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("설치 끝. Claude Code를 다시 시작한다.")
PY
```
{: .setup title="/q 설치 스크립트"}


`PYTHONUTF8=1`은 Windows 콘솔(cp949)에서 한글이 깨지지 않게 한다. 설치 뒤 Claude Code를 다시 시작하고 작업을 하나 시킨 채 `/q 테스트`를 넣어 작업 직후 "테스트"가 이어지면 된 것이다.

대기열 메시지는 앞 작업의 결과를 보기 전에 넣은 지시다. 앞 작업이 실패해도 다음 메시지가 그대로 실행되므로 파일을 지우거나 배포하는 지시는 넣지 않는다.

## Base Session Fork

세션은 Claude Code를 한 번 열어 주고받은 대화 전체다. 대화는 컨텍스트 창에 쌓이고 창이 차면 앞 대화가 요약된다. 세션 하나를 오래 쓰면 답이 느려지고 요약된 앞 내용은 흐려진다.

작업 네 개를 세션 하나로 이어 갈 때와 base 세션을 복제해 작업마다 새로 열 때를 비교한다. 칸 하나는 컨텍스트 창의 일부다. 회색 3칸은 프로젝트 규칙과 구조를 읽힌 대화다.

<figure class="fig" data-figure="claude-cbase-long">
  <figcaption>세션 하나로 이어 가면 대화가 계속 쌓여 창이 차고 요약된다</figcaption>
</figure>

작업마다 앞 작업의 대화를 그대로 들고 간다. 네 번째 작업에서 창이 가득 차고 앞 대화가 짧은 요약으로 줄어든다. 그렇다고 새 세션을 열면 프로젝트 규칙과 구조를 처음부터 다시 읽혀야 한다.

<figure class="fig" data-figure="claude-cbase-fork">
  <figcaption>작업마다 base 세션 파일을 복제해 같은 내용에서 시작한다</figcaption>
</figure>

인프라로 치면 base 세션은 도커 이미지다. 규칙과 구조를 읽혀 둔 세션을 하나 만들어 두고 일할 때마다 그 세션을 복제한 새 세션을 컨테이너처럼 띄워 쓰고 버린다. 작업이 몇 개든 새 세션은 base의 대화만 들고 시작하고 base 파일은 바뀌지 않는다.

Claude Code는 `--resume <세션ID> --fork-session`으로 이걸 한다. 저장된 대화를 그대로 불러오되 새 세션 ID로 시작한다. 그래서 복제본에서 무엇을 해도 base 대화는 바뀌지 않는다. 세션은 `~/.claude/projects/<폴더>/<세션ID>.jsonl`에 저장된다.

base 세션은 프로젝트 폴더에서 한 번만 만든다.

1. 프로젝트 폴더에서 `claude`를 연다.
2. 읽기만 시킨다. 예: "CLAUDE.md와 폴더 구조, 자주 쓰는 명령을 읽고 세 줄로 요약해. 파일은 고치지 마."
3. `/rename base`로 이름을 붙이고 나간다. 나갈 때 화면에 나오는 세션 ID를 적어 둔다.
4. 그 ID로 아래 설치 스크립트를 실행해 셸 함수를 넣는다.

이 함수는 Claude Code에 들어 있는 명령이 아니다. 긴 `claude --resume ... --fork-session` 명령을 짧게 부르려고 직접 만드는 alias이고 이름은 마음대로 정한다. 아래는 `cbase`로 이름을 지은 예다. 함수를 넣지 않으면 `cbase`를 쳐도 아무것도 실행되지 않는다.

```bash
#!/usr/bin/env bash
# 베이스 세션을 복제해 여는 셸 함수를 설치한다.
# 사용: bash cbase-setup.sh <베이스 세션 ID> [함수 이름, 기본 cbase]
set -e
id="$1"
fn="${2:-cbase}"
if [ -z "$id" ]; then
  echo "베이스 세션 ID를 넣어 실행한다: bash cbase-setup.sh <세션 ID> [함수 이름]"
  exit 1
fi

f=$(ls ~/.claude/projects/*/"$id".jsonl 2>/dev/null | head -1)
if [ -n "$f" ]; then
  echo "세션 확인: $f"
else
  echo "경고: $id 세션 파일을 찾지 못했다. ID를 다시 확인한다."
fi

done_any=
for rc in ~/.bashrc ~/.zshrc; do
  [ -f "$rc" ] || continue
  # 다시 실행하면 예전 블록을 지우고 새로 넣는다.
  sed -i.bak "/^# >>> $fn\$/,/^# <<< $fn\$/d" "$rc"
  cat >> "$rc" <<SH
# >>> $fn
$fn() {
  local name="\${1:-task-\$(date +%m%d-%H%M%S)}"
  claude --resume $id --fork-session -n "\$name" --dangerously-skip-permissions
}
# <<< $fn
SH
  echo "함수 추가: $rc ($fn)"
  done_any=1
done
[ -n "$done_any" ] || { echo "~/.bashrc나 ~/.zshrc가 없다. 먼저 만든 뒤 다시 실행한다."; exit 1; }

echo "설치 끝. 새 터미널을 열고 base를 만든 프로젝트 폴더에서 실행한다: $fn"
```
{: .setup title="베이스 세션 복제 설치 스크립트 (cbase-setup.sh)"}

```bash
bash cbase-setup.sh <베이스 세션 ID>          # 함수 이름은 cbase
bash cbase-setup.sh <베이스 세션 ID> cfork    # 이름을 바꿀 때
```

- `--resume <ID> --fork-session`: base 대화를 불러오고 새 세션 ID로 시작한다.
- `-n "$name"`: 새 세션의 이름이다. `cbase login-fix`처럼 이름을 주면 그 이름이 붙고 안 주면 `task-1206-143012`처럼 연 시각이 붙는다. `/resume` 목록에서 어느 작업이었는지 바로 보인다.
- `--dangerously-skip-permissions`: 권한 확인 없이 돈다. 사람 없이 이어 도는 작업이 권한 확인에서 멈추지 않게 하려는 것이다. 파일을 지우거나 명령을 그대로 실행하므로 격리된 개발 환경에서만 쓰고 아니면 `--permission-mode auto`로 바꾼다.
- `# >>> cbase`와 `# <<< cbase` 줄은 나중에 이 블록만 찾아 바꾸기 쉽게 둔 표시다.

그다음부터는 프로젝트 폴더에서 정한 이름, 여기서는 `cbase`로 연다. 세션은 폴더마다 따로 저장되어서 base를 만든 폴더에서 실행해야 찾는다.

- 세션이 길어지면 미련 없이 닫고 `cbase`로 새로 연다. 이어 갈 내용은 파일이나 메모리에 남긴다.
- 프로젝트 규칙이 바뀌면 base 세션을 새로 만들고 함수의 ID만 바꾼다.
- 대화 안에서 지금 시점을 복제하려면 `/branch`를 쓴다.

한계가 두 가지 있다.

- **복제본이 쌓인다**: `cbase`를 열 때마다 세션 파일이 하나씩 생긴다. `settings.json`의 `cleanupPeriodDays`(기본 30일)가 지나면 지워진다.
- **base가 낡는다**: base를 만든 뒤 바뀐 파일은 base 대화에 없다. 큰 변경 뒤에는 base를 다시 만든다.

## ponytail

Claude는 요청을 받으면 넉넉하게 짓는 편이라 옵션, 추상화, 쓰지 않을 코드가 붙는다. ponytail은 코드를 쓰기 전에 더 작은 방법이 있는지 먼저 따지게 하는 플러그인이다.

<figure class="fig" data-figure="claude-ponytail-ladder">
  <figcaption>요청이 위에서부터 내려가다 처음 풀리는 칸에서 멈춘다</figcaption>
</figure>

ponytail은 위 칸부터 차례로 따져 처음 성립하는 칸에서 멈춘다. 중복 제거 함수는 표준 라이브러리 칸에서 `[...new Set(arr)]` 한 줄로 끝나고 아래 칸으로 가지 않는다. 마지막 칸까지 내려와야 새 코드를 쓰고 분기나 반복이 있으면 작은 테스트를 하나 남긴다.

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

## subtask

여러 파일을 뒤지는 조사를 메인 세션이 직접 하면 읽은 내용이 전부 메인 세션의 컨텍스트 창에 쌓인다. `/subtask`는 지금까지의 대화를 그대로 복사한 subagent를 띄워 일을 맡기고 끝난 결과만 메인 세션으로 돌려받는 명령이다.

```text
/subtask 로그인 처리 흐름 정리해줘
/subtask 결제 실패 원인 찾아줘
/subtask 느린 쿼리 찾아줘
```

아래는 `/subtask`를 세 번 연달아 넣었을 때다. 칸 하나는 컨텍스트 창의 일부다. 회색 4칸은 그때까지 나눈 대화고 파란 칸은 subagent가 읽은 파일이다.

<figure class="fig" data-figure="claude-subagent-delegate">
  <figcaption>subagent 셋이 대화를 복사해 동시에 돌고 메인에는 결과만 돌아온다</figcaption>
</figure>

subagent 셋은 각자 대화 4칸을 들고 시작해 파일 세 개씩을 개별 세션에서 읽는다. 메인 세션이 셋을 직접 읽었다면 27칸이 쌓여 20칸짜리 창을 넘쳤을 일이다. 즉, 세 조사가 끝나도 메인 창은 4칸에서 7칸으로만 는다.

subagent는 백그라운드에서 돈다. 프롬프트 아래 패널에 진행이 보이고 그동안 메인 세션에서 다른 일을 계속 시킬 수 있다. 결과는 끝나는 대로 메인 대화에 메시지로 들어온다.

보통 subagent는 빈 창에서 시작한다고 알려져 있다. Claude가 스스로 띄우는 일반 subagent는 실제로 그렇다. 그래서 지금까지 정한 내용과 배경을 맡길 때마다 다시 설명해야 한다. `/subtask`는 대화를 복사해 시작하므로 "아까 말한 그 버그"처럼 앞 대화를 가리키는 지시도 그대로 통한다.

하지만 한계가 있다.

- **세부가 사라진다**: 메인은 마지막 결과만 받는다. 결과에서 빠진 내용은 다시 맡기거나 메인이 직접 읽어야 한다.
- **대화가 길면 비용도 크다**: subagent가 대화 전체를 들고 시작한다. 메인 창이 이미 가득 찬 상태라면 subagent 창도 그만큼 찬 채로 시작한다.
- **같은 폴더에서 돈다**: subagent는 메인 세션과 같은 작업 폴더에서 시작한다. 둘이 같은 파일을 동시에 고치면 서로의 수정을 덮어쓸 수 있다.

## References

- [Claude Code — Keep Claude working toward a goal](https://code.claude.com/docs/en/goal)
- [Claude Code — Run prompts on a schedule](https://code.claude.com/docs/en/scheduled-tasks)
- [Claude Code — Hooks reference](https://code.claude.com/docs/en/hooks)
- [Claude Code — CLI reference (--resume, --fork-session)](https://code.claude.com/docs/en/cli-reference)
- [Claude Code — Install and manage plugins](https://code.claude.com/docs/en/plugins/install)
- [Claude Code — Subagents](https://code.claude.com/docs/en/sub-agents)
- [ponytail](https://github.com/DietrichGebert/ponytail)
