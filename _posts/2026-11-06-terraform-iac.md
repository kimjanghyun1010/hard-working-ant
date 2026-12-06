---
title: Terraform과 IaC
description: VM 한 대가 만들어지기까지 Packer 이미지, state 잠금, refresh와 plan, 의존성 그래프, state 기록, Ansible 설정의 여섯 단계를 한 그림에서 쪼개 따라간다. 콘솔에서 바꾼 값이 되돌아가는 이유와 create_before_destroy, 이미지 교체 대안을 정리한다.
date: 2026-11-06 12:00:00 +0900
series: CI/CD와 IaC
tags: [terraform, iac, packer, ansible]
scripts: [figures/terraform-iac.js]
hero_figure: terraform-iac-overview
---

## 전체 구조

콘솔에서 VM 크기를 바꿔 두면 다음 `terraform apply`가 코드에 적힌 크기로 되돌린다. Terraform이 코드만 보지 않고 state에 적힌 기록과 클라우드의 실제 자원을 함께 읽어 차이만큼 바꾸기 때문이다. 아래 그림이 VM 한 대가 만들어지기까지의 전체 경로다.

<figure class="fig" data-figure="terraform-iac-overview">
  <figcaption>VM 한 대가 만들어지는 여섯 단계. 파랑은 쓰기, 보라는 읽기</figcaption>
</figure>

1. Packer가 OS와 패키지를 담은 이미지를 굽는다.
2. Terraform이 backend의 state에 잠금을 걸고 state를 읽는다.
3. state에 적힌 ID로 실제 자원을 읽고(refresh) 코드와 비교해 변경 목록(plan)을 낸다.
4. provider가 의존성 그래프 순서로 클라우드 API를 불러 자원을 바꾼다.
5. 클라우드가 돌려준 ID를 state에 쓰고 잠금을 푼다.
6. Ansible이 SSH로 VM에 접속해 설정 파일과 서비스를 맞춘다.

등장하는 구성 요소는 다섯이다.

- **provider**: 클라우드 API를 감싼 플러그인. Terraform은 클라우드와 직접 말하지 않고 provider가 자원을 읽고 변경을 예측해 적용한다.
- **state**: Terraform이 만든 자원의 목록과 마지막으로 읽은 속성을 담은 JSON 파일.
- **backend**: state 파일을 두는 원격 저장소. GCS, Azure Storage, S3를 쓴다.
- **Packer**: 임시 VM에서 스크립트를 실행한 뒤 디스크를 이미지로 굽는 도구.
- **Ansible**: SSH로 서버에 접속해 플레이북(playbook)의 작업을 차례로 실행하는 도구.

예시 코드는 이렇다. 클라우드 자원이 있어야 할 모습을 `.tf` 파일에 HCL이라는 설정 언어로 적는다. 콘솔에서 이름, 크기, 지역을 골라 버튼을 누르는 일을 코드로 하는 셈이다.

```hcl
resource "google_compute_instance" "web" {
  name         = "web"
  machine_type = "e2-small"
  zone         = "asia-northeast3-a"
  # boot_disk, network_interface 생략
}
```

`google_compute_instance`는 google provider가 아는 자원 종류다. 코드 한 줄은 실행할 명령이 아니라 선언이라서 같은 코드로 두 번 실행해도 VM은 하나다.

## ① Packer 이미지

Terraform이 비교하는 것은 provider가 API로 읽을 수 있는 속성뿐이다. VM 안에 설치된 패키지나 설정 파일은 클라우드 API에 없어서 state에도 plan에도 나오지 않는다. 그래서 VM 한 대를 만드는 일은 셋으로 나뉜다.

- 클라우드 자원(VPC, 방화벽, VM): Terraform이 API로 만든다.
- OS 이미지(OS, 패키지, 에이전트): Packer가 빌드 때 굽는다.
- 서버 설정(설정 파일, 서비스): Ansible이 서버가 뜬 뒤 맞춘다.

아래 그림처럼 Packer, Terraform, Ansible 순서로 VM 한 대가 완성된다.

<figure class="fig" data-figure="terraform-iac-layers">
  <figcaption>세 도구가 맡는 범위</figcaption>
</figure>

