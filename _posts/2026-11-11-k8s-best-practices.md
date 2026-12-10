---
title: K8S 무중단 배포/운영
description: 기본 설정의 롤링 업데이트에서 요청이 끊기는 순간을 파드 교체 순서대로 따라간다. readiness probe, maxUnavailable 0, preStop, PDB로 막는 방법을 정리한다.
date: 2026-11-11 12:00:00 +0900
series: Kubernetes
tags: [kubernetes, probe, rolling-update, graceful-shutdown, pdb, topology-spread]
scripts: [figures/k8s-best-practices.js, figures/k8s-best-practices-v.js]
hero_figure: k8s-best-practices-overview
---

## Rolling Update

Deployment는 파드를 몇 개(replicas) 띄울지와 어떤 버전으로 띄울지 적는 객체다. 파드는 컨테이너를 묶은 실행 단위다. Deployment는 버전마다 ReplicaSet을 둔다. ReplicaSet은 정해진 수의 파드를 유지하는 객체다.

새 버전을 배포하면 Deployment는 새 ReplicaSet을 만들어 조금씩 늘리고 옛 ReplicaSet을 그만큼 줄인다. 이렇게 파드를 몇 개씩 바꿔 끼우는 방식이 롤링 업데이트(rolling update)다. 배포 중에는 ReplicaSet 두 개가 함께 있는 것을 `kubectl get rs`로 확인할 수 있다.

```text
$ kubectl get rs -l app=api
NAME             DESIRED   CURRENT   READY   AGE
api-7c9d8f6b5    3         3         3       3d
api-5f4b7c8d9    2         2         1       20s
```

- `api-7c9d8f6b5`: 옛 버전 v1의 ReplicaSet. 4개에서 3개로 줄었다.
- `api-5f4b7c8d9`: 새 버전 v2의 ReplicaSet. 2개를 띄웠고 1개가 준비됐다.
- 이름 끝의 해시: 파드 템플릿의 해시(`pod-template-hash`). 버전마다 다르다.

요청은 Service를 거쳐 파드로 간다. Service는 같은 앱 파드 여럿 앞에 세운 고정 주소 하나다. Service는 라벨로 파드를 고르고 두 ReplicaSet의 파드는 같은 `app: api` 라벨을 단다. 그래서 배포하는 동안 v1과 v2 파드가 함께 요청을 받고 파드가 바뀔 때마다 Service가 요청을 넘길 파드 목록도 바뀐다.

기본 설정에서는 새 파드가 준비되기 전에 요청을 받고 옛 파드는 노드 규칙에서 빠지기 전에 내려가 요청이 실패한다. 파드를 바꾸는 동안 여러 구성 요소가 서로를 기다리지 않고 따로 움직이기 때문이다.

한 번에 몇 개를 더 띄우고 몇 개를 비워 둘지는 두 값이 정한다.

- `maxSurge`: replicas보다 더 띄울 수 있는 파드 수. 기본 25%, 올림.
- `maxUnavailable`: 사용 가능하지 않아도 되는 파드 수. 기본 25%, 내림.

올림과 내림이 달라서 replicas에 따라 기본값의 동작이 달라진다. 아래 그림의 v1, v2는 앱 버전이다.

```text
replicas 3:  maxSurge 0.75 → 1, maxUnavailable 0.75 → 0   사용 가능 3개 유지
replicas 4:  maxSurge 1.0  → 1, maxUnavailable 1.0  → 1   3개까지 줄어듦
replicas 10: maxSurge 2.5  → 3, maxUnavailable 2.5  → 2   8개까지 줄고 최대 13개
```

<figure class="fig" data-figure="k8s-best-practices-rolling" data-scene="1">
  <figcaption>기본값 25%, 25%의 준비된 파드 수</figcaption>
</figure>

보통 replicas를 늘리면 배포도 더 안전해진다고 생각하지만 replicas 4에서는 이 내림 때문에 사용 가능한 파드가 3개로 준다. 기본값은 새 파드를 띄우면서 옛 파드도 내리기 때문이다. 배포하는 동안 파드 넷이 받던 요청을 셋이 나눠 받는다.

<figure class="fig" data-figure="k8s-best-practices-rolling" data-scene="2">
  <figcaption>maxUnavailable 0의 준비된 파드 수</figcaption>
</figure>

maxUnavailable을 0으로 두면 새 파드가 준비된 뒤에야 옛 파드를 내린다. 준비된 파드는 배포 내내 4개다.

