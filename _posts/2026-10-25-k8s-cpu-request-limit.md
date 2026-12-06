---
title: CPU 이해하기
description: 쿠버네티스의 Node.js API 서버에서 요청의 계산이 vCPU에 오르기까지를 이벤트 루프, 실행 대기열, 스케줄러와 request, 쿼터와 limit, vCPU와 코어의 다섯 단계로 따라간다. CPU 사용률이 낮은데 응답이 느려지는 이유와 limit 빼기, Guaranteed QoS, ELU 기반 HPA 대안을 정리한다.
date: 2026-10-25 12:00:00 +0900
series: Back to the Basic
tags: [cpu, kubernetes, cgroup, linux, nodejs]
scripts: [figures/cpu.js]
hero_figure: cpu-overview
---

## 전체 구조

쿠버네티스에 띄운 Node.js API 서버는 CPU 사용률 그래프가 낮은데도 응답이 느려질 수 있다. 요청 하나의 계산이 CPU에 오르기까지 기다리거나 멈추는 단계가 여럿 있는데 사용률 그래프에는 이 시간이 잘 드러나지 않기 때문이다. 아래 그림이 그 전체 경로다.

<figure class="fig" data-figure="cpu-overview">
  <figcaption>요청의 계산이 vCPU에 오르기까지 지나는 다섯 단계. 점선은 request와 limit이 적히는 경로다.</figcaption>
</figure>

1. 요청이 파드에 닿으면 Node.js의 메인 스레드가 이벤트 루프에서 깨어난다.
2. 실행할 일이 생긴 스레드는 커널의 실행 대기열에 선다.
3. 스케줄러가 컨테이너의 cgroup에 적힌 weight(request)를 따라 다음 스레드를 고른다.
4. 컨테이너의 쿼터(limit)가 남았는지 본다. 바닥났으면 주기가 끝날 때까지 멈춘다.
5. 스레드가 vCPU에 올라 명령을 실행한다.

점선은 kubelet이 request와 limit을 cgroup 파일에 적는 경로다. 회색 화살표는 GC 같은 헬퍼 스레드도 같은 대기열에 선다는 뜻이다.

등장하는 구성 요소는 이렇다.

- **스레드**: 운영체제가 CPU에 올려 명령을 실행하는 단위.
- **노드와 파드**: 노드는 서버 한 대, 파드는 컨테이너를 묶은 실행 단위.
- **커널**: 운영체제의 중심부. 스레드에 CPU 시간을 나눠 준다.
- **cgroup**: 컨테이너 하나의 스레드를 묶는 리눅스 기능. 스케줄러는 이 묶음 단위로 CPU 시간을 나눈다.
- **vCPU**: 운영체제가 보는 논리 CPU. 한 순간에 스레드 하나의 명령만 실행한다.

예시 값은 이렇다.

```text
노드     vCPU 12개 (코어 6개 × 하이퍼스레딩 2)
파드     Node.js API 서버, request 500m, limit 1000m
요청     응답까지 100ms, 그중 CPU를 쓰는 시간 14ms
```

## ① 이벤트 루프

요청이 소켓에 닿으면 기다리던 메인 스레드가 깨어나 콜백을 실행한다. 요청 하나가 들어와 응답이 나가기까지 100ms가 걸려도 아래 그림처럼 CPU가 일한 시간은 요청을 읽고 응답을 만드는 처음과 끝의 십여 ms뿐이다. 나머지는 DB 응답을 기다린 시간이다.

<figure class="fig" data-figure="cpu-os-threads">
  <figcaption>요청 하나가 CPU를 쓰는 시간과 DB를 기다리는 시간</figcaption>
</figure>

연결 1만 개에 스레드를 하나씩 두면 스레드 1만 개를 번갈아 돌리는 비용이 커진다. Node.js는 JS를 메인 스레드 하나에서만 돌리고 기다림은 커널에 맡긴다. 메인 스레드는 이벤트 루프(event loop)를 돈다. 준비된 일을 꺼내 콜백을 부르고 다시 기다리는 반복이다. 콜백은 일이 끝나면 부르라고 맡겨 둔 함수다.

기다림은 epoll이 맡는다. epoll은 소켓(네트워크 연결 하나의 끝점) 여러 개를 한꺼번에 지켜보는 리눅스 기능이고 메인 스레드는 `epoll_wait` 한 번으로 준비된 소켓이 생길 때까지 대기한다.

보통 Node.js는 싱글 스레드라고 생각하지만 프로세스에는 메인 말고도 스레드가 있다.

