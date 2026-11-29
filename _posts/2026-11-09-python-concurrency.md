---
title: Python 동시성
description: 요청이 Uvicorn의 이벤트 루프에서 태스크가 되고, async def나 스레드 풀에서 돌다가 GIL 앞에서 줄을 서기까지, Python 서버가 요청 여러 개를 동시에 처리하는 구조를 흐름 순서로 따라간다.
date: 2026-11-09 12:00:00 +0900
series: Back to the Basic
tags: [python, gil, asyncio, fastapi, uvicorn, kubernetes]
scripts: [figures/python-concurrency.js]
---

## 요약

- Python 비동기 서버는 스레드(CPU를 받아 일을 하는 실행 줄기) 하나로 요청 여러 개를 번갈아 처리한다. 한 요청이 DB 응답을 기다리는 동안 다른 요청을 처리하는 식이다. 그래서 기다리는 동안 이 스레드를 붙잡아 두는 호출이 하나라도 있으면, 그동안 모든 요청이 멈춘다.
- FastAPI에서 비동기 표시(`async`) 없이 적은 요청 처리 함수는 따로 띄운 스레드 40개에서 돌아 이 스레드를 막지 않는다. 대신 41번째 요청은 CPU가 놀아도 줄을 선다.
- 표준 Python 프로그램 하나에서는 실행권(GIL)을 쥔 스레드 하나만 Python 코드를 실행한다. 스레드를 늘리면 기다림은 더 겹치지만 Python 계산은 빨라지지 않는다.
- CPU 여러 개를 쓰려면 Python 프로그램을 여러 개 띄운다(워커 프로세스). 쿠버네티스에서는 컨테이너마다 하나씩 띄우고, 컨테이너가 예약하는 CPU 양을 프로그램 수에 맞춘다. 워커 수를 서버 전체 CPU 수로 정하는 설정은 컨테이너 몫에 맞게 직접 바꾼다.
- GIL을 없앤 Python(free-threaded 빌드)은 스레드 하나로 돌 때 5~10% 느리다. 또 C 언어로 짠 확장 모듈이 모두 지원해야 쓸 수 있다.

## 전체 구조

프로세스는 실행 중인 프로그램 하나다. 스레드는 프로그램 안에서 CPU를 받아 실제로 일을 하는 실행 줄기다. Python 웹 서버는 요청 수백 개의 기다림을 스레드 하나로 겹치고, 실제 Python 코드 실행은 프로세스마다 한 번에 하나씩 한다.

- **Uvicorn 워커**: 요청을 받는 Python 프로세스. 안에 이벤트 루프 하나와 GIL 하나가 있다.
- **이벤트 루프**: 스레드 하나가 여러 요청을 번갈아 처리하는 반복. asyncio가 돌린다. `async`를 붙인 함수는 기다리는 자리(`await`)에서 루프에 차례를 돌려주고, 루프는 그동안 다른 요청을 이어 간다.
- **스레드 풀**: 루프 밖에 따로 띄운 스레드 묶음. `async` 없이 적은 요청 처리 함수(엔드포인트)가 여기서 돈다. FastAPI 기본값은 40칸이다.
- **GIL**: 표준 Python(CPython) 프로세스 하나에 하나 있는 실행권. 어느 스레드든 이것을 쥐어야 Python 코드를 실행한다.
- **vCPU**: 컨테이너가 받는 CPU 한 개. 프로세스 하나의 Python 코드는 GIL 때문에 이 중 하나 남짓만 쓴다.

```flow
요청 → Uvicorn 워커 → 이벤트 루프 또는 스레드 풀 → GIL → vCPU
```

화살표는 요청 하나를 처리하는 코드가 vCPU에서 돌기까지 거치는 곳이다.

