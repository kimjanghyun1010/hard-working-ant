---
title: 사설망 연결과 라우팅
description: 사무실과 클라우드의 사설망이 서로를 찾아가는 길을 라우팅 테이블, IPsec 터널, 정적 경로와 BGP, VNet 피어링, 상태 기반 방화벽 순으로 따라간다.
date: 2026-11-14 12:00:00 +0900
series: 인프라 운영
tags: [network, azure, vnet, vpn, ipsec, bgp, routing]
scripts: [figures/private-network.js]
---

## 요약

- 회사 내부 주소(사설 IP)는 인터넷으로 보낼 수 없다. 그래서 떨어진 두 사설망을 이으려면 둘 사이에 통로를 만들고, 양쪽 길 안내표에 "상대 주소는 이 통로로"라는 줄을 넣는다.
- 통로는 암호화 터널(IPsec)이다. 내부 패킷을 암호화해 인터넷용 패킷 안에 싸서 보낸다. 인터넷 패킷 하나는 보통 1,500바이트가 상한이다. 여기서 포장(최대 85바이트)과 안쪽 패킷의 주소 정보(40바이트)를 빼면 데이터 자리는 1,375바이트가 남는다. Azure는 여유를 더 두어 안에 싣는 데이터를 1,360바이트로 줄인다.
- 어떤 주소를 통로로 보낼지는 사람이 양쪽에 직접 적거나, 양쪽 장비가 서로 알려 주게 한다(BGP).
- 클라우드 안의 사설망끼리는 터널 없이 바로 이을 수 있다(피어링). 다만 A와 B, B와 C를 이어도 A와 C는 이어지지 않는다. 그래서 가운데 망이 사무실과 터널로 이어져 있어도, 가운데 망에 붙은 다른 망은 그 터널을 바로 쓰지 못한다. 함께 쓰려면 두 망의 연결 양쪽에 설정을 하나씩 켠다.
- 연결을 기억하는 방화벽은 요청과 응답을 둘 다 봐야 한다. 가는 길과 오는 길이 같은 방화벽을 지나게 경로를 맞추지 않으면 응답이 버려진다.

## 전체 구조

사설망 연결은 사무실과 클라우드처럼 떨어진 두 사설망의 패킷이 인터넷을 건너 서로를 찾아가게 한다. VNet(Virtual Network)은 Azure 클라우드 안의 사설망이고, AWS의 VPC에 해당한다. 여기서는 사무실과 Azure의 중앙 VNet(허브)을 IPsec 터널로 잇고, 허브 뒤에 다른 VNet(스포크)을 피어링으로 붙인 구성을 따라간다. 패킷은 사무실 PC에서 출발해 스포크 안의 가상 서버(VM)에 닿는다.

- **라우팅 테이블**: "이 주소 범위(대역)는 어디로 넘긴다"를 적은 표. 장비와 서브넷(VNet 안의 작은 주소 구역)마다 하나씩 있어서, 아래 흐름의 칸마다 이 표를 보고 다음으로 넘길 곳을 고른다.
- **FortiGate**: 사무실 방화벽 장비이자 사무실 쪽 터널 끝이다.
- **VPN 게이트웨이**: 허브 VNet에 있는 Azure 쪽 터널 끝이다.
- **VNet 피어링**: 두 VNet을 Azure 백본으로 바로 잇는다.
- **허브 방화벽**: 허브 VNet에서 스포크로 오가는 트래픽을 검사한다.

```flow
사무실 PC → FortiGate → IPsec 터널 → VPN 게이트웨이 → 허브 방화벽 → 피어링 → 스포크 VM
```

1. 라우팅 테이블: 칸마다 패킷을 다음에 넘길 곳을 고른다.
2. IPsec 터널: 사설 패킷을 감싸 인터넷을 건넌다.
3. 정적 경로와 BGP: 어느 대역을 터널로 보낼지 양쪽에 알린다.
4. VNet 피어링: 허브에 닿은 패킷이 다른 VNet으로 넘어간다.
5. 방화벽과 비대칭 라우팅: 허브 방화벽이 요청과 응답을 모두 보게 한다.

## 라우팅 테이블