- 메인 스레드 1개: JS 실행과 이벤트 루프, 네트워크 I/O
- libuv 스레드 풀 기본 4개: 파일 읽기와 쓰기, `dns.lookup`, `crypto`, `zlib`. libuv는 Node가 OS의 I/O를 다루는 데 쓰는 C 라이브러리다.
- V8 헬퍼 스레드 기본 4개: GC(가비지 컬렉션, 안 쓰는 메모리를 찾아 비우는 일)와 JIT 컴파일(자주 도는 코드를 기계어로 바꾸는 일). V8은 JS를 기계어로 바꿔 실행하는 엔진이다.
- `worker_threads`: CPU를 오래 쓰는 JS를 따로 돌릴 때만

이 스레드 위로 일이 지나가는 경로는 세 가지다. 그림의 번호가 아래 목록의 번호다.

<figure class="fig" data-figure="cpu-node-arch" data-path="net">
  <figcaption>DB 쿼리 한 건: 네트워크는 메인 스레드가 epoll로 기다린다</figcaption>
</figure>

1. JS가 쿼리를 보내면 C++ 바인딩(JS에서 C++ 함수를 부르게 해 주는 코드)이 받는다.
2. 바인딩이 `write(21)`로 소켓에 쿼리를 쓰고 기다리지 않고 바로 돌아온다.
3. 이벤트 루프가 `epoll_wait`를 부르고 대기한다. 대기하는 동안 메인 스레드는 CPU를 쓰지 않는다.
4. 응답이 오면 커널이 소켓(fd 21)을 준비됨으로 올린다.
5. epoll이 대기 중인 메인 스레드를 깨운다.
6. 이벤트 루프가 V8에서 콜백을 실행한다.

<figure class="fig" data-figure="cpu-node-arch" data-path="file">
  <figcaption>파일 읽기: 스레드 풀의 워커가 대신 기다린다</figcaption>
</figure>

1. JS가 `fs.readFile`을 부른다.
2. 바인딩이 일을 libuv 스레드 풀에 넘긴다. 일반 파일은 epoll로 기다릴 수 없기 때문이다.
3. 워커 하나가 블로킹 `read`로 파일을 읽는다. 읽기가 끝날 때까지 이 워커는 다른 일을 못 한다.
4. 다 읽으면 워커가 epoll이 지켜보는 신호로 완료를 알린다.
5. epoll이 메인 스레드를 깨운다.
6. 이벤트 루프가 콜백을 실행한다.

<figure class="fig" data-figure="cpu-node-arch" data-path="gc">
  <figcaption>GC와 JIT: 메인 스레드 옆에서 따로 돈다</figcaption>
</figure>

1. 메인 스레드가 JS를 도는 동안 V8 헬퍼 스레드가 더 쓰지 않는 메모리를 찾는다(GC).
2. 자주 도는 코드는 다른 헬퍼 스레드가 기계어로 바꾼다(JIT 컴파일).

즉, JS를 도는 스레드는 하나여도 프로세스는 같은 시각에 CPU를 1개보다 더 쓸 수 있다.

같은 DB 쿼리를 시간 순서로 놓으면 메인 스레드가 일하는 구간은 처음과 끝뿐이다. 대기하는 동안에는 CPU를 쓰지 않고 다른 요청의 콜백을 돈다.

<figure class="fig" data-figure="cpu-request-flow">
  <figcaption>쿼리 한 건 동안 JS 스레드가 일하는 구간</figcaption>
</figure>

반대로 콜백 하나가 CPU를 오래 잡으면 나머지는 전부 멈춘다. 대기 1만 건은 커널이 맡지만 준비된 결과는 메인 스레드 하나가 처리한다. 아래 그림은 무거운 요청 A를 통째로 계산할 때와 5ms씩 쪼갤 때 3ms에 도착한 요청 B가 기다리는 시간을 비교한다.

<figure class="fig" data-figure="cpu-eventloop">
  <figcaption>같은 계산 A를 통째로 돌릴 때와 5ms씩 쪼갤 때 B가 기다리는 시간</figcaption>
</figure>

통째로 계산하면 B는 37ms를 기다리고 5ms씩 쪼개면 2ms만 기다린다. 조각 사이마다 이벤트 루프가 한 바퀴 돌아 B의 콜백을 먼저 처리하기 때문이다. 일의 총량은 같아서 A가 끝나는 시각은 거의 같다.

```text
setImmediate(나머지)     다음 바퀴로 미룬다 → 사이에 B가 돈다
process.nextTick(나머지) 같은 차례 안에서 바로 이어진다 → B가 끼지 못한다
```

계산이 복잡하면 `worker_threads`로 뺀다. API 서버에서 이런 계산은 대부분 JSON 변환이고 응답이 10KB에서 1MB가 되면 변환 CPU도 약 100배 든다.

깨어난 메인 스레드가 콜백을 돌려면 CPU가 필요하다. 다음 단계는 CPU를 기다리는 줄이다.

## ② 실행 대기열

