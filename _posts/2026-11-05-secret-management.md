---
title: 시크릿 관리
description: DB 비밀번호 하나가 git에서 컨트롤러, etcd, kubelet을 거쳐 파드 안 프로세스까지 가는 동안 평문으로 남는 자리와 그 자리를 줄이는 장치를 따라간다.
date: 2026-11-05 12:00:00 +0900
series: CI/CD와 IaC
tags: [secret, kubernetes, argocd, gitops, vault, azure]
scripts: [figures/secret-management.js]
---

## 요약

- 쿠버네티스가 비밀값을 담는 객체(Secret)는 값을 누구나 되돌릴 수 있는 표기로 바꿔 적을 뿐 암호화하지 않는다. 그래서 git에는 암호문이나 "어느 저장소의 어느 값"이라는 참조만 둔다. 평문으로 푸는 일을 흐름의 끝(클러스터 안)에서 할수록, 앞쪽의 git과 배포 도구에는 평문이 남지 않는다.
- 클러스터의 설정 저장소(etcd)는 기본 설정에서 Secret을 평문으로 쓴다. 암호화 키를 클러스터 밖 키 관리 서비스에 두면, 저장소 백업만 손에 넣어서는 읽지 못한다.
- 배포 도구(Argo CD)가 설정 파일을 만들 때 플러그인으로 값을 채워 넣으면, 그 평문이 Argo CD의 캐시에 남는다. 값을 바꾸려면 앱을 다시 배포해야 한다.
- 외부 저장소 Vault는 요청마다 수명이 붙은 DB 계정을 새로 만들어 주고, 수명이 끝나면 지운다. 그래서 새어 나간 비밀번호를 쓸 수 있는 시간이 그 수명으로 묶인다.
- Secret을 파일로 넘기면 바뀐 값이 1분 남짓 뒤 앱에 보인다. 환경 변수로 넘기거나 파일 하나만 골라 꽂으면(subPath) 재시작해야 새 값을 본다.

## 전체 구조

DB 비밀번호 하나는 git에서 파드 안 앱까지 여러 칸을 지나고, 칸마다 평문으로 남을 수 있다. GitOps(git에 적은 상태로 클러스터를 맞추는 운영 방식)에서는 배포 도구가 git을 읽으므로, 비밀번호도 어떤 꼴로든 git에 있어야 한다.

노드는 서버 한 대, 파드는 컨테이너를 묶은 실행 단위다. 쿠버네티스 구성 요소의 기본 동작은 [쿠버네티스 구조]({{ site.baseurl }}{% post_url 2026-10-28-k8s-architecture %})에 정리했다.

- **git**: 매니페스트(클러스터 설정 파일)를 둔다. 지운 값도 히스토리와 모든 클론에 남는다.
- **배포 도구(Argo CD)**: git을 읽어 그 내용을 클러스터에 올린다. 값을 채우는 플러그인을 쓰면 평문이 여기서 생긴다.
- **외부 저장소**: Vault, AWS Secrets Manager(ASM), Azure Key Vault처럼 비밀값을 git 밖에 둔다. 흐름에서는 컨트롤러 옆에 붙어, 컨트롤러가 참조를 받으면 여기서 값을 꺼내 온다.
- **컨트롤러**: git의 암호문이나 참조를 받아 쿠버네티스 Secret(비밀값을 담는 객체)을 만든다. Sealed Secrets와 External Secrets Operator(ESO)가 있다.
- **API 서버와 etcd**: 클러스터의 모든 요청을 받는 창구인 API 서버가 Secret 객체를 받아 클러스터의 저장소 etcd에 쓴다. 다른 구성 요소는 etcd가 아니라 API 서버에서 값을 받는다.
- **kubelet**: 노드마다 돌며 API 서버에서 Secret을 받아 파드에 파일이나 환경 변수로 넘긴다.

```flow
git → Argo CD → 컨트롤러 → API 서버(etcd) → kubelet → 파드
```

화살표는 비밀값이 넘어가는 길이다. 괄호 안의 etcd는 API 서버가 값을 적어 두는 저장소다.

