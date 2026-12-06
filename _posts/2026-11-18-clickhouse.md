---
title: ClickHouse 구조와 운영
description: 집계 쿼리 하나가 열 파일 몇 개만 읽는 장면에서 시작해 파트와 스풀, 보존과 롤업, 쿼리 격리, 정렬 키와 그래뉼, 복제와 샤딩 순으로 ClickHouse의 구조를 쌓아 간다.
date: 2026-11-18 12:00:00 +0900
series: 데이터베이스
tags: [clickhouse, mergetree, olap, observability, database]
scripts: [figures/clickhouse.js]
hero_figure: clickhouse-columns
---

## 컬럼 저장

대시보드가 지난 한 시간 동안의 서비스별 평균 응답 시간을 그린다. ClickHouse는 로그, 수치 지표, 트레이스처럼 쌓기만 하는 대량 데이터 위에서 이런 집계를 빠르게 해내는 DB다. 트레이스는 요청 하나가 거쳐 간 경로 기록이다.

```flow
관측 데이터 → ClickHouse → 대시보드
```

ClickHouse는 컬럼 지향(column-oriented) DB다. 행 지향 DB는 한 행의 모든 열을 디스크에 붙여 둔다. ClickHouse는 열마다 파일을 따로 둔다. 열이 30개인 트레이스 테이블에서도 대시보드의 쿼리는 `time`, `service`, `duration` 세 열의 파일만 읽는다.

```sql
SELECT service, avg(duration) FROM spans
WHERE time > now() - INTERVAL 1 HOUR GROUP BY service
```

아래 그림처럼 행 지향 저장은 필요 없는 열이 섞인 블록을 전부 읽는다. 컬럼 저장은 한 파일에 같은 타입의 값이 모여 잘 압축된다. 계산도 값을 수천 개씩 묶어 한다.

<figure class="fig" data-figure="clickhouse-columns">
  <figcaption>집계 쿼리 하나가 디스크에서 읽는 양</figcaption>
</figure>

같은 구조가 행 하나를 고치는 일에는 불리하다. 행 하나의 값이 열 파일 30개에 흩어져 있어서 행 하나만 고쳐도 그 행이 든 파일 묶음을 통째로 새로 쓴다. 관측 데이터는 고치지 않고 쌓다가 기한이 지나면 날짜 단위로 통째로 버리므로 이 약점을 피해 간다.

## 파트와 스풀

관측 데이터는 서버마다 깔린 수집 프로그램(에이전트)이 쉬지 않고 보낸다. 이 데이터는 INSERT(테이블에 행을 넣는 SQL 명령)로 ClickHouse의 기본 테이블인 MergeTree에 들어간다.

**파트(part)**: MergeTree에 INSERT를 한 번 할 때마다 디스크에 생기는 행 묶음. 열 파일과 인덱스를 담은 디렉터리 하나다.

파트가 늘면 쿼리가 열어야 할 열 파일도 는다. 그래서 백그라운드 머지(merge)가 같은 파티션(날짜처럼 정한 기준으로 나눈 행의 구역)의 작은 파트를 골라 하나로 합친다.

INSERT가 머지보다 빨리 파트를 만들면 파트가 쌓인다. MergeTree는 파티션 하나의 활성 파트 수로 INSERT를 막는다(공식 기본값).

```text
parts_to_delay_insert    1000   넘으면 INSERT를 느리게 한다
parts_to_throw_insert    3000   넘으면 Too many parts 에러로 거부한다
```

아래 그림은 같은 양의 행을 두 방식으로 넣을 때의 파트 수를 견준다. 한쪽은 100행씩 초당 100번 넣고 다른 쪽은 1만 행씩 초당 1번 넣는다.

<figure class="fig" data-figure="clickhouse-parts">
  <figcaption>INSERT 방식에 따른 활성 파트 수 (시간은 줄여 그렸다)</figcaption>
</figure>

두 방식이 보낸 행 수는 같다. 작게 자주 넣으면 머지가 따라가지 못해 1,000개에서 지연이, 3,000개에서 거부가 시작된다. 모아 넣으면 1초에 파트 하나라 열 개 안팎에 머문다. 공식 문서는 INSERT 한 번에 되도록 1만~10만 행을 넣고 INSERT를 초당 1번 안팎으로 유지하라고 권한다.

모아 넣으려면 누군가 데이터를 받아 쌓아 둬야 한다. 사례의 사내 관측 서비스는 Go로 만든 프로그램 하나를 역할별로 띄운다. 에이전트의 데이터를 받는 역할은 intake라 부른다.