실행할 일이 생긴 스레드는 바로 CPU에 오르지 못하고 커널의 **실행 대기열**에 선다. 실행할 수 있는 스레드가 vCPU보다 많으면 남는 스레드는 이 대기열에서 차례를 기다린다.

vCPU 12개는 한 순간에 돌릴 수 있는 스레드의 최대 수다. 서버에 떠 있는 스레드 수는 이와 따로다. vCPU 12개인 PC에서 `/proc/loadavg`를 읽으면 넷째 값이 "실행 중이거나 실행 차례를 기다리는 스레드 / 전체 스레드"다.

```text
$ cat /proc/loadavg
1.78 1.64 1.52 1/717 2051240
```

스레드 717개가 떠 있지만 그 순간 CPU에 올라 있거나 차례를 기다린 스레드는 1개다. 나머지 716개는 네트워크 응답, 디스크, 타이머를 기다리며 CPU에서 내려가 있다.

<figure class="fig" data-figure="cpu-threads-grid">
  <figcaption>점 하나가 스레드 하나다. 717개 가운데 그 순간 CPU에 오른 것은 1개다.</figcaption>
</figure>

보통 떠 있는 스레드가 많으면 CPU가 바쁘다고 생각하지만 CPU를 두고 다투는 것은 실행 대기열에 선 스레드뿐이다. ①에서 본 것처럼 스레드는 대부분의 시간을 기다리며 보낸다.

```flow
요청 → 스레드 → 실행 대기열 → 스케줄러 → vCPU
```

<figure class="fig" data-figure="cpu-runqueue" data-scene="1">
  <figcaption>스레드 1이 vCPU에서 돌고 나머지는 대기열에서 기다린다</figcaption>
</figure>

스레드 717개는 vCPU 12개를 시간으로 나눠 쓴다. vCPU 하나는 한 순간에 스레드 하나의 명령만 실행한다. 코어를 반으로 쪼개 두 스레드에 나눠 주는 회로는 없다.

<figure class="fig" data-figure="cpu-runqueue" data-scene="2">
  <figcaption>스레드 1이 받은 시간을 다 쓰고 대기열 끝으로 가고 2가 오른다</figcaption>
</figure>

커널은 일정 간격으로 오는 타이머 신호에 맞춰 다음 스레드를 고른다. 바꿀 때는 지금 스레드의 상태를 메모리에 저장하고 다음 스레드의 상태를 불러온다. 이 교체를 컨텍스트 스위칭(context switching)이라 하고 한 번에 수 µs가 걸린다.

<figure class="fig" data-figure="cpu-runqueue" data-scene="3">
  <figcaption>스레드 2가 DB 응답을 기다리러 내려가고 3이 오른다</figcaption>
</figure>

스레드가 대기에 들어가는 순간에도 커널은 다음 스레드를 고른다. 응답을 기다리는 스레드는 대기열에도 서지 않아서 CPU를 두고 다투지 않는다.

<figure class="fig" data-figure="cpu-runqueue" data-scene="4">
  <figcaption>스레드 5가 기다리던 응답이 와서 대기열 끝에 선다</figcaption>
</figure>

기다리던 응답이 와도 스레드는 바로 vCPU에 오르지 않는다. 대기열 끝에 서서 앞의 스레드들이 차례를 쓸 때까지 기다린다.

<figure class="fig" data-figure="cpu-runqueue" data-scene="5">
  <figcaption>스레드 3이 받은 시간을 다 쓰고 대기열 끝으로 가고 4가 오른다</figcaption>
</figure>

API 서버는 대개 요청의 십여 ms 계산 구간에 CPU를 바로 받지 못하고 이 대기열에서 기다릴 때 CPU 때문에 느려진다. 앞에 선 스레드가 많을수록 그 기다림이 길어진다.

<figure class="fig" data-figure="cpu-runqueue" data-scene="6">
  <figcaption>스레드 2의 응답도 와서 대기열 끝에 선다</figcaption>
</figure>

응답이 돌아온 스레드가 쌓이면 대기열이 길어진다. 대기열에서 누가 먼저 나갈지는 다음 단계의 스케줄러가 정한다.

## ③ 스케줄러와 request

대기열에서 누구를 다음에 돌릴지는 커널의 스케줄러가 정한다. 스케줄러는 스레드마다 가상 실행 시간을 쌓아 덜 쌓인 쪽에 먼저 차례를 준다. 가상 실행 시간은 실제로 쓴 시간을 weight(가중치)로 나눈 값이다. 그래서 weight가 두 배인 스레드는 차례를 두 배 자주 받는다. 한 번에 주는 시간은 8코어 이상이면 약 3ms다.

쿠버네티스에서는 이 weight를 설정으로 정한다. 컨테이너마다 거는 CPU 값은 둘이다.

- **request**: 최소 사용을 보장하는 수치
- **limit**: 쓸 수 있는 CPU의 상한선