1. 암호문과 참조: git에서 평문을 빼고, 평문이 다시 생기는 자리.
2. Secret과 etcd: 클러스터 안 저장소에 남는 값.
3. Vault 리스: 외부 저장소에서 값 자체의 수명을 줄이기.
4. 파드의 값 교체: 바뀐 값이 실행 중인 프로세스에 닿기까지.

## 암호문과 참조

쿠버네티스에서 비밀번호를 담는 객체는 Secret이다. 그 매니페스트를 그대로 git에 올리면 누구나 비밀번호를 읽는다. `data`의 값은 base64 문자열이고, base64는 바이너리 값도 YAML에 담으려는 표기법이지 암호가 아니다.

```yaml
kind: Secret
data:
  password: czNjcjN0   # echo -n s3cr3t | base64, 키 없이 되돌린다
```

한 번 푸시한 평문은 값을 바꾸는 것 말고 되돌릴 방법이 없다. 그래서 git에는 암호문이나 "어느 저장소의 어느 값"이라는 참조만 둔다. 어느 쪽이든 평문은 어딘가에서 다시 생기고, 그 시점은 셋이다.

- 렌더링 때: Argo CD가 git을 읽어 매니페스트를 만드는 repo-server에서 argocd-vault-plugin(AVP)이 값을 채운다.
- 컨트롤러가 받을 때: Sealed Secrets나 ESO가 Secret을 만든다.
- 파드가 시작할 때: kubelet이 볼륨을 붙이며 Secrets Store CSI Driver로 값을 가져온다.

아래 그림처럼 평문이 늦게 생길수록 쥐는 곳이 준다.

<figure class="fig" data-figure="secret-management-timing">
  <figcaption>방식마다 평문이 되는 단계</figcaption>
</figure>

Sealed Secrets는 누구나 잠글 수 있지만 개인키로만 여는 공개키 암호를 쓴다. 컨트롤러가 처음 뜰 때 4096비트 RSA 키 쌍을 만들고, 개발자는 공개키로 봉인한 SealedSecret만 git에 올린다. 개인키는 클러스터의 일반 Secret에 저장된다. etcd 암호화가 없으면 모든 SealedSecret을 푸는 키가 etcd에 평문으로 있고, 이 키를 잃으면 아무도 풀지 못한다.

AVP는 values.yaml의 값 자리에 적은 `<path:company/dev#redis-password>`를 찾아 저장소의 값으로 바꾼다. 아래 그림처럼 값은 repo-server 안에서 평문이 되고, 완성된 매니페스트는 Argo CD가 캐시로 쓰는 Redis에 평문으로 남는다.

<figure class="fig" data-figure="secret-management-avp">
  <figcaption>자리표시자가 repo-server 안에서 값으로 바뀌는 흐름</figcaption>
</figure>

캐시는 값 교체도 막는다. repo-server는 같은 커밋이면 결과를 캐시에서 24시간 꺼내 쓰므로, 캐시를 버리는 Hard Refresh 전까지는 옛 값이 적용된다. 그러면 비밀번호 교체가 상관없는 다음 배포에 섞여 들어가, Argo CD 문서도 이 방식을 권하지 않는다.

ESO는 git에 둔 ExternalSecret을 보고 외부 저장소에서 값을 읽어 Secret을 만든다. `refreshInterval`(기본 1시간)마다 다시 읽어서 저장소의 값이 바뀌면 Secret도 따라 바뀐다.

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

결과물이 일반 Secret이라 기존 차트는 그대로 읽는다. 그 Secret은 다시 etcd에 저장된다.

## Secret과 etcd

API 서버는 기본 설정에서 Secret 값을 그대로 etcd에 쓴다. etcd는 클러스터의 모든 객체를 담는 키값 저장소이고, Secret은 `/registry/secrets/<네임스페이스>/<이름>` 키에 들어간다. 아래 그림처럼 저장하고 다시 읽는 어느 단계에도 암호 키가 쓰이지 않는다.

<figure class="fig" data-figure="secret-management-base64">
  <figcaption>base64로 적은 값이 etcd에 저장되고 다시 읽히는 과정</figcaption>
</figure>

평문을 읽는 경로는 넓다.

- `get secrets` 권한이 있는 사용자: API로 바로 읽는다.
- 네임스페이스에 파드를 만들 수 있는 사용자: 그 Secret을 붙인 파드를 띄워 읽는다.
- etcd나 etcd 백업에 접근하는 사람: 파일만으로 읽는다.

