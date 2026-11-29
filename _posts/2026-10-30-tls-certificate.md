---
title: TLS와 인증서
description: 처음 보는 서버와 세션키를 나누고, 그 서버가 진짜임을 인증서 체인과 폐기 확인으로 믿기까지를 핸드셰이크 순서로 따라간다.
date: 2026-10-30 12:00:00 +0900
series: Back to the Basic
tags: [tls, certificate, nginx, openssl, kubernetes]
scripts: [figures/tls-certificate.js]
---

## 요약

- 주고받는 내용은 두 쪽만 아는 키(세션키)로 암호화한다. 세션키는 연결마다 새로 만들고 연결이 끝나면 버린다(ECDHE). 그래서 서버의 개인키가 나중에 새어도 지난 통신은 풀리지 않는다.
- TLS 1.3은 접속 첫 인사(핸드셰이크)를 왕복 한 번에 끝낸다. 왕복에 100ms 걸리는 서버라면 첫 응답이 TLS 1.2보다 100ms 빨리 온다.
- 서버 인증서에서 브라우저가 처음부터 믿는 기관까지 인증서가 사슬(체인)로 이어지면, 그 인증서가 그 도메인의 것임이 증명된다. 서버가 사슬 중간의 인증서를 빼고 보내면 브라우저에서는 열려도 curl이나 Java 앱에서는 실패한다.
- 개인키가 새어 나간 인증서도 위조가 아니라 진짜라서, 무효 처리(폐기)됐는지 따로 확인해야 한다. 공인 인증서 수명은 47일까지 줄어 갱신을 자동화한다.
- 쿠버네티스는 인증서가 곧 계정이고, 이미 준 인증서를 폐기하는 기능이 없다. 그래서 최고 관리자 그룹(system:masters) 인증서는 나눠 주지 않는다.

## 전체 구조

TLS(Transport Layer Security)는 처음 만나는 클라이언트와 서버가 둘만 아는 키를 만들고, 상대가 진짜 서버인지 확인한 뒤 데이터를 암호화해 주고받게 한다.

둘만 아는 이 키를 세션키라 한다. 양쪽은 남이 봐도 되는 키 재료(공개값)만 주고받는다. 공개값은 연결마다 새로 만드는 값이라, 아래 서명 확인에 쓰는 공개키와 다르다. 그 값으로 각자 계산해 같은 세션키를 얻는 과정이 키 합의다.

서버가 진짜인지는 서명으로 확인한다. 서버는 자기만 가진 키(개인키)로 서명을 만든다. 클라이언트는 인증서에 든 짝 키(공개키)로 그 서명을 확인한다.

- **CA(Certificate Authority)**: "이 공개키는 이 도메인의 것"이라는 문서에 서명해 서버에 인증서를 발급하는 인증 기관이다.
- **서버**: 클라이언트에 공개값, 인증서, 서명을 보낸다.
- **클라이언트**: 브라우저나 curl처럼 접속하는 쪽. 받은 인증서와 서명을 신뢰 저장소와 폐기 정보로 검증한다.
- **신뢰 저장소**: OS나 브라우저에 든 루트 CA 목록. 클라이언트가 처음부터 믿는 출발점이다.
- **폐기 정보**: 폐기된 인증서를 알려 주는 CA의 목록이나 상태 응답이다.

```flow
CA → 서버 → 클라이언트
```

화살표는 인증서가 건너가는 길이다. 클라이언트는 받은 인증서를 신뢰 저장소와 폐기 정보에 대어 검증한다. 같은 왕복에서 서버와 공개값을 주고받아 세션키도 만든다.

1. 세션키 합의: 공개값만 주고받아 세션키를 만든다.
2. 핸드셰이크: 키 합의, 인증서, 서명을 왕복 한 번에 담는다.
3. 인증서와 체인: 서버 공개키의 주인을 루트까지 이어 확인한다.
4. 폐기와 수명: 새어 나간 인증서를 걸러 내거나 빨리 만료시킨다.
5. 사설 CA와 쿠버네티스: CA를 직접 세워 사내 서버와 클러스터 계정에 쓴다.