```yaml
  replicas: 4
  minReadySeconds: 10
  strategy:
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
```

- `maxSurge: 1`: 배포하는 동안 파드를 하나 더 띄워 5개까지 둔다.
- `maxUnavailable: 0`: 사용 가능한 파드를 4개 아래로 줄이지 않는다.
- `minReadySeconds: 10`: 새 파드가 Ready가 된 뒤 10초 동안 멀쩡해야 사용 가능으로 센다.

Deployment가 만든 새 파드 C는 스케줄러가 노드 1을 골라 그 노드의 kubelet에 맡긴다. 스케줄러는 파드를 놓을 노드를 고르는 프로그램이고 노드는 서버 한 대다. kubelet은 노드마다 돌며 컨테이너를 띄우고 probe를 실행하는 프로그램이다.

## Container Startup

노드 1의 kubelet이 C의 컨테이너를 띄운다. 그 뒤로 kubelet은 probe로 앱의 상태를 주기적으로 묻는다. liveness probe는 그중 멈춘 컨테이너를 다시 띄우는 검사다. 실패가 이어지면 kubelet이 컨테이너를 재시작한다. 값을 적지 않으면 이렇게 돈다.

```text
periodSeconds 10, timeoutSeconds 1, failureThreshold 3
→ 10초마다 묻고 1초 안에 답이 없으면 실패, 3번 연속이면 재시작
```

<figure class="fig" data-figure="k8s-best-practices-startup" data-scene="1">
  <figcaption>startupProbe 없음: 기동 중 재시작</figcaption>
</figure>

보통 liveness가 기동이 끝날 때까지 기다려 준다고 생각하지만 liveness는 기동 시간을 모른다. 기본값이면 컨테이너가 뜬 뒤 3번 × 10초, 30초 안에 응답하지 못하면 재시작된다. 기동에 60초가 걸리는 JVM 앱은 기동을 끝내지 못하고 재시작을 되풀이하다 CrashLoopBackOff(재시작 대기가 10초, 20초로 점점 늘어나는 상태)에 빠진다.

<figure class="fig" data-figure="k8s-best-practices-startup" data-scene="2">
  <figcaption>startupProbe 있음: 기동 완료 뒤 liveness</figcaption>
</figure>

kubelet은 startup probe가 한 번 성공할 때까지 liveness와 readiness를 돌리지 않는다. 그래서 60초 기동이 끝난 뒤에야 liveness가 원래 주기로 돈다.

```yaml
startupProbe:
  httpGet: { path: /livez, port: 8080 }
  periodSeconds: 10
  failureThreshold: 30   # 최대 300초까지 기동을 기다린다
```

startup probe가 통과해도 앱이 요청을 받을 준비가 됐다는 뜻은 아니다. 그 판단은 readiness probe가 한다.

## Readiness Check

새 파드가 뜨고 곧바로 요청을 받으면 설정 로드가 덜 끝난 앱은 이 요청에 connection refused를 낸다. Service는 받은 요청을 준비된(Ready) 파드 중 하나에만 넘긴다.

```flow
요청 → Service → 준비된 파드
```

**readiness probe**: kubelet이 주기적으로 앱에 "요청을 받을 수 있는가"를 묻는 검사.

<figure class="fig" data-figure="k8s-best-practices-readiness" data-scene="1">
  <figcaption>readiness 없음: 기동 중 요청 실패</figcaption>
</figure>

이 검사가 없는 컨테이너는 시작하자마자 Ready로 친다. 새 파드 C는 Running이 되자마자 엔드포인트에 들어가고 기동이 끝날 때까지 받은 요청이 실패한다.

<figure class="fig" data-figure="k8s-best-practices-readiness" data-scene="2">
  <figcaption>readiness 있음: 통과 뒤 요청</figcaption>
</figure>

readiness probe를 두면 새 파드는 검사를 통과한 뒤에야 요청을 받는다. 그동안 요청은 기존 파드 A와 B로만 간다.

```yaml
readinessProbe:
  httpGet: { path: /ready, port: 8080 }
  periodSeconds: 5
  failureThreshold: 3
```

`periodSeconds`는 묻는 간격이다. `failureThreshold`번 연속 실패하면 파드의 Ready가 false가 된다. 그러면 그 파드가 속한 모든 Service에서 요청을 넘길 대상에서 빠진다. 다시 통과하면 돌아온다.

