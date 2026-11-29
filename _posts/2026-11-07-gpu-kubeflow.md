---
title: GPU 클러스터와 Kubeflow
description: 파이프라인의 학습 단계가 GPU를 요청해서 스케줄러와 device plugin을 거쳐 컨테이너 안에 GPU가 보이기까지를 흐름 순서로 따라간다.
date: 2026-11-07 12:00:00 +0900
series: Kubernetes
tags: [gpu, kubernetes, nvidia, kubeflow]
scripts: [figures/gpu-kubeflow.js]
---

## 요약

- 학습 과정을 단계로 나눠 돌리는 Kubeflow Pipelines는 학습 단계가 도는 동안만 GPU를 쥔다. 반면 브라우저에서 코드를 한 줄씩 돌려 보는 개발용 작업 화면(Jupyter 같은 노트북)은 열려 있는 내내 GPU를 쥔다.
- 쿠버네티스는 서버마다 GPU가 몇 개 남았는지만 보고 자리를 정한다. GPU는 1개, 2개처럼 정수로만 요청하고 있는 개수보다 더 내주지 않아서, GPU 하나가 컨테이너 하나에 통째로 간다.
- GPU 하나를 나눠 쓰는 방법은 셋이다. 시간을 번갈아 쓰기, 여러 프로그램을 소프트웨어로 나눠 함께 돌리기, GPU를 칸으로 쪼개기(MIG)다. 메모리와 장애까지 하드웨어로 갈라 놓는 것은 MIG뿐이다.
- 개수만 세서는 GPU 종류(T4와 A100)를 가리지 못한다. 그래서 개수 대신 GPU 메모리 크기 같은 조건을 적어 맞는 장치를 받는 할당 방식(DRA)을 쓴다.
- 컨테이너 안에는 GPU를 다루는 프로그램(드라이버)이 없다. 컨테이너가 시작할 때, 컨테이너를 띄우는 프로그램이 서버에 깔린 드라이버와 GPU를 컨테이너 안으로 이어 준다.

## 전체 구조

노드는 GPU가 꽂힌 서버 한 대, 파드는 컨테이너를 묶은 실행 단위다. 쿠버네티스 구성 요소의 기본 동작은 [쿠버네티스 구조]({{ site.baseurl }}{% post_url 2026-10-28-k8s-architecture %})에 정리했다.

쿠버네티스에서 GPU를 쓰는 일은 "GPU 1개 달라"는 파드 요청을 받아, GPU가 남은 노드를 고르고, 그 노드의 GPU 하나를 컨테이너 안에 넣는 일이다. 쿠버네티스는 GPU를 모르므로 아래 프로그램들이 나눠 맡는다.

- **Kubeflow Pipelines**: 학습 과정을 단계로 나눠, 단계마다 GPU를 요청하는 파드를 띄운다.
- **스케줄러**: GPU가 남은 노드를 골라 파드를 배치한다.
- **kubelet**: 노드마다 돌며 배치된 파드의 컨테이너를 만든다.
- **device plugin**: 노드의 GPU 개수를 kubelet에 미리 알려 두고, kubelet이 파드를 띄울 때 줄 GPU를 골라 준다.
- **nvidia 런타임**: 컨테이너를 시작할 때 고른 GPU와 서버의 드라이버를 컨테이너 안에 넣는다.

```flow
Kubeflow Pipelines → 스케줄러 → kubelet → device plugin → nvidia 런타임 → 컨테이너
```

화살표는 "GPU 1개 달라"는 요청 하나가 넘어가는 길이다. 각 칸은 요청을 받아 자기 몫을 정한 뒤 다음 칸에 넘긴다.

이 층들을 노드마다 손으로 깔면 순서가 어긋나기 쉽다. GPU Operator는 드라이버, 런타임 설정(toolkit), device plugin, 지표 수집기를 쿠버네티스 파드로 올린다. 아래 그림처럼 앞 층이 준비된 뒤에 다음 층을 띄운다.

<figure class="fig" data-figure="gpu-kubeflow-operator">
  <figcaption>새 GPU 노드에 GPU Operator가 층을 올리는 순서</figcaption>
</figure>

1. Kubeflow Pipelines: 단계마다 GPU를 요청하고, 끝나면 돌려준다.
2. device plugin: GPU 개수를 kubelet을 거쳐 노드 정보에 올리고, 노드에서 GPU를 고른다.
3. GPU 나눠 쓰기: 정수로만 주는 GPU를 여러 파드가 쓰는 세 방법.
4. DRA 장치 할당: 개수 대신 속성으로 GPU를 고른다.
5. 컨테이너 런타임: 고른 GPU를 컨테이너 안에 넣는다.