## 세션키 합의

클라이언트와 서버 사이의 공유기와 회선은 오가는 패킷을 모두 볼 수 있다. 그 위에서 둘만 아는 키를 만들어야 하고, TLS는 성격이 다른 두 암호를 섞어 이를 푼다.

- 대칭키: 암호화와 복호화에 같은 키를 쓴다. AES가 대표적이고 빠르지만, 그 키를 상대에게 건넬 방법이 따로 필요하다.
- 비대칭키: 공개키와 개인키가 짝이다. 개인키로 만든 서명은 공개키로 누구나 확인한다. 계산이 무거워 데이터 전체에 쓰기엔 느리다.

데이터는 대칭키(세션키)로 암호화하고, 비대칭키는 세션키를 만드는 키 합의와 서버 서명에만 쓴다. 아래 그림처럼 키 합의(ECDHE)에서는 공개값만 네트워크를 지나는데 양쪽에 같은 세션키가 생긴다.

<figure class="fig" data-figure="tls-certificate-keys">
  <figcaption>대칭키 암호화, 키 합의, 서명</figcaption>
</figure>

ECDHE(Elliptic Curve Diffie-Hellman Ephemeral)에서 양쪽은 연결마다 비밀값을 새로 뽑고, 비밀값에서 계산한 공개값만 보낸다. 각자 자기 비밀값과 상대 공개값을 섞으면 같은 결과가 나온다. 중간에서 두 공개값을 다 봐도 비밀값을 거꾸로 구하는 계산이 현실적으로 불가능하다.

연결이 끝나면 비밀값을 버리므로, 나중에 서버 개인키가 새도 녹화해 둔 지난 통신은 풀리지 않는다. 이를 전방 보안(forward secrecy)이라고 한다. TLS 1.3에서 공개키로 키를 합의하는 연결은 모두 전방 보안을 갖는다.

빈틈이 하나 남는다. 공개값에는 보낸 사람이 적혀 있지 않아서, 중간자가 양쪽에 자기 공개값을 끼워 넣으면 클라이언트와 중간자, 중간자와 서버가 따로 키를 합의한다. 그래서 서버는 자기 개인키로 서명하고, 클라이언트는 그 서명을 서버 공개키로 확인한다.

## 핸드셰이크

단계를 하나씩 주고받으면 왕복이 늘고, 해외 서버라면 왕복 하나가 100ms다. 핸드셰이크(handshake)는 알고리즘 선택, 키 합의, 서명을 한 번의 주고받기에 담는다. TLS 1.3의 메시지 순서는 이렇다.

```text
ClientHello          지원 버전, 알고리즘 목록, key_share(클라이언트 공개값)
ServerHello          고른 알고리즘, key_share(서버 공개값)
  -- 여기부터 핸드셰이크 키로 암호화 --
EncryptedExtensions  나머지 협상 결과
Certificate          서버 인증서와 중간 인증서
CertificateVerify    지금까지 오간 메시지 해시에 대한 서명
Finished             핸드셰이크 전체가 변조되지 않았다는 확인값
```

ClientHello에 공개값을 미리 실어 보내서 서버는 ServerHello 직후 세션키를 계산하고, 인증서부터 암호화해 보낸다. CertificateVerify는 ClientHello부터 Certificate까지 오간 메시지의 해시에 서명한다. 중간자가 공개값 하나라도 바꾸면 해시가 달라져 서명 확인에서 걸린다.

TLS 1.2는 같은 일에 2 RTT(Round Trip Time, 요청이 갔다가 응답이 돌아오는 왕복 한 번), TLS 1.3은 1 RTT를 쓴다. 아래 그림은 왕복 100ms 서버에 TLS 1.2와 TLS 1.3으로 접속하는 과정을 차례로 보여 준다. 첫 응답 시각을 비교한다.