사무실 PC `10.0.1.10`과 클라우드 VM `10.1.1.4`는 둘 다 사설 주소이고, 그 사이에는 인터넷이 있다. 인터넷은 이 패킷을 나르지 않는다. RFC 1918은 누구나 허락 없이 쓰는 사설 블록 `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`을 정하고, 이 대역의 경로를 조직 밖으로 퍼뜨리지 않게 했다. 그래서 서로 모르는 두 회사가 같은 `10.0.0.0/16`을 쓰는 일도 흔하다.

`/8`은 앞 8비트가 고정이고 나머지가 그 대역 안의 주소라는 뜻이다(CIDR 표기). 라우팅 테이블의 줄 하나는 목적지 대역(prefix)과 다음 홉(next hop, 패킷을 다음에 넘길 곳)이다. Azure는 서브넷마다 이 테이블을 만들고 시스템 경로를 미리 넣는다.

- VNet 자기 대역: 다음 홉 가상 네트워크
- `10.0.0.0/8` 같은 사설 대역: 다음 홉 없음(None). 버린다.
- `0.0.0.0/0`: 다음 홉 인터넷

아래 그림처럼 같은 VNet 주소는 바로 전달되고, 길을 만들지 않은 사설 대역은 다음 홉 없음 줄에 걸려 버려진다.

<figure class="fig" data-figure="private-network-route">
  <figcaption>목적지마다 라우팅 테이블에서 고르는 줄과 다음 홉</figcaption>
</figure>

목적지 하나에 여러 줄이 걸리면 접두사가 가장 긴 줄을 고른다(longest prefix match). 테이블에 적힌 순서는 상관없다.

```text
목적지 10.1.2.5
  0.0.0.0/0     인터넷            0비트 일치
  10.0.0.0/8    없음              8비트 일치
  10.1.0.0/16   가상 네트워크     16비트 일치
  10.1.2.0/24   방화벽 10.1.9.4   24비트 일치  ← 선택
```

길이가 같으면 사용자가 직접 넣은 경로(UDR, user-defined route), BGP로 배운 경로, 시스템 경로 순으로 고른다. 예외로 VNet 자기 대역과 피어링 대역의 시스템 경로는 BGP 경로가 더 길어도 이긴다. 두 사설망을 잇는 일은 **사설 패킷을 실어 나를 통로**를 만들고 이 테이블에 상대 대역 줄을 넣는 일이다.

## IPsec 터널

사무실과 VNet 사이에는 인터넷만 있다. IPsec 사이트 간(site-to-site) VPN은 사설 패킷을 통째로 암호화해 공인 IP 패킷 안에 넣는다. 이 형식을 ESP(Encapsulating Security Payload)라 하고, 안쪽 IP 헤더는 원래 출발지와 목적지를, 바깥 IP 헤더는 두 장비의 공인 IP를 담는다. 아래 그림처럼 인터넷의 라우터는 바깥 헤더만 보고 나른다.

<figure class="fig" data-figure="private-network-ipsec">
  <figcaption>사무실에서 VNet까지 IPsec 터널 모드 패킷</figcaption>
</figure>

감싼 만큼 패킷이 커진다. AES-CBC와 SHA-256 조합이면 바깥 IP 헤더, ESP 헤더, 암호화 시작값, 패딩, 변조 검사값을 합쳐 62~77바이트가 붙는다. 사무실이 NAT(사설 주소를 공인 주소로 바꿔 내보내는 기능) 뒤에 있으면 UDP로 한 번 더 감싸(NAT-T) 8바이트가 더 붙는다. TCP가 한 패킷에 싣는 데이터(MSS)는 그만큼 줄어든다.

```text
MTU 1,500 - ESP 77 - NAT-T 8 - 안쪽 IP 20 - TCP 20 = MSS 1,375바이트
```

이보다 큰 패킷은 조각나거나 버려진다. 버린 라우터가 돌려보내는 "크기를 줄이라"는 ICMP 메시지가 중간 방화벽에서 막히면, SSH는 붙는데 큰 파일 전송이나 TLS 핸드셰이크만 멈춘다. Azure VPN 게이트웨이는 TCP MSS를 1,360바이트로 줄여 이를 막는다.

