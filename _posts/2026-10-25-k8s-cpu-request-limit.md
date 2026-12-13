---
title: CPU 이해하기
description: CPU 사용률은 낮은데 Node.js 파드가 느려지는 원인을 실행 대기열과 limit 쓰로틀에서 찾는다. limit을 빼고 ELU로 파드 수를 정하는 방법을 정리한다.
date: 2026-10-25 12:00:00 +0900
series: Back to the Basic
tags: [cpu, kubernetes, cgroup, linux, nodejs]
scripts: [figures/cpu.js, figures/cpu-v.js]
hero_figure: cpu-overview
---

## CPU, Core

CPU는 프로그램의 명령을 하나씩 실행하는 칩이다. 명령을 CPU에 올려 실행하는 단위는 스레드다. 스레드를 CPU에 나눠 주는 일은 운영체제의 중심부인 커널이 한다. 서버와 PC에 쓰는 CPU는 크게 x86과 ARM으로 나뉜다.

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
  <figcaption>CPU 모델명의 구역별 의미</figcaption>
</figure>

모델명에서 등급과 세대를 알 수 있어도 한 번에 몇 개의 일을 하는지는 코어 수와 하이퍼스레딩을 봐야 안다. CPU 칩 안에서 명령을 실행하는 단위는 **코어**다. 하이퍼스레딩이 없는 코어 하나는 한 순간에 스레드 하나의 명령을 실행한다.

내 서버의 CPU가 어떻게 생겼는지는 `lscpu`로 본다. 이 글을 쓴 PC의 출력에서 필요한 줄만 남겼다.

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

**하이퍼스레딩**은 코어 하나가 스레드 두 개를 맡아 한쪽이 메모리를 기다리는 동안 다른 쪽 명령을 실행하는 기술이다.

메모리 대기는 한 번에 100ns 안팎인데 스레드를 바꾸는 일(컨텍스트 스위칭)은 수 µs가 걸린다. 그래서 일반 코어에서는 스레드 A가 메모리를 기다리는 동안 커널이 B로 바꾸지 못하고 코어가 빈다. 커널은 스레드가 도는 동안 지켜보지 않고 타이머 인터럽트나 시스템 콜로 커널에 들어올 때만 바꿀지 정한다.

아래 그림은 A와 B가 번갈아 6번 돌며 5번 바뀌는 동안 교체에 쓴 시간을 비교한다.

<figure class="fig" data-figure="cpu-switch">
  <figcaption>일반 코어는 커널이 바꾸고, 하이퍼스레딩 코어는 코어 안에서 바뀐다</figcaption>
</figure>

일반 코어는 레지스터가 한 벌이라 바꿀 때마다 커널이 A의 값을 메모리에 저장하고 B의 값을 불러온다. 하이퍼스레딩 코어는 두 스레드의 레지스터를 다 갖고 있어 코어가 클럭마다 실행할 쪽을 고르기만 한다.

그래서 하이퍼스레딩 코어는 A가 메모리를 기다리는 중에도 커널을 거치지 않고 B의 명령을 실행한다. 운영체제는 이 코어를 논리 CPU 2개로 보고 A와 B를 하나씩 올려 둔다.

그래도 논리 CPU 2개가 쓰는 코어는 하나다. 두 스레드가 모두 계산만 하면 같은 코어를 나눠 쓴다. 이때 얼마나 나아지는지는 프로그램에 따라 다르다. 보통 vCPU 하나를 코어 하나라고 생각하지만 하이퍼스레딩을 켠 서버의 vCPU 하나는 코어의 절반이다. 하이퍼스레딩이 없는 서버의 vCPU 하나는 코어 하나다. 클라우드의 vCPU도 같다.

실행할 스레드가 vCPU보다 많으면 남는 스레드는 커널의 **실행 대기열**에서 차례를 기다린다. 쿠버네티스에서는 이 차례와 상한을 컨테이너의 리소스 설정으로 정한다.

## Kubernetes Resources

쿠버네티스에서는 컨테이너마다 CPU를 얼마나 쓸지 `resources`의 request와 limit에 적는다.