```flow
에이전트 → intake → 스풀 → MergeTree 테이블
```

intake는 받은 데이터를 로컬 디스크의 스풀(spool) 파일에 먼저 쓰고 응답한다. 별도 루프가 스풀에서 한 묶음씩 읽어 INSERT하고 성공하면 그 구간을 지운다. 아래 그림처럼 ClickHouse가 멈춰도 intake는 계속 받고 돌아오면 쌓인 스풀을 다시 보낸다.

<figure class="fig" data-figure="clickhouse-spool">
  <figcaption>로컬 디스크 스풀을 거친 수집</figcaption>
</figure>

대가는 둘이다. INSERT가 반영됐는데 응답이 끊기면 같은 묶음을 다시 보낸다. 복제를 쓰지 않는 MergeTree는 기본으로 같은 묶음(블록)을 거르지 않아 중복이 생긴다. 스풀 볼륨이 쿠버네티스 파드(컨테이너를 묶은 실행 단위) 하나에만 붙어 있어 intake를 여러 개 띄워 나눠 받을 수도 없다.

Kafka 같은 메시지 큐를 앞에 두면 둘 다 풀리지만 운영할 클러스터가 하나 는다. 사례에서는 중복 몇 건보다 수집이 끊기는 쪽을 더 큰 문제로 보고 디스크 스풀을 골랐다.

## 보존과 롤업

관측 데이터를 15일만 둔다면 매일 하루치를 지워야 한다. 컬럼 저장은 행을 골라 지우는 일에 약해서 지울 단위를 처음부터 파티션으로 맞춘다.

PARTITION BY는 쿼리 속도를 높이기보다 데이터를 관리하는 데 쓴다. 머지는 파티션을 넘지 않는다. 파티션을 잘게 나누면 파트 수가 파티션 수만큼 곱해진다. 공식 문서는 대개 월 단위면 충분하다고 한다. 보존 기간이 짧은 관측 데이터는 하루씩 버리기 좋게 일 단위로 나눈다. 15일 보존이면 파티션이 15~16개라 부담이 작다.

TTL은 테이블에 기한을 건다. `TTL time + INTERVAL 15 DAY`면 15일이 지난 행이 지울 대상이 된다. TTL은 INSERT 때가 아니라 머지 때 처리되어서 머지 전까지는 기한이 지난 행이 쿼리에 보일 수 있다.

일 단위 파티션에 `ttl_only_drop_parts = 1`을 주면 파트의 모든 행이 기한을 넘었을 때 파트를 통째로 지운다. 보존 관리가 디렉터리 삭제로 끝난다.

남은 15일치도 대시보드가 같은 집계를 할 때마다 원본을 훑으면 느리다. 분이나 시간 단위로 미리 집계한 롤업 테이블을 두면 읽는 양이 크게 준다. ClickHouse의 구체화 뷰(materialized view)는 INSERT 트리거다. 원본에 블록이 들어올 때마다 그 블록만 집계해 롤업에 넣으므로 늦게 도착한 행도 자기 블록과 함께 반영된다.

사례의 롤업은 뷰가 아니라 worker가 만든다. worker는 같은 Go 프로그램의 다른 역할로, 테이블을 읽어 알림 조건(모니터)을 평가하고 원본을 주기적으로 집계해 롤업 테이블에 쓴다.

```flow
에이전트 → intake → 스풀 → MergeTree 테이블 → worker(롤업)
```

worker는 매번 최근 몇 분(백필 창)을 다시 계산한다. 아래 그림처럼 창보다 늦게 들어온 행은 롤업에서 빠진다.

<figure class="fig" data-figure="clickhouse-rollup">
  <figcaption>TTL로 버리는 파티션과 백필 창 밖의 늦은 행</figcaption>
</figure>

에이전트가 버퍼를 오래 들고 있거나 스풀이 밀리면 늦은 행이 생긴다. 창을 넓히면 매번 계산할 양이 는다. 그래서 창은 몇 분으로 두고 롤업 화면에 원본과 조금 다를 수 있다고 밝혀 둔다.

## 쿼리 격리

사용자가 보는 UI와 조회 API는 web 역할이 맡는다. web은 사용자의 필터를 ClickHouse SQL로 바꿔 보낸다.

```flow
에이전트 → intake → 스풀 → MergeTree 테이블 → worker, web
```