이 단계에서 바뀌는 것은 EndpointSlice의 표시 하나다. EndpointSlice는 한 Service에 속한 파드들의 IP 목록이고 API 서버(클러스터의 상태를 모아 두는 창구)에 있다. 어느 파드가 Service에 속하는지는 파드에 붙인 이름표(라벨)로 정하고 IP마다 "요청을 보내도 되는지" 표시(`ready`)가 붙는다. 이 표시는 파드가 readiness 검사를 통과했고 삭제 중이 아닐 때만 켜진다.

보통 DB까지 살아 있어야 준비됐다고 생각하지만 readiness는 컨테이너가 살아 있는 내내 돈다. 모든 파드가 같이 쓰는 DB를 검사에 넣으면 DB가 몇 초 흔들릴 때 모든 파드가 한꺼번에 빠진다. 오류 응답조차 줄 파드가 없어진다. 그래서 앱 자신의 준비만 본다.

readiness는 트래픽을 뺄 뿐 컨테이너를 고치지 않는다. 교착에 빠져 영영 응답하지 못하는 컨테이너도 트래픽에서 빠진 채 남는다. 이런 컨테이너는 Container Startup 절의 liveness가 재시작한다.

readiness는 롤아웃의 브레이크 노릇도 한다. Rolling Update 절의 maxUnavailable이 세는 "사용 가능"은 파드가 Ready가 된 뒤 `minReadySeconds` 동안 멀쩡했다는 뜻이다. probe가 없으면 기동 중인 새 파드도 바로 사용 가능으로 세어 옛 파드를 계속 내려 버린다.

다만 EndpointSlice가 바뀌어도 요청이 실제로 C에 닿으려면 각 노드의 규칙이 바뀌어야 한다.

## Node Rule Sync

<figure class="fig" data-figure="k8s-best-practices-sync">
  <figcaption>readiness 통과에서 노드 규칙 반영까지</figcaption>
</figure>

보통 C가 ready가 되는 순간 요청이 온다고 생각하지만 요청은 노드 규칙을 따라간다. 요청은 Service IP로 보낸다. 보낸 쪽 노드의 iptables 규칙(커널이 패킷의 목적지를 바꾸는 규칙)이 Service IP를 `ready`인 파드 IP 하나로 바꾼다.

```flow
요청 → Service IP → 노드의 iptables 규칙 → 준비된 파드
```

규칙은 요청과 따로 만들어진다. kubelet이 검사 결과를 API 서버에 올리면 EndpointSlice가 바뀐다. kube-proxy는 노드마다 돌며 그 목록을 iptables 규칙으로 고치는 프로그램이다. 위 그림처럼 C가 규칙에 오른 뒤에야 요청이 C로도 간다.

kube-proxy는 규칙 갱신을 최소 1초 간격으로 묶는다. 그래서 파드 상태가 바뀐 순간과 모든 노드의 규칙이 바뀐 순간 사이에는 **늘 시차가 있다.** 파드가 규칙에 오를 때도 빠질 때도 같다.

## Old Pod Termination

C가 사용 가능해지면 Deployment가 노드 2에 있는 옛 파드 A를 지운다. 내리는 파드에도 마지막 순간까지 요청이 온다. 파드 삭제는 API 서버가 파드에 삭제 시각과 유예 시간(기본 30초)을 적는 데서 시작한다. 그 뒤 kubelet과 컨트롤 플레인이 동시에 움직인다. 컨트롤 플레인은 API 서버와 스케줄러처럼 클러스터 전체를 관리하는 프로그램 묶음이다.

- kubelet: preStop 훅(종료 직전에 실행할 명령이나 대기)을 실행하고 끝나면 컨테이너의 첫 프로세스(PID 1)에 정상 종료를 청하는 SIGTERM을 보낸다. 유예 시간이 지나면 강제 종료 신호 SIGKILL로 끝낸다.
- 컨트롤 플레인: EndpointSlice에서 그 파드를 `ready: false`로 바꾸고 각 노드의 kube-proxy와 로드밸런서가 규칙에서 뺀다.

보통 파드가 규칙에서 먼저 빠진 뒤 종료된다고 생각하지만 둘은 서로를 기다리지 않는다. 앱이 SIGTERM을 받자마자 내려가면 앞 절의 시차 동안 들어온 요청이 실패한다. 아래 두 그림은 파드 A를 지울 때 preStop이 없는 경우와 preStop에서 5초 기다리는 경우다.

