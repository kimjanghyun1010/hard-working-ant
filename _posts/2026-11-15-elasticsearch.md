---
title: Elasticsearch 클러스터 설계
description: 인덱스를 샤드로 나누는 데서 시작해 라우팅, 조정 노드, 복제, 마스터 분리, 쓰기 큐와 거절, refresh와 세그먼트, 무중단 스케일아웃까지 한 단계씩 더하며 Elasticsearch 클러스터가 데이터와 요청이 늘어도 멈추지 않는 구조를 정리한다.
date: 2026-11-15 12:00:00 +0900
series: 데이터베이스
tags: [elasticsearch, shard, replication, thread-pool, scale-out]
scripts: [figures/elasticsearch.js]
---

## 인덱스와 샤드

쇼핑몰 앱이 상품 문서를 저장해 두고, 사용자가 "운동화"를 치면 맞는 문서를 찾아 보여 준다. Elasticsearch는 이런 문서를 여러 서버에 나눠 저장하고, 그 전체를 한 번에 검색하게 해 준다.

**인덱스**: 문서를 담는 이름 붙은 묶음이다. 상품 문서는 상품 인덱스에, 주문 문서는 주문 인덱스에 들어간다.

상품 인덱스가 120GB로 커지면 서버 한 대에 통째로 두기 버겁다. 그래서 인덱스를 몇 조각으로 나눠 여러 서버에 흩어 둔다.

**샤드**: 인덱스를 나눈 조각이다. 샤드마다 자기 몫의 문서를 저장하고 검색한다.

120GB 인덱스를 샤드 3개로 나누면 샤드 하나가 40GB씩 맡는다. 검색 하나는 세 샤드에서 동시에 돌고, 결과가 하나로 합쳐진다.

```flow
문서 → 인덱스 → 샤드
```

이렇게 나누면 새 문서가 들어올 때마다 세 샤드 중 어디에 넣을지 정해야 한다.

## 샤드 라우팅

문서가 들어갈 샤드는 라우팅 값의 해시로 정한다. 라우팅 값은 기본으로 문서의 `_id`이고, 해시는 값을 숫자 하나로 바꾸는 계산이라 같은 `_id`는 늘 같은 숫자가 된다. 인덱스를 나눈 원본 샤드를 프라이머리(primary) 샤드라 하고, 그 수로 나눈 나머지가 샤드 번호다.

```text
shard = hash(_id) % 프라이머리 수
```

그래서 프라이머리 수가 바뀌면 같은 문서가 가야 할 샤드도 바뀐다. 아래 그림처럼 3개를 4개로 바꾸면 문서 4개 중 3개가 다른 샤드에 있어야 한다.

<figure class="fig" data-figure="elasticsearch-routing">
  <figcaption>프라이머리 수에 따라 바뀌는 문서 위치</figcaption>
</figure>

이 때문에 `index.number_of_shards`는 인덱스를 만들 때만 정할 수 있다. 나중에 바꾸려면 다음 셋 중 하나를 쓴다.

- split: 프라이머리를 배수로 늘린다. 그동안 원본에 쓸 수 없다.
- shrink: 프라이머리를 약수로 줄인다. 그동안 원본에 쓸 수 없다.
- reindex: 새 인덱스를 만들고 문서를 다시 색인(검색할 수 있게 저장)한다.

샤드가 정해지면 그 샤드가 있는 서버로 요청을 보내야 한다.

## 조정 노드와 데이터 노드

샤드 3개가 서버 3대에 흩어져 있으면, 클라이언트는 자기 문서의 샤드가 어느 서버에 있는지 모른다. 이 일은 요청을 받은 서버가 대신한다.

서버마다 도는 Elasticsearch 프로그램 하나를 ES 노드라 하고, ES 노드 여럿이 모여 클러스터 하나를 이룬다. 쿠버네티스에 올리면 ES 노드 하나가 파드(컨테이너를 묶은 실행 단위) 하나다. 쿠버네티스는 서버 한 대도 노드라 부르므로, 이 글에서 노드라고만 쓰면 ES 노드이고 서버 쪽은 쿠버네티스 노드라고 적는다.

