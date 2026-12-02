---
title: 시크릿 관리
description: git에 비밀번호를 올리면 안 되는 이유에서 시작해, 암호문과 참조, etcd 암호화, 평문이 다시 생기는 시점, Vault 리스, 파드 안 값 교체 순으로 DB 비밀번호 하나가 평문으로 남는 자리와 그 자리를 줄이는 장치를 따라간다.
date: 2026-11-05 12:00:00 +0900
series: CI/CD와 IaC
tags: [secret, kubernetes, argocd, gitops, vault, azure]
scripts: [figures/secret-management.js]
---

## Secret과 git

앱이 DB에 접속하려면 비밀번호가 필요하다. 쿠버네티스에서 앱은 파드(컨테이너를 묶은 실행 단위) 안에서 돌고, 비밀번호 같은 값은 Secret이라는 객체에 담아 파드에 넘긴다.

```flow
git → 쿠버네티스 → 파드
```

Secret을 적은 YAML 파일을 그대로 git에 올리면 저장소를 읽는 누구나 비밀번호를 읽는다. `data`의 값은 알아보기 어려운 문자열이지만 암호가 아니다. base64는 바이너리 값도 YAML에 담으려는 표기법이라 키 없이 되돌린다.

```yaml
kind: Secret
data:
  password: czNjcjN0   # echo -n s3cr3t | base64, 키 없이 되돌린다
```

한 번 푸시한 값은 커밋을 지워도 히스토리와 모든 클론에 남는다. 그래서 값을 바꾸는 것 말고는 되돌릴 방법이 없다. git에는 평문 대신 암호문이나 "어느 저장소의 어느 값"이라는 참조만 둔다.

## 암호문 방식

git에서 비밀번호를 아예 빼면 되지 않나 싶지만, GitOps에서는 그럴 수 없다. GitOps는 git에 적은 상태로 클러스터(쿠버네티스가 관리하는 서버 묶음)를 맞추는 운영 방식이고, 배포 도구 Argo CD가 git을 읽어 그 내용을 클러스터에 올린다. 비밀번호도 어떤 꼴로든 git에 있어야 한다.

git의 암호문을 받아 진짜 Secret으로 바꾸는 일은 클러스터 안 컨트롤러(객체를 지켜보다 정해진 일을 하는 프로그램)가 맡는다.

```flow
git → Argo CD → 컨트롤러 → Secret → 파드
```

**Sealed Secrets**가 이 방식이다. 누구나 잠글 수 있지만 개인키로만 여는 공개키 암호를 쓴다. 컨트롤러가 처음 뜰 때 키 쌍을 만들고, 개발자는 공개키로 봉인한 SealedSecret만 git에 올린다. 개인키는 클러스터의 일반 Secret에 저장되고, 이 키를 잃으면 아무도 풀지 못한다.

## 참조 방식

암호문 방식은 개인키 하나에 모든 값이 걸린다. 값 자체를 git 밖 외부 저장소에 두고, git에는 "어느 저장소의 어느 값"이라는 참조만 올리는 방법도 있다. 외부 저장소는 AWS Secrets Manager 같은 클라우드 서비스다.

**External Secrets Operator(ESO)**는 git에 둔 ExternalSecret을 보고 외부 저장소에서 값을 읽어 Secret을 만드는 컨트롤러다. `refreshInterval`(기본 1시간)마다 다시 읽어서 저장소의 값이 바뀌면 Secret도 따라 바뀐다.

```yaml
kind: ExternalSecret
spec:
  refreshInterval: 1h
  secretStoreRef: { name: aws-store }
  data:
    - secretKey: password
      remoteRef: { key: company/dev, property: redis-password }
```

아래 그림처럼 Argo CD는 참조만 동기화하고, 값은 ESO와 저장소 사이에서만 오간다.

<figure class="fig" data-figure="secret-management-eso">
  <figcaption>ExternalSecret이 Secret이 되기까지</figcaption>
</figure>

결과물이 일반 Secret이라 파드 쪽 설정은 고치지 않아도 된다. 대신 git에서 뺀 평문이 클러스터 안에서 다시 생긴다. 컨트롤러가 만든 Secret은 클러스터의 저장소에 쓰인다.

## Secret과 etcd

클러스터의 모든 요청은 API 서버라는 창구로 들어가고, API 서버는 객체를 etcd에 쓴다. etcd는 클러스터의 모든 객체를 담는 키값 저장소이고, Secret은 `/registry/secrets/<네임스페이스>/<이름>` 키에 들어간다. 다른 구성 요소는 etcd가 아니라 API 서버에서 값을 받는다.

```flow
git → Argo CD → 컨트롤러 → API 서버(etcd) → 파드
```

API 서버는 기본 설정에서 Secret 값을 그대로 etcd에 쓴다. 아래 그림처럼 저장하고 다시 읽는 어느 단계에도 암호 키가 쓰이지 않는다.

<figure class="fig" data-figure="secret-management-base64">
  <figcaption>base64로 적은 값이 etcd에 저장되고 다시 읽히는 과정</figcaption>
