---
title: Terraform과 IaC
description: Terraform 코드 한 줄이 refresh와 plan, 의존성 그래프, apply, 잠금 걸린 원격 state를 거쳐 클라우드 자원이 되는 순서와, Terraform이 보지 못하는 서버 안쪽을 맡는 Packer와 Ansible.
date: 2026-11-06 12:00:00 +0900
series: CI/CD와 IaC
tags: [terraform, iac, packer, ansible]
scripts: [figures/terraform-iac.js]
---

## 요약

- Terraform의 기록 파일(state)은 코드 속 자원 이름과 클라우드가 붙인 ID를 잇는 대응표다. 이 파일을 잃으면 이미 있는 자원을 처음부터 새로 만들려 한다.
- 변경 계획(plan)은 실제 자원을 읽어 state를 맞춘 뒤, 코드와 자원 이름별로 견준다. 같은 모양의 자원 여럿을 순번으로 부르면 가운데 하나를 뺄 때 뒤의 것까지 바뀐다. 그래서 늘고 주는 목록은 순번 대신 항목마다 고유한 키로 부른다.
- 적용(apply)은 먼저 있어야 할 자원이 끝난 것부터 기본 10개씩 동시에 만든다. 자원을 바꿔 끼울 때는 옛것을 지운 뒤 새것을 만드는 것이 기본이다. 끊기면 안 되는 자원은 새것부터 만들게 바꾸는데, 그러면 옛것과 새것이 잠시 함께 있다. 이름이 같으면 새것을 만들지 못하므로 이름이 겹치지 않게 해 둔다.
- 원격 저장소에 둔 state는 저장소의 "없을 때만 만들기" 기능으로 잠근다. 잠금이 없으면 두 사람이 동시에 적용할 때 나중 쪽이 앞사람이 만든 자원을 state에서 지운다.
- 클라우드 API로 보이지 않는 서버 안쪽(패키지, 설정 파일)은 Packer와 Ansible이 맡는다. 미리 구워 둔 서버 이미지와, 여러 번 돌려도 결과가 같은 설정 작업이다.

## 전체 구조

Terraform은 클라우드 자원이 "있어야 할 모습"을 코드로 받아, 지금 있는 것과 견주고 차이만큼만 클라우드 API를 부른다. 코드 한 줄은 실행할 명령이 아니라 선언이다.

- **코드(`.tf`)**: 있어야 할 모습. HCL이라는 설정 언어로 적는다.
- **provider**: 클라우드 API를 감싼 플러그인. 자원을 읽고, 변경을 예측하고, 적용한다.
- **state**: Terraform이 만든 자원의 목록과 마지막으로 읽은 속성. JSON 파일이다. 클라우드가 돌려준 ID가 여기에 적힌다.
- **backend**: state 파일을 두는 원격 저장소(GCS, Azure Storage, S3). 동시 apply를 막는 잠금도 건다.
- **Packer와 Ansible**: 흐름 밖에서 API로 보이지 않는 서버 안쪽(패키지, 설정 파일)을 맡는다.

```flow
코드 → Terraform → provider → 클라우드 → state → backend
```

화살표는 코드가 클라우드에 닿고, 클라우드가 돌려준 ID를 Terraform이 state에 적어 저장하기까지의 길이다.

`google_compute_instance.web`은 Terraform 안에서만 쓰는 주소이고, 클라우드는 자원을 만들 때 자기 ID를 붙인다. 아래 그림처럼 apply가 VM을 만들면 클라우드가 돌려준 ID를 주소와 짝지어 state에 적는다. 다음 실행은 그 ID로 실제 VM을 찾아간다.

<figure class="fig" data-figure="terraform-iac-state">
  <figcaption>apply 한 번으로 코드, state, 클라우드가 이어지는 순서</figcaption>
</figure>

```json
"resources": [{
  "type": "google_compute_instance", "name": "web",
  "instances": [{
    "attributes": { "id": "projects/my-project/zones/asia-northeast3-a/instances/web" },
    "dependencies": ["google_compute_subnetwork.app"]
  }]
}]
```

state를 잃으면 대응이 끊겨 이미 있는 web을 처음부터 새로 만들려 한다. `sensitive = true`로 표시한 비밀 값도 state에는 평문으로 남으므로, state는 git이 아니라 접근을 제한한 원격 저장소에 둔다.

1. plan과 자원 주소: 코드와 실제를 견주는 방식.
2. 의존성 그래프: apply가 자원을 만들고 바꾸는 순서.
3. 원격 state와 잠금: 여러 사람이 같은 state를 쓸 때.
4. Terraform 밖의 층: 서버 안쪽을 맡는 Packer와 Ansible.

## plan과 자원 주소

누가 콘솔에서 VM 크기를 바꿔 두었다면 다음 plan은 무엇을 낼까? `terraform plan`은 기본으로 세 단계를 거친다.