## Kubeflow Pipelines

노트북 파드는 열려 있는 동안 GPU를 쥐고 있어서, 실제 학습이 하루 2시간이어도 다른 파드는 그 GPU를 받지 못한다. Kubeflow는 쿠버네티스 위의 ML 플랫폼이고, 노트북도 파이프라인 단계도 `nvidia.com/gpu`를 요청하는 평범한 파드로 띄운다.

KFP(Kubeflow Pipelines) SDK는 파이썬으로 적은 단계(component)를 YAML로 컴파일하고, 백엔드가 이를 Argo Workflows로 실행한다. Argo Workflows는 단계마다 파드를 따로 띄우는 워크플로 엔진이다.

GPU는 단계마다 붙인다.

```python
from kfp import dsl

@dsl.pipeline
def train_pipeline():
    data = prepare()                      # CPU 단계
    model = train(data=data.output)
    model.set_accelerator_type("nvidia.com/gpu").set_accelerator_limit(1)
    evaluate(model=model.output)          # CPU 단계
```

아래 그림처럼 노트북은 열려 있는 동안 GPU를 쥐고, 파이프라인은 학습 단계의 파드가 도는 동안만 쥔다.

<figure class="fig" data-figure="gpu-kubeflow-pipeline">
  <figcaption>하루 동안 노트북과 파이프라인이 GPU를 쥐는 시간 (시간은 대략값)</figcaption>
</figure>

`set_accelerator_limit`은 음이 아닌 정수만 받는다. 이 정수 규칙은 다음 칸인 device plugin에서 온다.

## device plugin

GPU를 요청한 파드가 `Insufficient nvidia.com/gpu`를 남기고 Pending에 머물면, 노드 정보에 GPU 개수가 없다는 뜻이다. 쿠버네티스가 처음부터 아는 자원은 CPU와 메모리뿐이라 GPU 개수는 따로 알려야 한다.

device plugin은 노드마다 하나씩 도는 파드이고, kubelet과 gRPC로 주고받는다. gRPC는 다른 프로세스의 함수를 부르듯 요청하는 통신 방식이다.

1. 등록: plugin이 kubelet에 자원 이름 `nvidia.com/gpu`를 알린다.
2. 보고: GPU 목록과 상태를 보내고, 바뀔 때마다 다시 보낸다. kubelet은 개수를 노드의 할당 가능량(allocatable)에 올리고, 스케줄러는 이 개수로 노드를 고른다.
3. 할당(`Allocate`): 파드가 노드에 배치되면 kubelet이 고른 GPU ID를 넘긴다. plugin은 그 GPU를 넣을 환경 변수와 장치 정보를 돌려준다.

아래 그림처럼 스케줄러가 아는 것은 노드마다 남은 GPU 개수뿐이고, 몇 번 GPU를 줄지는 노드에 배치된 뒤 정해진다.

<figure class="fig" data-figure="gpu-kubeflow-plugin">
  <figcaption>device plugin의 등록과 보고, 할당</figcaption>
</figure>

이렇게 들어온 GPU는 확장 자원(extended resource)이다. 확장 자원은 쿠버네티스 밖의 장치를 이름과 개수로 들여온 자원이고, CPU와 적는 규칙이 다르다.

- 정수만 된다. `0.5`나 `500m`은 받지 않는다.
- 넘쳐 쓰기(overcommit)가 없다. request와 limit을 둘 다 적으면 두 값이 같아야 한다.
- `limits`에만 적으면 request도 같은 값으로 채워진다.

```yaml
resources:
  limits:
    nvidia.com/gpu: 1
```

## GPU 나눠 쓰기

GPU가 정수라서, 노트북 파드가 GPU를 거의 쓰지 않아도 그 GPU는 통째로 묶인다. NVIDIA가 내놓은 나누는 방법은 세 가지다.

- time-slicing: 시간만 번갈아 준다. 메모리와 장애 격리가 없다.
- MPS(Multi-Process Service): 여러 프로세스를 동시에 돌리며 메모리와 연산 몫을 소프트웨어로 나눈다. 실험 기능이다.
- MIG(Multi-Instance GPU): 연산, 메모리, 캐시를 하드웨어에서 나눈다. 정해진 크기로만 자른다.

