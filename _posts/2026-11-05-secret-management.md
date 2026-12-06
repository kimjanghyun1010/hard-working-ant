---
title: 시크릿 관리
description: DB 비밀번호 하나가 git에서 파드 안 앱까지 가는 길을 External Secrets Operator 구성에서 여섯 단계로 나눠 따라간다. git에서 뺀 평문이 etcd와 파드에서 다시 생기는 이유와 argocd-vault-plugin, Sealed Secrets, KMS v2, CSI Driver, Vault 동적 시크릿 대안을 정리한다.
date: 2026-11-05 12:00:00 +0900
series: CI/CD와 IaC
tags: [secret, kubernetes, argocd, gitops, vault, azure]
scripts: [figures/secret-management.js]
hero_figure: secret-management-overview
---

## 전체 구조

DB 비밀번호를 git에서 빼도 기본 구성이면 클러스터 안 etcd에 평문으로 남아 백업 파일만 열면 읽힌다. 비밀번호가 git에서 파드 안 앱까지 가는 동안 여러 구성 요소를 거치며 평문으로 돌아오기 때문이다. 아래 그림이 External Secrets Operator로 구성한 전체 경로다.

<figure class="fig" data-figure="secret-management-overview">
  <figcaption>참조(보라)가 평문(주황)이 되어 앱까지 가는 여섯 단계</figcaption>
</figure>

1. git에 올린 ExternalSecret(참조)을 Argo CD가 읽는다.
2. Argo CD가 ExternalSecret을 클러스터에 적용하고 ESO가 받는다.
3. ESO가 외부 저장소에 값을 묻고 평문 값을 받는다.
4. ESO가 Secret을 만들고 API 서버가 etcd에 쓴다.
5. kubelet이 API 서버에서 Secret을 받아 파드 볼륨에 파일로 쓴다.
6. 앱이 볼륨 파일이나 환경 변수로 값을 읽는다.

등장하는 구성 요소는 이렇다.

- **Secret**: 비밀번호 같은 값을 담아 파드에 넘기는 쿠버네티스 객체.
- **파드**: 컨테이너를 묶은 실행 단위. 앱이 여기서 돈다.
- **Argo CD**: git을 읽어 그 내용을 클러스터(쿠버네티스가 관리하는 서버 묶음)에 올리는 배포 도구.
- **ESO**: External Secrets Operator. 외부 저장소에서 값을 읽어 Secret을 만드는 컨트롤러.
- **외부 저장소**: AWS Secrets Manager 같은 클라우드 시크릿 저장소.
- **API 서버와 etcd**: 클러스터의 모든 요청을 받는 창구와 클러스터의 모든 객체를 담는 키값 저장소.
- **kubelet**: 노드(서버 한 대)마다 돌며 파드에 Secret을 넘기는 프로그램.

## ① git → Argo CD

<figure class="fig" data-figure="secret-management-step-1">
  <figcaption>① git에는 값 대신 참조만 두고 Argo CD가 읽는다</figcaption>
</figure>

Secret을 적은 YAML 파일을 그대로 git에 올리면 저장소를 읽는 누구나 비밀번호를 읽는다. `data`의 값은 알아보기 어려운 문자열이지만 암호가 아니다. base64는 바이너리 값도 YAML에 담으려는 표기법이라 키 없이 되돌린다.

```yaml
kind: Secret
data:
  password: czNjcjN0   # echo -n s3cr3t | base64, 키 없이 되돌린다
```

한 번 푸시한 값은 커밋을 지워도 히스토리와 모든 클론에 남는다. 그래서 값을 바꾸는 것 말고는 되돌릴 방법이 없다.

보통 git에서 비밀번호를 아예 빼면 된다고 생각하지만 GitOps에서는 그럴 수 없다. GitOps는 git에 적은 상태로 클러스터를 맞추는 운영 방식이다. Argo CD가 git을 읽어 그 내용을 클러스터에 올리므로 비밀번호도 어떤 꼴로든 git에 있어야 한다. 그래서 git에는 평문 대신 암호문이나 "어느 저장소의 어느 값"이라는 참조만 둔다.

## ② Argo CD → ESO

<figure class="fig" data-figure="secret-management-step-2">
  <figcaption>② Argo CD가 ExternalSecret을 클러스터에 적용하고 ESO가 받는다</figcaption>
</figure>