Packer는 임시 VM을 띄워 그 안에서 스크립트를 실행한 뒤 디스크를 새 이미지로 저장한다. 보통 패키지는 VM을 만든 뒤에 설치한다고 생각하지만 Packer는 빌드 때 이미지에 넣어 둔다. 그래서 ④에서 만드는 VM은 패키지가 깔린 이미지로 뜬다.

## ② state 잠금

apply는 state를 읽고 클라우드를 바꾼 뒤 새 state를 쓴다. 팀이 함께 쓰면 state를 한 사람의 노트북에 두지 않고 backend에 둬야 같은 기록을 본다. Terraform은 state를 쓰는 명령마다 읽기 전에 자동으로 잠금을 건다.

보통 두 사람이 서로 다른 VM을 추가하면 부딪힐 일이 없다고 생각하지만 state는 파일 하나다. 둘이 같은 state를 읽어 놓고 각자 쓰면 나중에 쓴 쪽이 앞의 결과를 덮는다. A는 VM a를, B는 VM b를 추가하는 apply를 몇 초 차이로 시작한다. 아래 두 그림은 잠금이 없을 때와 있을 때 맨 아래 state 줄에 무엇이 남는지 견준다.

<figure class="fig" data-figure="terraform-iac-lock" data-scene="1">
  <figcaption>잠금 없음: B가 덮어써 VM a가 state에서 사라진다</figcaption>
</figure>

잠금이 없으면 B는 A보다 먼저 읽은 state에 자기 결과만 쓴다. 그래서 B가 쓴 state에 VM a가 없다. VM a는 클라우드에는 있는데 Terraform이 모르는 자원이 되어 다음 plan에도 나오지 않는다.

<figure class="fig" data-figure="terraform-iac-lock" data-scene="2">
  <figcaption>잠금 있음: B가 잠금 해제를 기다렸다가 시작한다</figcaption>
</figure>

잠금이 있으면 B는 A가 잠금을 풀 때까지 기다렸다가 A가 쓴 state를 읽고 시작한다. B의 apply가 25초 늦어지는 대신 두 VM이 모두 state에 남는다.

잠금을 얻지 못했을 때 기다리는 시간은 `-lock-timeout`으로 정한다.

```text
-lock-timeout=0s   # 기본값. 잠금을 얻지 못하면 기다리지 않고 바로 실패한다
-lock-timeout=5m   # 5분까지 기다린다. 그림의 잠금 있음이 이 경우다
```

잠금은 저장소가 제공하는 "없을 때만 만들기"로 구현한다. 두 사람이 동시에 시도해도 저장소가 한쪽만 성공시킨다.

- gcs: state 옆에 `.tflock` 객체를 "존재하지 않을 때만" 조건으로 쓴다.
- azurerm: state를 담은 blob에 기한 없는 임대(lease)를 건다. 임대 ID 없이는 그 blob을 쓸 수 없다.
- s3: `use_lockfile = true`면 `.tflock` 객체를 `If-None-Match: *` 조건으로 쓴다. 기본값은 false다.

## ③ refresh와 plan

누가 콘솔에서 VM 크기를 바꿔 두었다면 state의 기록과 실제가 어긋난다. 이렇게 실제 상태가 기록과 어긋나는 것을 드리프트(drift)라고 한다. 변경을 미리 보는 `terraform plan`은 기본으로 세 단계를 거친다.

1. refresh: state에 적힌 ID로 실제 자원을 읽어 state를 최신으로 맞춘다.
2. 비교: 코드와 refresh한 state를 주소별로 비교한다.
3. 제안: 실제 자원을 코드에 맞추는 변경 목록을 낸다.

아래 세 그림은 바뀐 곳이 각각 코드, 클라우드, 코드의 삭제인 경우다.

<figure class="fig" data-figure="terraform-iac-plan" data-scene="1">
  <figcaption>코드 수정: 바꾼 만큼 change가 나온다</figcaption>
</figure>

코드에서 web의 크기를 e2-small에서 e2-medium으로 고치면 코드와 state가 달라진다. plan은 그 차이만큼 바꾸는 `~ web` 한 줄, 1 to change를 낸다.