- **request**: 최소 사용을 보장하는 수치
- **limit**: 쓸 수 있는 CPU의 상한선

```yaml
resources:
  requests: { cpu: 500m }
  limits:   { cpu: 1000m }
```

쿠버네티스의 CPU 1은 vCPU 하나이고 m은 1000분의 1이다. request 500m은 노드(서버 한 대) CPU가 모자라 파드끼리 다툴 때 vCPU 절반만큼은 받는다는 몫이다.

파드는 컨테이너를 묶은 실행 단위다. 예시 파드에서는 Node.js API 서버가 돈다.

```text
파드     Node.js API 서버, request 500m, limit 1000m
```

두 값은 노드 관리 프로그램 kubelet과 컨테이너를 실제로 띄우는 런타임(runc)을 거쳐 컨테이너의 cgroup 파일에 적힌다. cgroup은 컨테이너 하나의 스레드를 묶는 리눅스 기능이고 스케줄러는 이 묶음 단위로 CPU 시간을 나눈다. 아래 그림은 이 값이 커널까지 내려가는 경로다.

<figure class="fig" data-figure="cpu-cgroup-path">
  <figcaption>request와 limit이 커널까지 가는 경로</figcaption>
</figure>

1. kubelet이 자기 노드에 배정된 파드의 스펙을 API 서버에서 받아 온다.
2. kubelet이 request와 limit을 cgroup 값으로 바꿔 런타임에 넘긴다.
3. runc가 `/sys/fs/cgroup` 아래 컨테이너 디렉터리의 `cpu.weight`와 `cpu.max` 파일에 값을 쓴다.
4. 커널 스케줄러는 다음 스레드를 고를 때 그 스레드가 속한 cgroup의 weight와 쿼터를 따른다.
5. 고른 스레드를 vCPU에 올린다.

request는 `cpu.weight`가 되어 커널 스케줄러가 읽고 limit은 `cpu.max`가 되어 대역폭 제어가 읽는다.

### Scheduler, Request

대기열에서 누구를 다음에 돌릴지는 커널의 스케줄러가 정한다. 스케줄러는 스레드마다 가상 실행 시간을 쌓아 덜 쌓인 쪽에 먼저 차례를 준다. 가상 실행 시간은 실제로 쓴 시간을 weight(가중치)로 나눈 값이다. 그래서 weight가 두 배인 스레드는 차례를 두 배 자주 받는다. 한 번에 주는 시간은 8코어 이상이면 약 3ms다.

request 500m은 이 weight로 바뀐다.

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

### Quota, Limit

쿠버네티스에 띄운 서버는 CPU 사용률 그래프가 낮은데도 응답이 느려지기도 한다. 요청 하나의 계산이 CPU에 오르기까지 기다리거나 멈추는 단계가 여럿 있는데 사용률 그래프에는 이 시간이 잘 드러나지 않기 때문이다.

limit은 스케줄러와 별개인 대역폭 제어(CFS bandwidth control)가 맡는다. limit 1000m은 "vCPU 하나"가 아니라 "100ms마다 100ms어치"다. 스레드 둘이 vCPU 두 개에서 같이 돌면 50ms 만에 다 쓰고 나머지 50ms 동안 멈춘다.

쿼터는 코어를 정해 주지 않는다. 스레드는 노드의 어느 vCPU에서든 돌 수 있고 어디서 쓴 시간이든 같은 100ms에서 빠진다.

- 스레드 1개가 vCPU 1개에서 돌면 100ms를 다 쓰고 멈추지 않는다.
- 스레드 4개가 vCPU 4개에서 같이 돌면 25ms 만에 다 쓰고 75ms 동안 멈춘다.

특정 코어에 묶이는 경우는 kubelet의 CPU Manager를 `static` 정책으로 켜고 Guaranteed 파드에 CPU를 정수로 줄 때뿐이다. 이때 파드는 전용 코어를 받아 그 안에서만 돈다.