Argo CD가 git에서 읽은 ExternalSecret을 클러스터에 적용한다. ExternalSecret은 값 대신 "어느 저장소의 어느 값"만 적은 객체다.

```yaml
kind: ExternalSecret
spec:
  refreshInterval: 1h
  secretStoreRef: { name: aws-store }
  data:
    - secretKey: password
      remoteRef: { key: company/dev, property: redis-password }
```

- `refreshInterval`: 저장소를 다시 읽는 주기. 기본 1시간이다.
- `secretStoreRef`: 읽을 외부 저장소.
- `remoteRef`: 저장소 안의 경로 `company/dev`와 그 안의 항목 `redis-password`.
- `secretKey`: 만들 Secret 안에서 값이 들어갈 키 이름.

ESO는 이 객체를 지켜보다 정해진 일을 하는 컨트롤러다. 이 단계까지 Argo CD가 다루는 것은 참조뿐이다.

## ③ ESO → 외부 저장소

<figure class="fig" data-figure="secret-management-eso">
  <figcaption>ExternalSecret이 Secret이 되기까지</figcaption>
</figure>

ESO가 `remoteRef`의 경로로 외부 저장소에 값을 묻고 평문 값을 받는다. `refreshInterval`마다 다시 읽어서 저장소의 값이 바뀌면 Secret도 따라 바뀐다. 그림처럼 Argo CD는 참조만 동기화하고 값은 ESO와 저장소 사이에서만 오간다.

결과물이 일반 Secret이라 파드 쪽 설정은 고치지 않아도 된다. 대신 git에서 뺀 평문이 클러스터 안에서 다시 생긴다.

## ④ API 서버와 etcd

<figure class="fig" data-figure="secret-management-base64">
  <figcaption>base64로 적은 값이 etcd에 저장되고 다시 읽히는 과정</figcaption>
</figure>

ESO가 만든 Secret은 API 서버로 들어간다. 클러스터의 모든 요청은 API 서버라는 창구로 들어가고 API 서버는 객체를 etcd에 쓴다. 다른 구성 요소는 etcd가 아니라 API 서버에서 값을 받는다.

보통 Secret이라는 이름 때문에 저장할 때 암호화된다고 생각하지만 API 서버는 기본 설정에서 Secret 값을 그대로 etcd에 쓴다. 그림처럼 저장하고 다시 읽는 어느 단계에도 암호 키가 쓰이지 않는다. 즉, ①에서 git에 올리지 않은 평문이 etcd와 그 백업 파일에 남는다.

## ⑤ kubelet → 파드 볼륨

<figure class="fig" data-figure="secret-management-step-5">
  <figcaption>⑤ kubelet이 watch로 받은 Secret을 파드 볼륨 파일로 쓴다</figcaption>
</figure>

kubelet은 파드에 Secret을 파일이나 환경 변수로 넘긴다. API 서버를 watch해서 Secret을 받는다. watch는 객체가 바뀌면 API 서버가 바로 알려 주는 구독 방식이다.

Secret을 볼륨으로 붙였다면 kubelet이 watch로 변경을 받아 파일을 고친다. 볼륨은 파드 안 디렉터리에 붙이는 저장 공간이다. 파드 볼륨에 반영되기까지는 동기화 주기(`syncFrequency`, 기본 1분)에 캐시 전파 지연을 더한 만큼 걸린다.

파일은 바뀌는 도중의 상태가 보이지 않게 바뀐다. kubelet은 새 값을 숨은 디렉터리에 다 쓴 뒤 `..data` 심볼릭 링크를 그 디렉터리로 한 번에 바꾼다.

```text
$ ls -la /etc/db
..2026_11_05_03_00_00.123456789/
..data -> ..2026_11_05_03_00_00.123456789
password -> ..data/password
```

- `..2026_11_05_...`: 새 값을 다 쓴 숨은 디렉터리.
- `..data`: 지금 쓰는 디렉터리를 가리키는 링크. kubelet은 이 링크만 바꾼다.
- `password`: 앱이 여는 파일. `..data`를 거쳐 실제 파일을 가리킨다.

보통 볼륨 파일이면 언제나 새 값을 본다고 생각하지만 subPath는 다르다. 볼륨의 파일 하나만 골라 붙이는 subPath는 이 링크를 거치지 않고 시작할 때의 파일을 직접 붙인다. 그래서 `..data`가 바뀌어도 옛 파일을 계속 본다.

