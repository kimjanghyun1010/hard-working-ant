---
title: CPU 이해하기
description: 요청이 스레드에 닿아 vCPU에서 돌기까지 이벤트 루프, 스케줄러, request, limit을 차례로 지나며 CPU가 남는데도 서버가 느려지는 이유를 따라간다.
date: 2026-10-25 12:00:00 +0900
series: Back to the Basic
tags: [cpu, kubernetes, cgroup, linux, nodejs]
scripts: [figures/cpu.js]
---

## 요약

- vCPU 하나는 한 순간에 스레드(CPU를 받아 일을 하는 실행 줄기) 하나만 돌린다. 그래도 요청 하나는 CPU를 십여 ms만 쓰고 나머지는 DB 응답 같은 것을 기다려서, vCPU 4개로 스레드 수백 개가 돈다.
- Node.js는 JS 코드를 스레드 하나에서 돌린다. 그래서 코드 한 덩어리가 CPU를 오래 잡으면 나머지 요청이 전부 멈춘다. 메모리를 정리하는 스레드는 따로 돌아서, 프로세스 전체로는 CPU를 1개보다 더 쓴다.
- request는 컨테이너들이 CPU를 두고 다툴 때 나눠 받을 몫의 비율이다. CPU가 남으면 몫보다 더 쓰고, 실제 쓰는 양보다 낮게 잡으면 다툴 때 그만큼 덜 받는다.
- limit은 컨테이너가 100ms마다 쓸 수 있는 CPU 시간의 상한이다. 다 쓰면 서버에 CPU가 남아도 그 100ms가 끝날 때까지 멈춘다. 이 멈춤과 다툼은 사용률 그래프에 잘 안 보여서, 멈춘 주기의 비율과 압력 지표(`cpu.pressure`)로 잰다.
- limit을 빼면 멈춤은 사라진다. 대신 Go, Java, Node.js 같은 실행 환경(런타임)이 서버의 CPU 전체를 자기 몫으로 보고 스레드를 그만큼 띄운다. 그래서 스레드 수를 request에 맞춰 직접 정한다.

## 전체 구조

스레드는 프로그램 안에서 CPU를 받아 실제로 일을 하는 실행 줄기다. 커널은 하드웨어를 나눠 주는 운영체제의 중심부다. 실행할 스레드가 CPU보다 많으면 커널이 누구를 얼마나 돌릴지 정한다.

쿠버네티스가 컨테이너마다 거는 request와 limit은 이 결정에 끼어드는 두 값이다. 노드는 서버 한 대, 파드는 컨테이너를 묶은 실행 단위다. 예로 드는 앱은 파드에서 도는 Node.js API 서버다. 스레드가 CPU를 바로 받을지는 아래 부품이 정한다.

- **앱 스레드**: 앱이 요청을 처리하는 스레드. 커널이 CPU에 올렸다 내렸다 한다.
- **실행 대기 줄**: CPU를 받으려고 기다리는 스레드의 줄.
- **스케줄러**: 줄에서 다음에 돌릴 스레드를 고르는 커널 부분. request가 여기에 쓰인다.
- **쿼터**: 컨테이너가 100ms마다 쓸 수 있는 CPU 시간의 상한. limit이 여기에 쓰인다.
- **vCPU**: 리눅스가 CPU 하나로 보는 실행 자리. 한 번에 스레드 하나를 돌린다. 쿠버네티스의 CPU 1은 vCPU 하나의 시간이다.
- **cgroup**: 컨테이너 하나의 스레드를 묶는 리눅스 기능. 흐름 줄에는 따로 없고, 스케줄러와 쿼터가 이 묶음 단위로 몫과 상한을 센다.

```flow
요청 → 앱 스레드 → 실행 대기 줄 → 스케줄러(request) → 쿼터(limit) → vCPU
```

화살표는 요청을 맡은 스레드가 vCPU에 오르기까지 거치는 차례다.

1. 코어와 스레드: vCPU 하나가 스레드 하나를 돌리고, 나머지는 대기 줄에서 기다린다.
2. Node.js 이벤트 루프: 앱 스레드 하나가 요청 여럿을 맡는다.
3. 스케줄러와 request: 대기 줄의 차례와 경합 때 몫을 정한다.
4. limit과 쓰로틀링: 쿼터가 바닥나면 노드 CPU가 남아도 멈춘다.
5. 사용률과 PSI: 대기 줄에서 기다린 시간을 PSI(압력 지표)로 잰다.
6. 설정 기준: request, limit, 런타임의 CPU 수

## 코어와 스레드