<figure class="fig" data-figure="k8s-best-practices-prestop" data-scene="1">
  <figcaption>preStop 없음: 파드 A 삭제</figcaption>
</figure>

preStop이 없으면 A는 삭제 직후 내려가지만 규칙에서는 kube-proxy가 규칙을 고친 뒤에 빠진다. 그림은 이 시차를 2초로 둔 예시다. 그동안 A로 간 요청이 실패한다.

<figure class="fig" data-figure="k8s-best-practices-prestop" data-scene="2">
  <figcaption>preStop sleep 5: 파드 A 삭제</figcaption>
</figure>

preStop에서 5초를 기다리면 규칙에서 먼저 빠진 뒤에 SIGTERM이 와서 실패가 없다. 기다리는 동안에도 A는 들어온 요청을 처리한다.

```yaml
      lifecycle:
        preStop:
          sleep: { seconds: 5 }   # 1.30보다 오래된 클러스터는 exec로 sleep 5
```

`sleep` 동작은 kubelet이 직접 기다려서 이미지에 `sleep` 명령이 없어도 된다. exec로 쓰려면 이미지에 `sleep`이 있어야 한다.

preStop 시간도 유예 시간 30초 안에 든다. SIGTERM을 받은 앱은 새 연결을 그만 받고 처리 중인 요청을 끝낸 뒤 종료해야 한다. Node.js라면 `server.close()`의 콜백이 남은 요청이 끝난 뒤에 불린다.

```js
process.on('SIGTERM', () => server.close(() => process.exit(0)));
```

신호는 PID 1만 받는다. ENTRYPOINT를 셸 형식(`ENTRYPOINT node server.js`)으로 쓰면 `/bin/sh -c`가 PID 1이 되어 앱에는 SIGTERM이 가지 않는다. 앱은 30초를 채운 뒤 SIGKILL로 끝난다. `["node", "server.js"]`처럼 exec 형식으로 쓴다.

## Limitations

이 구조는 파드를 하나씩 바꾸면서 요청을 놓치지 않는다. 새 파드는 readiness를 통과해 규칙에 오른 뒤에 요청을 받는다. 옛 파드는 preStop 동안 규칙에서 빠진 뒤에 SIGTERM을 받는다. 하지만 문제가 세 가지 있다.

- **자원**: `maxSurge: 1, maxUnavailable: 0`은 배포하는 동안 파드가 5개라 자원을 더 쓴다. 파드 하나를 더 띄울 여유가 없으면 롤아웃이 멈춘다.
- **liveness 재시작**: 기본 liveness는 느린 것과 멈춘 것을 구별하지 못한다. 부하가 몰리면 재시작 하나가 다음 재시작을 부른다.
- **노드 단위 중단**: 롤링 업데이트부터 옛 파드 종료까지의 순서는 Deployment가 파드를 바꿀 때만 지켜진다. drain은 노드의 파드를 한꺼번에 내보내고 노드 장애는 그 노드의 파드를 한 번에 멈춘다.

### Liveness Restart Cascade

Container Startup 절의 liveness 기본값은 멈춘 컨테이너를 30초 안팎에 다시 띄우지만 느린 것과 멈춘 것을 구별하지 못한다. 부하가 몰리면 health 응답도 다른 요청 뒤에서 기다리느라 1초를 넘기기 쉽다. 아래 두 그림은 부하가 몰릴 때 느린 응답도 실패로 보는 liveness와 멈춤만 실패로 보는 liveness의 응답 시간과 서비스 중인 파드 수다.

<figure class="fig" data-figure="k8s-best-practices-liveness" data-scene="1">
  <figcaption>느린 응답에 재시작하는 liveness</figcaption>
</figure>

느린 응답도 실패로 보면 A가 재시작되는 동안 A가 받던 요청이 B와 C로 몰려 둘도 차례로 재시작된다. 재시작은 부하를 없애지 못하고 남은 파드로 옮길 뿐이다.

<figure class="fig" data-figure="k8s-best-practices-liveness" data-scene="2">
  <figcaption>멈춤에만 재시작하는 liveness</figcaption>
</figure>

멈출 때만 재시작하면 세 파드가 느려지기만 하고 부하가 지나가면 돌아온다. 두 기준의 차이는 재시작이 부하를 다른 파드로 옮기느냐에 있다. 느린 응답에 재시작하면 도미노처럼 재시작 하나가 다음 재시작을 부른다.