- `cfs_period_us`: 시간을 나누는 주기. 기본 100ms
- `cfs_quota_us`: 한 주기 동안 컨테이너 전체가 쓸 수 있는 CPU 시간(쿼터). limit 500m이면 50ms

```flow
요청 → 스레드 → 실행 대기열 → 스케줄러(request) → 쿼터(limit) → vCPU
```

<figure class="fig" data-figure="cpu-cfs">
  <figcaption>limit 500m: 주기마다 쿼터 50ms</figcaption>
</figure>

쿼터가 바닥나면 노드 CPU가 남아 있어도 그 컨테이너의 스레드는 주기가 끝날 때까지 실행되지 않는다. 이 대기를 쓰로틀링(throttling)이라 하고 쿼터는 다음 주기에 다시 찬다.

쓰로틀이 걸리면 그 컨테이너의 스레드가 남은 시간 동안 아예 CPU에 오르지 못한다. CPU 속도는 그대로이고 그사이 코어는 다른 스레드를 돌리거나 대기한다.

limit을 넉넉히 주면 되지 않나 싶지만 쿼터는 평균이 아니라 100ms 단위로 잰다. 평균 사용률이 limit의 40%여도 요청이 몰리는 100ms 안에서는 쿼터가 바닥난다. 아래 두 그림은 같은 요청이 몰릴 때 limit 1000m과 limit 없음에서 일이 끝나는 시각을 비교한다.

<figure class="fig" data-figure="cpu-burst" data-scene="1">
  <figcaption>limit 1000m: 요청이 몰릴 때 쓰는 vCPU 수</figcaption>
</figure>

limit 1000m에서는 vCPU 2개를 쓰다가 50ms 만에 쿼터 100ms를 다 쓰고 주기 끝까지 멈춘다. 같은 일이 130ms 만에 끝난다.

<figure class="fig" data-figure="cpu-burst" data-scene="2">
  <figcaption>limit 없음: 요청이 몰릴 때 쓰는 vCPU 수</figcaption>
</figure>

limit이 없으면 같은 일이 멈추지 않고 80ms 만에 끝난다. 50ms 차이는 쿼터를 다 쓰고 다음 주기를 기다린 시간이다.

쓰로틀은 컨테이너의 `cpu.stat`에 남는다. 아래는 vCPU 12개 노드에서 읽은 값이다. Docker `--cpus=1`로 컨테이너를 띄우고 계산만 하는 스레드 2개를 20초 돌렸다. `--cpus=1`은 limit 1000m과 같은 설정이다.

```text
$ cat /sys/fs/cgroup/cpu.stat
usage_usec 20103209
nr_periods 201
nr_throttled 200
throttled_usec 22365968
```

201번의 주기 중 200번이 쿼터를 다 써서 멈췄고 20초 동안 쓴 CPU는 정확히 1코어 × 20초다.

## Node.js Event Loop

Node.js API 서버는 요청을 JS 스레드 하나에서 처리한다. 그래서 앞 단계의 대기열과 쓰로틀이 그 스레드 하나에 몰린다.

연결 1만 개에 스레드를 하나씩 두면 스레드 1만 개를 번갈아 돌리는 비용이 커진다. Node.js는 JS를 메인 스레드 하나에서만 돌리고 기다림은 커널에 맡긴다. 커널은 운영체제의 중심부로 스레드에 CPU 시간을 나눠 준다. 메인 스레드는 이벤트 루프(event loop)를 돈다. 준비된 일을 꺼내 콜백을 부르고 다시 기다리는 반복이다. 콜백은 일이 끝나면 부르라고 맡겨 둔 함수다.

기다림은 epoll이 맡는다. epoll은 소켓(네트워크 연결 하나의 끝점) 여러 개를 한꺼번에 지켜보는 리눅스 기능이고 메인 스레드는 `epoll_wait` 한 번으로 준비된 소켓이 생길 때까지 대기한다.

보통 Node.js는 싱글 스레드라고 생각한다. JS 코드를 실행하는 메인 스레드는 하나가 맞다. 하지만 메인 스레드를 돕는 libuv와 V8의 일은 별도 스레드에서 돌도록 설계되어 있다.