CPU에서 명령을 실행하는 단위는 코어다. CPU 하나에 코어가 여러 개 있고, 리눅스는 코어(하이퍼스레딩을 켜면 코어 하나에 둘)를 vCPU로 센다. vCPU 하나는 한 순간에 스레드 하나만 돌린다.

그래도 vCPU 4개 서버에서 스레드 200개가 잘 돈다. 스레드 대부분은 DB나 디스크 응답을 기다리며 CPU에서 내려가 있다. 아래 그림처럼 100ms 걸린 API 요청이 CPU를 쓴 시간은 처음과 끝의 십여 ms뿐이다.

<figure class="fig" data-figure="cpu-os-threads">
  <figcaption>요청 하나가 CPU를 쓰는 시간과 DB를 기다리는 시간</figcaption>
</figure>

CPU를 받을 준비가 된 스레드가 vCPU보다 많으면, 남는 스레드는 실행 대기 줄에서 차례를 기다린다. API 서버가 CPU 때문에 느려지는 것은 대개 그 십여 ms의 계산 구간에 CPU를 바로 받지 못하고 이 줄에서 기다릴 때다.

## Node.js 이벤트 루프

연결 1만 개에 스레드를 하나씩 두면 스레드 1만 개를 번갈아 돌리는 비용이 커진다. Node.js는 JS를 메인 스레드 하나에서만 돌리고 기다림은 커널에 맡긴다.

메인 스레드는 이벤트 루프(event loop), 곧 "준비된 일을 꺼내 콜백을 부르고 다시 기다리는" 반복을 돈다. 기다림은 epoll이 맡는다. epoll은 소켓 여러 개를 한꺼번에 지켜보는 리눅스 기능이고, 메인 스레드는 `epoll_wait` 한 번으로 준비된 소켓이 생길 때까지 대기한다.

프로세스에는 메인 말고도 스레드가 있다.

- 메인 스레드 1개: JS 실행과 이벤트 루프, 네트워크 I/O
- libuv 스레드 풀 기본 4개: 파일 읽기와 쓰기, `dns.lookup`, `crypto`, `zlib`. libuv는 Node가 OS의 I/O를 다루는 데 쓰는 C 라이브러리다.
- V8 헬퍼 스레드 기본 4개: GC와 JIT 컴파일. V8은 JS를 기계어로 바꿔 실행하는 엔진이다.
- `worker_threads`: CPU를 오래 쓰는 JS를 따로 돌릴 때만

이 스레드들 위로 일이 지나가는 길은 세 갈래다. 그림의 번호가 아래 목록의 번호다.

<figure class="fig" data-figure="cpu-node-arch" data-path="net">
  <figcaption>DB 쿼리 한 건: 네트워크는 메인 스레드가 epoll로 기다린다</figcaption>
</figure>

1. JS가 쿼리를 보내면 C++ 바인딩이 받는다.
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

그래서 JS를 도는 스레드는 하나여도 프로세스는 같은 시각에 CPU를 1개보다 더 쓸 수 있다. limit을 걸 때 이 점이 문제가 된다.

같은 DB 쿼리를 시간 순서로 놓으면 메인 스레드가 일하는 구간은 처음과 끝뿐이다. 대기하는 동안에는 CPU를 쓰지 않고 다른 요청의 콜백을 돈다.

<figure class="fig" data-figure="cpu-request-flow">
  <figcaption>쿼리 한 건 동안 JS 스레드가 일하는 구간</figcaption>
</figure>

반대로 콜백 하나가 CPU를 오래 잡으면 나머지는 전부 멈춘다. 대기 1만 건은 커널이 맡지만, 준비된 결과를 처리하는 것은 메인 스레드 하나다. 아래 그림은 무거운 요청 A가 메인 스레드를 잡은 사이 3ms에 도착한 요청 B를 보여 준다. A를 통째로 계산할 때와 5ms씩 쪼갤 때를 차례로 보여 주며 B가 기다리는 시간을 비교한다.

<figure class="fig" data-figure="cpu-eventloop">
  <figcaption>무거운 계산이 이벤트 루프를 막는 모습</figcaption>
</figure>

통째로 계산하면 B는 37ms를 기다리고, 5ms씩 쪼개면 2ms만 기다린다. 조각 사이마다 이벤트 루프가 한 바퀴 돌아 B의 콜백을 먼저 처리하기 때문이다. 일의 총량은 같아서 A가 끝나는 시각은 거의 같다.

```text
setImmediate(나머지)     다음 바퀴로 미룬다 → 사이에 B가 돈다
process.nextTick(나머지) 같은 차례 안에서 바로 이어진다 → 틈이 없다
```