<figure class="fig" data-figure="tls-certificate-handshake">
  <figcaption>왕복 100ms 서버에서 첫 응답까지 걸리는 시간</figcaption>
</figure>

TCP 연결과 HTTP 요청에 1 RTT씩을 더하면 첫 응답까지 이렇게 걸린다.

```text
TLS 1.2   TCP 1 + TLS 2 + HTTP 1 = 4 RTT = 400ms
TLS 1.3   TCP 1 + TLS 1 + HTTP 1 = 3 RTT = 300ms
```

암호 계산량은 거의 같고, 줄어든 100ms는 메시지를 기다리던 시간이다. 그래서 같은 리전 서버끼리(왕복 1ms)는 차이가 거의 없고, 해외 사용자나 모바일망에서 커진다.

고르는 알고리즘 조합을 cipher suite라 한다. 서버는 클라이언트 목록을 위에서부터 훑어 자기 목록과 처음 겹치는 조합을 고르고, 겹치는 것이 없으면 handshake failure로 끊는다. 아래 그림처럼 TLS 1.3을 모르는 클라이언트는 TLS 1.3만 받는 설정과 겹치는 줄이 없고, 이때는 버전부터 맞지 않아 protocol_version 경고로 끊긴다.

<figure class="fig" data-figure="tls-certificate-negotiate">
  <figcaption>클라이언트 목록과 서버 목록이 겹치는 줄</figcaption>
</figure>

IE 11, Java 8u161처럼 TLS 1.2까지만 아는 클라이언트가 남아 있으면 Mozilla 권장 설정처럼 `ssl_protocols TLSv1.2 TLSv1.3`으로 둘 다 받는다.

## 인증서와 체인

CertificateVerify 서명을 확인하려면 서버 공개키가 필요하다. 공개키를 서버가 그냥 보내면 중간자도 자기 공개키를 보낼 수 있다. 인증서는 "이 공개키는 shop.example.com의 것"이라는 내용에 CA가 서명한 문서다.

클라이언트는 인증서에서 네 가지를 확인한다.

- 이름: 접속한 주소가 SAN(Subject Alternative Name, 인증서가 덮는 이름 목록)에 있는지. 와일드카드 `*.shop.example.com`은 바로 아래 한 단계 이름만 맞는다.
- 기간: 오늘이 유효기간 안인지.
- 용도: 서버 인증용이고 CA 인증서가 아닌지.
- 서명: 발급자(Issuer)의 공개키로 인증서 서명이 맞는지.

마지막 확인에서 발급자 공개키가 또 필요하다. 공인 CA는 루트 개인키로 서버 인증서에 직접 서명하지 않고, 루트가 서명한 중간 CA로 서명한다. 신뢰 저장소에는 루트만 있으므로, 서버가 중간 인증서를 같이 보내야 서버 인증서에서 루트까지 서명을 이어 따라갈 수 있다.

아래 그림은 중간 인증서까지 보낼 때와 서버 인증서만 보낼 때를 차례로 보여 준다. 클라이언트 검증이 어디서 갈리는지 비교한다.

<figure class="fig" data-figure="tls-certificate-chain">
  <figcaption>서버가 보내는 인증서와 클라이언트의 체인 검증</figcaption>
</figure>

중간 인증서를 보내면 루트까지 서명이 이어지고, 빼면 발급자를 찾지 못해 `unable to get local issuer certificate`로 멈춘다. 브라우저는 빠진 중간 인증서를 스스로 받아 채우지만 curl이나 Java는 그러지 않아서, 브라우저에서 열리는 사이트가 이들에서만 실패한다.

nginx에는 서버 인증서를 맨 앞에, 그 뒤에 중간 인증서를 이어 붙인 파일 하나를 준다. 순서가 바뀌면 개인키와 첫 인증서가 맞지 않아 `key values mismatch` 오류로 시작하지 않는다. 루트는 클라이언트가 이미 갖고 있어 넣지 않는다.

```bash
cat server.crt intermediate.crt > fullchain.crt
```

## 폐기와 수명

