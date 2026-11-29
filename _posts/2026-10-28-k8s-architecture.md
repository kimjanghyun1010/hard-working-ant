---
title: 쿠버네티스 구조
description: kubectl apply 한 줄이 API 서버와 etcd에 적히고, 컨트롤러와 스케줄러와 kubelet이 그 기록을 차례로 보고 움직여 다른 서버의 컨테이너가 되기까지를 흐름 순서로 따라간다.
date: 2026-10-28 12:00:00 +0900
series: Kubernetes
tags: [kubernetes, scheduler, etcd, controller, operator]
scripts: [figures/k8s-architecture.js]
---

## 요약

- 구성 요소는 서로를 부르지 않는다. 모두 API 서버에 적힌 기록을 각자 지켜보다가 움직이고, 결과를 다시 적는다. API 서버나 그 뒤의 저장소가 멈춰도 돌던 컨테이너는 그대로 돌고, 새로 띄우거나 고치는 일만 멈춘다.
- 기록을 담는 저장소(etcd)는 과반이 살아 있어야 쓰기를 받는다. 4대는 3대처럼 1대 고장만 견디므로 3대나 5대처럼 홀수로 둔다.
- 파드(컨테이너 묶음) 수를 맞추는 쪽은 "지워졌다"는 알림이 아니라 원하는 수와 실제 수의 차이를 보고 움직인다. 알림을 놓쳐도 다음 비교에서 따라잡는다.
- 파드를 올릴 서버를 고를 때는 실제 사용량이 아니라 파드마다 미리 적은 요청량(request)의 합으로 남은 자리를 잰다. 실제 사용량이 낮아도 요청량 합이 차면 새 파드는 대기한다.
- 서버(노드) 한 대와 연결이 끊기면, 기본값으로 350초, 6분 가까이 지나야 그 위의 파드가 다른 서버로 옮겨 간다.

## 전체 구조

쿠버네티스는 "이 컨테이너를 몇 개 띄워 둬라"라는 요청을 받아, 여러 서버 중 알맞은 곳에 띄우고 그 수를 계속 지킨다. 이렇게 묶인 서버 전체를 클러스터(cluster)라 하고, 그 안의 서버 한 대를 노드라고 한다.

쿠버네티스가 띄우는 최소 단위는 파드(pod)다. 파드는 컨테이너 하나 이상을 묶은 것이다. Deployment는 같은 파드를 몇 개(replicas) 띄울지 적은 객체다.

노드는 두 가지다. 컨트롤 플레인(control plane) 노드는 무엇을 어디에 띄울지 정하고, 워커 노드는 컨테이너를 실제로 실행한다. 등장인물은 여섯이고, 위의 넷은 컨트롤 플레인에서, 아래 둘은 워커 노드마다 돈다.

- **API 서버**: 모든 요청을 검사하고, etcd에 읽고 쓰는 유일한 창구다.
- **etcd**: 클러스터의 원하는 상태와 실제 상태를 적어 두는 저장소다.
- **컨트롤러 매니저**: 원하는 파드 수와 실제 수를 견주어 모자라면 API 서버에 파드 객체를 만들고 넘치면 지운다.
- **스케줄러**: 아직 노드가 정해지지 않은 파드에 올라갈 노드를 고른다.
- **kubelet**: 노드마다 하나씩 돌며 자기 노드에 배정된 파드를 띄운다.
- **컨테이너 런타임**: kubelet의 지시로 이미지를 받고 컨테이너를 만든다. containerd가 대표적이다.

```flow
kubectl(명령 도구) → API 서버 → 컨트롤러 매니저 → API 서버 → 스케줄러 → API 서버 → kubelet → 컨테이너 런타임
```

API 서버가 세 번 나오는 것은 실제 연결이 모두 API 서버를 거치기 때문이다. 컨트롤러 매니저, 스케줄러, kubelet은 서로를 부르지 않고 **API 서버에 적힌 기록을 각자 보고 움직이며**, 할 일을 마치면 결과를 다시 API 서버에 적는다. etcd는 API 서버 뒤에서 이 기록을 저장한다.

아래 그림처럼 replicas 1인 Deployment가 파드로 뜨기까지 일곱 단계를 거친다. 컨테이너를 실제로 띄우는 것은 그중 한 단계이고, 나머지 여섯은 API 서버에 적고 읽는 일이다.

<figure class="fig" data-figure="k8s-architecture-flow">
  <figcaption>kubectl apply 한 번이 파드 Running이 되기까지</figcaption>