쿠버네티스의 CPU 1은 vCPU 하나의 시간이고 m은 1000분의 1이다. 그래서 CPU 500m은 "vCPU 하나를 100ms 중 50ms 동안 쓴다"는 시간 약속이다.

request 500m은 노드 관리 프로그램 kubelet과 컨테이너를 실제로 띄우는 런타임(runc)을 거쳐 컨테이너의 cgroup 파일에 적힌다. 아래 그림은 이 값이 커널까지 내려가는 경로다.

<figure class="fig" data-figure="cpu-cgroup-path">
  <figcaption>request와 limit이 커널의 스케줄러까지 가는 경로</figcaption>
</figure>

1. kubelet이 자기 노드에 배정된 파드의 스펙을 API 서버에서 받아 온다.
2. kubelet이 request와 limit을 cgroup 값으로 바꿔 런타임에 넘긴다.
3. runc가 `/sys/fs/cgroup` 아래 컨테이너 디렉터리의 `cpu.weight`와 `cpu.max` 파일에 값을 쓴다.
4. 커널 스케줄러는 다음 스레드를 고를 때 그 스레드가 속한 cgroup의 weight와 쿼터를 따른다.
5. 고른 스레드를 vCPU에 올린다.

```text
cgroup v1: cpu.shares = 512   (CPU 1개 = 1024)
cgroup v2: cpu.weight = 59
```

보통 request 500m이면 0.5코어만 쓴다고 생각하지만 CPU가 남으면 weight는 아무 제한이 없다. 노드가 꽉 찼을 때만 그 비율대로 나눠 받는다. 파드를 둘 노드를 고르는 kube-scheduler는 파드의 request 합이 노드의 할당 가능 CPU(allocatable)를 넘지 않게 배치한다. 그래서 경합이 나도 각 파드는 적어도 request만큼 받는다.

아래 그림은 vCPU 1개를 request 500m인 서버 A와 B가 나눠 쓰는 장면이다. B는 800m을 원하고 A는 200m에서 500m까지 늘어난다.

<figure class="fig" data-figure="cpu-share">
  <figcaption>100ms마다 A가 늘수록 B가 빌려 쓰던 CPU가 줄어든다</figcaption>
</figure>

A가 덜 쓰는 동안 B는 request를 넘겨 800m까지 쓴다. A가 늘면 B는 빌린 만큼 밀려나고 A가 request 500m을 다 쓰면 B도 자기 request 500m까지 내려간다. 그래도 B가 500m 아래로 밀리지는 않는다.

B가 CPU를 덜 받아도 limit에 닿지 않았으니 멈추지는 않는다. 대신 B의 스레드가 실행 대기열에서 차례를 기다리는 시간이 늘어난다. 그만큼 B의 응답이 느려진다.

request는 최소 사용을 보장하는 수치라 실제 사용량을 재서 잡는다.

- 요청이 몇 ms 안에 끝나는 API 서버: 바쁜 시간대 사용량의 상위 5% 값(p95)
- 연결을 유지한 채 계속 계산하는 스트림: 연결 하나가 꾸준히 쓰는 양 × 연결 수. 연결 하나가 vCPU의 30%를 쓰면 vCPU 하나에 3개, 여유를 두면 2개다.

스케줄러가 고른 스레드도 바로 CPU에 오르지는 않는다. 다음 단계에서 limit을 확인한다.

## ④ 쿼터와 limit

limit은 스케줄러와 별개인 대역폭 제어(CFS bandwidth control)가 맡는다. limit 1000m은 "vCPU 하나"가 아니라 "100ms마다 100ms어치"다. 스레드 둘이 vCPU 두 개에서 같이 돌면 50ms 만에 다 쓰고 나머지 50ms 동안 멈춘다.

- `cfs_period_us`: 시간을 나누는 주기. 기본 100ms
- `cfs_quota_us`: 한 주기 동안 컨테이너 전체가 쓸 수 있는 CPU 시간(쿼터). limit 500m이면 50ms

```flow
요청 → 스레드 → 실행 대기열 → 스케줄러(request) → 쿼터(limit) → vCPU
```

<figure class="fig" data-figure="cpu-cfs">
  <figcaption>limit 500m: 주기마다 쿼터 50ms를 쓰고 나머지는 멈춘다</figcaption>
</figure>

쿼터가 바닥나면 노드 CPU가 남아 있어도 그 컨테이너의 스레드는 주기가 끝날 때까지 실행되지 않는다. 이 대기를 쓰로틀링(throttling)이라 하고 쿼터는 다음 주기에 다시 찬다.

쓰로틀이 걸리면 그 컨테이너의 스레드가 남은 시간 동안 아예 CPU에 오르지 못한다. CPU 속도는 그대로이고 그사이 코어는 다른 스레드를 돌리거나 쉰다.