앞의 둘은 RBAC(역할마다 API 권한을 나누는 체계)로 좁힌다. 마지막 경로는 API 밖이라 RBAC가 닿지 않고, API 서버가 etcd에 쓰기 직전에 암호화해서 막는다(저장 시 암호화, encryption at rest).

암호 키를 어디에 두느냐가 갈림길이다. `aescbc`, `aesgcm`, `secretbox`는 키가 컨트롤 플레인 호스트의 설정 파일에 있어서, 호스트를 털리면 키도 함께 털린다. `kms` v2는 키를 클러스터 밖 KMS(키를 보관하고 암호화를 대신 해 주는 서비스)에 둔다.

```yaml
kind: EncryptionConfiguration
resources:
  - resources: [secrets]
    providers:
      - kms: { apiVersion: v2, name: my-kms, endpoint: unix:///var/run/kms-plugin/socket.sock }
      - identity: {}   # 암호화를 켜기 전에 쓴 평문 Secret을 읽는다
```

KMS는 봉투 암호화(envelope encryption)를 쓴다. 데이터는 데이터 키(DEK)로 암호화하고, DEK는 KMS 안에만 있는 키 암호화 키(KEK)로 감싸서 감싼 DEK만 데이터 옆에 둔다. 아래 그림은 암호화가 없을 때와 KMS v2를 켰을 때를 차례로 보여 준다. 같은 Secret이 백업 파일에 어떤 모양으로 남는지 비교한다.

<figure class="fig" data-figure="secret-management-etcd">
  <figcaption>암호화 없음과 KMS v2에서 etcd 백업에 남는 값</figcaption>
</figure>

암호화가 없으면 백업을 `etcdctl get`으로 열기만 해도 비밀번호가 보인다. KMS v2에서는 `k8s:enc:kms:v2:` 접두어가 붙은 암호문으로 남고, KEK가 클러스터 밖에 있어 백업만으로는 읽지 못한다. 암호화는 etcd에 쓰는 한 단계만 바꾸므로 API로 읽으면 여전히 평문이 나오고, 켜기 전에 쓴 Secret은 다시 써야 암호화된다.

## Vault 리스

ASM과 Key Vault는 넣어 둔 값을 꺼내 주는 저장소다. 여러 서비스가 같은 DB 계정을 나눠 쓰고, 값이 새면 다음 교체 때까지 쓸 수 있다. HashiCorp Vault는 요청마다 수명이 붙은 계정을 새로 만들어 이 시간을 줄인다.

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

파일이 바뀌어도 앱이 새 값을 쓰는지는 마지막 칸에서 갈린다.

## 파드의 값 교체

저장소에서 값을 바꿔도 실행 중인 프로세스가 바로 새 값을 보지는 않는다. Secret을 볼륨으로 붙였다면 kubelet이 watch로 변경을 받아 파일을 고친다. 파드 볼륨에 반영되기까지는 동기화 주기(`syncFrequency`, 기본 1분)에 캐시 전파 지연을 더한 만큼 걸린다.

파일은 바뀌는 도중의 상태가 보이지 않게 바뀐다. kubelet은 새 값을 숨은 디렉터리에 다 쓴 뒤, `..data` 심볼릭 링크를 그 디렉터리로 한 번에 바꾼다.

```text
$ ls -la /etc/db
..2026_11_05_03_00_00.123456789/
..data -> ..2026_11_05_03_00_00.123456789
password -> ..data/password
```

볼륨의 파일 하나만 골라 붙이는 subPath는 이 링크를 거치지 않고 시작할 때의 파일을 직접 붙여서, `..data`가 바뀌어도 옛 파일을 계속 본다. CSI 볼륨은 드라이버가 저장소를 다시 읽어야 바뀌는데, 교체 감지(rotation)는 기본으로 꺼져 있고 켜면 2분마다 다시 읽는다.

아래 그림은 Key Vault 값을 바꾼 뒤 파일로 읽는 앱과 환경 변수로 읽는 앱을 차례로 보여 준다. 맨 아래 줄의 앱이 읽는 값이 언제 새 값이 되는지 비교한다.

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