</figure>

1. API 서버와 etcd: 요청을 검사해 한곳에 적고, 그 한곳을 여러 대로 지킨다.
2. 감시와 조정 루프: 컨트롤러가 기록의 변화를 받아 파드를 만들고 그 수를 지킨다.
3. 스케줄링: 노드가 정해지지 않은 파드에 노드 이름을 적는다.
4. kubelet과 컨테이너 런타임: 노드에서 컨테이너를 띄우고, 노드가 살아 있음을 알린다.
5. Operator와 CRD: 같은 조정 루프를 쿠버네티스가 모르는 종류로 넓힌다.

## API 서버와 etcd

API 서버는 kubectl이 보낸 요청을 차례로 검사하고, 모두 통과해야 etcd에 적는다.

- 인증(authentication): 인증서나 토큰으로 누구인지 확인한다. 실패하면 401이다.
- 인가(authorization): 그 사용자가 이 동작을 해도 되는지 역할별 규칙(RBAC)으로 확인한다. 실패하면 403이다.
- 어드미션(admission): 만들기, 고치기, 지우기 요청만 거친다. 변경(mutating) 단계가 빠진 기본값을 채운다.
- 검증: 스키마(필드 이름과 형식 규칙)를 검사한 뒤, 검증(validating) 어드미션이 정책에 어긋난 요청을 막는다.

<figure class="fig" data-figure="k8s-architecture-api">
  <figcaption>API 서버가 요청을 검사하는 순서</figcaption>
</figure>

검사를 통과한 기록은 etcd 한곳에 모인다. 그 한곳이 멈추면 돌던 컨테이너는 그대로 돌지만, 새로 띄우거나 고치는 일은 전부 멈춘다. 그래서 etcd는 여러 대로 복제하고 Raft로 한 목소리를 낸다. Raft는 여러 서버가 같은 기록을 같은 순서로 갖게 하는 합의 알고리즘이다.

### etcd 쿼럼

멤버 중 하나가 리더가 되어 쓰기를 받는다. 과반(쿼럼, quorum)의 멤버가 복제를 마쳤다고 답해야 그 쓰기가 확정된다.

```text
과반 = 멤버 수 ÷ 2의 몫 + 1
3대 → 과반 2 → 1대 고장까지 견딤
4대 → 과반 3 → 1대 고장까지 견딤
5대 → 과반 3 → 2대 고장까지 견딤
```

아래 그림은 etcd 3대와 4대에서 멤버를 한 대씩 끄는 모습을 차례로 보여 준다. 몇 번째 고장에서 쓰기를 멈추는지 비교한다.

<figure class="fig" data-figure="k8s-architecture-etcd">
  <figcaption>etcd 멤버가 하나씩 죽을 때 쓰기가 멈추는 시점</figcaption>
</figure>

둘 다 두 번째 고장에서 멈춘다. 4대째는 견디는 고장 수는 그대로 두고 쓰기마다 복제할 곳만 늘린다. 그래서 etcd 문서는 3대나 5대처럼 홀수를 권하고, 7대를 넘기지 말라고 한다.

## 감시와 조정 루프

etcd에 적힌 Deployment는 아직 기록일 뿐이다. 누군가 이 기록을 보고 파드를 만들어야 하고, 파드가 지워지면 다시 만들어야 한다. 그 일을 하는 것이 컨트롤러다.

컨트롤러는 API 서버에 감시(watch)를 걸어 둔다. 감시는 연결을 열어 둔 채 바뀐 것만 이벤트로 받는 요청이라, 몇 초마다 목록을 통째로 다시 받는 폴링(polling)보다 가볍다.

컨트롤러는 원하는 상태(spec)와 실제 상태를 견주고, 다르면 실제를 원하는 쪽으로 옮기는 일을 반복한다. 이 반복을 조정 루프(reconcile loop)라고 한다. Deployment 컨트롤러는 ReplicaSet을 만들고, ReplicaSet 컨트롤러는 replicas 수에 맞게 파드를 만들거나 지운다.

아래 그림처럼 파드 하나를 지우면, 지키는 컨트롤러가 없는 파드는 2개로 남고 Deployment의 파드는 새 이름으로 다시 3개가 된다.

<figure class="fig" data-figure="k8s-architecture-reconcile">
  <figcaption>파드 하나를 지웠을 때</figcaption>
</figure>