limit을 넉넉히 주면 되지 않나 싶지만 쿼터는 평균이 아니라 100ms 단위로 잰다. 평균 사용률이 limit의 40%여도 요청이 몰리는 100ms 안에서는 쿼터가 바닥난다. 아래 그림은 같은 요청이 몰릴 때 limit 1000m과 limit 없음에서 일이 끝나는 시각을 비교한다.

<figure class="fig" data-figure="cpu-burst">
  <figcaption>같은 요청이 몰릴 때 limit 1000m과 limit 없음에서 쓰는 vCPU 수</figcaption>
</figure>

같은 일이 limit 1000m에서는 130ms, limit 없이는 80ms에 끝난다. 50ms 차이는 쿼터를 다 쓰고 다음 주기를 기다린 시간이다.

쓰로틀은 컨테이너의 `cpu.stat`에 남는다. 아래는 vCPU 12개 노드에서 읽은 값이다. Docker `--cpus=1`로 컨테이너를 띄우고 계산만 하는 스레드 2개를 20초 돌렸다. `--cpus=1`은 limit 1000m과 같은 설정이다.

```text
$ cat /sys/fs/cgroup/cpu.stat
usage_usec 20103209
nr_periods 201
nr_throttled 200
throttled_usec 22365968
```

201번의 주기 중 200번이 쿼터를 다 써서 멈췄고 20초 동안 쓴 CPU는 정확히 1코어 × 20초다.

보통 싱글 스레드인 Node.js에는 limit 1000m이면 충분하다고 생각하지만 쓰로틀이 걸린다. ①의 JSON 변환이 만든 객체를 치우는 GC가 V8 헬퍼 스레드에서 메인 스레드와 같은 시각에 돈다. 두 스레드의 시간이 한 쿼터를 나눠 쓴다.

<figure class="fig" data-figure="cpu-node-limit">
  <figcaption>limit 1000m에서 JS 메인과 GC가 쿼터를 나눠 쓰는 100ms</figcaption>
</figure>

쿼터가 남은 스레드는 마지막 단계에서 vCPU에 오른다.

## ⑤ vCPU와 코어

vCPU는 실제 칩 안의 코어에서 나온다. CPU는 프로그램의 명령을 하나씩 실행하는 칩이다. 서버와 PC에 쓰는 CPU는 크게 x86과 ARM 두 종류다. 종류마다 대표 모델은 이렇다.

- **x86**
  - 인텔
    - PC: `Intel Core i9-12900K`
    - 서버: `Intel Xeon Gold 6338`
  - AMD
    - PC: `AMD Ryzen 5 5600X`
    - 서버: `AMD EPYC 9654`
- **ARM**
  - Apple
    - PC: `Apple M4`
  - AWS
    - 클라우드 서버: `AWS Graviton4`

모델명에는 등급과 세대가 들어 있다. 숫자가 클수록 대개 상위 모델이다.

<figure class="fig" data-figure="cpu-model-name">
  <figcaption>모델명을 구역으로 나눠 읽는다. 회색 칸은 브랜드, 파란 칸은 등급, 세대, 모델 번호다.</figcaption>
</figure>

모델명에서 등급과 세대를 알 수 있어도 한 번에 몇 개의 일을 하는지는 코어 수와 하이퍼스레딩을 봐야 안다. CPU 칩 안에서 명령을 실행하는 단위는 **코어**다. 하이퍼스레딩이 없는 코어 하나는 한 순간에 스레드 하나의 명령을 실행한다.

내 서버의 CPU가 어떻게 생겼는지는 `lscpu`로 본다. 아래는 이 글을 쓴 PC의 출력에서 필요한 줄만 남긴 것이다.

```text
$ lscpu
CPU(s):                12
Thread(s) per core:    2
Core(s) per socket:    6
Socket(s):             1
```

- **Socket(s)**: CPU 칩 수
- **Core(s) per socket**: 칩 하나의 코어 수
- **Thread(s) per core**: 코어 하나의 스레드 수
- **CPU(s)**: 1 × 6 × 2 = 12. 논리 CPU, vCPU라고도 부른다.

**하이퍼스레딩**(SMT라고도 한다)은 코어 하나가 스레드 두 개를 맡아 한쪽이 메모리를 기다리는 동안 다른 쪽 명령을 실행하는 기술이다. 그림의 스레드 A와 B는 프로그램이 만든 스레드이고 코어는 하나다.

<figure class="fig" data-figure="cpu-ht">
  <figcaption>막대는 계산, 점선은 메모리 대기, 주황 띠는 차례 대기, 빗금은 코어가 노는 시간이다.</figcaption>
</figure>