</figure>

평문을 읽는 경로는 넓다.

- `get secrets` 권한이 있는 사용자: API로 바로 읽는다.
- 네임스페이스에 파드를 만들 수 있는 사용자: 그 Secret을 붙인 파드를 띄워 읽는다.
- etcd나 etcd 백업에 접근하는 사람: 파일만으로 읽는다.

앞의 둘은 RBAC(역할마다 API 권한을 나누는 체계)로 좁힌다. 마지막 경로는 API 밖이라 RBAC가 닿지 않고, API 서버가 etcd에 쓰기 직전에 암호화해서 막는다(저장 시 암호화, encryption at rest). Sealed Secrets의 개인키도 일반 Secret이라, 암호화가 없으면 모든 SealedSecret을 푸는 키가 etcd에 평문으로 있다.

암호 키를 어디에 두느냐가 갈림길이다. `aescbc`, `aesgcm`, `secretbox`는 키가 컨트롤 플레인(API 서버와 etcd처럼 클러스터를 관리하는 구성 요소가 도는 서버)의 설정 파일에 있어서, 호스트를 털리면 키도 함께 털린다. `kms` v2는 키를 클러스터 밖 KMS(키를 보관하고 암호화를 대신 해 주는 서비스)에 둔다.

```yaml
kind: EncryptionConfiguration
resources:
  - resources: [secrets]
    providers:
      - kms: { apiVersion: v2, name: my-kms, endpoint: unix:///var/run/kms-plugin/socket.sock }
      - identity: {}   # 암호화를 켜기 전에 쓴 평문 Secret을 읽는다
```

KMS는 봉투 암호화(envelope encryption)를 쓴다. 데이터는 데이터 키(DEK)로 암호화하고, DEK는 KMS 안에만 있는 키 암호화 키(KEK)로 감싸서 감싼 DEK만 데이터 옆에 둔다. 아래 그림은 같은 Secret이 암호화 없음과 KMS v2에서 백업 파일에 어떤 모양으로 남는지 견준다.

<figure class="fig" data-figure="secret-management-etcd">
  <figcaption>암호화 없음과 KMS v2에서 etcd 백업에 남는 값</figcaption>
</figure>

암호화가 없으면 백업을 `etcdctl get`으로 열기만 해도 비밀번호가 보인다. KMS v2에서는 `k8s:enc:kms:v2:` 접두어가 붙은 암호문으로 남고, KEK가 클러스터 밖에 있어 백업만으로는 읽지 못한다.

암호화는 etcd에 쓰는 한 단계만 바꾼다. API로 읽으면 여전히 평문이 나오고, 켜기 전에 쓴 Secret은 다시 써야 암호화된다.

## 평문 시점

etcd를 암호화해도 DB는 평문 비밀번호만 받으므로, 값은 어딘가에서 평문으로 돌아와야 한다. 평문을 만들 수 있는 곳은 컨트롤러 말고 둘이 더 있다.

- **repo-server**: Argo CD 안에서 git을 읽어 매니페스트(클러스터에 올릴 설정 파일)를 만든다.
- **kubelet**: 노드(서버 한 대)마다 돌며 파드에 Secret을 파일이나 환경 변수로 넘긴다. API 서버를 watch(객체가 바뀌면 API 서버가 바로 알려 주는 구독 방식)해서 Secret을 받는다.

kubelet은 Secrets Store CSI Driver라는 플러그인으로 저장소의 값을 볼륨(파드 안 디렉터리에 붙이는 저장 공간)으로 바로 붙이기도 한다.

```flow
git → Argo CD → 컨트롤러 → API 서버(etcd) → kubelet → 파드
```

평문이 생기는 시점은 셋이다.

- 렌더링 때: 외부 저장소에서 값을 끌어오는 Argo CD 플러그인(argocd-vault-plugin, AVP)이 repo-server 안에서 값을 채운다.
- 컨트롤러가 받을 때: Sealed Secrets나 ESO가 Secret을 만든다.
- 파드가 시작할 때: kubelet이 볼륨을 붙이며 CSI Driver로 값을 가져온다.

아래 그림처럼 평문이 늦게 생길수록 평문을 쥐는 곳이 준다.

<figure class="fig" data-figure="secret-management-timing">
  <figcaption>방식마다 평문이 되는 단계</figcaption>
</figure>

AVP는 values.yaml의 값 자리에 적은 `<path:company/dev#redis-password>`를 찾아 저장소의 값으로 바꾼다. 아래 그림처럼 값은 repo-server 안에서 평문이 되고, 완성된 매니페스트는 Argo CD가 캐시로 쓰는 Redis에 평문으로 남는다.

<figure class="fig" data-figure="secret-management-avp">
  <figcaption>자리표시자가 repo-server 안에서 값으로 바뀌는 흐름</figcaption>
</figure>