## ⑥ 볼륨 파일 → 앱

<figure class="fig" data-figure="secret-management-step-6">
  <figcaption>⑥ 앱이 볼륨 파일에서 비밀번호를 읽는다</figcaption>
</figure>

저장소에서 값을 바꿔도 실행 중인 프로세스가 바로 새 값을 보지는 않는다. 파일이 바뀌어도 앱이 새 값을 쓰는지는 파드 안 설정에 달려 있다.

보통 Secret이 바뀌면 환경 변수도 바뀐다고 생각하지만 환경 변수는 컨테이너가 시작할 때 프로세스에 복사된다. 그래서 환경 변수로 읽는 앱은 Secret이 바뀐 뒤에도 그 복사본을 계속 쓴다.

- 파일로 읽기: 앱이 파일 변경을 감지하거나 요청마다 다시 읽게 한다. subPath는 쓰지 않는다.
- 환경 변수로 읽기: Reloader처럼 Secret 변경을 보고 롤링 재시작하는 도구를 함께 둔다.

## 한계

이 구조는 git에 평문이 남지 않는다는 장점이 있다. Argo CD는 참조만 다루고 결과물이 일반 Secret이라 파드 쪽 설정도 그대로다. 저장소 값을 바꾸면 `refreshInterval`마다 Secret도 따라 바뀐다. 하지만 문제가 세 가지 있다.

- **etcd의 평문**: ③에서 받은 평문이 ④에서 etcd에 그대로 쓰인다. 백업 파일만으로 비밀번호를 읽는다.
- **샌 값의 수명**: AWS Secrets Manager와 Azure Key Vault는 넣어 둔 값을 꺼내 주는 저장소라 여러 서비스가 같은 DB 계정을 나눠 쓴다. 평문이 어느 단계에서 새든 한 번 샌 값은 다음 교체 때까지 쓸 수 있다.
- **교체 반영 지연**: 저장소 값을 바꿔도 ③의 `refreshInterval`, ⑤의 `syncFrequency`, ⑥의 읽기 방식을 모두 거쳐야 앱에 닿는다.

### 평문을 읽는 경로

etcd에 평문으로 있는 Secret을 읽는 경로는 넓다.

- `get secrets` 권한이 있는 사용자: API로 바로 읽는다.
- 네임스페이스에 파드를 만들 수 있는 사용자: 그 Secret을 붙인 파드를 띄워 읽는다.
- etcd나 etcd 백업에 접근하는 사람: 파일만으로 읽는다.

앞의 둘은 RBAC(역할마다 API 권한을 나누는 체계)로 좁힌다. 마지막 경로는 API 밖이라 RBAC가 닿지 않는다.

## 대안

대안은 평문이 생기는 시점과 자리를 옮긴다. 평문을 만들 수 있는 곳은 ESO 같은 컨트롤러 말고 둘이 더 있다. Argo CD의 repo-server와 kubelet이다.

<figure class="fig" data-figure="secret-management-timing" data-scene="1">
  <figcaption>Sealed Secrets: 클러스터 안 컨트롤러가 받은 뒤 평문이 된다</figcaption>
</figure>

컨트롤러가 받을 때 평문이 되는 방식은 Sealed Secrets와 ESO다. git에는 암호문이나 참조만 있고 클러스터 안 컨트롤러가 Secret을 만들 때 값이 풀린다.

<figure class="fig" data-figure="secret-management-timing" data-scene="2">
  <figcaption>AVP: 렌더링 때부터 평문이 된다</figcaption>
</figure>

Argo CD 플러그인(argocd-vault-plugin, AVP)은 렌더링 때 외부 저장소에서 값을 끌어와 repo-server 안에서 채운다. 그 뒤 클러스터와 파드까지 모든 단계가 평문을 쥔다.

<figure class="fig" data-figure="secret-management-timing" data-scene="3">
  <figcaption>CSI 드라이버: 파드가 시작할 때만 평문이 된다</figcaption>
</figure>

Secrets Store CSI Driver는 파드가 시작할 때 kubelet이 볼륨을 붙이며 값을 가져온다. 값은 파드 안 파일로만 있다.

평문이 늦게 생길수록 평문이 거쳐 가는 곳이 줄어든다.

### argocd-vault-plugin

<figure class="fig" data-figure="secret-management-alt-avp">
  <figcaption>AVP: repo-server가 저장소에서 값을 받아 Argo CD부터 평문을 쥔다</figcaption>