<figure class="fig" data-figure="terraform-iac-plan" data-scene="2">
  <figcaption>콘솔 변경: refresh가 받아들이고 plan이 되돌린다</figcaption>
</figure>

콘솔에서 ssh 방화벽을 0.0.0.0/0으로 열면 refresh가 state를 그 실제 값으로 고친다. 보통 이 값이 유지된다고 생각하지만 refresh한 state가 코드와 다르므로 plan은 코드 쪽으로 되돌린다. 콘솔의 값을 살려야 한다면 apply 전에 코드를 먼저 고친다.

<figure class="fig" data-figure="terraform-iac-plan" data-scene="3">
  <figcaption>코드 삭제: state에만 남은 자원을 지운다</figcaption>
</figure>

코드에서 logs 블록을 지우면 logs는 state에만 남는다. plan은 이 자원을 지우는 `- logs` 한 줄, 1 to destroy를 낸다.

주소가 같으면 같은 자원으로 보고 속성을 비교한다. 코드에만 있으면 create, state에만 있으면 destroy다. 같은 모양의 자원 여러 개는 주소를 붙이는 방식이 둘이다.

- `count`: 순번으로 부른다. `user[0]`, `user[1]`, `user[2]`
- `for_each`: map(키와 값을 짝지은 묶음)의 키로 부른다. `user["a"]`, `user["b"]`, `user["c"]`

아래 두 그림은 가운데 b를 뺄 때 `count`와 `for_each`의 plan에 자원이 몇 개 걸리는지 견준다.

<figure class="fig" data-figure="terraform-iac-foreach" data-scene="1">
  <figcaption>count: c가 1번으로 당겨져 자원 2개가 바뀐다</figcaption>
</figure>

보통 목록에서 하나를 빼면 자원도 하나만 지워진다고 생각하지만 count에서는 b가 빠지면 c가 1번으로 당겨진다. 그래서 1번을 c로 바꾸고 2번을 지우는 plan이 나온다.

<figure class="fig" data-figure="terraform-iac-foreach" data-scene="2">
  <figcaption>for_each: 키로 찾아 b 하나만 지운다</figcaption>
</figure>

for_each는 키로 짝지으니 `user["b"]` 하나만 지우고 a와 c는 그대로 둔다. count는 순번이 곧 주소라서 b 뒤의 자원까지 끌려 들어온다.

이미 count로 만든 자원은 `moved` 블록으로 state 안의 주소만 옮기고 실제 자원은 지우지 않는다.

```hcl
moved {
  from = google_service_account.user[1]
  to   = google_service_account.user["b"]
}
```

## ④ 의존성 그래프

plan이 낸 변경은 provider가 클라우드 API로 적용한다. 보통 plan에 나온 변경이 위에서부터 한 줄씩 실행된다고 생각하지만 Terraform은 자원을 점으로, 의존을 선으로 이은 그래프를 따라간다. 선은 한 자원의 인자가 다른 자원의 속성을 참조할 때 생긴다.

```hcl
resource "google_compute_instance" "web" {
  network_interface {
    subnetwork = google_compute_subnetwork.app.id   # 서브넷 → VM 선
  }
}
```

apply는 어떤 점이 의존하는 점이 모두 끝나면 그 점을 바로 실행한다. 동시에 처리하는 점의 수는 정해져 있다.

```text
-parallelism=10   # 기본값. 동시에 처리하는 점의 수
```

아래 그림처럼 VPC가 끝나는 순간 VPC만 참조하는 서브넷과 방화벽이 함께 출발한다.

<figure class="fig" data-figure="terraform-iac-graph">
  <figcaption>apply 때 그래프를 따라 자원이 생기는 순서</figcaption>
</figure>

DNS 레코드에 들어갈 VM의 IP는 VM이 생기기 전에는 알 수 없어서 plan에는 `(known after apply)`로 나온다. 지울 때는 순서가 거꾸로라 DNS 레코드, VM, 서브넷, VPC 순으로 내려간다. ⑤에서 state의 `dependencies`에 의존을 남기므로 코드에서 블록을 지운 뒤에도 이 순서를 지킨다.

그 자리에서 고칠 수 없는 속성은 교체(`-/+`)가 된다. google provider의 VM은 `name`이나 부트 디스크 `image`를 바꾸면 새 VM을 만든다. 교체는 기본으로 옛 자원을 먼저 지우고 새 자원을 만든다.