1. 이벤트 루프: 요청 하나가 멈췄다 이어 가는 작업(태스크)이 되어 대기를 겹친다.
2. 엔드포인트와 스레드 풀: 동기 코드를 루프 밖으로 뺀다.
3. GIL과 스레드: 어느 스레드든 Python 코드는 GIL을 쥐어야 돈다.
4. 워커 프로세스와 CPU request: 프로세스를 나눠 vCPU를 늘린다.
5. free-threaded 빌드: GIL 없이 스레드로 vCPU를 늘린다.

## 이벤트 루프

요청 100개가 한꺼번에 들어와도 대부분은 DB나 외부 API를 기다리고 있다. Uvicorn은 요청 헤더를 다 읽으면 요청마다 태스크 하나를 만들고, 요청 100개면 태스크 100개가 루프 스레드 하나를 나눠 쓴다.

태스크는 코루틴을 감싼 것이다. 코루틴은 `async def`로 만든 함수이고, `await`에서 멈춰 차례를 이벤트 루프에 넘긴다. 루프는 한 바퀴마다 이렇게 돈다(`asyncio/base_events.py`의 `_run_once`).

1. `epoll_wait`로 소켓이 준비되기를 기다린다. epoll은 소켓 여러 개 중 데이터가 온 것만 골라 알려 주는 커널 기능이다.
2. 준비된 소켓과 시간이 된 타이머의 콜백을 ready 큐에 넣는다.
3. ready 큐의 콜백을 하나씩 차례로 실행한다. 코루틴은 다음 `await`까지 돈다.

```python
async def call(name, sec):
    await asyncio.sleep(sec)   # 외부 API 대기 대신
    return name

async def main():
    async with asyncio.TaskGroup() as tg:
        for n, s in [("A", 3), ("B", 2), ("C", 1)]:
            tg.create_task(call(n, s))
```

3초, 2초, 1초 걸리는 호출 세 개를 차례로 부르면 6초가 걸린다. 아래 그림처럼 태스크로 만들어 함께 기다리면 가장 긴 3초에 끝난다. 연결 하나를 기다리는 데 드는 것은 OS 스레드가 아니라 코루틴 객체와 epoll 등록 하나라서, 스레드 하나로 연결 수천 개를 붙잡는다.

<figure class="fig" data-figure="python-concurrency-loop">
  <figcaption>3초, 2초, 1초 걸리는 호출 세 개를 차례로와 함께 기다릴 때</figcaption>
</figure>

콜백은 하나씩 차례로 돌고, 도는 동안 루프는 1단계로 돌아가지 못한다. `async def` 안에서 `time.sleep`, `requests.get`, 동기 DB 드라이버처럼 await 없이 기다리는 함수를 부르면 그동안 다른 요청은 전부 멈춘다. 아래 그림은 요청 A를 동기 호출과 await로 차례로 처리한다. A가 DB를 200ms 기다리는 동안 10ms에 도착한 요청 B가 얼마나 밀리는지 비교한다.

<figure class="fig" data-figure="python-concurrency-blocking">
  <figcaption>async def 안의 동기 호출이 이벤트 루프를 막는 모습</figcaption>
</figure>

동기 호출이면 B는 A의 호출이 끝나는 204ms까지 194ms를 기다리고, await이면 바로 처리된다. Python은 동기 라이브러리가 많아서 계산보다 **기다림**이 루프를 막는 경우가 흔하다.

- 비동기 라이브러리로 바꾼다: `requests` 대신 `httpx.AsyncClient`, 동기 DB 드라이버 대신 asyncpg.
- 바꿀 수 없으면 `await asyncio.to_thread(func)`로 스레드에 넘긴다.
- `PYTHONASYNCIODEBUG=1`로 켜면 콜백 하나가 0.1초보다 오래 루프를 잡을 때 경고가 남는다.

## 엔드포인트와 스레드 풀

FastAPI는 루프를 막는 실수를 엔드포인트 종류로 피하게 한다. FastAPI는 ASGI 앱이고, ASGI는 이벤트 루프 위에서 도는 웹 서버와 앱 사이의 규약이다. 엔드포인트는 두 가지로 쓸 수 있고 실행되는 자리가 다르다.