**조정 노드**: 요청을 받아 샤드별로 나눠 보내고 결과를 모으는 ES 노드다. 어느 노드든 요청을 처음 받은 노드가 그 요청의 조정 노드가 된다.

쓰기라면 조정 노드가 라우팅 식으로 샤드를 찾아, 그 프라이머리를 가진 노드로 넘긴다. 검색이라면 관련 샤드 모두에 요청을 나눠 보내고, 돌아온 결과를 합쳐 순위를 매긴다. 조정 노드는 데이터를 갖지 않아도 이 합치기에 메모리와 CPU를 쓴다.

샤드를 저장하고 문서 저장과 검색을 실제로 하는 노드는 데이터 노드라 한다. 조정 노드가 넘긴 쓰기는 데이터 노드에 있는 프라이머리 샤드에 들어간다.

```flow
클라이언트 → 조정 노드 → 데이터 노드 → 프라이머리 샤드
```

이 길에서 샤드는 한 곳에만 있다. 그 데이터 노드가 꺼지면 샤드도 함께 사라진다.

## 레플리카와 복제

프라이머리만 쓰고 응답하면 그 노드가 꺼지는 순간 데이터가 사라진다. 그래서 프라이머리마다 복사본 샤드를 다른 노드에 두고, 이 복사본을 레플리카(replica)라 한다. 쓰기는 프라이머리가 먼저 받아 레플리카에 전하고, 복사본이 다 받은 뒤에 응답한다.

```flow
클라이언트 → 조정 노드 → 데이터 노드 → 프라이머리 샤드 → 레플리카 샤드
```

복사본이 어디 있고 어느 것이 최신인지는 마스터 노드가 관리한다. 마스터는 어떤 인덱스가 있고 각 샤드가 어느 ES 노드에 있는지 적은 클러스터 지도, 곧 클러스터 상태를 들고 있다. 쓰기와 검색이 지나는 길 밖에 있다.

1. 프라이머리가 색인하고, 이 작업에 순번(sequence number)을 매긴다.
2. 같은 작업을 in-sync 복사본 전부에 동시에 보낸다. in-sync 복사본은 확인된 쓰기를 빠짐없이 받은 복사본 목록이고, 마스터가 클러스터 상태에 적어 둔다.
3. 모든 in-sync 복사본이 답하면 클라이언트에 응답한다.

<figure class="fig" data-figure="elasticsearch-write">
  <figcaption>문서 하나가 프라이머리를 거쳐 레플리카 둘에 쓰이는 순서</figcaption>
</figure>

레플리카 하나가 답하지 못하면 마스터가 그 복사본을 in-sync 목록에서 뺀 뒤 응답한다. 쓰기는 멈추지 않는 대신 그동안 사본 수가 준다.

같은 샤드의 복사본은 한 노드에 두지 않는다. 그래서 아래 그림처럼 노드 하나가 꺼지면 그 노드의 프라이머리 자리를 다른 노드의 레플리카가 이어받는다. 읽기는 복사본 중 덜 바쁜 쪽, 곧 검색 대기열(search 큐)이 짧은 노드로 간다.

<figure class="fig" data-figure="elasticsearch-copies">
  <figcaption>복사본 사이의 읽기 분산과 노드 장애 뒤 승격</figcaption>
</figure>

레플리카를 in-sync 목록에서 빼는 일도, 승격하는 일도 마스터가 맡으므로 마스터가 멈추면 이 판단이 모두 멈춘다.

## 마스터 분리

마스터 노드가 무거운 집계(문서를 묶어 합계나 분포를 내는 검색)까지 맡으면 힙(JVM이 객체를 두는 메모리)이 차서 GC 멈춤이 길어진다. JVM은 Elasticsearch를 실행하는 자바 가상 머신이고, GC 멈춤은 JVM이 쓰지 않는 메모리를 치우느라 프로그램을 세우는 시간이다. 다른 노드들은 마스터가 살아 있는지 계속 확인하고, 10초 제한의 확인에 세 번 연달아 답이 없으면 고장으로 보고 새 선거를 연다.