time-slicing은 device plugin 설정에서 GPU 하나를 여러 개로 부풀려 알린다. 아래 설정이면 GPU 1개 노드가 `nvidia.com/gpu: 4`로 보인다.

```yaml
sharing:
  timeSlicing:
    resources:
      - name: nvidia.com/gpu
        replicas: 4
```

아래 그림은 실험 넷을 통째로 할당과 time-slicing으로 돌리는 모습을 차례로 보여 준다. 실험이 끝나는 시각을 비교한다.

<figure class="fig" data-figure="gpu-kubeflow-timeslice">
  <figcaption>실험 넷을 통째로 할당과 time-slicing으로 돌릴 때 (시간은 모양을 보여 주는 대략값)</figcaption>
</figure>

- 통째로 할당: 실험 1은 10분에 끝나고, 실험 4는 30분을 Pending으로 기다려 40분에 끝난다.
- time-slicing: 넷 다 바로 시작하지만 각자 4분의 1 속도로 돌아, 전환 비용까지 더해 42분쯤 함께 끝난다.

계산량은 그대로이고 기다리는 자리만 Pending 줄에서 GPU 안으로 옮겨 가고 첫 결과는 10분에서 42분으로 밀린다. 더 큰 한계는 격리다. 아래 그림처럼 한 파드가 메모리를 늘리면 time-slicing에서는 옆 파드의 할당까지 실패하고, MIG에서는 넘친 파드만 자기 칸 안에서 실패한다.

<figure class="fig" data-figure="gpu-kubeflow-mig">
  <figcaption>한 파드가 메모리를 늘릴 때 time-slicing과 MIG</figcaption>
</figure>

MIG는 A100, H100을 최대 7개 인스턴스로 나누고, 크기는 정해진 프로필에서만 고른다.

```text
A100 40GB 프로필   연산 유닛   메모리   최대 개수
1g.5gb            1/7        5GB      7
3g.20gb           3/7        20GB     2
7g.40gb           7/7        40GB     1
```

NVIDIA MIG User Guide의 공개 사양이다. 분할을 바꾸려면 그 GPU를 쓰는 파드를 모두 비워야 한다. 세 방법 모두 결과는 자원 이름과 정수 개수여서, 스케줄러는 GPU 1개가 T4(16GB)인지 A100(80GB)인지 구분하지 못한다.

## DRA 장치 할당

GPU 메모리 40GB가 필요한 학습 파드가 `nvidia.com/gpu: 1`로 요청하면 16GB짜리 T4 노드에 배치될 수 있다. device plugin은 개수로만 요청을 받아 장치를 속성으로 거르지 못한다.

DRA(Dynamic Resource Allocation)는 장치를 개수가 아니라 조건으로 요청한다. 디스크를 PVC(필요한 조건을 적는 요청 객체)로 요청하는 것과 같은 방식이다.

- ResourceSlice: 드라이버가 노드의 장치와 속성(모델, 메모리)을 올린다.
- ResourceClaim: 파드가 원하는 장치 조건을 적는다. 조건은 CEL로 쓴다. CEL은 쿠버네티스가 조건 검사에 쓰는 짧은 표현식이다.

아래 그림처럼 개수로 요청하면 T4와 A100이 똑같이 GPU 1개로 보이고, 속성으로 요청하면 메모리 조건에 맞는 A100 노드만 남는다.

<figure class="fig" data-figure="gpu-kubeflow-dra">
  <figcaption>개수로 요청할 때와 속성으로 요청할 때 스케줄러의 선택</figcaption>
</figure>

스케줄러는 이 조건에 맞는 장치를 ResourceSlice에서 찾아, 그 장치가 있는 노드에 파드를 놓는다. `gpu.nvidia.com`은 드라이버가 만든 장치 종류다.

```yaml
apiVersion: resource.k8s.io/v1
kind: ResourceClaimTemplate
metadata:
  name: big-gpu
spec:
  spec:
    devices:
      requests:
      - name: gpu
        exactly:
          deviceClassName: gpu.nvidia.com
          selectors:
          - cel:
              expression: device.capacity['gpu.nvidia.com'].memory.compareTo(quantity("40Gi")) >= 0
```

DRA 자원에는 아직 선점(preemption)이 없다. 우선순위가 높은 파드도 장치가 빌 때까지 Pending으로 기다린다. 스케줄러가 노드와 장치를 정하면, 남은 일은 그 노드에서 컨테이너 안에 GPU를 넣는 것이다.

## 컨테이너 런타임