터널은 IKE(Internet Key Exchange)로 양쪽이 알고리즘, 키, 수명에 합의한 뒤에 열린다. 이 합의 묶음을 SA(security association)라고 하고, IKEv2는 왕복 두 번으로 맺는다.

1. IKE_SA_INIT: 암호화, 무결성, DH 그룹 제안을 주고받고 공유 키를 만든다. DH(Diffie-Hellman)는 엿보이는 길 위에서도 둘만 아는 키를 계산하는 방법이고, 그룹 번호가 클수록 키가 길다.
2. IKE_AUTH: 사전 공유 키(PSK)로 서로를 인증하고, 데이터를 암호화할 첫 IPsec SA를 만든다.

아래 그림처럼 양쪽 제안이 하나도 겹치지 않으면 첫 응답이 `NO_PROPOSAL_CHOSEN`으로 끝난다. IKE_AUTH에서 멈추면 사전 공유 키나 식별자가 다르다.

<figure class="fig" data-figure="private-network-ike">
  <figcaption>IKEv2 메시지 네 개와 제안 불일치</figcaption>
</figure>

Azure 기본 정책은 호환성 위주라 DH가 Group 2(1,024비트)다. IKEv2 알고리즘 권고(RFC 8247)는 Group 2를 쓰지 말고 Group 14(2,048비트)를 필수로 두므로, Azure 사용자 지정 정책과 FortiGate에 AES256, SHA256, DH Group 14 조합을 똑같이 넣는다.

터널이 Up이어도 양쪽 라우팅 테이블에 상대 대역 줄이 없으면 패킷은 터널로 가지 않는다.

## 정적 경로와 BGP

가장 단순한 방법은 양쪽에 손으로 적는 것이다. Azure에서는 로컬 네트워크 게이트웨이(사무실 장비의 공인 IP와 대역을 적어 두는 리소스)에 사무실 대역을 적으면, VNet 모든 서브넷에 다음 홉 `가상 네트워크 게이트웨이` 줄이 생긴다. FortiGate에는 Azure 대역을 터널로 보내는 정적 경로를 넣는다.

터널이 끊기면 FortiGate는 터널 경로를 테이블에서 뺀다. 그러면 `10.1.0.0/16`으로 가는 패킷이 `0.0.0.0/0`을 따라 암호화 없이 인터넷으로 나간다. 같은 대역에 거리(distance, 낮을수록 우선) 254인 블랙홀 경로를 두면, 평소에는 거리 10인 터널 경로에 밀려 있다가 터널이 끊긴 동안만 패킷을 버린다.

```text
10.1.0.0/16   터널 "to_azure"   거리 10    평소에 고른다
10.1.0.0/16   블랙홀            거리 254   터널이 끊긴 동안만 고른다
```

정적 경로는 대역이 하나 늘 때마다 양쪽을 다 고쳐야 하고, 한쪽을 빠뜨리면 한 방향만 통한다. BGP(Border Gateway Protocol)는 이웃 라우터끼리 "이 대역은 나를 거쳐 갈 수 있다"를 광고하는 프로토콜이다. 터널 안에서 BGP 세션을 맺으면 대역이 늘거나 줄 때 양쪽 경로가 따라 바뀐다.

- 양쪽은 AS 번호(ASN)라는 이름표를 단다. Azure VPN 게이트웨이의 기본은 65515이고, 사무실은 사설 ASN 64512~65514, 65521~65534에서 고른다.
- 양쪽 ASN은 달라야 한다. BGP는 받은 경로의 AS 경로에 자기 ASN이 있으면 루프로 보고 버린다.

경로를 주고받는 방식은 대역이 겹치지 않는다는 전제 위에 있다. Azure는 VNet 대역과 같은 BGP 경로를 거부하고, 더 긴 BGP 경로도 앞의 예외대로 VNet 자기 대역에 진다. 아래 데모는 모드를 바꿔 VNet이 사무실과 같은 `10.0.0.0/16`일 때와 `10.1.0.0/16`일 때를 비교한다.

<figure class="fig" data-figure="private-network-overlap">
  <figcaption>VNet과 사무실 대역이 겹칠 때 VM이 보낸 패킷</figcaption>
</figure>