- 메인 스레드 1개: JS 실행과 이벤트 루프, 네트워크 I/O
- libuv 스레드 풀 기본 4개: 파일 읽기와 쓰기, `dns.lookup`, `crypto`, `zlib`. libuv는 Node가 OS의 I/O를 다루는 데 쓰는 C 라이브러리다.
- V8 헬퍼 스레드 기본 4개: GC(가비지 컬렉션, 안 쓰는 메모리를 찾아 비우는 일)와 JIT 컴파일(자주 도는 코드를 기계어로 바꾸는 일). V8은 JS를 기계어로 바꿔 실행하는 엔진이다.
- `worker_threads`: CPU를 오래 쓰는 JS를 따로 돌릴 때만

일이 이 스레드들을 지나는 경로는 네트워크, 파일, GC로 나뉜다.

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

즉, JS를 도는 스레드는 하나여도 프로세스는 같은 시각에 CPU를 1개보다 더 쓸 수 있다. 헬퍼 스레드는 부하와 상관없이 할 일이 생기면 비어 있는 다른 vCPU에 오른다. 부하가 크면 GC와 JIT 일이 늘어 메인 스레드와 함께 도는 시간이 길어진다.

같은 DB 쿼리를 시간 순서로 놓으면 메인 스레드가 일하는 구간은 처음과 끝뿐이다. 대기하는 동안에는 CPU를 쓰지 않고 다른 요청의 콜백을 돈다.

<figure class="fig" data-figure="cpu-request-flow">
  <figcaption>쿼리 한 건 동안 JS 스레드가 일하는 구간</figcaption>
</figure>

싱글 스레드인 Node.js라도 limit 1000m에서는 쓰로틀이 걸린다. JSON 변환이 만든 객체를 치우는 GC가 V8 헬퍼 스레드에서 메인 스레드와 같은 시각에 돈다. 두 스레드의 시간이 한 쿼터를 나눠 쓴다.

<figure class="fig" data-figure="cpu-node-limit">
  <figcaption>limit 1000m: JS 메인과 GC가 나눠 쓰는 쿼터</figcaption>
</figure>

limit을 빼도 평소에는 1코어 안쪽이다. 부하가 몰리면 메인 스레드가 1코어를 다 쓰고 V8 헬퍼 스레드가 그 위에 더 써서 최대 1.8코어까지 쓴다.

이때 limit 1000m이 걸려 있으면 100ms마다 쿼터가 일찍 바닥나 메인 스레드까지 함께 멈추고 전체 응답이 느려진다.

## Limitations

이 구조는 CPU가 남을 때 파드가 request를 넘겨 빌려 쓸 수 있다는 장점이 있다. 노드가 꽉 차도 kube-scheduler의 배치와 weight 덕분에 각 파드는 적어도 request만큼 받고 limit은 한 컨테이너가 상한을 넘지 못하게 막는다. 하지만 문제가 세 가지 있다.

- **쓰로틀**: 쿼터는 100ms 단위로 잰다. 평균 사용률이 limit의 40%여도 요청이 몰리는 100ms 안에서는 쿼터가 바닥나 멈춘다.
- **보이지 않는 대기**: 실행 대기열에서 기다린 시간과 쿼터 쓰로틀이 CPU 사용률 그래프에 잘 드러나지 않는다.
- **메인 스레드 포화**: request 2000m인 Node.js 파드는 이벤트 루프의 메인 스레드가 꽉 차도 CPU 사용률이 50% 아래로 보인다. CPU 사용률을 보는 HPA는 파드를 늘리지 않는다.

### CPU Utilization

경합도 쓰로틀도 CPU 사용률 그래프에는 잘 안 보인다. 사용률은 수집 간격의 평균이고 이 간격은 보통 15초 이상이다. 그래서 100ms 단위의 쓰로틀과 순간 경합이 묻힌다. 사용률 50%로는 1초 중 500ms를 일했다는 것만 알 수 있다. 차례를 기다린 스레드가 있었는지는 알 수 없다.

### ELU