쿼리 하나는 데이터 범위를 나눠 여러 스레드로 읽는다. `max_threads` 기본값은 서버의 CPU 코어 수다. 15일치 원본을 훑는 집계 하나가 코어를 전부 쓰고 수 GB 메모리를 잡고 디스크 대역폭을 채울 수 있다. 같은 서버의 INSERT와 머지는 남은 자원으로 돈다. 머지가 늦어지면 파트가 쌓여 INSERT 지연과 거부로 이어진다.

사례에서는 ClickHouse보다 앞단에서 먼저 터졌다. intake와 web이 한 프로세스였을 때 UI 필터 하나가 SQL을 만드는 쿼리 컴파일러를 끝없는 재귀에 빠뜨렸다. Go의 스택 오버플로는 잡히지 않는 치명 오류라 프로세스가 통째로 죽었다. 같은 프로세스의 intake도 멈춰 약 14분 동안 수집이 끊겼다(사례 대략값).

그래서 web을 별도 프로세스로 띄우고 web 역할에만 ClickHouse 쿼리 제한을 걸었다. 아래 그림은 한 프로세스 구성과 분리 구성에 같은 무거운 쿼리가 들어올 때의 수집 속도를 견준다.

<figure class="fig" data-figure="clickhouse-isolation">
  <figcaption>무거운 UI 쿼리와 수집 (시간은 줄여 그렸다)</figcaption>
</figure>

한 프로세스 구성에서는 쿼리 하나의 실패가 수집 중단이 된다. 분리 구성에서는 같은 쿼리가 **제한에 걸려 에러로 빨리 끝나고** 수집 그래프는 흔들리지 않는다. web에 거는 제한은 이런 설정이다. 값은 예시다.

```text
max_execution_time    30            초, 넘으면 쿼리 중단
max_bytes_to_read     20000000000   압축을 푼 바이트 기준 읽는 양
max_memory_usage      4000000000    쿼리 하나가 쓰는 메모리
max_threads           4             쿼리 하나의 스레드 수
```

제한은 설정 프로필(settings profile)로 묶어 web이 붙는 ClickHouse 사용자에 건다. 같은 프로필에 `readonly = 1`을 주면 조회 경로는 데이터를 바꾸지도 못한다.

## 정렬 키와 그래뉼

제한은 큰 쿼리를 끊을 뿐, 쿼리가 읽는 양을 줄이지는 않는다. 읽는 양을 줄이려면 파트 안에서 필요한 행만 골라 읽어야 한다. 그런데 행이 수억 개인 파트에서 행마다 인덱스 항목을 두면 인덱스가 메모리에 들어가지 않는다.

MergeTree는 파트 안의 행을 테이블의 ORDER BY 순서로 정렬해 둔다. 이 열 목록이 정렬 키다. 정렬된 행은 8,192행(`index_granularity` 기본값)마다 끊는다.

**그래뉼(granule)**: 정렬된 행을 8,192행씩 끊은 묶음. 기본 키 인덱스는 그래뉼마다 첫 행의 키 값 하나만 적는다.

이런 희소 인덱스(sparse index)는 작아서 메모리에 다 올라간다. 쿼리가 오면 아래 그림처럼 인덱스로 조건에 맞을 수 있는 그래뉼만 골라 읽는다.

<figure class="fig" data-figure="clickhouse-granules">
  <figcaption>ORDER BY (service, time) 테이블에서 희소 기본 키로 그래뉼 건너뛰기</figcaption>
</figure>

첫 열로 거르면 범위를 바로 찾는다. 둘째 열은 첫 열 값이 같은 구간 안에서만 정렬되어 있다. 첫 열의 카디널리티(값의 가짓수)가 높으면 이 구간이 짧아 거의 다 읽는다. 공식 가이드 예제에서 `(UserID, URL)` 순서 테이블은 URL 조건에 그래뉼 1,083개 중 1,076개를 골랐다. 그래서 자주 거르는 열을 카디널리티가 낮은 것부터 둔다.

```sql
ORDER BY (service, name, time)
```

정렬 순서는 압축률도 바꾼다. 같은 값이 붙어 있을수록 잘 압축된다. 같은 가이드에서 낮은 카디널리티 열을 앞에 둔 순서가 UserID 열 파일을 11.24MiB에서 877KiB로, 약 13분의 1로 줄였다.

## 복제와 샤딩

지금까지의 MergeTree 테이블은 서버 한 대의 디스크에 있다. 그 서버가 멈추면 수집도 조회도 함께 멈춘다.

ReplicatedMergeTree는 MergeTree에 복제를 더한 엔진이다. 같은 테이블의 데이터를 담은 서버를 레플리카라 한다. 레플리카끼리 INSERT를 다시 실행하지 않고 조정 정보만 ClickHouse Keeper에 둔다.