- `async def`: 요청 태스크 안에서 루프 스레드가 바로 돌린다. 안에서 await 없이 기다리면 루프 전체가 멈춘다.
- `def`: FastAPI가 AnyIO 스레드 풀로 넘기고, 루프는 결과를 await한다. 동기 DB 드라이버를 써도 루프가 막히지 않는다.

```python
@app.get("/a")
async def a():
    return await db.fetch_all(query)   # 비동기 드라이버

@app.get("/b")
def b():
    return sync_db.execute(query)      # 동기 드라이버, 스레드 풀에서 실행
```

아래 그림처럼 세 경우 중 async def 안에서 동기 호출을 할 때만 요청 A가 루프를 붙잡고, 뒤따라온 B와 C가 줄을 선다.

<figure class="fig" data-figure="python-concurrency-fastapi">
  <figcaption>엔드포인트 종류에 따라 요청 A가 실행되는 자리</figcaption>
</figure>

FastAPI 문서는 await를 지원하는 라이브러리를 쓰면 `async def`, 동기 라이브러리를 쓰면 `def`, 판단이 안 서면 `def`를 권한다. 대신 스레드 풀에는 칸 수 제한이 있다.

```text
AnyIO 기본값: CapacityLimiter(40)
→ 동시에 도는 def 엔드포인트와 def 의존성은 합쳐서 40개
→ 41번째는 칸이 빌 때까지 기다린다
```

이 대기는 루프 위의 await라 루프는 막히지 않고, CPU 사용률은 낮은데 응답만 줄을 선다. 느린 동기 호출이 많다면 시작할 때 `anyio.to_thread.current_default_thread_limiter().total_tokens`를 늘린다. 칸을 늘려도 루프 스레드와 풀 스레드 40개는 같은 GIL을 차례로 쥐어야 한다.

## GIL과 스레드

CPython(python.org에서 받는 표준 구현)의 GIL(Global Interpreter Lock)은 인터프리터 전체에 걸린 락 하나다. 스레드는 이 락을 쥔 동안만 Python 코드를 실행한다. Python은 객체마다 참조 수를 세다가 0이 되면 메모리를 푸는데, 여러 스레드가 이 수를 동시에 고치면 값이 깨지기 때문이다.

GIL을 기다리는 스레드가 있으면 쥔 스레드는 약 5ms마다 GIL을 내놓는다. 이 간격(switch interval)은 목표일 뿐 보장은 아니다.

```python
>>> import sys
>>> sys.getswitchinterval()
0.005
```

스레드는 모두 OS 스레드라서 커널은 각자 다른 vCPU에 올릴 수 있다. 하지만 아래 그림처럼 GIL을 쥔 하나만 실행하고 나머지는 GIL을 기다린다.

<figure class="fig" data-figure="python-concurrency-gil">
  <figcaption>계산 스레드 4개와 GIL 하나 (5ms 간격은 늘려 그렸다)</figcaption>
</figure>

계산만 하는 프로세스는 스레드를 몇 개 띄워도 CPU 사용률이 100%(vCPU 1개) 언저리에서 멈춘다. GIL은 바이트코드 하나씩만 지켜서, 여러 바이트코드로 된 `count += 1`은 전환이 끼면 더한 1이 사라진다. 공유 값을 고치는 코드는 `threading.Lock`으로 감싼다.

그래도 스레드가 쓸모 있는 것은 기다리는 동안 GIL을 놓기 때문이다. 파일이나 소켓을 읽는 C 코드는 커널에 일을 맡기기 전에 GIL을 놓고, 돌아온 뒤 다시 잡는다. 요청 하나가 계산 5ms, DB 대기 80ms, 계산 5ms라면 GIL을 쥐는 시간은 앞뒤 10ms뿐이다. 아래 그림처럼 스레드 4개가 DB 대기를 겹치면, 스레드 하나로 360ms 걸리던 요청 4개가 105ms에 끝난다.

