---
title: K8S 무중단 배포/운영
description: 파드가 뜨고, 검사받고, 교체되고, 내려가고, 노드에서 비워지는 동안 요청을 놓치지 않게 맞물리는 probe, 롤링 업데이트, preStop, PDB, 분산 배치를 파드의 일생 순서로 따라간다.
date: 2026-11-11 12:00:00 +0900
series: Kubernetes
tags: [kubernetes, probe, rolling-update, graceful-shutdown, pdb, topology-spread]
scripts: [figures/k8s-best-practices.js]
---

## 요약

- 준비 검사(readiness probe)가 없으면 컨테이너는 시작하자마자 요청을 받는다. 이 검사는 앱 자신이 준비됐는지만 보고, 모든 파드(컨테이너를 묶은 실행 단위)가 같이 쓰는 DB 상태는 넣지 않는다.
- 생존 검사(liveness probe)는 실패하면 컨테이너를 재시작한다. 기본값(10초마다, 1초 제한, 3번)은 느린 것과 멈춘 것을 구별하지 못해, 부하가 몰리면 연쇄 재시작을 부른다. 기동이 느린 앱은 기동을 따로 기다려 주는 검사를 둔다.
- 파드를 하나씩 새 버전으로 바꾸는 롤링 업데이트는 기본값에서 파드가 4개 이상이면 배포 중 요청을 받는 파드가 하나 준다. 동시에 빠져도 되는 수를 0으로 두면 새 파드가 준비된 뒤에 옛 파드를 내린다.
- 파드를 지우면 앱에 종료 신호가 가는 일과 요청을 받을 목록에서 빠지는 일이 동시에 시작된다. 그래서 종료 직전에 잠시 기다리게 해(preStop) 목록에서 먼저 빠지게 하고, 앱은 종료 신호를 받으면 처리 중인 요청을 끝낸다.
- 노드(서버 한 대)를 비우는 정비 작업은 동시에 내려도 되는 파드 수 한도(PDB)로 조절하지만, 노드가 갑자기 죽는 것은 이 한도로 막지 못한다. 그래서 처음부터 파드를 여러 노드와 데이터센터 구역에 나눠 둔다.

## 전체 구조

노드는 서버 한 대, 파드는 컨테이너를 묶은 실행 단위다. 쿠버네티스 구성 요소의 기본 동작은 [쿠버네티스 구조]({{ site.baseurl }}{% post_url 2026-10-28-k8s-architecture %})에 정리했다.

아래 장치들은 파드를 새로 띄우고 내리는 동안에도 요청이 준비된 파드로만 가게 한다.

- **kubelet**: 노드마다 돌며 컨테이너를 띄우고 검사(probe)한다. 검사 결과를 API 서버(클러스터의 상태를 모아 두는 창구)에 올린다.
- **EndpointSlice**: 한 Service에 속한 파드들의 IP 목록이다. 어느 파드가 속하는지는 파드에 붙인 이름표(라벨)로 정한다.
- **kube-proxy**: 노드마다 돌며 이 목록을 iptables 규칙(커널이 패킷의 목적지를 바꾸는 규칙)으로 바꾼다.
- **Service**: 파드 묶음 앞에 세운 고정 주소(Service IP) 하나다. 요청은 이 주소로 보내고, 보낸 쪽 노드의 iptables 규칙이 이를 파드 IP 하나로 바꾼다.
- **Deployment와 PDB**: 흐름 밖에서 한 번에 몇 개를 바꾸고, 몇 개까지 내려도 되는지 정한다.

```flow
요청 → Service IP → 노드의 iptables 규칙 → 준비된 파드
```

화살표는 요청 하나가 가는 길이다. 이 길의 규칙은 따로 만들어진다. kubelet이 검사 결과를 올리면 EndpointSlice 목록이 바뀌고, kube-proxy가 그 목록을 보고 노드마다 규칙을 고친다.

목록의 IP마다 "요청을 보내도 되는지" 표시(`ready`)가 붙는다. 이 표시는 파드가 준비 검사를 통과했고 삭제 중이 아닐 때만 켜진다. 평소 요청은 표시가 켜진 IP로만 간다.

목록 변경은 API 서버를 거쳐 노드마다 따로 반영된다. kube-proxy는 규칙 갱신을 최소 1초 간격으로 묶는다. 그래서 파드 상태가 바뀐 순간과 모든 노드의 규칙이 바뀐 순간 사이에는 **늘 시차가 있다.**