## ⑤ state 기록

`google_compute_instance.web`은 Terraform 안에서만 쓰는 주소다. 클라우드는 자원을 만들 때 자기 ID를 따로 붙인다. 아래 네 그림은 apply 한 번으로 코드, state, 클라우드가 이어지는 순서다.

<figure class="fig" data-figure="terraform-iac-state" data-scene="1">
  <figcaption>plan: 코드에 web이 있고 state는 비어 있다</figcaption>
</figure>

첫 plan에서는 코드에 web이 있고 state는 비어 있다. 코드에만 있는 주소라서 plan은 web을 새로 만드는 create를 낸다.

<figure class="fig" data-figure="terraform-iac-state" data-scene="2">
  <figcaption>apply: 클라우드 API로 VM을 만든다</figcaption>
</figure>

apply가 클라우드 API로 VM을 만든다. 클라우드는 이 VM에 자기 ID를 붙여 돌려준다.

<figure class="fig" data-figure="terraform-iac-state" data-scene="3">
  <figcaption>state 기록: 클라우드의 ID를 web과 짝지어 적는다</figcaption>
</figure>

apply는 클라우드가 돌려준 ID를 주소와 짝지어 state에 적는다. 실제 state 파일에는 이렇게 남는다.

```json
"resources": [{
  "type": "google_compute_instance", "name": "web",
  "instances": [{
    "attributes": { "id": "projects/my-project/zones/asia-northeast3-a/instances/web" },
    "dependencies": ["google_compute_subnetwork.app"]
  }]
}]
```

`type`과 `name`이 코드의 주소고 `id`가 클라우드의 ID다. `dependencies`에는 ④의 그래프에서 이 VM이 기댄 서브넷이 남는 것을 알 수 있다.

<figure class="fig" data-figure="terraform-iac-state" data-scene="4">
  <figcaption>다음 plan: state의 ID로 실제 VM을 읽어 온다</figcaption>
</figure>

보통 Terraform이 이름 web으로 VM을 찾는다고 생각하지만 다음 실행은 state에 적힌 ID로 실제 VM을 읽어 온다(refresh). 두 번째 실행에서 web이 이미 있다는 것을 아는 것도 이 기록 덕분이다. state를 다 쓰면 잠금을 푼다. ②에서 기다리던 다른 apply는 이때 새 state를 읽고 시작한다.

## ⑥ Ansible 설정

떠 있는 서버의 설정 한 줄을 바로 고칠 때는 Ansible을 쓴다. Ansible은 SSH로 서버에 접속해 작업을 차례로 실행하고 서버에 에이전트를 깔지 않는다. 모듈은 대부분 "이 상태여야 한다"를 적는다.

```yaml
- hosts: web
  tasks:
    - ansible.builtin.package: { name: nginx, state: present }
    - ansible.builtin.service: { name: nginx, state: started }
```

첫 작업은 nginx 패키지가 깔려 있어야 한다는 뜻이고 둘째 작업은 nginx 서비스가 떠 있어야 한다는 뜻이다.

보통 같은 플레이북을 두 번 돌리면 설치도 두 번 한다고 생각하지만 Ansible은 실행할 때 서버의 지금 상태와 맞춰 본다. 이미 같으면 ok, 바꿨으면 changed를 낸다.

<figure class="fig" data-figure="terraform-iac-ansible" data-scene="1">
  <figcaption>첫 실행: 세 대 모두 changed</figcaption>
</figure>

첫 실행에서는 web-1부터 web-3까지 세 대 모두 설치, 설정, 시작 작업이 서버를 바꿔 changed가 나온다.

<figure class="fig" data-figure="terraform-iac-ansible" data-scene="2">
  <figcaption>두 번째 실행: 전부 ok</figcaption>
</figure>

같은 플레이북을 다시 돌리면 서버가 이미 그 상태라 전부 ok이고 바뀌는 것이 없다. 여러 번 돌려도 결과가 같은 이 성질을 멱등성(idempotency)이라 한다.

## 한계