</figure>

repo-server는 Argo CD 안에서 git을 읽어 매니페스트(클러스터에 올릴 설정 파일)를 만든다. AVP는 values.yaml의 값 자리에 적은 `<path:company/dev#redis-password>`를 찾아 저장소의 값으로 바꾼다. 같은 틀에서 보면 ②와 ③이 Argo CD 안으로 들어가고 ESO가 빠진다.

<figure class="fig" data-figure="secret-management-avp">
  <figcaption>자리표시자가 repo-server 안에서 값으로 바뀌는 흐름</figcaption>
</figure>

값은 repo-server 안에서 평문이 되고 완성된 매니페스트는 Argo CD가 캐시로 쓰는 Redis에 평문으로 남는다.

캐시는 값 교체도 막는다. repo-server는 같은 커밋이면 결과를 캐시에서 24시간 꺼내 쓴다. 캐시를 버리는 Hard Refresh 전까지는 옛 값이 적용된다. 그러면 비밀번호 교체가 상관없는 다음 배포에 섞여 들어가서 Argo CD 문서도 이 방식을 권하지 않는다.

### Sealed Secrets

<figure class="fig" data-figure="secret-management-alt-sealed">
  <figcaption>Sealed Secrets: 외부 저장소 없이 컨트롤러가 개인키로 암호문을 푼다</figcaption>
</figure>

Sealed Secrets는 git에 참조 대신 암호문을 둔다. 누구나 잠글 수 있지만 개인키로만 여는 공개키 암호를 쓴다. 컨트롤러가 처음 뜰 때 키 쌍을 만들고 개발자는 공개키로 봉인한 SealedSecret만 git에 올린다. 클러스터 안 컨트롤러가 개인키로 풀어 Secret을 만든다.

외부 저장소가 빠지는 대신 모든 값이 개인키 하나에 걸린다. 개인키는 클러스터의 일반 Secret에 저장된다. 이 키를 잃으면 아무도 풀지 못한다. etcd를 암호화하지 않으면 모든 SealedSecret을 푸는 키가 etcd에 평문으로 있다.

### KMS v2 암호화

<figure class="fig" data-figure="secret-management-alt-kms">
  <figcaption>KMS v2: API 서버가 etcd에 쓰기 직전에 암호화하고 KEK는 클러스터 밖에 있다</figcaption>
</figure>

etcd 백업으로 읽는 경로는 API 서버가 etcd에 쓰기 직전에 암호화해서 막는다(저장 시 암호화, encryption at rest). 같은 틀에서 ④만 바뀐다.

암호화 방식은 암호 키를 두는 위치로 나뉜다. 컨트롤 플레인은 API 서버와 etcd처럼 클러스터를 관리하는 구성 요소가 도는 서버다.

- `aescbc`, `aesgcm`, `secretbox`: 키가 컨트롤 플레인의 설정 파일에 있다. 호스트를 털리면 키도 함께 털린다.
- `kms` v2: 키를 클러스터 밖 KMS에 둔다. KMS는 키를 보관하고 암호화를 대신 해 주는 서비스다.

```yaml
kind: EncryptionConfiguration
resources:
  - resources: [secrets]
    providers:
      - kms: { apiVersion: v2, name: my-kms, endpoint: unix:///var/run/kms-plugin/socket.sock }
      - identity: {}   # 암호화를 켜기 전에 쓴 평문 Secret을 읽는다
```

- `resources: [secrets]`: Secret을 암호화 대상으로 잡는다.
- `kms`: 새로 쓰는 Secret을 KMS v2로 암호화한다. `endpoint`는 KMS 플러그인의 소켓이다.

KMS는 봉투 암호화(envelope encryption)를 쓴다. 데이터는 데이터 키(DEK)로 암호화한다. DEK는 KMS 안에만 있는 키 암호화 키(KEK)로 감싸서 감싼 DEK만 데이터 옆에 둔다. 아래 두 그림은 같은 Secret이 암호화 없음과 KMS v2에서 백업 파일에 어떤 모양으로 남는지 견준다.

<figure class="fig" data-figure="secret-management-etcd" data-scene="1">
  <figcaption>암호화 없음: etcd와 백업에 값이 그대로 남는다</figcaption>
</figure>