왼쪽 코어는 스레드를 한 번에 하나만 들고 있다. B도 떠 있지만 차례 대기(주황 띠)에 있고 A가 메모리를 기다리는 동안 코어는 논다. 메모리 대기는 한 번에 100ns 안팎인데 ②의 컨텍스트 스위칭은 수 µs가 걸려서 기다리는 중에 B로 바꿀 수 없다. 그래서 커널은 A에게 준 시간이 끝나야 B로 바꾼다(빨간 칸).

오른쪽 코어는 A와 B의 상태를 둘 다 들고 있어서 A가 기다리는 중에 커널을 거치지 않고 코어가 직접 B의 명령을 실행한다. 운영체제는 이 코어를 논리 CPU 2개로 보고 A와 B를 하나씩 올려 둔다.

그래도 논리 CPU 2개가 쓰는 코어는 하나다. 두 스레드가 모두 계산만 하면 같은 코어를 나눠 써서 얼마나 나아지는지는 프로그램에 따라 다르다. 보통 vCPU 하나를 코어 하나라고 생각하지만 하이퍼스레딩을 켠 서버의 vCPU 하나는 코어의 절반이다. 하이퍼스레딩이 없는 서버의 vCPU 하나는 코어 하나다. 클라우드의 vCPU도 같다.

## 한계

이 구조는 CPU가 남을 때 파드가 request를 넘겨 빌려 쓸 수 있다는 장점이 있다. 노드가 꽉 차도 kube-scheduler의 배치와 weight 덕분에 각 파드는 적어도 request만큼 받고 limit은 한 컨테이너가 상한을 넘지 못하게 막는다. 하지만 문제가 세 가지 있다.

- **쓰로틀**: ④의 쿼터는 100ms 단위로 잰다. 평균 사용률이 limit의 40%여도 요청이 몰리는 100ms 안에서는 쿼터가 바닥나 멈춘다.
- **보이지 않는 대기**: ②의 대기열에서 기다린 시간과 ④의 쓰로틀이 CPU 사용률 그래프에 잘 드러나지 않는다.
- **메인 스레드 포화**: ①의 메인 스레드가 꽉 차도 vCPU 12개 서버의 CPU 사용률은 8%로 보인다. CPU 사용률을 보는 HPA는 파드를 늘리지 않는다.

### CPU 사용률과 PSI

경합도 쓰로틀도 CPU 사용률 그래프에는 잘 안 보인다. 사용률은 수집 간격의 평균이고 이 간격은 보통 15초 이상이다. 그래서 100ms 단위의 쓰로틀과 순간 경합이 묻힌다. 사용률 50%로는 1초 중 500ms를 일했다는 것만 알 수 있다. 차례를 기다린 스레드가 있었는지는 알 수 없다.

"CPU를 기다린 시간"을 바로 재는 지표는 PSI(Pressure Stall Information)다. cgroup v2에서는 컨테이너마다 `cpu.pressure`에 이 값이 나온다. 실행할 스레드가 있는데 CPU를 못 받은 시간의 비율이다. ④의 쓰로틀 컨테이너에서 같은 시각에 읽은 값이다.

```text
$ cat /sys/fs/cgroup/cpu.pressure
some avg10=41.24 avg60=13.34 avg300=3.12 total=10191781
```

`some avg10=41.24`는 지난 10초 중 약 4.1초 동안 스레드 하나 이상이 CPU를 기다렸다는 뜻이다.

PSI가 오르면 CPU 때문에 느려진 것이고 쓰로틀인지 경합인지는 `nr_throttled ÷ nr_periods`로 가른다.

### ELU

Node.js 서버의 CPU 사용률이 8%인데 응답이 느려질 수 있다. 서버의 CPU 사용률 그래프는 쓴 CPU 시간을 vCPU 전체로 나눈 값이다. JS는 메인 스레드 하나에서만 도니까 메인 스레드가 꽉 차도 vCPU 12개 서버에서는 8%로 보인다.

메인 스레드가 얼마나 찼는지는 **ELU**(Event Loop Utilization, 이벤트 루프 사용률)로 잰다. 이벤트 루프의 시간은 둘로 나뉜다.

- 쉬는 시간: `epoll_wait`에서 다음 일을 기다리는 시간
- 일하는 시간: 콜백을 돌고 JS를 실행하는 시간

```text
ELU = 일하는 시간 ÷ (일하는 시간 + 쉬는 시간)
```

0이면 루프가 놀고 있고 1이면 쉬지 않고 돈다. CPU 사용률과 비슷하지만 CPU 시간이 아니라 실제로 흐른 시간(벽시계 시간)으로 재고 메인 스레드의 이벤트 루프만 센다. ①의 GC 헬퍼 스레드와 libuv 스레드 풀은 ELU에 들어가지 않는다.

Node.js는 `perf_hooks` 모듈로 ELU를 내준다. 누적값이라 두 시점의 차이로 구간 값을 낸다.