컨트롤러는 "지워졌다"는 이벤트가 아니라 "원하는 3, 실제 2" 같은 차이에 반응한다. 그래서 이벤트를 놓쳐도 다음 비교에서 따라잡고, 같은 일을 두 번 해도 결과가 같다. 공식 문서가 파드 하나만 띄울 때조차 Deployment나 Job으로 만들라고 권하는 이유다.

이미지를 바꾸는 롤링 업데이트도 이 루프로 돈다. Deployment 컨트롤러가 새 ReplicaSet을 만들고, 새 쪽을 늘리고 옛 쪽을 줄이되 아래 범위를 넘지 않는다.

```text
replicas 4, maxSurge 25%, maxUnavailable 25% (기본값)
→ 동시에 최대 5개까지 띄우고, 최소 3개는 유지한다
```

## 스케줄링

ReplicaSet 컨트롤러가 만든 파드는 노드 칸(`nodeName`)이 비어 있어 어디에서도 돌지 않는다. 스케줄러는 이런 파드를 하나씩 꺼내 세 단계로 노드를 고른다.

- 거르기(filtering): 자리가 모자라거나, 아무 파드나 받지 않겠다는 표시(taint)가 붙은 노드를 뺀다.
- 점수(scoring): 남은 노드에 0~100점을 매긴다. 기본 점수 플러그인은 여럿이고, 덜 할당된 노드와 이미지를 이미 받아 둔 노드를 우대하는 것이 그 예다.
- 바인딩(binding): 고른 노드 이름을 파드의 `nodeName`에 적는다. 컨테이너를 띄우지는 않는다.

<figure class="fig" data-figure="k8s-architecture-filter">
  <figcaption>거르기, 점수, 바인딩 순서로 노드를 고르는 과정</figcaption>
</figure>

거르기에서 재는 자리는 실제 사용량이 아니라 **request 합계**다. request는 파드가 "이만큼은 쓰겠다"고 미리 적어 둔 양이다. 아래 그림은 새 파드의 request가 500m(0.5코어)일 때와 2000m(2코어)일 때를 차례로 보여 주며 결과를 비교한다.

<figure class="fig" data-figure="k8s-architecture-pending">
  <figcaption>request 합계로 자리를 재는 스케줄러 (노드마다 CPU 4개)</figcaption>
</figure>

500m은 여유가 1.5코어인 node-2에 들어간다. 2000m은 세 노드의 실사용이 모두 1.5코어도 안 되는데도 들어갈 곳이 없다. request 합으로 남은 자리가 가장 큰 node-2도 1.5코어뿐이기 때문이다. 파드는 Pending으로 대기하고, 이유는 Events에 남는다.

```text
$ kubectl describe pod api-7d4b9c-x2k9
Events:
  Type     Reason            From               Message
  ----     ------            ----               -------
  Warning  FailedScheduling  default-scheduler  0/3 nodes are available: 3 Insufficient cpu.
```

이럴 때는 노드를 늘리기 전에 request가 실사용보다 크게 잡혀 있지 않은지 본다. 기준은 [CPU 이해하기]({{ site.baseurl }}{% post_url 2026-10-25-k8s-cpu-request-limit %})에 정리했다.

## kubelet과 컨테이너 런타임

바인딩이 적혀도 그 노드에서는 아직 아무것도 돌지 않는다. 노드마다 도는 kubelet은 `nodeName`이 자기 노드인 파드만 감시하다가, 파드가 도착하면 컨테이너 런타임에 띄우라고 시킨다. 둘 사이의 호출 규약을 CRI(Container Runtime Interface)라고 한다.

런타임은 먼저 파드의 껍데기(샌드박스)를 만들어 파드 IP를 붙이고, 이미지가 노드에 없으면 받은 뒤, 그 안에서 컨테이너를 시작한다. STATUS가 ContainerCreating인 동안이 이 세 단계다.

같은 파드의 컨테이너는 한 샌드박스에 들어가 IP 하나를 나눠 쓴다. 아래 그림처럼 서로를 `localhost`로 부르고 볼륨도 함께 쓴다.

<figure class="fig" data-figure="k8s-architecture-pod">
  <figcaption>컨테이너 둘이 IP와 볼륨을 나눠 쓰는 파드</figcaption>
</figure>

컨테이너가 뜨면 kubelet은 파드 상태를 API 서버에 적고, 10초마다 노드가 살아 있다고 알린다. 알림이 끊기면 기본값으로 이렇게 흘러간다.