쿠버네티스에서 파드의 CPU 사용률은 request 대비 값이다. 앞에서 본 최대 1.8코어에 맞춰 request를 2000m로 잡았다고 하자. 1.8코어는 GC가 몰릴 때의 값이고 JS는 메인 스레드 하나에서만 돈다. 그래서 메인 스레드가 꽉 차도 1000m 남짓만 쓰고 응답은 느려지는데 사용률은 50% 언저리에 머문다.

request를 1000m로 맞추면 사용률이 메인 스레드를 따라가지 않나 싶지만 그러면 최대 부하에서 헬퍼 스레드 몫을 보장받지 못한다. limit까지 1000m로 걸면 앞에서 본 쓰로틀이 생긴다.

메인 스레드가 얼마나 찼는지는 **ELU**(Event Loop Utilization, 이벤트 루프 사용률)로 잰다. 루프의 시간 가운데 일한 시간의 비율이다.

- 대기 시간: `epoll_wait`에서 다음 일을 기다리는 시간
- 일하는 시간: 콜백을 돌고 JS를 실행하는 시간

```text
ELU = 일하는 시간 ÷ (일하는 시간 + 대기 시간)
```

0이면 루프가 대기 중이고 1이면 대기 없이 돈다. CPU 사용률과 비슷하지만 CPU 시간이 아니라 실제로 흐른 시간(벽시계 시간)으로 재고 메인 스레드의 이벤트 루프만 센다. 앞에서 본 GC 헬퍼 스레드와 libuv 스레드 풀은 ELU에 들어가지 않는다.

API 서버는 대부분의 시간을 DB와 다른 API의 응답을 기다리며 보내서 CPU 사용률은 낮게 나온다. 그런데 루프는 기다림이 아니라 메인 스레드에서 도는 동기 작업으로 찬다.

- 큰 요청 본문의 `JSON.parse`, 응답의 `JSON.stringify`
- 무거운 로깅, 잘못 짠 정규식
- 프로세스 안에서 하는 압축과 암호화

루프가 차면 그 뒤의 일이 모두 줄을 선다. 요청 핸들러가 늦게 시작하고 DB 응답 콜백이 늦게 돌고 `setTimeout`도 늦게 터진다. CPU 사용률은 얼마나 계산했는지를 보여 줄 뿐 요청이 돌기 전에 얼마나 기다렸는지는 보여 주지 않는다. ELU는 그 기다림이 생기는 정도를 보여 준다.

Node.js는 `perf_hooks`의 `performance.eventLoopUtilization()`으로 이벤트 루프가 일한 누적 시간(`active`, ms)을 내준다. Prometheus용 라이브러리 prom-client의 기본 지표에는 ELU가 없어서 이 누적값을 카운터로 직접 내보낸다.

```js
const { performance } = require('node:perf_hooks');
const client = require('prom-client');
let last = 0;
new client.Counter({
  name: 'nodejs_eventloop_active_seconds_total',
  help: '이벤트 루프가 일한 누적 시간',
  collect() {
    const { active } = performance.eventLoopUtilization();
    this.inc((active - last) / 1000);
    last = active;
  },
});
```

일한 시간이 1초마다 몇 초 늘었는지가 곧 ELU다. 그래서 PromQL의 `rate()`가 그대로 ELU가 된다.

```promql
# 파드별 ELU, 0~1
rate(nodejs_eventloop_active_seconds_total[1m])

# 서비스에서 가장 찬 파드
max(rate(nodejs_eventloop_active_seconds_total{app="api"}[1m]))

# 이벤트 루프 지연 p99, prom-client 기본 지표
nodejs_eventloop_lag_p99_seconds{app="api"}
```

ELU와 이벤트 루프 지연은 보는 것이 다르다.

- **ELU**: 루프가 얼마나 꾸준히 찼는지. 값이 매끄러워 파드 수를 정하는 지표로 쓴다.
- **이벤트 루프 지연**: 예약한 타이머가 얼마나 늦게 돌았는지. 짧게 튀는 멈춤을 잡는 경보로 쓴다.