1. readiness probe: 목록에 들어가는 시점
2. liveness와 startup probe: 재시작하는 시점
3. 롤링 업데이트: 동시에 바꾸는 파드 수
4. 종료 순서와 preStop: 목록에서 먼저 빠지기
5. 노드 중단 대비: 노드가 비거나 죽을 때 남는 파드 수

## readiness probe

readiness probe가 없는 컨테이너는 시작하자마자 Ready로 친다. 설정 로드가 덜 끝난 앱도 곧바로 목록에 들어가 connection refused를 낸다.

readiness probe는 kubelet이 `periodSeconds`마다 앱에 묻는 검사다. `failureThreshold`번 연속 실패하면 파드의 Ready가 false가 되고, EndpointSlice 컨트롤러가 모든 Service의 목록에서 그 파드를 `ready: false`로 바꾼다. kube-proxy는 ready인 엔드포인트로만 보낸다.

```yaml
readinessProbe:
  httpGet: { path: /ready, port: 8080 }
  periodSeconds: 5
  failureThreshold: 3
```

아래 그림처럼 readiness probe를 두면 새 파드는 검사를 통과한 뒤에야 목록에 들어간다.

<figure class="fig" data-figure="k8s-best-practices-readiness">
  <figcaption>새 파드 C가 엔드포인트에 들어가는 시점</figcaption>
</figure>

readiness는 컨테이너가 살아 있는 내내 돈다. 모든 파드가 같이 쓰는 DB를 넣으면, DB가 몇 초 흔들릴 때 모든 파드가 한꺼번에 빠져 오류 응답조차 줄 파드가 없어진다. 그래서 앱 자신의 준비만 본다.

readiness는 트래픽을 뺄 뿐 컨테이너를 고치지 않는다. 교착에 빠져 영영 응답하지 못하는 컨테이너도 트래픽에서 빠진 채 남는다. 이런 컨테이너를 다시 띄우는 일은 liveness probe가 한다.

## liveness와 startup probe

liveness probe는 실패가 이어지면 kubelet이 컨테이너를 재시작하게 하는 검사다. 값을 적지 않으면 이렇게 돈다.

```text
periodSeconds 10, timeoutSeconds 1, failureThreshold 3
→ 10초마다 묻고, 1초 안에 답이 없으면 실패, 3번 연속이면 재시작
```

멈춘 컨테이너를 30초 안팎에 다시 띄우는 값이지만, 느린 것과 멈춘 것을 구별하지 못한다. 부하가 몰리면 health 응답도 다른 요청 뒤에서 기다리느라 1초를 넘기기 쉽다. 아래 그림은 부하가 몰릴 때 liveness가 느린 응답도 실패로 보는 경우와 멈춤만 실패로 보는 경우를 차례로 보여 준다. 서비스 중인 파드 수를 비교한다.

<figure class="fig" data-figure="k8s-best-practices-liveness">
  <figcaption>부하가 몰릴 때 liveness 기준에 따른 재시작</figcaption>
</figure>

느린 응답도 실패로 보면 A가 재시작되는 동안 A 몫의 요청이 B와 C로 몰려 둘도 차례로 재시작된다. 재시작은 부하를 없애지 못하고 남은 파드로 옮길 뿐이라, 도미노처럼 재시작 하나가 다음 재시작을 부른다. 멈출 때만 재시작하면 세 파드가 느려지기만 하고 부하가 지나가면 돌아온다.

liveness 검사는 앱 프로세스 안에서 끝내고, readiness보다 `failureThreshold`를 크게 둔다. 그러면 트래픽에서 먼저 빠지고, 그래도 회복하지 못할 때만 재시작된다.

liveness는 기동 시간도 모른다. 기본값이면 컨테이너가 뜬 뒤 3번 × 10초, 30초 안에 응답하지 못하면 재시작된다. 기동에 60초가 걸리는 JVM 앱은 기동을 끝내지 못하고 재시작을 되풀이하다 CrashLoopBackOff(재시작 대기가 점점 늘어나는 상태)에 빠진다.

startup probe가 있으면 kubelet은 그것이 한 번 성공할 때까지 liveness와 readiness를 돌리지 않는다. 아래 그림처럼 60초 기동이 끝난 뒤에야 liveness가 원래 주기로 돈다.