<figure class="fig" data-figure="python-concurrency-io">
  <figcaption>DB를 기다리는 요청 4개를 스레드 1개와 4개로 처리할 때 (시간은 대략값)</figcaption>
</figure>

- I/O 대기 위주: 스레드로 대기를 겹친다. 효과가 크다.
- Python 코드로 하는 계산: 스레드로는 빨라지지 않는다.
- GIL을 놓는 C 확장 안의 계산(`zlib` 압축, `hashlib` 해시): 스레드로도 여러 vCPU에서 돈다.

## 워커 프로세스와 CPU request

계산이 늘면 Uvicorn 프로세스 하나는 vCPU 하나 남짓에서 멈춘다. 여러 vCPU를 쓰려면 프로세스를 나눈다. 프로세스마다 인터프리터와 GIL이 따로 있어서 서로 기다리지 않는다. 아래 그림은 100ms짜리 계산 4개를 스레드 4개와 프로세스 4개로 차례로 돌린다. 둘이 끝나는 시각을 비교한다.

<figure class="fig" data-figure="python-concurrency-workers">
  <figcaption>100ms짜리 계산 4개를 스레드와 프로세스로 돌릴 때 (차례 간격은 크게 그렸다)</figcaption>
</figure>

스레드 4개는 GIL을 번갈아 쥐어 400ms에, 프로세스 4개는 vCPU 넷에서 동시에 돌아 100ms에 끝난다. 계산 총량은 같지만 프로세스는 계산을 한 줄로 세우지 않고 나란히 놓는다. 대가로 메모리가 프로세스 수만큼 들고, 프로세스 사이에 인자와 결과를 넘길 때마다 바이트로 바꿨다가 되돌린다(직렬화).

Uvicorn은 `--workers 4`처럼 워커 프로세스를 띄운다. 부모 프로세스가 연결을 받는 소켓을 열어 워커들과 나눠 쓰고, 죽은 워커를 다시 띄운다. 쿠버네티스에서는 FastAPI 문서가 컨테이너마다 Uvicorn 프로세스 하나를 두고 레플리카로 늘리라고 권한다. 이때 CPU request(파드가 노드에 예약해 두는 CPU 양)를 프로세스 수에 맞춘다. 아래 그림처럼 둘이 어긋나면 CPU가 놀거나 모자란다.

<figure class="fig" data-figure="python-concurrency-pods">
  <figcaption>워커 수와 CPU request의 조합 (Python 계산이 몰린 상황의 대략값)</figcaption>
</figure>

- 워커 1개에 request 4: Python 코드는 vCPU 하나까지만 쓴다. 나머지 3은 예약만 하고 놀아서 그만큼 다른 파드가 못 들어온다.
- 워커 4개에 request 1, limit 1: 네 프로세스가 vCPU 하나를 나눠 각자 0.25만 쓰고, limit에 걸리면 쓰로틀링(throttling)도 생긴다.

CPU 수로 크기를 정하는 기본값도 컨테이너에서 어긋난다. `os.process_cpu_count()`는 CPU limit을 보지 않아서, 64코어 노드의 request 1짜리 파드에서도 64를 돌려준다. `ProcessPoolExecutor`는 이 수만큼 프로세스를 띄우고, `asyncio.to_thread`가 쓰는 스레드 풀은 `min(32, CPU 수 + 4)`개다. 3.13 이상에서는 환경 변수로 덮어쓴다.

```yaml
env:
  - name: PYTHON_CPU_COUNT
    value: "1"
```

## free-threaded 빌드

프로세스를 나누지 않고 GIL을 끈 free-threaded 빌드도 있다(PEP 703). 3.14 이상에서 공식 지원하지만 기본 빌드는 여전히 GIL이 있는 쪽이고, `python3.14t`처럼 따로 골라 설치한다.