```js
const { performance } = require('node:perf_hooks');
let prev = performance.eventLoopUtilization();
setInterval(() => {
  const now = performance.eventLoopUtilization();
  console.log(performance.eventLoopUtilization(now, prev).utilization); // 지난 1초의 ELU
  prev = now;
}, 1000);
```

측정한 서버에는 10ms마다 요청이 하나 들어온다. 요청마다 메인 스레드에서 몇 ms 계산하고 20ms 기다린다. 아래는 이 서버를 5초씩 돌려 잰 값이다.

```text
요청당 계산   ELU    CPU(코어 1개 기준)   CPU(vCPU 12개 기준)
1ms          0.11   12%                 1.0%
5ms          0.51   54%                 4.5%
9ms          0.90   96%                 8.0%
```

<figure class="fig" data-figure="cpu-elu" data-scene="1">
  <figcaption>요청마다 1ms 계산: ELU 0.11, 서버 CPU 1.0%</figcaption>
</figure>

요청마다 1ms를 계산하면 ELU는 0.11이다. 10ms 중 약 1ms만 루프가 콜백을 돌고 나머지는 새 요청을 바로 받을 수 있다.

<figure class="fig" data-figure="cpu-elu" data-scene="2">
  <figcaption>요청마다 5ms 계산: ELU 0.51, 서버 CPU 4.5%</figcaption>
</figure>

5ms로 늘리면 ELU는 0.51로 루프가 절반쯤 찬다. 코어 1개 기준 CPU는 54%지만 vCPU 12개 기준으로는 4.5%에 그친다.

<figure class="fig" data-figure="cpu-elu" data-scene="3">
  <figcaption>요청마다 9ms 계산: ELU 0.90, 서버 CPU 8.0%</figcaption>
</figure>

ELU 0.9면 10ms 중 9ms 동안 루프가 다른 콜백을 돌고 있다. 새 요청은 루프가 비는 1ms 안에서만 시작할 수 있어서 1에 가까워질수록 대기가 쌓이고 응답 시간이 급격히 는다. 같은 순간 서버 전체 CPU 사용률은 8%다.

쿠버네티스에서도 같은 일이 생긴다. HPA(Horizontal Pod Autoscaler)는 파드 수를 자동으로 늘리고 줄이는 기능이다. HPA가 보는 CPU 사용률은 request 대비 값이다. request 2000m인 Node.js 파드는 메인 스레드가 꽉 차도 사용률이 약 50%라서 목표를 70%로 둔 HPA는 파드를 늘리지 않는다.

## 대안

limit은 워크로드에 따라 둔다.

- I/O를 기다리는 웹 서버, API 서버: limit을 빼는 것을 고려한다. 몰리는 순간에 쓰로틀이 걸리면 그만큼 응답이 늦어진다.
- ML 서빙, 연산 위주 작업: 다른 파드에 주는 영향과 재현성이 중요해 둘 다 정한다.
- 지연에 민감한 연산: request와 limit을 같은 정수로 둔다.

### limit 빼기

limit을 빼면 cgroup에 상한이 없어서 ④가 사라진다. 스케줄러가 고른 스레드는 쿼터 확인 없이 vCPU에 오른다. 아래 그림은 같은 틀에서 limit이 없을 때의 경로다.

<figure class="fig" data-figure="cpu-nolimit">
  <figcaption>limit 없음: 쿼터 단계가 빠지고 런타임은 노드의 vCPU 12개를 본다</figcaption>
</figure>

④가 빠진 대신 헬퍼 스레드 수가 늘어난 것을 알 수 있다. 상한이 없으니 런타임이 노드 전체 코어를 쓸 수 있다고 본다. Go의 GOMAXPROCS, Java의 GC 스레드 수, Node.js에서 `os.availableParallelism()`으로 정한 워커 수가 모두 노드 코어 수가 된다. 64코어 노드에서 request 500m인 파드가 스레드 64개를 띄우면 보장받는 0.5코어를 64개가 나눠 쓰느라 스위칭과 GC 비용만 커진다.

```text
Go       GOMAXPROCS
Java     -XX:ActiveProcessorCount
Node.js  워커 수
```

limit을 뺐다면 이 값을 request에 맞춰 직접 정한다.

### Guaranteed QoS와 CPU Manager

request와 limit을 같은 정수로 두면 파드는 Guaranteed QoS가 된다. 쿠버네티스가 가장 보호하는 등급이다. 여기에 kubelet의 CPU Manager를 static 정책으로 켜면 코어를 통째로 준다.

```yaml
# 파드: request와 limit을 같은 정수로
resources: { requests: { cpu: "2" }, limits: { cpu: "2" } }
# kubelet 설정
cpuManagerPolicy: static
```

<figure class="fig" data-figure="cpu-pinned">
  <figcaption>Guaranteed와 static: 파드가 코어 하나의 vCPU 2개를 통째로 받는다</figcaption>