ELU 값은 아래 구간으로 읽는다. 이 구간은 직접 잰 값이 아니라 참고에 남긴 Node.js 오토스케일링 글이 운영 경험으로 든 값이다. 서비스마다 달라서 자기 서비스의 p95, p99 응답 시간과 나란히 놓고 맞춰 본다.

- 0.5 아래: 여유가 있다.
- 0.6~0.75: p95 응답 시간을 지켜본다.
- 0.8~0.9: p99가 흔들리기 시작한다.
- 0.9 위: CPU 사용률이 낮아도 타임아웃이 난다.

측정한 서버에는 10ms마다 요청이 하나 들어온다. 요청마다 메인 스레드에서 몇 ms 계산하고 20ms 기다린다. 이 서버를 5초씩 돌려 값을 쟀다.

```text
요청당 계산   ELU    CPU(request 1000m)   CPU(request 2000m)
1ms          0.11   12%                  6%
5ms          0.51   54%                  27%
9ms          0.90   96%                  48%
```

<figure class="fig" data-figure="cpu-elu" data-scene="1">
  <figcaption>요청마다 1ms 계산: ELU 0.11, 파드 CPU 6%</figcaption>
</figure>

요청마다 1ms를 계산하면 ELU는 0.11이다. 10ms 중 약 1ms만 루프가 콜백을 돌고 나머지는 새 요청을 바로 받을 수 있다.

<figure class="fig" data-figure="cpu-elu" data-scene="2">
  <figcaption>요청마다 5ms 계산: ELU 0.51, 파드 CPU 27%</figcaption>
</figure>

5ms로 늘리면 ELU는 0.51로 루프가 절반쯤 찬다. request 1000m 기준 CPU는 54%지만 request 2000m 기준으로는 27%에 그친다.

<figure class="fig" data-figure="cpu-elu" data-scene="3">
  <figcaption>요청마다 9ms 계산: ELU 0.90, 파드 CPU 48%</figcaption>
</figure>

ELU 0.9면 10ms 중 9ms 동안 루프가 다른 콜백을 돌고 있다. 새 요청은 루프가 비는 1ms 안에서만 시작할 수 있어서 1에 가까워질수록 대기가 쌓이고 응답 시간이 급격히 는다. 같은 순간 request 2000m 기준 CPU 사용률은 48%다.

HPA(Horizontal Pod Autoscaler)는 파드 수를 자동으로 늘리고 줄이는 기능이고 이 request 대비 사용률을 본다. 목표를 70%로 둔 HPA는 사용률 48%인 이 파드를 늘리지 않는다.

## Alternatives

### No Limit

limit을 빼면 cgroup에 상한이 없어서 쿼터 단계가 사라진다. 스케줄러가 고른 스레드는 쿼터 확인 없이 vCPU에 오른다. 아래 그림은 limit이 없을 때 요청이 vCPU에 오르는 경로다.

<figure class="fig" data-figure="cpu-nolimit">
  <figcaption>limit 없음: 쿼터 단계가 빠진 경로</figcaption>
</figure>

쿼터 단계가 빠진 대신 헬퍼 스레드 수가 늘어난다. 상한이 없으니 런타임이 노드 전체 코어를 쓸 수 있다고 보기 때문이다.

Go의 GOMAXPROCS, Java의 GC 스레드 수, Node.js에서 `os.availableParallelism()`으로 정한 워커 수가 모두 노드 코어 수가 된다. 64코어 노드에서 request 500m인 파드가 스레드 64개를 띄우면 보장받는 0.5코어를 64개가 나눠 쓰느라 스위칭과 GC 비용만 커진다.

```text
Go       GOMAXPROCS
Java     -XX:ActiveProcessorCount
Node.js  워커 수
```

limit을 뺐다면 이 값을 request에 맞춰 직접 정한다.