```text
cluster.fault_detection.leader_check.interval=1s     확인 간격
cluster.fault_detection.leader_check.timeout=10s     확인 하나의 응답 제한
cluster.fault_detection.leader_check.retry_count=3   고장으로 보는 연속 실패 수
```

선거는 마스터 후보 노드 사이에서 열리고, 후보 중 하나가 뽑혀 마스터가 된다. 선거가 끝날 때까지 인덱스 생성, 매핑(필드마다 타입을 정한 정의) 변경, 샤드 배치처럼 클러스터 상태를 바꾸는 일은 모두 멈춘다.

한 노드가 여러 역할을 겸하는 클러스터와 마스터를 따로 둔 클러스터에 같은 무거운 집계를 넣어 견준다.

<figure class="fig" data-figure="elasticsearch-master">
  <figcaption>무거운 집계가 마스터 노드에 닿을 때 (시간은 줄여 그렸다)</figcaption>
</figure>

겸용에서는 집계가 선출된 마스터의 힙까지 채워 확인 응답이 끊기고 재선출이 일어난다. 전용 마스터는 검색을 받지 않아서, 데이터 노드가 같은 부하에 시달려도 상태 관리를 이어 간다.

역할은 ES 노드마다 `node.roles`로 주고, 적지 않으면 모든 역할을 맡는다. 클러스터 크기와 부하에 따라 이렇게 나눈다.

- 3대 안팎: 모든 노드가 모든 역할을 맡는다. 셋 다 마스터 후보라 1대가 꺼져도 버틴다.
- 데이터 노드가 늘고 부하가 무거울 때: 마스터 후보 3대를 `node.roles: [ master ]`로 따로 둔다. 데이터를 들지 않으니 작은 사양이면 된다.
- 집계가 무겁거나 클라이언트 연결이 많을 때: 역할을 비운 조정 전용 노드(`node.roles: [ ]`)를 앞에 둔다.

역할을 다 나누면 아래 그림처럼 검색과 색인은 조정 노드와 데이터 노드 사이만 오가고, 마스터 후보는 그 길 밖에 남는다.

<figure class="fig" data-figure="elasticsearch-layout">
  <figcaption>조정 노드, 데이터 노드, 마스터 후보로 나눈 클러스터</figcaption>
</figure>

마스터 후보가 3대인 이유는 과반 투표다. 3대는 1대 고장을 견디고, 4대는 과반이 3이라 여전히 1대만 견딘다. 마스터를 떼어 내면 클러스터 상태는 지켜지지만, 쓰기가 몰리는 데이터 노드 자체의 한계는 남는다.

## 쓰기 큐와 거절

bulk 요청이 한꺼번에 몰리면 데이터 노드는 받은 쓰기를 다 처리하지 못한다. bulk는 여러 문서를 한 번에 보내는 요청이다.

데이터 노드에 닿은 쓰기는 write 스레드 풀로 간다. 스레드는 프로그램 안에서 CPU를 받아 일을 하는 실행 줄기이고, 스레드 풀은 스레드를 미리 만들어 두고 들어온 일을 나눠 맡기는 묶음이다. 8코어 노드라면 write 스레드는 8개이고, 스레드가 모두 바쁘면 요청은 쓰기 대기열(write 큐)에서 차례를 기다린다.

```flow
클라이언트 → 조정 노드 → 데이터 노드의 write 큐 → 프라이머리 샤드 → 레플리카 샤드
```

큐까지 차면 요청은 HTTP 429로 거절된다. 스레드 수와 큐 길이의 기본값은 이렇다.

```text
write   스레드 = 프로세서 수                    큐 = 10000
search  스레드 = int(프로세서 수 × 3 / 2) + 1   큐 = 1000
```