개인키가 유출돼 CA가 인증서를 폐기(revoke)해도 인증서 파일의 서명은 여전히 맞다. 체인 검증만으로는 폐기를 알 수 없어서 클라이언트가 따로 물어야 한다.

- CRL(Certificate Revocation List): CA가 폐기한 인증서의 일련번호 목록. 통째로 받아야 한다.
- OCSP(Online Certificate Status Protocol): 인증서 하나의 상태를 CA에 묻는다.
- OCSP stapling: 서버가 OCSP 응답을 미리 받아 두었다가 핸드셰이크에 붙여 보낸다.

아래 그림처럼 클라이언트가 직접 물으면 핸드셰이크 중간에 CA까지 한 번 더 다녀온다.

<figure class="fig" data-figure="tls-certificate-revocation">
  <figcaption>OCSP를 클라이언트가 직접 물을 때와 서버가 붙여 보낼 때</figcaption>
</figure>

Mozilla 측정으로 OCSP 조회는 핸드셰이크를 중앙값 약 100ms 붙잡는다. 요청이 대개 평문이라 사용자가 어느 사이트에 가는지도 드러난다. stapling은 두 문제를 다 없애고, 응답에 CA 서명이 있어 서버가 위조하지 못한다.

공인 인증서에서는 OCSP 자체를 덜 쓴다. CA/B 포럼(공인 CA와 브라우저 회사의 규정 기구) 규정에서 CRL은 필수, OCSP는 선택이고, Let's Encrypt 인증서에는 OCSP 주소가 없다.

폐기 확인이 불완전하니, 유출돼도 금방 만료되도록 수명 자체를 줄인다. 아래 그림처럼 상한이 계단식으로 내려간다.

<figure class="fig" data-figure="tls-certificate-lifetime">
  <figcaption>공인 TLS 인증서의 최대 유효기간과 Let's Encrypt 기본 유효기간</figcaption>
</figure>

```text
CA/B 상한       지금 200일 → 2027-03-15부터 100일 → 2029-03-15부터 47일
Let's Encrypt   지금 90일  → 2027-02-10부터 64일  → 2028-02-16부터 45일
```

47일이면 1년에 8번 갱신해야 한다. 그래서 ACME(CA에 발급과 갱신을 자동으로 요청하는 프로토콜) 클라이언트인 cert-manager나 certbot으로 수명의 3분의 2 지점마다 갱신한다.

## 사설 CA와 쿠버네티스

사내 도메인(shop.home.lan)이나 클러스터 내부 통신에는 공인 CA가 인증서를 발급하지 않는다. 직접 CA를 만들어 서명하고, 그 CA 인증서를 클라이언트의 신뢰 저장소에 넣는다. OpenSSL 3.0 이상에서는 세 단계다.

```bash
# 1. CA
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc \
  -keyout ca.key -out ca.crt -days 3650 -subj "/CN=Home Private CA" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign"

# 2. 서버 개인키와 CSR
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc \
  -keyout server.key -out server.csr -subj "/CN=shop.home.lan" \
  -addext "subjectAltName=DNS:shop.home.lan,DNS:*.shop.home.lan" \
  -addext "extendedKeyUsage=serverAuth"

# 3. CA 서명과 확인
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key \
  -out server.crt -days 365 -copy_extensions copyall
openssl verify -CAfile ca.crt server.crt
```

CSR(Certificate Signing Request, 서명 요청서)에는 공개키와 이름만 담겨 개인키는 서버를 떠나지 않는다. `*.shop.home.lan`은 `shop.home.lan` 자체를 덮지 않아서 맨 이름도 SAN에 넣었다. CA 개인키를 서버에 두면 서버 하나가 털릴 때 어떤 이름의 인증서든 위조되므로, 서버에는 `server.crt`와 `server.key`만 올린다.

쿠버네티스는 사설 CA를 계정 시스템으로도 쓴다. API 서버는 mTLS(서버와 클라이언트가 서로 인증서를 확인하는 TLS)로 받은 클라이언트 인증서에서 CN을 사용자 이름으로, O(Organization)를 그룹으로 읽는다.