1. refresh: state에 적힌 ID로 실제 자원을 읽어 state를 최신으로 맞춘다.
2. 비교: 코드와 refresh한 state를 주소별로 견준다.
3. 제안: 실제 자원을 코드에 맞추는 변경 목록을 낸다.

아래 그림의 세 장면은 바뀐 곳이 각각 코드, 클라우드, 코드의 삭제인 경우다.

<figure class="fig" data-figure="terraform-iac-plan">
  <figcaption>plan이 코드, state, 클라우드를 견주는 방식</figcaption>
</figure>

실제 상태가 기록과 어긋나는 것을 드리프트(drift)라고 한다. 콘솔에서 바꾼 값은 refresh로 state에 들어오고, 코드와 다르니 코드 쪽으로 되돌리는 plan이 나온다. 콘솔의 값을 살려야 한다면 apply 전에 코드를 먼저 고친다. plan 출력은 줄 앞의 기호로 읽는다.

```text
  + create
  ~ update in-place
  - destroy
-/+ destroy and then create replacement
+/- create replacement and then destroy
```

주소가 같으면 같은 자원으로 보고 속성을 비교하고, 코드에만 있으면 create, state에만 있으면 destroy다. 같은 모양의 자원 여러 개는 주소를 붙이는 방식이 둘이다.

- `count`: 순번으로 부른다. `user[0]`, `user[1]`, `user[2]`
- `for_each`: map(키와 값을 짝지은 묶음)의 키로 부른다. `user["a"]`, `user["b"]`, `user["c"]`

아래 그림은 가운데 b를 뺄 때 `count`와 `for_each`를 차례로 보여 준다. plan에 자원이 몇 개 걸리는지 비교한다.

<figure class="fig" data-figure="terraform-iac-foreach">
  <figcaption>목록에서 b를 뺄 때 count와 for_each의 plan</figcaption>
</figure>

count에서는 b가 빠지면 c가 1번으로 당겨져, 1번을 c로 바꾸고 2번을 지우는 plan이 나온다. for_each는 키로 짝지으니 `user["b"]` 하나만 지운다. 코드에서 뺀 것은 둘 다 하나인데, count는 순번이 곧 주소라서 b 뒤의 자원까지 끌려 들어온다. 이미 count로 만든 자원은 `moved` 블록으로 state 안의 주소만 옮기고, 실제 자원은 지우지 않는다.

```hcl
moved {
  from = google_service_account.user[1]
  to   = google_service_account.user["b"]
}
```

## 의존성 그래프

plan이 낸 변경은 위에서부터 한 줄씩 실행되지 않는다. Terraform은 자원을 점으로, 의존을 선으로 이은 그래프를 만든다. 선은 한 자원의 인자가 다른 자원의 속성을 참조할 때 생긴다.

```hcl
resource "google_compute_instance" "web" {
  network_interface {
    subnetwork = google_compute_subnetwork.app.id   # 서브넷 → VM 선
  }
}
```

apply는 그래프를 걸으며 의존하는 점이 모두 끝난 점을 바로 실행한다. 동시에 처리하는 점은 기본 10개(`-parallelism`)다. 아래 그림처럼 VPC가 끝나는 순간 VPC만 참조하는 서브넷과 방화벽이 함께 출발한다.

<figure class="fig" data-figure="terraform-iac-graph">
  <figcaption>apply 때 그래프를 따라 자원이 생기는 순서 (시간은 대략값)</figcaption>
</figure>

DNS 레코드에 들어갈 VM의 IP는 VM이 생기기 전에는 알 수 없어서, plan에는 `(known after apply)`로 나온다. 지울 때는 순서가 거꾸로라 DNS 레코드, VM, 서브넷, VPC 순으로 내려간다. 코드에서 블록을 지운 뒤에도 이 순서를 지키는 것은 state의 `dependencies`에 의존이 남아 있어서다.

그 자리에서 고칠 수 없는 속성은 교체(`-/+`)가 된다. google provider의 VM은 `name`이나 부트 디스크 `image`를 바꾸면 새 VM을 만든다. 교체의 기본 순서는 옛 자원을 지우고 새 자원을 만드는 것이고, `create_before_destroy`를 켜면 새 자원을 먼저 만든다.

```hcl
lifecycle {
  create_before_destroy = true
}
```

<figure class="fig" data-figure="terraform-iac-replace">
  <figcaption>VM 교체의 두 순서 (시간은 대략값)</figcaption>
</figure>

기본 순서는 새 VM이 뜰 때까지 서비스가 끊기고, create_before_destroy는 끊기지 않는다. 그런데도 기본값이 아닌 까닭은 두 자원이 잠시 함께 있어야 해서다. `name = "web"`처럼 이름을 고정한 VM은 같은 이름이 겹쳐 새 VM 만들기에서 실패하므로, 이름에 접미사를 붙인 뒤에 켠다. VM이나 DB 줄에 `-/+`가 보이면 디스크와 IP가 바뀔 수 있으니 apply 전에 멈춘다.