겹치면 사무실 서버로 가는 패킷이 VNet 안에서 없는 주소를 찾다 사라진다. 대역을 나누면 같은 패킷이 게이트웨이 줄을 따라 터널로 간다. 그래서 대역 표는 VNet을 만들기 전에 사무실, 다른 VNet, 협력사 망, 쿠버네티스 파드 대역까지 모아 정한다.

## VNet 피어링

터널을 지나 허브 VNet에 닿은 패킷은 다른 VNet의 VM까지 가야 한다. VNet 피어링(peering)을 맺으면 양쪽 모든 서브넷에 상대 VNet 대역마다 다음 홉 `VNet 피어링` 줄이 생기고, 패킷은 게이트웨이 없이 Microsoft 백본(데이터센터 사이에 깐 자체 회선)으로 간다.

피어링은 A에서 B로, B에서 A로 하나씩 만드는 링크 두 개다. 아래 그림처럼 두 링크가 모두 Connected가 되는 순간 양쪽 테이블에 줄이 생긴다.

<figure class="fig" data-figure="private-network-peering">
  <figcaption>피어링 링크 두 개와 양쪽 라우팅 테이블</figcaption>
</figure>

주소 공간이 겹치면 같은 대역의 다음 홉이 둘이 되어 만들 수 없다. 또 전이되지 않아서(non-transitive), A-B와 B-C를 맺어도 A의 테이블에는 B 대역만 생긴다.

A에서 C로 가려면 허브 B에 NVA(Network Virtual Appliance, 보통 방화벽 VM)를 두고, A와 C 서브넷에 상대 대역의 다음 홉을 NVA로 하는 UDR을 넣는다. 아래 데모는 모드를 바꿔 피어링만 있을 때와 허브 NVA를 거칠 때를 비교한다.

<figure class="fig" data-figure="private-network-transit">
  <figcaption>A-B, B-C 피어링에서 A에서 C로 가는 길</figcaption>
</figure>

피어링만 있으면 A에서 `10.3.0.0/16`으로 가는 패킷이 `10.0.0.0/8` 다음 홉 없음 줄에 걸려 버려진다. NVA 모드에서는 `10.3.0.0/16 → NVA` UDR이 `/8`보다 길어서 이기고, 패킷은 NVA에 닿은 뒤 **B의 피어링 줄을 따라** C로 나간다. NVA NIC에서 IP 전달(IP forwarding)을 켜야 Azure가 NVA 주소가 아닌 패킷을 버리지 않는다.

비전이성은 VPN 게이트웨이에도 적용된다. 허브-스포크(hub-spoke)는 가운데 허브 VNet에 공용 장비를 두고 스포크 VNet을 허브에만 피어링하는 구성이다. 허브 게이트웨이는 기본으로 스포크 대역을 사무실에 광고하지 않아서, 피어링 양쪽 링크에 게이트웨이 전송(gateway transit) 설정을 하나씩 켠다.

- 허브 쪽 링크: 게이트웨이 트래픽 전달 허용
- 스포크 쪽 링크: 원격 게이트웨이 사용

아래 그림처럼 두 설정을 켜면 사무실 장비의 경로에 스포크 대역이 생긴다.

<figure class="fig" data-figure="private-network-hub">
  <figcaption>게이트웨이 전송 전후로 사무실이 아는 경로</figcaption>
</figure>

## 방화벽과 비대칭 라우팅

FortiGate나 Azure Firewall 같은 상태 기반(stateful) 방화벽은 연결의 첫 패킷에서 정책을 보고 세션 표에 연결을 적는다. 응답은 정책을 다시 보지 않고 세션 표와 맞춰 통과시킨다.

세션 표는 한 방화벽이 왕복을 다 볼 때만 맞는다. 갈 때와 올 때 다른 길을 타면(비대칭 라우팅) 응답만 본 방화벽은 세션을 찾지 못해 버린다.

스포크 트래픽을 허브 방화벽으로 모으려고 스포크 서브넷에 `0.0.0.0/0 → 방화벽` UDR을 걸고 게이트웨이 경로 전파를 끄면 이 일이 생긴다. 사무실에서 온 요청은 허브 게이트웨이에서 `VNet 피어링` 줄을 따라 VM으로 바로 가고, 응답만 UDR을 따라 방화벽으로 간다. 아래 그림처럼 방화벽은 처음 보는 응답을 버린다.