계산이 복잡하면 `worker_threads`로 뺀다. API 서버에서 이런 계산은 대부분 JSON 변환이고, 응답이 10KB에서 1MB가 되면 변환 CPU도 약 100배 든다.

## 스케줄러와 request

메인 스레드가 계산할 차례가 되면 같은 노드의 다른 스레드들과 vCPU를 두고 겨룬다. 실행할 스레드가 vCPU보다 많으면 커널이 번갈아 돌린다. 스레드를 바꾸는 컨텍스트 스위칭(context switching)은 한 번에 수 µs가 걸리고, 바뀐 스레드는 캐시가 비어 한동안 느리게 돈다.

누구를 다음에 돌릴지는 커널 스케줄러가 정한다. 스케줄러는 스레드마다 가상 실행 시간을 쌓아 덜 쌓인 쪽에 먼저 차례를 준다. 가상 실행 시간은 실제로 쓴 시간을 weight(가중치)로 나눈 값이라, weight가 두 배인 스레드는 차례를 두 배 자주 받는다. 한 번에 주는 시간은 8코어 이상이면 약 3ms다(커널 `sched_base_slice` 기본값에서 계산).

request가 이 weight가 된다. request 500m은 kubelet을 거쳐 런타임(runc)이 컨테이너 cgroup 파일에 이렇게 적는다.

```text
cgroup v1: cpu.shares = 512   (CPU 1개 = 1024)
cgroup v2: cpu.weight = 59    (런타임에 따라 20)
```

CPU가 남으면 weight는 아무 제한이 없고, 노드가 꽉 찼을 때만 그 비율대로 나눠 받는다. kube-scheduler는 파드들의 request 합이 노드의 할당 가능 CPU(allocatable)를 넘지 않게 배치해서, 경합이 나도 각 파드는 적어도 request만큼 받는다.

아래 두 그림은 vCPU 1개 노드에 request 500m, limit 1000m인 서버를 두고 초당 요청을 올린 시뮬레이션이다. 요청 하나가 CPU 10ms를 쓰면 초당 100에서 vCPU가 꽉 찬다.

<figure class="fig" data-figure="cpu-share-alone">
  <figcaption>서버 하나일 때 초당 요청과 못 쓴 CPU</figcaption>
</figure>

<figure class="fig" data-figure="cpu-share-contend">
  <figcaption>서버 둘이 vCPU 하나를 나눌 때 초당 요청과 못 쓴 CPU</figcaption>
</figure>

혼자면 초당 100까지 원하는 CPU를 다 받는다. 둘이면 request 500m을 넘는 초당 50부터 모자라고, 초당 100에서는 각자 50건만 처리해 남는 요청이 대기 줄에 쌓인다. 둘 다 limit에 닿지 않아 쓰로틀 카운터는 0이고, 늘어나는 것은 CPU를 기다린 시간뿐이다.

## limit과 쓰로틀링

limit 1000m은 "vCPU 하나"가 아니라 "100ms마다 100ms어치"다. 스레드 둘이 vCPU 두 개에서 같이 돌면 50ms 만에 쿼터를 다 쓰고 나머지 50ms 동안 멈춘다. limit은 스케줄러와 별개인 대역폭 제어(CFS bandwidth control)가 맡는다.

- `cfs_period_us`: 시간을 나누는 주기. 기본 100ms
- `cfs_quota_us`: 한 주기 동안 컨테이너 전체가 쓸 수 있는 CPU 시간(쿼터). limit 500m이면 50ms

<figure class="fig" data-figure="cpu-cfs">
  <figcaption>limit 500m: 주기마다 쿼터 50ms를 쓰고 나머지는 멈춘다</figcaption>
</figure>

쿼터가 바닥나면 노드 CPU가 남아 있어도 그 컨테이너의 스레드는 주기가 끝날 때까지 실행되지 않는다. 이 대기를 쓰로틀링(throttling)이라 하고, 쿼터는 다음 주기에 다시 찬다.

limit을 넉넉히 주면 되지 않나 싶지만, 쿼터는 평균이 아니라 100ms 단위로 잰다. 평균 사용률이 limit의 40%여도 요청이 몰리는 100ms 안에서는 쿼터가 바닥난다. 아래 그림은 같은 요청이 몰릴 때 limit 1000m과 limit 없음을 차례로 보여 준다. 일이 끝나는 시각을 비교한다.

<figure class="fig" data-figure="cpu-burst">
  <figcaption>요청이 몰릴 때 limit이 자르는 구간</figcaption>
</figure>

같은 일이 limit 1000m에서는 130ms, limit 없이는 80ms에 끝난다. 50ms 차이는 쿼터를 다 쓰고 다음 주기를 기다린 시간이다.