</figure>

⑤에서 스레드가 오르는 vCPU가 이 파드 전용으로 정해진 것을 알 수 있다. 대신 request와 limit이 같으니 CPU가 남아도 request를 넘겨 빌려 쓰지 못한다.

### ELU 기반 HPA

Node.js 서버는 ELU를 Prometheus 같은 수집기로 내보내고 HPA의 사용자 지정 지표(custom metric)로 파드 수를 정하기도 한다. HPA가 보는 값이 ⑤의 CPU 사용률에서 ①의 메인 스레드로 옮겨 간다.

<figure class="fig" data-figure="cpu-elu-hpa">
  <figcaption>ELU 기반 HPA: 메인 스레드의 ELU 0.90을 보고 파드를 늘린다. 같은 순간 CPU 사용률은 8%다.</figcaption>
</figure>

이때 몇 가지를 같이 본다.

- ELU는 1분 같은 구간 평균으로 본다. 순간값은 출렁여서 파드 수가 자주 바뀐다.
- 응답 시간을 함께 본다. 백그라운드 작업 때문에 ELU가 높아도 응답이 괜찮으면 늘릴 이유가 없다.
- DB가 느려서 응답이 늦으면 ELU는 낮다. 이때 파드를 늘리면 DB에 부하만 더한다.
- 짧게 튀는 멈춤은 평균인 ELU에 묻힌다. 타이머가 얼마나 늦게 도는지 재는 이벤트 루프 지연(`monitorEventLoopDelay`)을 함께 본다.

## 정리

I/O를 기다리는 API 서버는 request를 실측으로 잡고 limit을 빼되 런타임 스레드 수를 request에 맞추는 편이 안정적일 것으로 보인다. Node.js 서버라면 느려진 원인은 CPU 사용률보다 PSI와 ELU로 보고 파드 수는 ELU로 정하는 편이 낫다.

## 참고

- [Node.js — perf_hooks: performance.eventLoopUtilization()](https://nodejs.org/api/perf_hooks.html#performanceeventlooputilizationutilization1-utilization2)
- [NodeSource — Event Loop Utilization with Node.js](https://www.nodesource.com/blog/event-loop-utilization-nodejs)
- [Kubernetes — Horizontal Pod Autoscaling](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/)
- [Node.js Event-Loop Aware Autoscaling: Scale on ELU, Not Just CPU](https://medium.com/@kaushalsinh73/node-js-event-loop-aware-autoscaling-scale-on-elu-not-just-cpu-c909320ae29d)
- [Intel — Processor Numbers](https://www.intel.com/content/www/us/en/processors/processor-numbers.html)
- [Intel — Gaming Processor Names](https://www.intel.com/content/www/us/en/gaming/resources/gaming-processor-names.html)
- [AMD — EPYC 9654](https://www.amd.com/en/products/processors/server/epyc/4th-generation-9004-and-8004-series/amd-epyc-9654.html)
- [AWS — CPU options for Amazon EC2 instances](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-optimize-cpu.html)
- [AWS Graviton Performance Runbook — System load and compute headroom](https://aws.github.io/graviton/perfrunbook/system-load-and-compute-headroom.html)
- [proc_loadavg(5)](https://man7.org/linux/man-pages/man5/proc_loadavg.5.html)
- [Linux kernel — EEVDF Scheduler](https://docs.kernel.org/scheduler/sched-eevdf.html)
- [Linux kernel — kernel/sched/fair.c (sysctl_sched_base_slice)](https://github.com/torvalds/linux/blob/master/kernel/sched/fair.c)
- [Linux kernel — CFS Bandwidth Control](https://docs.kernel.org/scheduler/sched-bwc.html)
- [Linux kernel — Control Group v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- [Linux kernel — PSI, Pressure Stall Information](https://docs.kernel.org/accounting/psi.html)
- [Kubernetes — Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
- [Kubernetes — New Conversion from cgroup v1 CPU Shares to v2 CPU Weight](https://kubernetes.io/blog/2026/01/30/new-cgroup-v1-to-v2-cpu-conversion-formula/)
- [Kubernetes — Control CPU Management Policies on the Node](https://kubernetes.io/docs/tasks/administer-cluster/cpu-management-policies/)
- [Node.js — Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)
- [libuv — Thread pool work scheduling](https://docs.libuv.org/en/v1.x/threadpool.html)
- [epoll(7)](https://man7.org/linux/man-pages/man7/epoll.7.html)
- [V8 — Concurrent marking](https://v8.dev/blog/concurrent-marking)
- [Go — Container-aware GOMAXPROCS](https://go.dev/blog/container-aware-gomaxprocs)
- [OpenJDK — JDK-8281181 Do not use CPU Shares to compute active processor count](https://bugs.openjdk.org/browse/JDK-8281181)