캐시는 값 교체도 막는다. repo-server는 같은 커밋이면 결과를 캐시에서 24시간 꺼내 쓰므로, 캐시를 버리는 Hard Refresh 전까지는 옛 값이 적용된다. 그러면 비밀번호 교체가 상관없는 다음 배포에 섞여 들어가서, Argo CD 문서도 이 방식을 권하지 않는다.

평문이 어느 시점에 생기든, 한 번 샌 값은 다음 교체 때까지 쓸 수 있다.

## Vault 리스

AWS Secrets Manager와 Azure Key Vault는 넣어 둔 값을 꺼내 주는 저장소다. 여러 서비스가 같은 DB 계정을 나눠 쓰고, 값이 새면 다음 교체 때까지 쓸 수 있다. HashiCorp Vault는 요청마다 수명이 붙은 계정을 새로 만들어 이 시간을 줄인다.

Vault가 내주는 동적 시크릿과 로그인 토큰에는 리스(lease)가 붙는다. 리스는 유효 시간(TTL)과 갱신 가능 여부를 담고, 서버 설정의 기본 TTL과 최대 TTL은 둘 다 768시간(32일)이다.

database 시크릿 엔진은 비밀번호를 저장해 두지 않는다. 요청이 올 때마다 역할에 적은 SQL로 DB 계정을 새로 만들어 돌려주고, 리스가 끝나면 그 계정을 지운다.

{% raw %}
```bash
vault write database/roles/app db_name=pg default_ttl=1h max_ttl=24h \
  creation_statements="CREATE ROLE \"{{name}}\" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}';"
vault read database/creds/app     # 읽을 때마다 새 계정과 lease_id
```
{% endraw %}

아래 그림처럼 계정이 TTL과 함께 사라지므로, 평문이 어딘가에 새도 쓸 수 있는 시간이 TTL로 묶인다. 서비스마다 계정이 달라 DB 감사 로그에서 접속자도 갈린다. 대신 앱이 한 번 읽은 값을 계속 쓰면 만료 순간 접속이 끊긴다.

<figure class="fig" data-figure="secret-management-lease">
  <figcaption>TTL 1시간 동적 계정의 리스 만료와 연장</figcaption>
</figure>

그래서 동적 시크릿은 갱신을 대신 해 주는 Vault Agent 사이드카(같은 파드에서 함께 도는 보조 컨테이너)와 함께 쓴다. Agent는 값을 `/vault/secrets` 아래 메모리 볼륨에 파일로 쓰고, 리스를 다음 기준으로 관리한다.

- 갱신할 수 있는 리스: TTL의 2/3가 지나면 연장한다.
- 갱신할 수 없는 리스: TTL의 90%에서 새 값을 받아 파일을 다시 쓴다.
- 리스가 없는 KV 값: 5분마다 다시 읽는다.

파일이 바뀌어도 앱이 새 값을 쓰는지는 파드 안에서 갈린다.

## 파드의 값 교체

저장소에서 값을 바꿔도 실행 중인 프로세스가 바로 새 값을 보지는 않는다. Secret을 볼륨으로 붙였다면 kubelet이 watch로 변경을 받아 파일을 고친다. 파드 볼륨에 반영되기까지는 동기화 주기(`syncFrequency`, 기본 1분)에 캐시 전파 지연을 더한 만큼 걸린다.

파일은 바뀌는 도중의 상태가 보이지 않게 바뀐다. kubelet은 새 값을 숨은 디렉터리에 다 쓴 뒤, `..data` 심볼릭 링크를 그 디렉터리로 한 번에 바꾼다.

```text
$ ls -la /etc/db
..2026_11_05_03_00_00.123456789/
..data -> ..2026_11_05_03_00_00.123456789
password -> ..data/password
```

볼륨의 파일 하나만 골라 붙이는 subPath는 이 링크를 거치지 않고 시작할 때의 파일을 직접 붙인다. 그래서 `..data`가 바뀌어도 옛 파일을 계속 본다. CSI 볼륨은 드라이버가 저장소를 다시 읽어야 바뀌는데, 교체 감지(rotation)는 기본으로 꺼져 있고 켜면 2분마다 다시 읽는다.

아래 그림은 Key Vault 값을 바꾼 뒤 파일로 읽는 앱과 환경 변수로 읽는 앱이 언제 새 값을 쓰는지 견준다.

<figure class="fig" data-figure="secret-management-rotation">
  <figcaption>값 교체 뒤 파일로 읽는 앱과 환경 변수로 읽는 앱 (2분 폴링 기준)</figcaption>
</figure>

파일로 읽는 앱은 다음 폴링에서 2분 안에 새 값을 본다. 환경 변수는 컨테이너가 시작할 때 프로세스에 복사되므로, 환경 변수로 읽는 앱은 Secret이 바뀐 뒤에도 그 복사본을 쥐고 있다.

- 파일로 읽기: 앱이 파일 변경을 감지하거나 요청마다 다시 읽게 한다. subPath는 쓰지 않는다.
- 환경 변수로 읽기: Reloader처럼 Secret 변경을 보고 롤링 재시작하는 도구를 함께 둔다.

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