이 구조는 같은 코드로 몇 번을 실행해도 자원이 한 벌만 생긴다는 장점이 있다. 코드와 실제의 차이만큼만 API를 부른다. 서로 기대지 않는 자원은 그래프를 따라 함께 만든다. 하지만 문제가 세 가지 있다.

- **서버 안쪽**: Terraform은 API로 읽을 수 있는 속성만 비교한다. VM 안의 패키지와 설정 파일은 plan에 나오지 않아 ①의 Packer와 ⑥의 Ansible을 따로 돌려야 한다.
- **콘솔 변경**: 콘솔에서 바꾼 값은 ③의 refresh로 state에 들어오지만 다음 apply가 코드 쪽으로 되돌린다.
- **교체 중단**: ④에서 그 자리에서 고칠 수 없는 속성을 바꾸면 기본 순서는 옛 VM을 먼저 지운다. 새 VM이 뜰 때까지 서비스가 끊긴다.

이 밖에 운영하며 걸리는 것이 셋 있다.

### state 분실과 노출

state를 잃으면 코드의 주소와 클라우드의 ID를 잇는 대응이 끊긴다. 그러면 이미 있는 web을 처음부터 새로 만들려 한다. `sensitive = true`로 표시한 비밀 값도 state에는 평문으로 남으므로 state는 git이 아니라 접근을 제한한 원격 저장소에 둔다.

잠금은 동시에 쓰는 것만 막는다. 잘못 고친 state를 쓰거나 지우는 사고는 막지 못해서 버킷의 객체 버전 관리를 함께 켠다.

### plan의 교체 표시

VM이나 DB 줄에 `-/+`가 보이면 apply 전에 멈춘다. 디스크와 IP가 바뀔 수 있는 줄이다.

### 플레이북 삭제와 check 모드

Ansible은 state 같은 기록 없이 매번 서버를 직접 확인한다. 그래서 플레이북에서 작업을 지워도 서버에 깔린 것은 남는다. 지우려면 `state: absent`로 없어야 할 상태를 적는다.

Terraform의 plan에 해당하는 것은 `--check` 모드다. 서버를 바꾸지 않고 바뀔 작업만 보고한다. 하지만 모의 실행이라 앞 작업의 결과에 기대는 작업은 제대로 예측하지 못한다.

## 대안

### create_before_destroy

`create_before_destroy`를 켜면 교체할 때 새 자원을 먼저 만들고 옛 자원을 지운다.

```hcl
lifecycle {
  create_before_destroy = true
}
```

아래 세 그림은 같은 틀에서 VM을 교체하는 순서다.

<figure class="fig" data-figure="terraform-iac-cbd" data-scene="1">
  <figcaption>옛 VM을 둔 채 새 VM부터 만든다</figcaption>
</figure>

apply가 ④에서 옛 VM을 그대로 둔 채 새 VM부터 만든다. 두 대가 잠시 함께 있다.

<figure class="fig" data-figure="terraform-iac-cbd" data-scene="2">
  <figcaption>새 VM이 뜬 뒤 옛 VM을 지운다</figcaption>
</figure>

옛 VM을 지우는 일은 새 VM이 뜬 뒤로 밀린다. 그래서 서비스가 끊기지 않는다.

<figure class="fig" data-figure="terraform-iac-cbd" data-scene="3">
  <figcaption>state의 web이 새 VM의 ID를 가리킨다</figcaption>
</figure>

⑤의 state에는 새 VM의 ID가 남는다. 주소 web은 그대로고 짝지은 ID만 바뀐다.

아래 두 그림은 기본 순서와 create_before_destroy를 시간축에 놓고 견준다.

<figure class="fig" data-figure="terraform-iac-replace" data-scene="1">
  <figcaption>기본 순서: 옛 VM을 먼저 지워 서비스가 끊긴다</figcaption>
</figure>

기본 순서는 옛 VM을 먼저 지우고 새 VM을 만든다. 새 VM이 뜰 때까지 서비스가 끊기고 그림의 예시에서는 11초다.

<figure class="fig" data-figure="terraform-iac-replace" data-scene="2">
  <figcaption>create_before_destroy: 중단 없이 바뀐다</figcaption>
</figure>