```text
0초     마지막 알림
50초    노드를 Ready=Unknown으로 표시
350초   파드가 끊긴 노드를 견디는 기본 300초(tolerationSeconds) 만료 → 다른 노드에 새로 만든다
```

이 기다림 덕분에 잠깐 끊긴 네트워크로 파드를 모두 옮기는 일은 없다. 대신 진짜 장애에서는 6분 가까이 그 파드 몫이 빈다. 빨리 옮겨야 하는 서비스는 이 300초(`tolerationSeconds`)를 짧게 준다.

## Operator와 CRD

기본 컨트롤러는 파드 수, 노드 배치처럼 쿠버네티스가 아는 종류만 맞춘다. DB의 primary가 죽으면 replica 하나를 승격해야 하는데, 이 순서는 DB마다 달라서 어느 기본 컨트롤러도 하지 않는다. 그 운영 지식을 조정 루프로 만든 것이 오퍼레이터(Operator)다.

- CRD(CustomResourceDefinition): 새 종류(kind)의 이름과 스키마. 등록하면 API 서버가 그 종류를 기본 리소스처럼 받아 etcd에 저장한다.
- CR(custom resource): 그 종류의 객체. 사용자가 원하는 상태를 적는다.
- 오퍼레이터: CR을 감시하며 실제 리소스를 CR에 맞추는 컨트롤러.

Prometheus Operator는 `Prometheus`라는 종류를 등록하고, 사용자는 아래 CR만 적는다. 오퍼레이터가 이를 보고 replicas 2인 StatefulSet과 설정을 만든다.

```yaml
apiVersion: monitoring.coreos.com/v1
kind: Prometheus
metadata:
  name: main
spec:
  replicas: 2
  serviceMonitorSelector:
    matchLabels:
      team: api
```

아래 그림처럼 누군가 그 StatefulSet을 직접 1로 줄여도 다음 조정에서 CR대로 2로 돌아간다. 오퍼레이터가 원하는 상태로 삼는 것은 리소스가 아니라 CR이라서, 바꿀 것은 CR에 적는다.

<figure class="fig" data-figure="k8s-architecture-operator">
  <figcaption>CRD, CR, 오퍼레이터가 맞물려 도는 모습</figcaption>
</figure>

## 참고

- [Kubernetes — Kubernetes Components](https://kubernetes.io/docs/concepts/overview/components/)
- [Kubernetes — Controlling Access to the Kubernetes API](https://kubernetes.io/docs/concepts/security/controlling-access/)
- [Kubernetes — A Guide to Kubernetes Admission Controllers](https://kubernetes.io/blog/2019/03/21/a-guide-to-kubernetes-admission-controllers/)
- [kubernetes — apiserver registry/generic/registry/store.go (BeforeCreate 뒤 createValidation)](https://github.com/kubernetes/kubernetes/blob/master/staging/src/k8s.io/apiserver/pkg/registry/generic/registry/store.go)
- [Kubernetes — Kubernetes API Concepts](https://kubernetes.io/docs/reference/using-api/api-concepts/)
- [etcd — Frequently Asked Questions](https://etcd.io/docs/v3.6/faq/)
- [Kubernetes — Controllers](https://kubernetes.io/docs/concepts/architecture/controller/)
- [Kubernetes — Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)
- [Kubernetes — Kubernetes Scheduler](https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/)
- [Kubernetes — Container Runtime Interface](https://kubernetes.io/docs/concepts/architecture/cri/)
- [kubernetes — pkg/kubelet/config/apiserver.go](https://github.com/kubernetes/kubernetes/blob/master/pkg/kubelet/config/apiserver.go)
- [Kubernetes — Pods](https://kubernetes.io/docs/concepts/workloads/pods/)
- [Kubernetes — Node Status](https://kubernetes.io/docs/reference/node/node-status/)
- [Kubernetes — Taints and Tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/)
- [Kubernetes — Custom Resources](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/)
- [Kubernetes — Operator pattern](https://kubernetes.io/docs/concepts/extend-kubernetes/operator/)
- [Prometheus Operator — Design](https://prometheus-operator.dev/docs/getting-started/design/)
- 원글: [K8S 소개](https://kimjanghyun1010.tistory.com/26), [K8S scheduler](https://kimjanghyun1010.tistory.com/27), [K8S Pod](https://kimjanghyun1010.tistory.com/28), [(DeepDive) kubectl get pod 를 했을때?](https://kimjanghyun1010.tistory.com/99), [k8s Operator](https://kimjanghyun1010.tistory.com/24)