```text
admin 인증서     CN=admin                O=system:masters   인가 검사를 건너뛴다
kubelet 인증서   CN=system:node:node-0   O=system:nodes     자기 노드 것만 읽는다
```

값은 kubernetes-the-hard-way의 `ca.conf` 기준이다. 아래 그림처럼 kubelet 인증서는 Node 인가(kubelet에 자기 노드 관련 객체만 허락하는 모드)를 거치고, admin 인증서는 인가 검사를 통째로 건너뛴다.

<figure class="fig" data-figure="tls-certificate-k8s">
  <figcaption>API 서버가 클라이언트 인증서를 계정으로 읽는 과정</figcaption>
</figure>

system:masters 그룹은 RBAC(역할을 RoleBinding으로 계정에 묶어 권한을 주는 방식) 검사를 건너뛰어서, RoleBinding을 지워도 권한이 회수되지 않는다. 쿠버네티스는 클라이언트 인증서 폐기도 지원하지 않아 kubeadm 기본값으로 1년 동안 유효하다. 새어 나간 admin 인증서를 막으려면 CA를 바꾸고 전부 다시 발급해야 한다. 그래서 사람 계정은 OIDC 같은 외부 로그인에 RBAC를 붙인다.

## 참고

- [RFC 8446 — The Transport Layer Security (TLS) Protocol Version 1.3](https://www.rfc-editor.org/rfc/rfc8446)
- [RFC 9525 — Service Identity in TLS](https://www.rfc-editor.org/rfc/rfc9525)
- [RFC 5280 — Internet X.509 PKI Certificate and CRL Profile](https://www.rfc-editor.org/rfc/rfc5280)
- [nginx — ngx_http_ssl_module](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)
- [nginx — Configuring HTTPS servers](https://nginx.org/en/docs/http/configuring_https_servers.html)
- [CIS Kubernetes Benchmark 3.1.1](https://tenable.com/audits/items/CIS_Kubernetes_v1.23_v1.0.1_Level_1_Master.audit:d21d4a746a494fe16227b8a7328bb4da)
- [Mozilla — SSL Configuration Generator (guidelines 6.0)](https://ssl-config.mozilla.org/)
- [Mozilla Security Blog — Preloading Intermediate CA Certificates into Firefox](https://blog.mozilla.org/security/2020/11/13/preloading-intermediate-ca-certificates-into-firefox/)
- [OpenSSL — x509v3_config](https://docs.openssl.org/3.0/man5/x509v3_config/)
- [Let's Encrypt — Ending OCSP Support in 2025](https://letsencrypt.org/2024/12/05/ending-ocsp/)
- [Let's Encrypt — Decreasing Certificate Lifetimes to 45 Days](https://letsencrypt.org/2025/12/02/from-90-to-45/)
- [CA/Browser Forum — Ballot SC-063v4](https://cabforum.org/2023/07/14/ballot-sc063v4-make-ocsp-optional-require-crls-and-incentivize-automation/)
- [CA/Browser Forum — Ballot SC-081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/)
- [Kubernetes — Authenticating](https://kubernetes.io/docs/reference/access-authn-authz/authentication/)
- [Kubernetes — Role Based Access Control Good Practices](https://kubernetes.io/docs/concepts/security/rbac-good-practices/)
- [Kubernetes — Node Authorization](https://kubernetes.io/docs/reference/access-authn-authz/node/)
- [Kubernetes — Certificate Management with kubeadm](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/)
- [kubernetes-the-hard-way — ca.conf](https://github.com/kelseyhightower/kubernetes-the-hard-way/blob/master/ca.conf)
- 원글: [사설 인증서 발급](https://kimjanghyun1010.tistory.com/60), [Nginx Cipher 추가](https://kimjanghyun1010.tistory.com/110), [Nginx Ingress Controller OCSP 설정](https://kimjanghyun1010.tistory.com/92)