암호화가 없으면 백업을 `etcdctl get`으로 열기만 해도 비밀번호가 보인다. 백업 파일 하나만 손에 넣으면 클러스터에 들어오지 않고도 Secret을 읽는다.

<figure class="fig" data-figure="secret-management-etcd" data-scene="2">
  <figcaption>KMS v2: etcd와 백업에는 암호문만 남는다</figcaption>
</figure>

KMS v2에서는 API 서버가 기동 때 한 번 DEK를 KMS로 감싸 두고, Secret을 쓸 때는 KMS를 부르지 않고 메모리의 DEK로 암호화한다. etcd와 백업에는 `k8s:enc:kms:v2:` 접두어가 붙은 암호문으로 남는다. KEK가 클러스터 밖에 있어 백업만으로는 읽지 못한다.

대신 암호화는 etcd에 쓰는 한 단계만 바꾼다. API로 읽으면 여전히 평문이 나온다. 켜기 전에 쓴 Secret은 다시 써야 암호화된다.

### Secrets Store CSI Driver

<figure class="fig" data-figure="secret-management-alt-csi">
  <figcaption>CSI Driver: kubelet이 파드 시작 때 저장소에서 값을 받아 파드 볼륨에만 둔다</figcaption>
</figure>

kubelet은 Secrets Store CSI Driver라는 플러그인으로 저장소의 값을 볼륨으로 바로 붙이기도 한다. 같은 틀에서 보면 ②부터 ④까지가 빠진다. kubelet이 저장소에서 값을 직접 받고 값은 파드 안 파일로만 있다.

대신 CSI 볼륨은 드라이버가 저장소를 다시 읽어야 바뀐다. 교체 감지(rotation)는 기본으로 꺼져 있고 켜면 2분마다 다시 읽는다. 아래 두 그림은 Key Vault 값을 바꾼 뒤 파일로 읽는 앱과 환경 변수로 읽는 앱이 언제 새 값을 쓰는지 견준다.

<figure class="fig" data-figure="secret-management-rotation" data-scene="1">
  <figcaption>파일로 읽는 앱: 다음 폴링에서 새 값을 쓴다</figcaption>
</figure>

파일로 읽는 앱은 다음 폴링에서 2분 안에 새 값을 본다. 드라이버가 파일을 바꾸면 파일을 다시 읽는 앱은 바로 새 값을 쓴다.

<figure class="fig" data-figure="secret-management-rotation" data-scene="2">
  <figcaption>환경 변수로 읽는 앱: 재시작 전까지 옛 값을 쓴다</figcaption>
</figure>

환경 변수로 읽는 앱은 ⑥과 같은 이유로 재시작 전까지 옛 값을 쓴다. Secret은 2분 뒤 바뀌어도 환경 변수는 파드가 시작할 때 정해진다.

### Vault 동적 시크릿

<figure class="fig" data-figure="secret-management-alt-vault">
  <figcaption>Vault Agent가 파드 안에서 Vault의 동적 계정을 받아 메모리 볼륨에 파일로 쓴다</figcaption>
</figure>

HashiCorp Vault는 요청마다 수명이 붙은 계정을 새로 만들어 샌 값을 쓸 수 있는 시간을 줄인다. Vault가 내주는 동적 시크릿과 로그인 토큰에는 리스(lease)가 붙는다. 리스는 유효 시간(TTL)과 갱신 가능 여부를 담는다.

database 시크릿 엔진은 비밀번호를 저장해 두지 않는다. 요청이 올 때마다 역할에 적은 SQL로 DB 계정을 새로 만들어 돌려주고 리스가 끝나면 그 계정을 지운다.

{% raw %}
```bash
vault write database/roles/app db_name=pg default_ttl=1h max_ttl=24h \
  creation_statements="CREATE ROLE \"{{name}}\" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}';"
vault read database/creds/app     # 읽을 때마다 새 계정과 lease_id
```
{% endraw %}

- `default_ttl=1h`, `max_ttl=24h`: 계정의 기본 수명과 연장할 수 있는 최대 수명.
- `creation_statements`: 계정을 만드는 SQL. `{{name}}`, `{{password}}`, `{{expiration}}`을 Vault가 채운다.

<figure class="fig" data-figure="secret-management-lease" data-scene="1">
  <figcaption>한 번 읽고 끝: TTL 1시간이 지나면 계정과 접속이 함께 끊긴다</figcaption>
</figure>