<figure class="fig" data-figure="k8s-best-practices-startup">
  <figcaption>60초 걸리는 기동과 probe 검사</figcaption>
</figure>

```yaml
startupProbe:
  httpGet: { path: /livez, port: 8080 }
  periodSeconds: 10
  failureThreshold: 30   # 최대 300초까지 기동을 기다린다
```

## 롤링 업데이트

probe는 파드 하나의 상태를 알린다. 배포는 여러 파드를 바꾸는 일이라 한 번에 몇 개를 더 띄우고 몇 개를 비워 둘지 정하는 값이 따로 있다. Deployment는 버전마다 ReplicaSet(정해진 수의 파드를 유지하는 객체)을 두고, 새 것을 늘리고 옛 것을 줄이며 두 값을 지킨다.

- `maxSurge`: replicas보다 더 띄울 수 있는 파드 수. 기본 25%, 올림.
- `maxUnavailable`: 사용 가능하지 않아도 되는 파드 수. 기본 25%, 내림.

올림과 내림이 갈려서 replicas에 따라 기본값의 동작이 달라진다.

```text
replicas 3:  maxSurge 0.75 → 1, maxUnavailable 0.75 → 0   사용 가능 3개 유지
replicas 4:  maxSurge 1.0  → 1, maxUnavailable 1.0  → 1   3개까지 줄어듦
replicas 10: maxSurge 2.5  → 3, maxUnavailable 2.5  → 2   8개까지 줄고 최대 13개
```

replicas 3에서 문제없던 서비스가 4로 늘린 뒤 배포 중에만 느려지는 이유가 이 내림이다. 아래 그림처럼 maxUnavailable을 0으로 두면 새 파드가 준비된 뒤에야 옛 파드를 내린다.

<figure class="fig" data-figure="k8s-best-practices-rolling">
  <figcaption>replicas 4의 롤링 업데이트와 준비된 파드 수 (한 개씩 바꾸는 모습으로 단순화했다)</figcaption>
</figure>

```yaml
  replicas: 4
  minReadySeconds: 10
  strategy:
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
```

대가는 자원이다. 배포하는 동안 파드가 5개라 파드 하나 몫의 여유가 없으면 롤아웃이 멈춘다.

"사용 가능"은 파드가 Ready가 된 뒤 `minReadySeconds` 동안 멀쩡했다는 뜻이라, readiness probe가 롤아웃의 브레이크 노릇을 한다. probe가 없으면 기동 중인 새 파드도 바로 사용 가능으로 세어 옛 파드를 계속 내려 버린다.

## 종료 순서와 preStop

롤링 업데이트가 내리는 옛 파드는 삭제 요청으로 끝난다. API 서버가 파드에 삭제 시각과 유예 시간(기본 30초)을 적으면 두 갈래가 동시에 움직인다.

- kubelet: preStop 훅(종료 직전에 실행할 명령이나 대기)을 실행하고, 끝나면 컨테이너의 첫 프로세스(PID 1)에 정상 종료를 청하는 SIGTERM을 보낸다. 유예 시간이 지나면 강제 종료 신호 SIGKILL로 끝낸다.
- 컨트롤 플레인: EndpointSlice에서 그 파드를 `ready: false`로 바꾸고, 각 노드의 kube-proxy와 로드밸런서가 규칙에서 뺀다.

둘은 서로를 기다리지 않는다. 앱이 SIGTERM을 받자마자 내려가면, 전체 구조에서 본 시차만큼 규칙에 남아 있는 동안 들어온 요청이 실패한다. 아래 그림은 파드 A를 지울 때 'preStop 없음'과 'preStop sleep 5'를 차례로 보여 준다. 실패한 요청 수를 비교한다.

<figure class="fig" data-figure="k8s-best-practices-prestop">
  <figcaption>파드 A를 지울 때 규칙에서 빠지는 시점과 SIGTERM (2초는 대략값)</figcaption>
</figure>

preStop이 없으면 규칙에서 빠지는 2초 동안 A로 간 요청이 실패한다. preStop에서 5초를 기다리면 규칙에서 먼저 빠진 뒤에 SIGTERM이 와서 실패가 없다.

```yaml
      lifecycle:
        preStop:
          sleep: { seconds: 5 }   # 1.30보다 오래된 클러스터는 exec로 sleep 5
```