Elasticsearch 8.x 참조 문서의 기본값이다. bulk 요청은 샤드별로 쪼개져 각 노드의 큐에 따로 자리를 잡는다. 그래서 같은 bulk 안에서도 어떤 문서는 들어가고 어떤 문서는 429를 받고, 클라이언트는 응답에서 실패한 문서만 다시 보낸다.

거절이 보이면 큐를 키우고 싶어지지만 처리 속도는 스레드 수와 디스크가 정한다. 큐를 키우면 거절 대신 기다림이 길어지고, 대기 중인 요청 본문이 힙을 차지한다.

다른 길은 백오프(backoff)다. 429를 받은 클라이언트가 잠시 기다렸다 다시 보내되, 기다림을 0.5초, 1초, 2초처럼 늘리고 무작위로 흔든다. 여러 클라이언트가 같은 순간에 다시 몰리지 않게 하려는 것이다.

같은 bulk 60건을 큐를 키워 받는 경우와 429를 받고 백오프하는 경우를 견주고, 중간에 끼운 API 쓰기 한 건의 대기 시간을 잰다.

<figure class="fig" data-figure="elasticsearch-queue">
  <figcaption>스레드 4개, 요청 하나 0.5초인 축소 모델</figcaption>
</figure>

두 방식 모두 60건이 끝나는 시각은 8초로 같다. 큐를 키우면 큐가 22건까지 쌓여 API 쓰기가 1.7초를 대기하고, 백오프는 큐가 6건 안에 머물러 0.5초만 대기한다. **처리량은 같고, 기다림이 서버 큐에서 bulk 클라이언트 쪽으로 옮겨 간다.**

백오프가 길어지고 429가 계속되면 처리량 자체가 모자란 것이라 노드를 늘린다.

## refresh와 세그먼트

응답을 받은 쓰기도 바로 검색되지는 않는다. 문서는 메모리 버퍼와 트랜스로그(translog)에 먼저 들어가고, refresh가 버퍼를 새 세그먼트로 만들어 열어야 검색에 보인다. 세그먼트는 한번 쓰면 바뀌지 않는 파일 묶음이다. 트랜스로그는 응답 전에 디스크에 쓰므로 노드가 죽어도 응답한 쓰기는 되살린다.

`refresh_interval` 기본값은 1초다. refresh마다 작은 세그먼트가 하나 생기고, 백그라운드 병합(merge)이 이를 다시 읽어 큰 세그먼트로 합친다. 1초 주기면 샤드마다 1초에 세그먼트 하나, 30초 주기면 30초에 하나라 병합할 양이 그만큼 준다.

대가는 새 문서가 최대 30초 늦게 검색되는 것이라, 주기는 인덱스마다 데이터 성격으로 정한다.

- 판매 완료 거래처럼 쓰기는 많고 몇십 초 늦게 보여도 되는 인덱스: 30초
- 방금 등록한 매물이 목록에 바로 떠야 하는 인덱스: 기본 1초

이 값은 인덱스 설정이라 애플리케이션 코드에 없다. 새 환경에서 빠뜨리면 같은 코드가 운영과 다른 주기로 돌므로, 인덱스 템플릿(새 인덱스에 붙일 설정을 이름 패턴별로 적어 둔 틀)에 넣어 그 이름 패턴의 인덱스에 같은 값이 붙게 한다.

```text
PUT _index_template/sold
{ "index_patterns": ["sold-*"], "template": { "settings": { "index.refresh_interval": "30s" } } }
```

특정 요청만 바로 보여야 하면 주기를 줄이지 않고 그 요청에 `refresh=wait_for`를 붙여, 다음 refresh까지 응답을 미룬다.

한번 쓰면 바뀌지 않는 세그먼트의 성질은 노드를 더해 샤드를 옮길 때 다시 쓰인다.

## 무중단 스케일아웃

데이터 노드를 추가하면 마스터가 균형을 다시 계산해 일부 샤드를 새 노드로 옮긴다(relocation). 옮기는 동안에도 검색과 색인은 계속된다. 복사는 피어 복구(peer recovery)로 일어난다.