GIL이 지키던 참조 수는 다른 방법으로 지킨다. 객체를 만든 스레드는 싼 연산으로, 다른 스레드는 원자적(중간에 끼어들 수 없는) 연산으로 참조 수를 고친다. `None`, 작은 정수처럼 여기저기서 공유하는 객체는 참조 수를 아예 고치지 않고, list와 dict에는 객체마다 가벼운 락이 붙는다.

```text
$ python3.14t -VV           # "free-threading build"가 보이면 GIL 없는 빌드
>>> sys._is_gil_enabled()   # 지금 이 프로세스에서 GIL이 켜져 있는지
```

대가는 단일 스레드 속도와 호환성이다.

- 단일 스레드 성능: 3.14 What's New는 기본 빌드보다 5~10% 느리다고 적는다. 메모리도 더 쓴다.
- C 확장: free-threading 지원 표시가 없는 확장을 import하면 경고를 내고 GIL을 다시 켠다. 계산 스레드 4개는 다시 차례로 돈다.

GIL이 없어도 `count += 1` 경합은 그대로라 락은 직접 건다. 쓰는 C 확장(DB 드라이버, 수치 계산 라이브러리)이 모두 지원해야 워커 프로세스 대신 스레드로 vCPU 여러 개를 쓸 수 있다.

## 참고

- [CPython 소스 — Python/ceval_gil.c](https://github.com/python/cpython/blob/main/Python/ceval_gil.c)
- [Python — sys.setswitchinterval](https://docs.python.org/3/library/sys.html#sys.setswitchinterval)
- [Python — Library and Extension FAQ, Threads](https://docs.python.org/3/faq/library.html#threads)
- [Python C API — Thread states and the global interpreter lock](https://docs.python.org/3/c-api/threads.html)
- [CPython 소스 — Lib/asyncio/base_events.py](https://github.com/python/cpython/blob/main/Lib/asyncio/base_events.py)
- [Python — selectors](https://docs.python.org/3/library/selectors.html)
- [Python — asyncio Coroutines and Tasks](https://docs.python.org/3/library/asyncio-task.html)
- [Python — Developing with asyncio](https://docs.python.org/3/library/asyncio-dev.html)
- [ASGI — Introduction](https://asgi.readthedocs.io/en/latest/introduction.html)
- [Uvicorn — Settings](https://uvicorn.dev/settings/)
- [Uvicorn 소스 — protocols/http/httptools_impl.py](https://github.com/encode/uvicorn/blob/master/uvicorn/protocols/http/httptools_impl.py)
- [FastAPI — Concurrency and async / await](https://fastapi.tiangolo.com/async/)
- [Starlette — Thread Pool](https://www.starlette.dev/threadpool/)
- [AnyIO — Working with threads](https://anyio.readthedocs.io/en/stable/threads.html)
- [FastAPI — Server Workers](https://fastapi.tiangolo.com/deployment/server-workers/)
- [FastAPI — FastAPI in Containers](https://fastapi.tiangolo.com/deployment/docker/)
- [Python — concurrent.futures](https://docs.python.org/3/library/concurrent.futures.html)
- [Python — os.process_cpu_count](https://docs.python.org/3/library/os.html#os.process_cpu_count)
- [PEP 703 — Making the Global Interpreter Lock Optional in CPython](https://peps.python.org/pep-0703/)
- [PEP 779 — Criteria for supported status for free-threaded Python](https://peps.python.org/pep-0779/)
- [What's New In Python 3.14](https://docs.python.org/3/whatsnew/3.14.html)
- [Python — Python support for free threading](https://docs.python.org/3/howto/free-threading-python.html)
- 원글: [GIL, ASGI, Uvicorn(/w fastapi)](https://kimjanghyun1010.tistory.com/98), [비동기 ??? asyncio ???](https://kimjanghyun1010.tistory.com/45)