리눅스에서 GPU는 드라이버가 만든 장치 파일로 보인다. 드라이버의 커널 모듈이 GPU마다 `/dev/nvidia0`, `/dev/nvidia1`을 만들고, 프로그램은 이 파일을 열어 GPU에 명령을 보낸다. 명령을 만드는 쪽은 드라이버 라이브러리 `libcuda.so`이고, 커널 모듈과 버전이 같아야 한다.

CUDA 컨테이너 이미지에는 `libcuda.so`가 없다. 드라이버는 호스트 커널에 붙어 있어서, 이미지에 넣으면 노드마다 버전이 어긋난다. 그런데 컨테이너 프로세스를 실제로 띄우는 기본 런타임 runc는 이미지에 있는 것만 넣는다.

nvidia 런타임(NVIDIA Container Toolkit)은 runc를 감싼 얇은 래퍼다. 시작 직전에 GPU 장치 파일과 호스트 드라이버 라이브러리를 컨테이너 설정에 더하고 runc를 부른다. 아래 그림은 같은 이미지를 runc와 nvidia 런타임으로 시작하는 모습을 차례로 보여 준다. 이미지 안에 무엇이 더해지는지 비교한다.

<figure class="fig" data-figure="gpu-kubeflow-toolkit">
  <figcaption>같은 CUDA 이미지를 runc와 nvidia 런타임으로 시작할 때</figcaption>
</figure>

nvidia 런타임은 라이브러리를 복사하지 않고 호스트 것을 마운트해서, 커널 모듈과 버전이 늘 맞는다.

넣을 GPU는 환경 변수 `NVIDIA_VISIBLE_DEVICES`로 고른다. device plugin의 `Allocate`가 돌려준 GPU UUID가 이 값으로 들어온다.

```text
NVIDIA_VISIBLE_DEVICES=all       노드의 GPU 전부 (CUDA 기본 이미지의 기본값)
NVIDIA_VISIBLE_DEVICES=<UUID>    Allocate가 고른 GPU만
(비었거나 없음)                   runc와 같이 GPU를 넣지 않는다
```

기본값이 `all`이라, GPU를 요청하지 않은 컨테이너에 노드의 GPU가 전부 보일 수 있다. `Allocate`가 불리지 않아 이 값을 덮어쓸 쪽이 없기 때문이다. 스케줄러가 세지 않는 사용이라 다른 파드의 GPU와 겹치므로, GPU를 쓰는 파드는 확인용이라도 `nvidia.com/gpu`를 적는다.

## 참고

- [Kubernetes — Device Plugins](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/device-plugins/)
- [Kubernetes — Schedule GPUs](https://kubernetes.io/docs/tasks/manage-gpus/scheduling-gpus/)
- [Kubernetes — Dynamic Resource Allocation](https://kubernetes.io/docs/concepts/scheduling-eviction/dynamic-resource-allocation/)
- [Kubernetes — How DRA Works](https://kubernetes.io/docs/concepts/resource-management/dynamic-resource-allocation/how-dra-works/)
- [Kubernetes v1.34: DRA has graduated to GA](https://kubernetes.io/blog/2025/09/01/kubernetes-v1-34-dra-updates/)
- [NVIDIA Container Toolkit — Architecture Overview](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/arch-overview.html)
- [NVIDIA Container Toolkit — Specialized Configurations with Docker (NVIDIA_VISIBLE_DEVICES)](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/docker-specialized.html)
- [NVIDIA k8s-device-plugin](https://github.com/NVIDIA/k8s-device-plugin)
- [NVIDIA GPU Operator — Time-Slicing GPUs in Kubernetes](https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/gpu-sharing.html)
- [NVIDIA MIG User Guide — Supported MIG Profiles](https://docs.nvidia.com/datacenter/tesla/mig-user-guide/supported-mig-profiles.html)
- [Kubeflow — IR YAML](https://www.kubeflow.org/docs/components/pipelines/concepts/ir-yaml/)
- [Kubeflow — Pipelines Components](https://www.kubeflow.org/docs/components/pipelines/concepts/component/)
- [KFP SDK — kfp.dsl (PipelineTask)](https://kubeflow-pipelines.readthedocs.io/en/stable/source/dsl.html)
- 원글: [Kubeflow(v1.1, v1.2) install (CentOS 7)](https://kimjanghyun1010.tistory.com/20), [k3s gpu containerd 설정 kubeflow 구축](https://kimjanghyun1010.tistory.com/75), [k3s Install](https://kimjanghyun1010.tistory.com/25)