1. 파일 복사: 원본이 세그먼트 파일을 새 노드에 보낸다. 세그먼트는 바뀌지 않으므로 복사 중에도 내용이 그대로다.
2. 따라잡기: 새 복사본이 이때부터 들어오는 쓰기를 함께 받고, 파일 복사 동안 쌓인 작업을 순번대로 재생한다.
3. 전환: 순번을 다 따라잡으면 in-sync 목록에 넣고, 샤드 위치를 새 노드로 바꾼 뒤 원본을 지운다.

<figure class="fig" data-figure="elasticsearch-relocate">
  <figcaption>새 노드로 샤드 하나를 옮기는 세 단계</figcaption>
</figure>

원본은 전환이 끝날 때까지 요청을 받고, 도중에 실패하면 원본이 그대로 남아 복구만 다시 한다. 재배치는 서비스 트래픽과 같은 디스크와 네트워크를 써서 속도를 묶어 둔다.

```text
indices.recovery.max_bytes_per_sec=40mb   노드당 파일 복사 속도 (기본값)
50GB 샤드 하나        → 약 21분
50GB 샤드 20개 받기   → 7시간 넘게
```

노드를 늘려 빨라지는 것은 샤드가 여러 노드로 흩어질 때뿐이다. 200GB 샤드 하나는 어느 노드로 옮겨도 200GB라 검색이 느리다. 이럴 때는 노드가 아니라 샤드를 나눈다.

처음에 정하는 프라이머리 수는 샤드 크기에서 나온다. 검색은 샤드마다 스레드 하나로 돌아서, 샤드가 크면 그 스레드가 오래 걸리고 장애 뒤 복구도 길어진다. 반대로 작은 샤드가 많으면 샤드마다 붙는 힙과 파일 핸들 같은 고정 비용이 쌓인다.

프라이머리 수는 다 자랐을 때의 크기를 목표 샤드 크기로 나눠 정한다. 처음의 120GB 인덱스가 1년에 두 배로 자란다면 이렇게 된다.

```text
권장 샤드 크기    10GB ~ 50GB, 문서 2억 개 미만
지금 120GB, 1년에 두 배 → 240GB ÷ 목표 40GB = 프라이머리 6개
```

권장값은 Elastic 공식 문서 기준이다. 로그처럼 시간 순서로 쌓이는 데이터는 인덱스 하나를 키우지 않고, 롤오버(rollover)로 샤드가 50GB에 닿으면 새 인덱스를 만들어 쓰기를 넘긴다. 유입이 늘면 다음 인덱스의 샤드 수만 인덱스 템플릿에서 바꾼다.

### StatefulSet에서 노드 추가

쿠버네티스에서 ES 노드는 StatefulSet(파드마다 고정된 이름과 디스크를 붙여 관리하는 쿠버네티스 객체)의 파드다. 노드를 더하면서 nodeAffinity(파드가 뜰 쿠버네티스 노드를 고르는 조건) 같은 파드 템플릿을 고치면, StatefulSet은 롤링 업데이트로 기존 파드를 하나씩 다시 만든다. 서비스는 이어지지만 파드가 모두 한 번씩 재시작한다.

이것이 부담이면 업데이트 전략과 taint로 막는다. taint는 쿠버네티스 노드에 걸어 조건이 맞지 않는 파드가 뜨지 못하게 하는 표시다.

1. 새 쿠버네티스 노드에 임시 taint를 건다.
2. updateStrategy를 OnDelete로 바꾼다. 파드는 사람이 지울 때만 새 템플릿으로 다시 뜬다.
3. replicas와 nodeAffinity를 고쳐 배포한다. 기존 파드는 그대로이고 새 파드만 Pending으로 기다린다.
4. taint를 걷으면 새 파드가 자리를 잡고 클러스터에 합류해 샤드를 받는다.

### 무중단 검증

끊김이 없었는지는 확장하는 동안 요청을 계속 보내며 잰다. 검증에서는 동시 작업 5개가 `refresh=wait_for`를 붙인 쓰기와 ID 읽기를 번갈아 보냈다.