create_before_destroy는 새 VM을 먼저 만들고 옛 VM을 지워서 서비스가 끊기지 않는다. 그런데도 기본값이 아닌 까닭은 두 자원이 잠시 함께 있어야 해서다. `name = "web"`처럼 이름을 고정한 VM은 같은 이름이 겹쳐 새 VM 만들기에서 실패하므로 이름에 접미사를 붙인 뒤에 켠다.

### 이미지 교체

서버 안쪽을 ⑥의 Ansible로 고치지 않고 ①의 이미지에 구워 VM을 통째로 갈아 끼운다.

<figure class="fig" data-figure="terraform-iac-image" data-scene="1">
  <figcaption>Packer가 새 이미지 v2를 굽는다</figcaption>
</figure>

Packer가 패키지를 새로 넣은 이미지 v2를 굽는다. 구운 이미지는 서버 안쪽의 변경을 Terraform이 볼 수 있는 값으로 바꾼다.

<figure class="fig" data-figure="terraform-iac-image" data-scene="2">
  <figcaption>image를 v2로 바꾸면 plan에 교체가 나온다</figcaption>
</figure>

코드에서 부트 디스크의 `image`가 v2를 가리키면 ③의 plan에 `-/+` 교체로 나온다. 서버 안쪽의 변경이 plan에서 보이게 된다.

<figure class="fig" data-figure="terraform-iac-image" data-scene="3">
  <figcaption>v2로 새 VM을 만들고 옛 VM을 지운다</figcaption>
</figure>

create_before_destroy로 v2의 새 VM을 먼저 만들고 옛 VM을 지워 중단 없이 갈아 끼운다. ⑥의 Ansible은 거치지 않는다.

VM을 새 이미지로 다시 만들므로 플레이북에서 지운 작업이 서버에 남는 일도 없다. 대신 설정 한 줄을 바꿔도 이미지 빌드와 VM 교체를 다시 거친다.

## 정리

클라우드 자원은 Terraform이, 서버 안쪽은 Packer 이미지가 맡고 state는 잠금과 버전 관리를 켠 backend에 두는 편이 안정적일 것으로 보인다. 교체가 잦은 VM은 이름에 접미사를 붙여 create_before_destroy를 켜 두고 Ansible은 떠 있는 서버를 급히 고칠 때만 쓰는 편이 낫지 않을까 싶다.

## 참고

- [Terraform: State](https://developer.hashicorp.com/terraform/language/state), [Purpose of state](https://developer.hashicorp.com/terraform/language/state/purpose)
- [Terraform: State locking](https://developer.hashicorp.com/terraform/language/state/locking)
- [Terraform: terraform plan command](https://developer.hashicorp.com/terraform/cli/commands/plan)
- [Terraform: Resource graph](https://developer.hashicorp.com/terraform/internals/graph)
- [Terraform: lifecycle](https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle), [for_each](https://developer.hashicorp.com/terraform/language/meta-arguments/for_each)
- [Terraform: Refactoring (moved)](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring)
- [Terraform: Resource instance change lifecycle](https://github.com/hashicorp/terraform/blob/main/docs/resource-instance-change-lifecycle.md)
- [Terraform 소스: gcs, azure, s3 backend 잠금 구현](https://github.com/hashicorp/terraform/tree/main/internal/backend/remote-state)
- [Terraform: Backend gcs](https://developer.hashicorp.com/terraform/language/backend/gcs), [azurerm](https://developer.hashicorp.com/terraform/language/backend/azurerm), [s3](https://developer.hashicorp.com/terraform/language/backend/s3)
- [Google provider: google_compute_instance](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/compute_instance)
- [Packer: Introduction](https://developer.hashicorp.com/packer/docs/intro)
- [Ansible: Desired state and idempotency](https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html)
- [Ansible: Check mode and diff mode](https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_checkmode.html)
- 원글: [Terraform 시작하기 (GCP)](https://kimjanghyun1010.tistory.com/33), [Terraform Variable](https://kimjanghyun1010.tistory.com/34), [Terraform (Azure)](https://kimjanghyun1010.tistory.com/59), [Terraform GitOps(/w Atlantis)](https://kimjanghyun1010.tistory.com/93), [Packer](https://kimjanghyun1010.tistory.com/51), [ansible](https://kimjanghyun1010.tistory.com/57)