preStop 시간도 유예 시간 30초 안에 든다. SIGTERM을 받은 앱은 새 연결을 그만 받고, 처리 중인 요청을 끝낸 뒤 종료해야 한다. Node.js라면 `server.close()`의 콜백이 남은 요청이 끝난 뒤에 불린다.

```js
process.on('SIGTERM', () => server.close(() => process.exit(0)));
```

신호는 PID 1만 받는다. ENTRYPOINT를 셸 형식(`ENTRYPOINT node server.js`)으로 쓰면 `/bin/sh -c`가 PID 1이 되어 앱에는 SIGTERM이 가지 않고, 30초를 채운 뒤 SIGKILL로 끝난다. `["node", "server.js"]`처럼 exec 형식으로 쓴다.

## 노드 중단 대비

### drain과 PDB

노드를 업그레이드할 때는 `kubectl drain`으로 노드를 비운다. drain은 노드에 새 파드가 오지 않게 표시한 뒤, 그 노드의 파드마다 Eviction API(조건을 지키며 파드를 내보내 달라는 요청)를 부른다. eviction은 앞 절과 같은 종료 순서를 밟는다.

막는 조건이 없으면 drain은 노드의 파드를 한꺼번에 내보낸다. PodDisruptionBudget(PDB)은 drain처럼 운영 작업이 일으키는 중단에서 동시에 내려갈 수 있는 파드 수를 정한다. Eviction API는 요청마다 PDB를 확인해, 지금 내보내면 PDB를 어길 때 `429 Too Many Requests`로 거부하고 drain은 잠시 뒤 다시 요청한다.

```yaml
kind: PodDisruptionBudget
spec:
  minAvailable: 2
  selector: { matchLabels: { app: api } }
```

아래 그림은 replicas 3 중 둘이 노드 1에 있을 때 PDB 없이, 그리고 minAvailable 2로 drain하는 모습이다.

<figure class="fig" data-figure="k8s-best-practices-pdb">
  <figcaption>replicas 3에서 노드 1을 drain할 때 준비된 파드 수 (기동 시간은 대략값)</figcaption>
</figure>

minAvailable 2를 두면 A2의 eviction이 429로 거부되고, A1의 대체 파드가 Ready가 된 뒤에야 A2가 내려간다. 대신 drain은 그 기동 시간만큼 더 걸린다. 파드를 직접 지우면 Eviction API를 거치지 않아 PDB를 건너뛰고, 롤링 업데이트의 개수도 PDB가 아니라 maxUnavailable이 정한다.

### 분산 배치

노드 장애나 커널 패닉은 운영 작업이 아니라서 PDB가 막지 못한다. 대체 파드가 뜰 때까지 버틸 파드가 다른 노드에 남아 있어야 하고, 그것은 처음에 파드를 어디에 놓았느냐로 정해진다.

클러스터 기본 분산 규칙은 노드 기준 maxSkew 3, `ScheduleAnyway`다. skew는 같은 앱 파드가 가장 많은 노드와 가장 적은 노드의 개수 차이이고, `ScheduleAnyway`는 어겨도 배치를 막지 않는다. 그래서 replicas 3이 한 노드에 모두 들어가도 규칙 안이다. 아래 그림처럼 몰려 있으면 노드 하나가 멈출 때 하나도 남지 않는다.

<figure class="fig" data-figure="k8s-best-practices-spread">
  <figcaption>replicas 3에서 노드 1이 멈출 때 (B는 다른 앱)</figcaption>
</figure>

```yaml
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: DoNotSchedule
    labelSelector: { matchLabels: { app: api } }
    matchLabelKeys: [pod-template-hash]
```

- `DoNotSchedule`은 차이를 maxSkew 안으로 맞출 수 없으면 파드를 Pending으로 둔다. 존은 이렇게 반드시 나누고, 노드는 `ScheduleAnyway`로 되도록 나눈다.
- `pod-template-hash`를 넣으면 같은 버전 파드끼리만 센다. 없으면 롤링 업데이트 중 곧 빠질 옛 파드까지 세어 새 파드가 한쪽으로 쏠릴 수 있다.

분산은 스케줄할 때만 맞추고, 나중에 쏠려도 스케줄러는 파드를 옮기지 않는다. 버전과 기본값은 2026년 11월 쿠버네티스 문서로 확인했다.

## 참고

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