liveness 검사는 DB 같은 바깥 의존 없이 앱 프로세스 안에서 끝내고 readiness보다 오래 기다리게 둔다. 그러면 트래픽에서 먼저 빠지고 그래도 회복하지 못할 때만 재시작된다.

```yaml
livenessProbe:
  httpGet: { path: /livez, port: 8080 }
  timeoutSeconds: 5
  failureThreshold: 6   # 10초 간격으로 6번, 1분 동안 응답이 없을 때만 재시작
```

### Drain

노드를 업그레이드할 때는 `kubectl drain`으로 노드를 비운다. drain은 노드에 새 파드가 오지 않게 표시한 뒤 그 노드의 파드마다 Eviction API를 부른다. Eviction API는 조건을 지키며 파드를 내보내 달라는 요청이다. eviction도 옛 파드 종료와 같은 순서를 밟는다.

보통 drain도 롤링 업데이트처럼 하나씩 내린다고 생각하지만 막는 조건이 없으면 drain은 노드의 파드를 한꺼번에 내보낸다. replicas 3 중 둘이 그 노드에 있으면 대체 파드가 준비될 때까지 1개로 버틴다.

### Node Failure

노드 장애나 커널 패닉은 운영 작업이 아니다. 대체 파드가 뜰 때까지 버틸 파드가 다른 노드에 남아 있어야 한다. 어느 노드에 파드가 남는지는 스케줄러가 처음에 파드를 어디에 놓았느냐로 정해진다.

보통 스케줄러가 파드를 노드마다 알아서 나눈다고 생각하지만 클러스터 기본 분산 규칙은 노드 기준 maxSkew 3, `ScheduleAnyway`다. skew는 같은 앱 파드가 가장 많은 노드와 가장 적은 노드의 개수 차이다. `ScheduleAnyway`는 어겨도 배치를 막지 않는다. 그래서 replicas 3이 한 노드에 모두 들어가도 규칙 안이다. 몰려 있으면 노드 하나가 멈출 때 하나도 남지 않는다.

## Alternatives

### PodDisruptionBudget

PodDisruptionBudget(PDB)은 drain처럼 운영 작업이 일으키는 중단에서 동시에 내려갈 수 있는 파드 수를 정한다. Eviction API는 요청마다 PDB를 확인한다. 지금 내보내면 PDB를 어길 때는 `429 Too Many Requests`로 거부하고 drain은 잠시 뒤 다시 요청한다.

```yaml
kind: PodDisruptionBudget
spec:
  minAvailable: 2
  selector: { matchLabels: { app: api } }
```

- `minAvailable: 2`: 준비된 파드를 2개 아래로 줄이는 eviction을 거부한다.
- `selector`: `app: api` 라벨이 붙은 파드에 적용한다.

replicas 3 중 A1과 A2가 있는 노드를 minAvailable 2로 drain하면 이렇게 진행된다.

1. drain이 A1과 A2마다 Eviction API를 부르고 API 서버가 PDB를 확인한다.
2. A1의 eviction은 허용된다. A1이 규칙에서 빠지고 그 노드의 kubelet이 옛 파드 종료와 같은 순서로 내린다.
3. 스케줄러가 대체 파드 A1'을 다른 노드에 놓는다.
4. A2의 eviction은 429로 거부된다. A1'이 Ready가 된 뒤에 다시 요청하면 내려간다.

아래 두 그림은 같은 drain을 PDB 없이 할 때와 minAvailable 2로 할 때의 준비된 파드 수를 비교한다.

<figure class="fig" data-figure="k8s-best-practices-pdb" data-scene="1">
  <figcaption>PDB 없이 drain할 때</figcaption>
</figure>

PDB가 없으면 A1과 A2가 같이 내려간다. 새 파드가 준비될 때까지 준비된 파드는 1개다.

<figure class="fig" data-figure="k8s-best-practices-pdb" data-scene="2">
  <figcaption>minAvailable 2로 drain할 때</figcaption>
</figure>

minAvailable 2를 두면 준비된 파드가 2개 아래로 내려가지 않는다. 대신 drain은 대체 파드의 기동 시간만큼 더 걸린다. 파드를 직접 지우면 Eviction API를 거치지 않아 PDB를 건너뛴다. 롤링 업데이트의 개수도 PDB가 아니라 maxUnavailable이 정한다. 노드 장애는 운영 작업이 아니라서 PDB가 막지 못한다.