"싱글 스레드니까 1코어면 된다"며 Node.js에 limit 1000m을 걸어도 쓰로틀이 걸린다. 변환이 만든 객체를 치우는 GC(가비지 컬렉션, 안 쓰는 메모리를 찾아 비우는 일)가 V8 헬퍼 스레드에서 메인 스레드와 같은 시각에 돌아, 두 스레드의 시간이 한 쿼터를 나눠 쓴다.

<figure class="fig" data-figure="cpu-node-limit">
  <figcaption>limit 1000m에서 JS 메인과 GC가 쿼터를 나눠 쓰는 100ms</figcaption>
</figure>

쓰로틀은 컨테이너의 `cpu.stat`에 남는다. 아래는 vCPU 12개 노드(WSL2, 커널 6.18)에서 Docker `--cpus=1`(limit 1000m과 같은 설정) 컨테이너에 계산만 하는 스레드 2개를 20초 돌린 뒤 읽은 값이다.

```text
$ cat /sys/fs/cgroup/cpu.stat
usage_usec 20103209
user_usec 20071012
system_usec 32197
nr_periods 201
nr_throttled 200
throttled_usec 22365968
```

201번의 주기 중 200번이 쿼터를 다 써서 멈췄고, 20초 동안 쓴 CPU는 정확히 1코어 × 20초다.

## 사용률과 PSI

경합도 쓰로틀도 CPU 사용률 그래프에는 잘 안 보인다. 사용률은 수집 간격(보통 15초 이상)의 평균이라 100ms 단위의 쓰로틀과 순간 경합이 묻힌다. 사용률 50%는 1초 중 500ms를 일했다는 뜻일 뿐, 차례를 기다린 스레드가 있었는지는 알려 주지 않는다.

"CPU를 기다린 시간"을 바로 재는 지표는 PSI(Pressure Stall Information)다. cgroup v2에서는 컨테이너마다 `cpu.pressure`에, 실행할 스레드가 있는데 CPU를 못 받은 시간의 비율이 나온다. 앞의 쓰로틀 컨테이너에서 같은 시각에 읽은 값이다.

```text
$ cat /sys/fs/cgroup/cpu.pressure
some avg10=41.24 avg60=13.34 avg300=3.12 total=10191781
full avg10=41.24 avg60=13.34 avg300=3.12 total=10191781
```

`some avg10=41.24`는 지난 10초 중 약 4.1초 동안 스레드 하나 이상이 CPU를 기다렸다는 뜻이다. `full`은 모든 스레드가 함께 기다린 비율인데, 쓰로틀은 컨테이너 전체를 한꺼번에 멈추므로 두 값이 같다.

사용률이 "얼마나 썼나"라면 PSI는 "얼마나 기다렸나"다. PSI가 오르면 CPU 때문에 느려진 것이고, 쓰로틀인지 경합인지는 `nr_throttled ÷ nr_periods`로 가른다.

## 설정 기준

request는 경합 때 받을 몫이라 실제 사용량을 재서 잡는다.

- 요청이 몇 ms 안에 끝나는 API 서버: 바쁜 시간대 사용량의 상위 5% 값(p95)
- 연결을 붙잡고 계속 계산하는 스트림: 연결 하나가 꾸준히 쓰는 양 × 연결 수. 연결 하나가 vCPU의 30%를 쓰면 vCPU 하나에 3개, 여유를 두면 2개다.

limit은 워크로드에 따라 둔다.

- I/O를 기다리는 웹 서버, API 서버: limit을 빼는 것을 고려한다. 몰리는 순간의 쓰로틀이 곧 응답 지연이다.
- ML 서빙, 연산 위주 작업: 다른 파드에 주는 영향과 재현성이 중요해 둘 다 정한다.
- 지연에 민감한 연산: request와 limit을 같은 정수로 둔다(Guaranteed QoS). kubelet의 CPU Manager를 static 정책으로 켜면 코어를 통째로 준다.

limit을 빼면 cgroup에 상한이 없어서 런타임이 노드 전체 코어를 자기 몫으로 본다. Go의 GOMAXPROCS, Java의 GC 스레드 수, Node.js에서 `os.availableParallelism()`으로 정한 워커 수가 모두 노드 코어 수가 된다. 64코어 노드에서 request 500m인 파드가 스레드 64개를 띄우면, 보장받는 0.5코어를 64개가 나눠 쓰느라 스위칭과 GC 비용만 커진다.

```text
Go       GOMAXPROCS
Java     -XX:ActiveProcessorCount
Node.js  워커 수
```

limit을 뺐다면 이 값들을 request에 맞춰 직접 정한다.

## 참고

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