- 성공률과 작업별 p50, p95, p99 지연
- 최장 연속 실패: 성공률이 99.9%여도 실패가 한 구간에 몰려 있으면 그동안 실제로 끊긴 것이다.
- 10초마다 `_cluster/health`와 `_cat` API: relocating과 unassigned 샤드 수, 스레드 풀 rejected 증가

노드 3대에서 4대로, 프라이머리 3개에 레플리카 2벌인 인덱스 2개(문서 50만 개와 1만 개)를 늘린 검증에서는 약 10초의 재배치로 샤드 복사본 9개가 4대에 나뉘었다(사례 값). 문서가 적어 10초였고, 샤드가 수십 GB면 앞의 계산처럼 수십 분 단위가 된다.

## 참고

- [Elastic — Node roles](https://www.elastic.co/docs/deploy-manage/distributed-architecture/clusters-nodes-shards/node-roles)
- [Elastic — Discovery and cluster formation settings](https://www.elastic.co/docs/reference/elasticsearch/configuration-reference/discovery-cluster-formation-settings)
- [Elastic — Cluster state](https://www.elastic.co/docs/deploy-manage/distributed-architecture/discovery-cluster-formation/cluster-state-overview)
- [Elastic — Clusters, nodes, and shards](https://www.elastic.co/docs/deploy-manage/distributed-architecture/clusters-nodes-shards)
- [Elastic — _routing field](https://www.elastic.co/docs/reference/elasticsearch/mapping-reference/mapping-routing-field)
- [elasticsearch — IndexRouting.java](https://github.com/elastic/elasticsearch/blob/main/server/src/main/java/org/elasticsearch/cluster/routing/IndexRouting.java)
- [Elastic — Index settings](https://www.elastic.co/docs/reference/elasticsearch/index-settings/index-modules)
- [Elastic — Split index API](https://www.elastic.co/docs/api/doc/elasticsearch/operation/operation-indices-split)
- [Elastic — Shrink index API](https://www.elastic.co/docs/api/doc/elasticsearch/operation/operation-indices-shrink)
- [Elastic — Size your shards](https://www.elastic.co/docs/deploy-manage/production-guidance/optimize-performance/size-shards)
- [Elastic — Rollover](https://www.elastic.co/docs/manage-data/lifecycle/index-lifecycle-management/rollover)
- [Elastic — Reading and writing documents](https://www.elastic.co/docs/deploy-manage/distributed-architecture/reading-and-writing-documents)
- [Elastic — Sequence IDs](https://www.elastic.co/blog/elasticsearch-sequence-ids-6-0)
- [Elastic — Search shard routing](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-shard-routing)
- [elasticsearch — SameShardAllocationDecider.java](https://github.com/elastic/elasticsearch/blob/main/server/src/main/java/org/elasticsearch/cluster/routing/allocation/decider/SameShardAllocationDecider.java)
- [Elastic — Thread pool settings](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/modules-threadpool.html)
- [Elastic — Rejected requests](https://www.elastic.co/docs/troubleshoot/elasticsearch/rejected-requests)
- [Elastic — Why am I seeing bulk rejections in my Elasticsearch cluster?](https://www.elastic.co/blog/why-am-i-seeing-bulk-rejections-in-my-elasticsearch-cluster)
- [Elastic — Near real-time search](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/near-real-time.html)
- [Elastic — Refresh API](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/indices-refresh.html)
- [Elastic — refresh parameter](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/docs-refresh.html)
- [Elastic — Translog](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/index-modules-translog.html)
- [Elastic — Index templates](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/index-templates.html)
- [Elastic — Tune for indexing speed](https://www.elastic.co/docs/deploy-manage/production-guidance/optimize-performance/indexing-speed)
- [Elastic — Index recovery settings](https://www.elastic.co/docs/reference/elasticsearch/configuration-reference/index-recovery-settings)
- [elasticsearch — RecoverySourceHandler.java](https://github.com/elastic/elasticsearch/blob/main/server/src/main/java/org/elasticsearch/indices/recovery/RecoverySourceHandler.java)