<figure class="fig" data-figure="private-network-asym">
  <figcaption>요청과 응답이 지나는 길과 허브 방화벽</figcaption>
</figure>

GatewaySubnet(VPN 게이트웨이 전용 서브넷)에 스포크 대역을 방화벽으로 보내는 UDR을 걸면 요청도 방화벽을 지나 왕복이 맞는다. UDR은 피어링 줄과 같은 길이로 잡는다.

```text
스포크 /16  → 방화벽   피어링 줄과 길이가 같아 UDR이 이긴다
10.0.0.0/8  → 방화벽   더 긴 /16 피어링 줄이 이겨 방화벽을 건너뛴다
```

## 참고

- [RFC 1918 — Address Allocation for Private Internets](https://www.rfc-editor.org/rfc/rfc1918.html)
- [Azure — Virtual network traffic routing](https://learn.microsoft.com/en-us/azure/virtual-network/virtual-networks-udr-overview)
- [Azure — Virtual network peering](https://learn.microsoft.com/en-us/azure/virtual-network/virtual-network-peering-overview)
- [Azure — Create, change, or delete a virtual network peering](https://learn.microsoft.com/en-us/azure/virtual-network/virtual-network-manage-peering)
- [RFC 4303 — IP Encapsulating Security Payload (ESP)](https://www.rfc-editor.org/rfc/rfc4303.html)
- [RFC 3602 — AES-CBC Cipher Algorithm and Its Use with IPsec](https://www.rfc-editor.org/rfc/rfc3602.html)
- [RFC 4868 — HMAC-SHA-256, 384, and 512 with IPsec](https://www.rfc-editor.org/rfc/rfc4868.html)
- [RFC 3948 — UDP Encapsulation of IPsec ESP Packets](https://www.rfc-editor.org/rfc/rfc3948.html)
- [RFC 7296 — Internet Key Exchange Protocol Version 2 (IKEv2)](https://www.rfc-editor.org/rfc/rfc7296.html)
- [RFC 8247 — Algorithm Implementation Requirements and Usage Guidance for IKEv2](https://www.rfc-editor.org/rfc/rfc8247.html)
- [Azure VPN Gateway — About VPN devices and IPsec/IKE parameters (MSS clamping)](https://learn.microsoft.com/en-us/azure/vpn-gateway/vpn-gateway-about-vpn-devices)
- [Azure VPN Gateway — Configure custom IPsec/IKE connection policies](https://learn.microsoft.com/en-us/azure/vpn-gateway/ipsec-ike-policy-howto)
- [Azure VPN Gateway — About BGP with VPN Gateway](https://learn.microsoft.com/en-us/azure/vpn-gateway/vpn-gateway-bgp-overview)
- [Azure VPN Gateway — FAQ (BGP and routing)](https://learn.microsoft.com/en-us/azure/vpn-gateway/vpn-gateway-vpn-faq)
- [RFC 4271 — A Border Gateway Protocol 4 (BGP-4)](https://www.rfc-editor.org/rfc/rfc4271.html)
- [Azure — Configure VPN gateway transit for virtual network peering](https://learn.microsoft.com/en-us/azure/vpn-gateway/vpn-gateway-peering-gateway-transit)
- [Azure Architecture Center — Hub-spoke network topology in Azure](https://learn.microsoft.com/en-us/azure/architecture/networking/architecture/hub-spoke)
- [Fortinet — Connecting a local FortiGate to an Azure VNet VPN](https://docs.fortinet.com/document/fortigate-public-cloud/7.0.0/azure-administration-guide/989216)
- [Fortinet — Use of blackhole route in site-to-site IPsec VPN](https://community.fortinet.com/t5/FortiGate/Technical-Tip-Use-of-Black-hole-route-in-site-to-site-IPsec-VPN/ta-p/192526)
- [Fortinet — Asymmetric routing](https://docs.fortinet.com/document/fortigate/6.0.0/Handbook/58863/asymmetric-routing)
- 원글: [Azure Virtual Network Peering](https://kimjanghyun1010.tistory.com/85), [Fortigate](https://kimjanghyun1010.tistory.com/67)