limit을 빼면 바뀌는 것이 더 있다. request와 limit을 같게 두던 파드라면 QoS 클래스가 Guaranteed에서 Burstable로 내려가 노드 메모리가 부족할 때 Guaranteed 파드보다 먼저 축출 대상이 된다. 남는 CPU를 빌려 쓰는 만큼 이웃 파드도 같은 일을 해서 몰리는 순간에는 서로의 대기열이 길어진다. 각 파드가 받는 몫은 request 비율로 지켜지지만 평소 빌려 쓰던 여유는 사라진다. 또 네임스페이스에 LimitRange의 기본 limit(`default`)이 있으면 limit을 빼고 배포해도 그 값이 자동으로 들어간다. ResourceQuota가 `limits.cpu`를 잡고 있으면 limit 없는 파드는 만들어지지 않는다. limit을 빼기 전에 네임스페이스 정책부터 확인한다.

### HPA Configuration

Node.js 파드는 CPU 사용률 대신 ELU를 HPA의 사용자 지정 지표(custom metric)로 건다. ELU 하나만 보면 파드 수가 출렁이니 응답 시간을 함께 본다.

```text
늘림   1분 평균 ELU > 0.75  그리고  (p95 응답 > 목표  또는  루프 지연 p95 > 30ms)
줄임   5분 평균 ELU < 0.55  그리고  p95 응답 < 목표  그리고  처리 중인 요청 적음
```

기본 HPA로는 이 AND 조건을 그대로 걸 수 없다. HPA에 지표를 여러 개 걸면 지표마다 필요한 파드 수를 따로 계산하고 그중 가장 큰 값을 쓴다. 즉, 지표 하나만 넘어도 파드가 늘어난다. AND로 걸려면 KEDA를 쓰거나 지표를 하나로 합친다.

- **KEDA**: `scalingModifiers`의 식으로 ELU와 p95를 묶어 값 하나로 만든다.
- **지표 하나로 합치기**: PromQL로 조건을 만족할 때만 ELU를 내는 지표를 만들고 prometheus-adapter로 HPA에 건다.

```promql
max(rate(nodejs_eventloop_active_seconds_total{app="api"}[1m]))
  and on() (histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{app="api"}[1m]))) > 0.3)
```

줄임 쪽의 5분 평균은 HPA의 `behavior.scaleDown.stabilizationWindowSeconds: 300`으로 건다.

- **늘림은 짧게, 줄임은 길게**: 1분 평균으로 빨리 늘리고 5분 평균으로 천천히 줄인다.
- **응답 시간 함께 보기**: 백그라운드 작업 때문에 ELU가 높아도 응답이 괜찮으면 늘릴 이유가 없다. DB가 느려서 응답이 늦으면 ELU는 낮고 파드를 늘려도 DB에 부하만 더한다.
- **최소 파드 수**: 새 파드가 뜨는 동안 버틸 만큼 둔다.
- **줄이기 전 대기 시간**: 늘렸다 줄였다를 되풀이하지 않게 한다.
- **최대 파드 수**: DB와 뒤쪽 서비스가 감당할 만큼으로 막는다.

같은 글은 CPU 사용률이 50% 아래인데 트래픽이 몰릴 때 p99가 300ms에서 5초로 뛴 Node.js 서비스를 사례로 든다. 몰릴 때 ELU는 0.88, 루프 지연 p95는 40ms를 넘었다. ELU 0.75에서 미리 늘리게 바꾸자 ELU가 0.65~0.7에 머물고 p99가 안정됐다.

ELU로 파드를 늘려도 해결되지 않는 것이 있다.

- 느린 DB, 외부 API의 요청 제한
- 메모리를 마구 할당해 생기는 잦은 GC
- `worker_threads`로 옮겨야 할 무거운 동기 계산
- N+1 호출처럼 내부 호출이 지나치게 많은 구조

파드가 늘어나는 데는 시간이 걸린다. 그동안 ELU가 0.9를 넘으면 중요하지 않은 요청에 429나 503을 돌려주고 비싼 부가 기능을 끄는 식으로 들어오는 일을 줄인다.

## Summary

I/O를 기다리는 API 서버는 request를 실측으로 잡고 limit을 빼되 런타임 스레드 수를 request에 맞추는 편이 안정적일 것으로 보인다. Node.js 서버라면 느려진 원인을 CPU 사용률보다 ELU로 보고 파드 수도 ELU로 정하는 쪽이 맞지 않을까 싶다.