계정은 TTL과 함께 사라진다. 평문이 어딘가에 새도 쓸 수 있는 시간이 TTL로 묶이고, 서비스마다 계정이 달라 DB 감사 로그에서 접속자도 구분된다.

대신 앱이 한 번 읽은 값을 계속 쓰면 만료 순간 접속이 끊긴다. 리스가 끝나면 Vault가 그 DB 계정을 지우기 때문이다.

<figure class="fig" data-figure="secret-management-lease" data-scene="2">
  <figcaption>Vault Agent: TTL의 2/3에서 리스를 연장해 계정이 유지된다</figcaption>
</figure>

그래서 동적 시크릿은 갱신을 대신 해 주는 Vault Agent 사이드카(같은 파드에서 함께 도는 보조 컨테이너)와 함께 쓴다. Agent는 값을 `/vault/secrets` 아래 메모리 볼륨에 파일로 쓰고 리스를 다음 기준으로 관리한다.

- 갱신할 수 있는 리스: TTL의 2/3가 지나면 연장한다.
- 갱신할 수 없는 리스: TTL의 90%에서 새 값을 받아 파일을 다시 쓴다.
- 리스가 없는 KV 값: 5분마다 다시 읽는다.

새 값을 받아 파일을 다시 써도 앱이 그 파일을 다시 읽어야 쓴다. ⑥의 읽기 방식이 여기서도 그대로 걸린다.

## 정리

평범한 앱이라면 ESO로 git에 참조만 두고 etcd를 KMS v2로 암호화하는 편이 안정적일 것으로 보인다. 샌 값의 수명까지 줄여야 하면 Vault 동적 시크릿과 Vault Agent를 쓰고 앱이 파일을 다시 읽게 하는 편이 낫다.

## 참고

- [Kubernetes — Secrets](https://kubernetes.io/docs/concepts/configuration/secret/)
- [Kubernetes — Distribute Credentials Securely](https://kubernetes.io/docs/tasks/inject-data-application/distribute-credentials-secure/)
- [Kubernetes — Encrypting Data at Rest](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/)
- [Kubernetes — KMS provider](https://kubernetes.io/docs/tasks/administer-cluster/kms-provider/)
- [Kubernetes — Kubelet Configuration](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/)
- [Kubernetes 소스 — pkg/volume/util/atomic_writer.go](https://github.com/kubernetes/kubernetes/blob/master/pkg/volume/util/atomic_writer.go)
- [Argo CD — Secret Management](https://argo-cd.readthedocs.io/en/stable/operator-manual/secret-management/)
- [Argo CD — argocd-repo-server](https://argo-cd.readthedocs.io/en/stable/operator-manual/server-commands/argocd-repo-server/)
- [argocd-vault-plugin — How it works](https://argocd-vault-plugin.readthedocs.io/en/stable/howitworks/)
- [argocd-vault-plugin — Usage](https://argocd-vault-plugin.readthedocs.io/en/stable/usage/)
- [Sealed Secrets](https://github.com/bitnami-labs/sealed-secrets)
- [Sealed Secrets — crypto.md](https://github.com/bitnami-labs/sealed-secrets/blob/main/docs/developer/crypto.md)
- [External Secrets Operator — ExternalSecret](https://external-secrets.io/latest/api/externalsecret/)
- [Secrets Store CSI Driver — Concepts](https://secrets-store-csi-driver.sigs.k8s.io/concepts.html)
- [Secrets Store CSI Driver — Secret Auto Rotation](https://secrets-store-csi-driver.sigs.k8s.io/topics/secret-auto-rotation.html)
- [Vault — Lease](https://developer.hashicorp.com/vault/docs/concepts/lease)
- [Vault — Server configuration](https://developer.hashicorp.com/vault/docs/configuration)
- [Vault — Kubernetes auth method](https://developer.hashicorp.com/vault/docs/auth/kubernetes)
- [Vault — Database secrets engine](https://developer.hashicorp.com/vault/docs/secrets/databases)
- [Vault — Agent Injector](https://developer.hashicorp.com/vault/docs/deploy/kubernetes/injector)
- [Vault — Agent templates](https://developer.hashicorp.com/vault/docs/agent-and-proxy/agent/template)
- [Reloader](https://github.com/stakater/Reloader)
- 원글: [ArgoCD + Vault Plugin](https://kimjanghyun1010.tistory.com/109), [azure keyvault secrets provider](https://kimjanghyun1010.tistory.com/52)