### Topology Spread

존(zone)은 전원과 네트워크를 따로 쓰는 데이터센터 구역이다. 아래 설정은 같은 앱 파드를 존마다, 그리고 노드마다 고르게 나눈다.

```yaml
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: DoNotSchedule
    labelSelector: { matchLabels: { app: api } }
    matchLabelKeys: [pod-template-hash]
  - maxSkew: 1
    topologyKey: kubernetes.io/hostname
    whenUnsatisfiable: ScheduleAnyway
    labelSelector: { matchLabels: { app: api } }
    matchLabelKeys: [pod-template-hash]
```

- `maxSkew: 1`, `topologyKey`: 존 사이, 노드 사이 파드 수 차이를 1 안으로 맞춘다.
- `DoNotSchedule`은 차이를 maxSkew 안으로 맞출 수 없으면 파드를 Pending(놓을 노드를 못 찾아 대기하는 상태)으로 둔다. 존은 이렇게 반드시 나누고 노드는 `ScheduleAnyway`로 되도록 나눈다.
- `pod-template-hash`를 넣으면 같은 버전 파드끼리만 센다. 없으면 롤링 업데이트 중 곧 빠질 옛 파드까지 세어 새 파드가 한쪽으로 쏠릴 수 있다.

아래 두 그림은 기본 분산 규칙만 있을 때와 노드마다 하나씩 둘 때 노드 1이 멈추는 경우를 비교한다.

<figure class="fig" data-figure="k8s-best-practices-spread" data-scene="1">
  <figcaption>기본 분산 규칙: 노드 1 장애</figcaption>
</figure>

기본 규칙만 있으면 세 파드가 노드 1에 몰릴 수 있다. 노드 1이 멈추면 이 앱의 파드는 하나도 남지 않는다.

<figure class="fig" data-figure="k8s-best-practices-spread" data-scene="2">
  <figcaption>topology spread: 노드 1 장애</figcaption>
</figure>

topology spread로 노드마다 하나씩 두면 노드 1이 멈춰도 둘이 남는다. 존 규칙은 같은 일을 존 단위로 해서 존 하나가 통째로 멈춰도 다른 존의 파드가 대체 파드가 뜰 때까지 버틴다. 대신 분산은 스케줄할 때만 맞춘다. 나중에 쏠려도 스케줄러는 파드를 옮기지 않는다.

## Summary

롤링 업데이트에는 readiness probe와 maxUnavailable 0, preStop sleep을 함께 두는 편이 안정적일 것으로 보인다. 노드 작업과 장애는 이 순서 밖에서 일어나므로 PDB와 존 분산을 따로 두는 편이 낫다.

## References

- [Kubernetes — EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/)
- [Kubernetes — kube-proxy](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-proxy/)
- [Kubernetes — Liveness, Readiness, and Startup Probes](https://kubernetes.io/docs/concepts/workloads/pods/probes/)
- [Kubernetes — Configure Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- [Kubernetes — Pod Lifecycle](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)
- [Kubernetes — Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)
- [Kubernetes — Termination of Pods](https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/)
- [Kubernetes — Container Lifecycle Hooks](https://kubernetes.io/docs/concepts/containers/container-lifecycle-hooks/)
- [Kubernetes — Feature Gates](https://kubernetes.io/docs/reference/command-line-tools-reference/feature-gates/)
- [Kubernetes — Disruptions](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/)
- [Kubernetes — API-initiated Eviction](https://kubernetes.io/docs/concepts/scheduling-eviction/api-eviction/)
- [Kubernetes — Specifying a Disruption Budget](https://kubernetes.io/docs/tasks/run-application/configure-pdb/)
- [Kubernetes — Safely Drain a Node](https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/)
- [Kubernetes — Pod Topology Spread Constraints](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/)
- [Node.js — http.Server close()](https://nodejs.org/api/http.html#serverclosecallback)
- [Docker — Dockerfile reference, ENTRYPOINT](https://docs.docker.com/reference/dockerfile/#entrypoint)
- 원글: [K8S best practices #1](https://kimjanghyun1010.tistory.com/46), [K8S best practices #2](https://kimjanghyun1010.tistory.com/47), [K8S best practices #3](https://kimjanghyun1010.tistory.com/48)