**ClickHouse Keeper**: 레플리카끼리 복제 순서를 맞추는 조정 서비스. Raft로 합의하고 ZooKeeper와 호환된다.

아래 그림처럼 세 단계로 파트가 퍼진다.

1. INSERT를 받은 레플리카가 자기 디스크에 파트를 쓴다.
2. 그 파트가 생겼다는 항목을 Keeper의 복제 로그에 적는다.
3. 다른 레플리카가 로그를 읽고, 파트가 있는 레플리카에서 HTTP로 내려받는다.

```flow
intake → 레플리카 1 → Keeper 복제 로그 → 레플리카 2
```

<figure class="fig" data-figure="clickhouse-replica">
  <figcaption>Keeper 복제 로그와 블록 해시</figcaption>
</figure>

복제는 비동기라 INSERT는 기본으로 레플리카 하나에 쓰이면 응답한다. Keeper는 블록마다 데이터 해시도 남겨 같은 블록이 다시 오면 건너뛴다. 해시는 최근 1만 블록이면서 한 시간 안의 것만 남는다(공식 기본값).

그래서 스풀이 응답이 끊긴 INSERT를 같은 데이터로 재시도해도 안전하다. 블록 경계나 행 순서가 달라지면 다른 해시라 걸러지지 않는다. 레플리카가 둘 이상이면 격리도 물리적으로 할 수 있다. INSERT는 한 레플리카로, 무거운 조회는 다른 레플리카로 보낸다.

복제는 같은 데이터를 여러 벌 두는 것이라 쓰기 양을 나누지 못한다. 샤딩은 데이터를 여러 서버에 나눠 둔다. 데이터를 두지 않는 Distributed 테이블이 앞에서 쿼리를 나눠 보낸다. `trace_id` 해시로 나누면 트레이스 하나의 스팬(트레이스 안의 구간 하나)이 한 샤드에 모인다.

시작은 단일 노드로 한다. 샤드가 생기면 쿼리마다 네트워크 왕복과 가장 느린 샤드를 기다리는 비용이 붙는다. 샤딩이 필요해지는 신호는 이렇다.

- 보존 기간치 데이터가 한 대의 디스크를 넘는다.
- 머지가 INSERT를 따라가지 못해 파트 수가 꾸준히 오른다.
- 쿼리 제한을 걸고도 자주 쓰는 집계가 한 대의 코어로 목표 시간 안에 끝나지 않는다.

## 참고

- [ClickHouse — Why is ClickHouse so fast?](https://clickhouse.com/docs/concepts/why-clickhouse-is-so-fast)
- [ClickHouse — Compression in ClickHouse](https://clickhouse.com/docs/data-compression/compression-in-clickhouse)
- [ClickHouse — MergeTree table engine](https://clickhouse.com/docs/engines/table-engines/mergetree-family/mergetree)
- [ClickHouse — MergeTree settings: parts_to_delay_insert, parts_to_throw_insert](https://clickhouse.com/docs/reference/settings/merge-tree-settings/parts-to)
- [ClickHouse — Bulk inserts](https://clickhouse.com/docs/optimize/bulk-inserts)
- [ClickHouse — Deduplicating inserts on retries](https://clickhouse.com/docs/guides/developer/deduplicating-inserts-on-retries)
- [ClickHouse — A practical introduction to primary indexes](https://clickhouse.com/docs/guides/best-practices/sparse-primary-indexes)
- [ClickHouse — Incremental materialized view](https://clickhouse.com/docs/materialized-view/incremental-materialized-view)
- [ClickHouse — Restrictions on query complexity](https://clickhouse.com/docs/operations/settings/query-complexity)
- [ClickHouse — Settings profiles](https://clickhouse.com/docs/operations/settings/settings-profiles)
- [ClickHouse — max_threads](https://clickhouse.com/docs/reference/settings/session-settings/max-threads)
- [ClickHouse — Data replication](https://clickhouse.com/docs/engines/table-engines/mergetree-family/replication)
- [ClickHouse — replicated_deduplication_window](https://clickhouse.com/docs/reference/settings/merge-tree-settings/replicated-deduplication-window)
- [ClickHouse — ClickStack: Managing TTL](https://clickhouse.com/docs/clickstack/managing/ttl)
- [ClickHouse — ClickHouse Keeper](https://clickhouse.com/docs/guides/sre/keeper/clickhouse-keeper)
- [ClickHouse — Distributed table engine](https://clickhouse.com/docs/engines/table-engines/special/distributed)