## 원격 state와 잠금

apply는 state를 읽고, 클라우드를 바꾸고, 새 state를 쓴다. 팀이 원격 backend에 state를 두면, 둘이 같은 state를 읽어 놓고 각자 써서 나중에 쓴 쪽이 앞의 결과를 덮는 일이 생긴다. A는 VM a를, B는 VM b를 추가하는 apply를 몇 초 차이로 시작한다. 아래 그림은 잠금이 없을 때와 있을 때를 차례로 보여 준다. 맨 아래 state 줄에 무엇이 남는지 비교한다.

<figure class="fig" data-figure="terraform-iac-lock">
  <figcaption>두 사람이 같은 state에 동시에 apply할 때 (시간은 대략값)</figcaption>
</figure>

잠금이 없으면 B가 쓴 state에 VM a가 없다. VM a는 클라우드에는 있는데 Terraform이 모르는 자원이 되어 다음 plan에도 나오지 않는다. 잠금이 있으면 B의 apply가 25초 늦어지는 대신 두 VM이 모두 state에 남는다.

Terraform은 state를 쓰는 명령마다 자동으로 잠금을 건다. `-lock-timeout` 기본값이 `0s`라 잠금을 얻지 못하면 기다리지 않고 바로 실패하고, 그림처럼 기다리게 하려면 `-lock-timeout=5m`을 준다.

잠금은 저장소가 제공하는 "없을 때만 만들기"로 구현한다. 두 사람이 동시에 시도해도 저장소가 한쪽만 성공시킨다.

- gcs: state 옆에 `.tflock` 객체를 "존재하지 않을 때만" 조건으로 쓴다.
- azurerm: state를 담은 blob에 기한 없는 임대(lease)를 건다. 임대 ID 없이는 그 blob을 쓸 수 없다.
- s3: `use_lockfile = true`면 `.tflock` 객체를 `If-None-Match: *` 조건으로 쓴다. 기본값은 false다.

잠금은 동시에 쓰는 것만 막는다. 잘못 고친 state를 쓰거나 지우는 사고는 막지 못해서, 버킷의 객체 버전 관리를 함께 켠다.

## Terraform 밖의 층

Terraform이 견주는 것은 provider가 API로 읽을 수 있는 속성뿐이다. VM 안에 설치된 패키지나 설정 파일은 클라우드 API에 없어서 state에도 plan에도 나오지 않는다. VM 한 대에는 손이 가는 층이 셋이다.

- 클라우드 자원(VPC, 방화벽, VM): Terraform이 API로 만든다.
- OS 이미지(OS, 패키지, 에이전트): Packer가 빌드 때 굽는다.
- 서버 설정(설정 파일, 서비스): Ansible이 서버가 뜬 뒤 맞춘다.

아래 그림처럼 Packer, Terraform, Ansible 순서로 VM 한 대가 완성된다.

<figure class="fig" data-figure="terraform-iac-layers">
  <figcaption>세 도구가 맡는 층</figcaption>
</figure>

Packer는 임시 VM을 띄워 그 안에서 스크립트를 실행한 뒤 디스크를 새 이미지로 저장한다. 구운 이미지는 서버 안쪽의 변경을 Terraform이 볼 수 있는 값으로 바꾼다. 부트 디스크의 `image`가 새 버전을 가리키면 plan에 교체로 나오고, create_before_destroy로 중단 없이 갈아 끼운다.

떠 있는 서버의 설정 한 줄을 바로 고칠 때는 Ansible을 쓴다. Ansible은 SSH로 서버에 접속해 플레이북(playbook)의 작업을 차례로 실행하고, 서버에 에이전트를 깔지 않는다. 모듈은 대부분 "이 상태여야 한다"를 적는다.

```yaml
- hosts: web
  tasks:
    - ansible.builtin.package: { name: nginx, state: present }
    - ansible.builtin.service: { name: nginx, state: started }
```

실행할 때 서버의 지금 상태와 견줘 이미 같으면 ok, 바꿨으면 changed를 낸다. 여러 번 돌려도 결과가 같은 이 성질을 멱등성(idempotency)이라 하고, 아래 그림은 같은 플레이북을 두 번 돌린 결과다.

<figure class="fig" data-figure="terraform-iac-ansible">
  <figcaption>같은 플레이북을 두 번 실행한 결과</figcaption>
</figure>

Ansible은 state 같은 기록 없이 매번 서버를 직접 확인한다. 그래서 플레이북에서 작업을 지워도 서버에 깔린 것은 남고, 지우려면 `state: absent`로 없어야 할 상태를 적는다. Terraform의 plan에 해당하는 것은 `--check` 모드다. 서버를 바꾸지 않고 바뀔 작업만 보고하지만, 모의 실행이라 앞 작업의 결과에 기대는 작업은 제대로 예측하지 못한다.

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