## References

- [Node.js — perf_hooks: performance.eventLoopUtilization()](https://nodejs.org/api/perf_hooks.html#performanceeventlooputilizationutilization1-utilization2)
- [Node.js Event-Loop Aware Autoscaling: Scale on ELU, Not Just CPU](https://medium.com/@kaushalsinh73/node-js-event-loop-aware-autoscaling-scale-on-elu-not-just-cpu-c909320ae29d)
- [Kubernetes — Horizontal Pod Autoscaling: Support for multiple metrics](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/#scaling-on-multiple-metrics)
- [KEDA — Scaling Modifiers](https://keda.sh/docs/latest/reference/scaledobject-spec/#scalingmodifiers)
- [Kubernetes — Pod Quality of Service Classes](https://kubernetes.io/docs/concepts/workloads/pods/pod-qos/)
- [Kubernetes — Limit Ranges](https://kubernetes.io/docs/concepts/policy/limit-range/)
- [Kubernetes — Resource Quotas](https://kubernetes.io/docs/concepts/policy/resource-quotas/)
- [prom-client — default metrics](https://github.com/siimon/prom-client#default-metrics)
- [Prometheus — rate()](https://prometheus.io/docs/prometheus/latest/querying/functions/#rate)
- [NodeSource — Event Loop Utilization with Node.js](https://www.nodesource.com/blog/event-loop-utilization-nodejs)
- [Kubernetes — Horizontal Pod Autoscaling](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/)
- [Node.js Event-Loop Aware Autoscaling: Scale on ELU, Not Just CPU](https://medium.com/@kaushalsinh73/node-js-event-loop-aware-autoscaling-scale-on-elu-not-just-cpu-c909320ae29d)
- [Intel — Processor Numbers](https://www.intel.com/content/www/us/en/processors/processor-numbers.html)
- [Intel — Gaming Processor Names](https://www.intel.com/content/www/us/en/gaming/resources/gaming-processor-names.html)
- [AMD — EPYC 9654](https://www.amd.com/en/products/processors/server/epyc/4th-generation-9004-and-8004-series/amd-epyc-9654.html)
- [AWS — CPU options for Amazon EC2 instances](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-optimize-cpu.html)
- [AWS Graviton Performance Runbook — System load and compute headroom](https://aws.github.io/graviton/perfrunbook/system-load-and-compute-headroom.html)
- [Tsuna — How long does it take to make a context switch?](https://blog.tsunanet.net/2010/11/how-long-does-it-take-to-make-context.html)
- [Intel — Hyper-Threading Technology](https://www.intel.com/content/www/us/en/gaming/resources/hyper-threading.html)
- [Linux kernel — EEVDF Scheduler](https://docs.kernel.org/scheduler/sched-eevdf.html)
- [Linux kernel — kernel/sched/fair.c (sysctl_sched_base_slice)](https://github.com/torvalds/linux/blob/master/kernel/sched/fair.c)
- [Linux kernel — CFS Bandwidth Control](https://docs.kernel.org/scheduler/sched-bwc.html)
- [Linux kernel — Control Group v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- [Kubernetes — Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
- [Kubernetes — New Conversion from cgroup v1 CPU Shares to v2 CPU Weight](https://kubernetes.io/blog/2026/01/30/new-cgroup-v1-to-v2-cpu-conversion-formula/)
- [Node.js — Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)
- [libuv — Thread pool work scheduling](https://docs.libuv.org/en/v1.x/threadpool.html)
- [epoll(7)](https://man7.org/linux/man-pages/man7/epoll.7.html)
- [V8 — Concurrent marking](https://v8.dev/blog/concurrent-marking)
- [Go — Container-aware GOMAXPROCS](https://go.dev/blog/container-aware-gomaxprocs)
- [OpenJDK — JDK-8281181 Do not use CPU Shares to compute active processor count](https://bugs.openjdk.org/browse/JDK-8281181)
