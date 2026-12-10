---
title: ClickHouse 구조와 운영
description: 관측 데이터가 ClickHouse MergeTree에 쌓이고 조회되기까지를 따라간다. 작게 자주 넣는 INSERT와 무거운 조회가 수집을 끊는 이유와 묶음 INSERT 구성을 정리한다.
date: 2026-11-18 12:00:00 +0900
series: 데이터베이스
tags: [clickhouse, mergetree, olap, observability, database]
scripts: [figures/clickhouse.js, figures/clickhouse-v.js]
hero_figure: clickhouse-overview
---

## MergeTree, Part

ClickHouse에 작게 자주 INSERT하면 Too many parts 에러로 거부된다. 원인은 기본 테이블 엔진인 MergeTree가 데이터를 디스크에 두는 방식에 있다.

ClickHouse는 로그, 수치 지표, 트레이스처럼 쌓기만 하는 대량 데이터를 빠르게 집계하는 컬럼 지향(column-oriented) DB다. 트레이스는 요청 하나가 거쳐 간 경로 기록이다. 따라가는 테이블은 트레이스를 담는 spans이고 MergeTree를 쓴다. 행은 INSERT(테이블에 행을 넣는 SQL 명령)로 들어간다.

**파트(part)**: MergeTree에 INSERT를 한 번 할 때마다 디스크에 생기는 행 묶음. 열 파일과 인덱스를 담은 디렉터리 하나다.

파트가 늘면 쿼리가 열어야 할 열 파일도 는다. 그래서 백그라운드 머지(merge)가 같은 파티션(날짜처럼 정한 기준으로 나눈 행의 구역)의 작은 파트를 골라 하나로 합친다.

INSERT가 머지보다 빨리 파트를 만들면 파트가 쌓인다. MergeTree는 파티션 하나의 활성 파트 수로 INSERT를 막는다.

```text
parts_to_delay_insert    1000   넘으면 INSERT를 느리게 한다
parts_to_throw_insert    3000   넘으면 Too many parts 에러로 거부한다
```

파티션마다 활성 파트가 몇 개인지는 `system.parts`에서 센다. 머지로 합쳐진 옛 파트는 `active`가 0이 되어 지워질 차례를 기다린다.

```sql
SELECT partition, count() AS parts, sum(rows) AS rows
FROM system.parts
WHERE table = 'spans' AND active
GROUP BY partition
```

보통 INSERT를 자주 할수록 데이터가 빨리 반영되어 좋다고 생각하지만 INSERT마다 파트가 하나씩 생긴다. 같은 양의 행을 100행씩 초당 100번 넣을 때와 1만 행씩 초당 1번 넣을 때의 파트 수를 비교한다.

<figure class="fig" data-figure="clickhouse-parts" data-scene="1">
  <figcaption>100행씩 초당 100번 넣을 때</figcaption>
</figure>

작게 자주 넣어 머지가 따라가지 못하면 활성 파트가 쌓인다. 1,000개를 넘으면 INSERT가 느려지고 3,000개를 넘으면 Too many parts로 거부된다. 두 문턱값은 MergeTree 기본값이고 그림의 곡선은 모양만 단순화한 것이다.

<figure class="fig" data-figure="clickhouse-parts" data-scene="2">
  <figcaption>1만 행씩 초당 1번 넣을 때</figcaption>
</figure>

모아 넣으면 1초에 파트 하나라 머지가 따라가고 활성 파트는 몇 개에 머문다.

두 방식이 보낸 행 수는 같고 파트 수만 다르다. 공식 문서는 INSERT 한 번에 적어도 1,000행, 되도록 1만~10만 행을 넣고 INSERT를 초당 1번 안팎으로 유지하라고 권한다.

파트 디렉터리 안에서 데이터는 열마다 다른 파일에 나뉘어 있다.

## Column Storage

쿼리가 읽는 양은 이 열 파일이 정한다. 대시보드가 지난 한 시간 동안의 서비스별 평균 응답 시간을 그린다고 하자.

```sql
SELECT service, avg(duration) FROM spans
WHERE time > now() - INTERVAL 1 HOUR GROUP BY service
```

보통 DB 테이블이라고 하면 행이 한 줄씩 붙어 저장된 모습을 떠올린다. 행 지향 DB는 실제로 한 행의 모든 열을 디스크에 붙여 둔다.

<figure class="fig" data-figure="clickhouse-columns" data-scene="1">
  <figcaption>행 지향 저장이 읽는 칸</figcaption>
</figure>

행 지향 저장은 세 열만 쓰는 집계도 필요 없는 열이 섞인 블록을 전부 읽는다.

<figure class="fig" data-figure="clickhouse-columns" data-scene="2">
  <figcaption>컬럼 저장이 읽는 칸</figcaption>
</figure>

ClickHouse는 열마다 파일을 따로 둔다. 열이 30개인 트레이스 테이블에서도 이 쿼리는 `time`, `service`, `duration` 세 열의 파일만 읽는다. 한 파일에 같은 타입의 값이 모여 잘 압축되고 계산도 값을 수천 개씩 묶어 한다.

열을 골라 읽어도 열 파일 하나에는 파트의 모든 행이 들어 있다. 지난 한 시간의 행만 읽으려면 파트 안에서 행을 골라야 한다.

## Sort Key, Granule

파트 안에서 행을 고르려면 인덱스가 필요하다. 그런데 행이 수억 개인 파트에서 행마다 인덱스 항목을 두면 인덱스가 메모리에 들어가지 않는다.

MergeTree는 파트 안의 행을 테이블의 ORDER BY 순서로 정렬해 둔다. 이 열 목록이 정렬 키다.

**그래뉼(granule)**: 정렬된 행을 8,192행(`index_granularity` 기본값)씩 끊은 묶음. 그래뉼 10개면 약 8만 행이다.

기본 키 인덱스(primary.idx)는 그래뉼마다 첫 행의 키 값 하나만 적는다. 행이 아니라 그래뉼을 가리키는 이런 희소 인덱스(sparse index)는 작아서 메모리에 다 올라간다. 쿼리가 오면 아래 그림처럼 인덱스로 조건에 맞을 수 있는 그래뉼만 골라 읽는다.

<figure class="fig" data-figure="clickhouse-granules" data-scene="1">
  <figcaption>ORDER BY (service, time)에서 auth의 14시 이후만 읽는 그래뉼</figcaption>
</figure>

`service = 'auth'`만 걸면 auth가 걸칠 수 있는 그래뉼 2~5의 4개를 읽는다. 첫 행이 api인 그래뉼 2도 끝부분에 auth가 있을 수 있어서다. `time >= '14:00'`을 더하면 그래뉼 4와 5, 16,384행으로 줄어든다. 둘째 열은 첫 열 값이 같은 구간 안에서만 정렬되어 있어서 auth 구간 안에서 시각으로 한 번 더 거를 수 있다.

보통 정렬 키에 든 열이면 어느 열로 걸러도 빠르다고 생각하지만 첫 열로 거를 때만 범위를 바로 찾는다. 아래 그림은 time을 앞에 둔 키에서 같은 service 조건으로 거를 때다.

<figure class="fig" data-figure="clickhouse-granules" data-scene="2">
  <figcaption>ORDER BY (time, service)에서 service로 거를 때 읽는 그래뉼</figcaption>
</figure>

그래뉼마다 모든 서비스가 섞여 있어서 service 조건으로는 하나도 건너뛰지 못한다. 첫 열의 카디널리티(값의 가짓수)가 높으면 같은 값 구간이 짧아 둘째 열로 거를 때 거의 다 읽는다.

공식 가이드 예제에서 `(UserID, URL)` 순서 테이블은 URL 조건에 그래뉼 1,083개 중 1,076개를 골랐다. 그래서 자주 거르는 열을 카디널리티가 낮은 것부터 둔다.

```sql
ORDER BY (service, name, time)
```

정렬 순서는 압축률도 바꾼다. 같은 값이 붙어 있을수록 잘 압축된다. 같은 가이드에서 낮은 카디널리티 열을 앞에 둔 순서가 UserID 열 파일을 11.24MiB에서 877KiB로, 약 13분의 1로 줄였다.

정렬 키가 파트 안의 행 순서를 정한다면 파티션은 파트가 놓이는 구역을 정한다.

## Partition, TTL

관측 데이터를 15일만 둔다면 매일 하루치를 지워야 한다. 보통 기한이 지난 행을 골라 지우면 된다고 생각하지만 컬럼 저장은 행 하나를 고치는 일에 불리하다. 행 하나의 값이 열 파일 30개에 흩어져 있어서 행 하나만 지워도 그 행이 든 파트를 통째로 새로 쓴다. 그래서 지울 단위를 처음부터 파티션으로 맞춘다.

```sql
PARTITION BY toDate(time)
TTL time + INTERVAL 15 DAY
SETTINGS ttl_only_drop_parts = 1
```

- `PARTITION BY toDate(time)`: 행을 날짜별 파티션으로 나눈다.
- `TTL time + INTERVAL 15 DAY`: 15일이 지난 행이 지울 대상이 된다.
- `ttl_only_drop_parts = 1`: 파트의 모든 행이 기한을 넘었을 때 파트를 통째로 지운다.

아래 그림처럼 기한을 넘긴 날의 파티션이 파트째 사라지고 새 날이 붙는다. 보존 관리가 디렉터리 삭제로 끝난다.

<figure class="fig" data-figure="clickhouse-ttl">
  <figcaption>TTL로 버리는 일 단위 파티션</figcaption>
</figure>

PARTITION BY는 쿼리 속도를 높이기보다 데이터를 관리하는 데 쓴다. 머지는 파티션을 넘지 않는다. 파티션을 잘게 나누면 파트 수가 파티션 수만큼 곱해진다. 공식 문서는 대개 월 단위면 충분하다고 한다. 보존 기간이 짧은 관측 데이터는 하루씩 버리기 좋게 일 단위로 나눈다. 15일 보존이면 파티션이 15~16개라 부담이 작다.

TTL은 INSERT 때가 아니라 머지 때 처리된다. 그래서 머지 전까지는 기한이 지난 행이 쿼리에 보일 수 있다.

이 테이블에 쉬지 않고 들어오는 관측 데이터를 묶음으로 바꿔 넣는 일은 ClickHouse 앞의 수집 프로그램이 한다.

## Agent → intake

에이전트는 서버마다 깔려 관측 데이터를 쉬지 않고 보내는 수집 프로그램이다. 에이전트마다 보내는 작은 요청을 그대로 INSERT하면 MergeTree, Part 단계의 첫 그림처럼 파트가 쌓인다. 그래서 누군가 받아 쌓아 두고 모아서 넣어야 한다. 그 역할이 intake다. intake, worker, web은 사례의 사내 관측 서비스가 Go로 만든 프로그램 하나를 역할별로 띄운 프로세스다. intake는 받고 worker는 집계하고 web은 조회를 맡는다.

intake는 받은 데이터를 로컬 디스크의 스풀(spool) 파일에 먼저 쓰고 응답한다.

<figure class="fig" data-figure="clickhouse-spool" data-scene="1">
  <figcaption>스풀에 쓰고 바로 응답하는 intake</figcaption>
</figure>

별도 루프가 스풀에서 한 묶음씩 읽어 INSERT하고 성공하면 그 구간을 지운다. 보통 수집기는 받은 데이터를 DB에 넣은 뒤에 응답한다고 생각하지만 intake는 스풀 파일에 쓴 직후 응답한다. 에이전트는 ClickHouse의 응답을 기다리지 않는다.

<figure class="fig" data-figure="clickhouse-spool" data-scene="2">
  <figcaption>ClickHouse가 멈춘 동안 쌓이는 스풀</figcaption>
</figure>

ClickHouse가 멈추면 INSERT는 실패하지만 intake는 계속 받는다. 그동안에는 스풀만 늘어난다.

<figure class="fig" data-figure="clickhouse-spool" data-scene="3">
  <figcaption>복구 뒤 다시 보내는 묶음</figcaption>
</figure>

ClickHouse가 돌아오면 쌓인 묶음을 차례로 다시 보낸다. 응답이 끊긴 묶음은 한 번 더 보내져 두 번 들어간다.

## Spool → spans

intake의 루프가 스풀에서 꺼낸 묶음 하나가 INSERT 한 번이고 spans 테이블의 파트 하나다. 에이전트가 1초에 몇 번을 보내든 ClickHouse가 받는 INSERT 수는 루프가 묶음을 꺼내는 주기로 정해진다. 그래서 묶음 크기와 주기를 MergeTree, Part 단계의 권장, 곧 한 번에 1만~10만 행과 초당 1번 안팎에 맞추면 머지가 파트 수를 따라간다.

## worker Rollup

남은 15일치도 대시보드가 같은 집계를 할 때마다 원본을 훑으면 느리다. 분이나 시간 단위로 미리 집계한 롤업 테이블을 두면 읽는 양이 크게 준다.

worker는 테이블을 읽어 알림 조건(모니터)을 평가하고 원본을 주기적으로 집계해 롤업 테이블에 쓴다. 매번 최근 몇 분(백필 창)을 다시 계산한다. 아래 그림처럼 창보다 늦게 들어온 행은 롤업에서 빠진다.

<figure class="fig" data-figure="clickhouse-rollup">
  <figcaption>백필 창 밖의 늦은 행</figcaption>
</figure>

## web, Query Limit

사용자가 보는 UI와 조회 API는 web이 맡는다. web은 사용자의 필터를 ClickHouse SQL로 바꿔 보낸다.

보통 조회는 데이터를 읽기만 하니 수집에 영향이 없다고 생각한다. 하지만 쿼리 하나는 데이터 범위를 나눠 여러 스레드로 읽는다. `max_threads` 기본값은 서버의 CPU 코어 수다. 15일치 원본을 훑는 집계 하나가 코어를 전부 쓰고 수 GB 메모리를 잡고 디스크 대역폭을 채울 수 있다. 같은 서버의 INSERT와 머지는 남은 자원으로 돈다. 머지가 늦어지면 spans 테이블의 파트가 쌓여 INSERT 지연과 거부로 이어진다.

같은 무거운 UI 쿼리가 들어올 때 intake와 web이 한 프로세스인 구성과 둘을 나눈 구성의 수집을 비교한다.

<figure class="fig" data-figure="clickhouse-isolation" data-scene="1">
  <figcaption>한 프로세스 구성의 무거운 UI 쿼리</figcaption>
</figure>

사례에서는 ClickHouse보다 앞에 있는 Go 프로세스가 먼저 죽었다. intake와 web이 한 프로세스였을 때 UI 필터 하나가 SQL을 만드는 쿼리 컴파일러를 끝없는 재귀에 빠뜨렸다. Go의 스택 오버플로는 잡히지 않는 치명 오류라 프로세스가 통째로 죽었다.

같은 프로세스의 intake도 멈춰 약 14분 동안 수집이 끊겼다. 한 프로세스 구성에서는 쿼리 하나의 실패가 수집 중단이 된다. 그래서 web을 별도 프로세스로 띄우고 web에만 ClickHouse 쿼리 제한을 걸었다.

<figure class="fig" data-figure="clickhouse-isolation" data-scene="2">
  <figcaption>web 분리 구성의 같은 UI 쿼리</figcaption>
</figure>

분리 구성에서는 같은 쿼리가 **제한에 걸려 에러로 빨리 끝나고** intake는 그대로 받는다. 수집 그래프는 흔들리지 않는다. web에 거는 제한은 이런 설정이다. 값은 예시다.

```text
max_execution_time    30            초, 넘으면 쿼리 중단
max_bytes_to_read     20000000000   압축을 푼 바이트 기준 읽는 양
max_memory_usage      4000000000    쿼리 하나가 쓰는 메모리
max_threads           4             쿼리 하나의 스레드 수
```

제한은 설정 프로필(settings profile)로 묶어 web이 붙는 ClickHouse 사용자에 건다. 같은 프로필에 `readonly = 1`을 주면 조회 경로는 데이터도 설정도 바꾸지 못한다. 쿼리 쪽에서 `SET`으로 제한을 풀 수도 없다.

제한은 큰 쿼리를 끊을 뿐 쿼리가 읽는 양을 줄이지는 않는다. 읽는 양은 Sort Key, Granule 단계처럼 자주 거르는 열을 정렬 키 앞에 둬야 준다.

## Limitations

이 구조는 ClickHouse가 멈춰도 에이전트 쪽 수집이 끊기지 않는다. INSERT를 묶어 파트 수를 낮게 둔다. 조회 쪽 사고는 web 프로세스와 쿼리 제한 안에서 끝난다. 하지만 문제가 세 가지 있다.

- **재전송 중복**: INSERT가 반영됐는데 응답이 끊기면 스풀은 같은 묶음을 다시 보낸다. 복제를 쓰지 않는 MergeTree는 기본으로 같은 묶음(블록)을 거르지 않아 중복이 생긴다.
- **intake 한 개**: 스풀 볼륨이 쿠버네티스 파드(컨테이너를 묶은 실행 단위) 하나에만 붙어 있다. intake를 여러 개 띄워 나눠 받을 수 없다.
- **서버 한 대**: spans 테이블은 서버 한 대의 디스크에 있다. 그 서버가 멈추면 INSERT도 조회도 함께 멈춘다.

이 밖에 운영하며 걸리는 것이 하나 있다.

### Late-arriving Row

worker 롤업의 백필 창보다 늦게 들어온 행은 롤업에서 빠진다. 에이전트가 버퍼를 오래 들고 있거나 스풀이 밀리면 늦은 행이 생긴다. 창을 넓히면 매번 계산할 양이 는다. 그래서 창은 몇 분으로 두고 롤업 화면에 원본과 조금 다를 수 있다고 밝혀 둔다.

## Alternatives

### Kafka Message Queue

스풀 자리에 Kafka 같은 메시지 큐를 둔다. 아래 그림은 같은 틀에서 스풀이 빠지고 큐가 들어간 모습이다.

<figure class="fig" data-figure="clickhouse-kafka">
  <figcaption>스풀 대신 Kafka가 받아 두는 구성</figcaption>
</figure>

intake는 받은 데이터를 큐에 넘기기만 해서 여러 개 띄울 수 있다. intake 한 개 문제가 풀린다. 재전송 중복은 그대로 남는다. ClickHouse의 Kafka 테이블 엔진은 at-least-once라 오프셋을 커밋하기 전에 연결이 끊기면 같은 묶음을 다시 넣는다. 중복까지 막으려면 ClickHouse Kafka Connect Sink를 `exactlyOnce=true`로 쓴다. 대신 운영할 클러스터가 하나 는다. 사례에서는 중복 몇 건보다 수집이 끊기는 쪽을 더 큰 문제로 보고 디스크 스풀을 골랐다.

### Materialized View

롤업을 worker 대신 ClickHouse의 구체화 뷰(materialized view)로 만든다. 구체화 뷰는 INSERT 트리거다. 원본에 블록이 들어올 때마다 그 블록만 집계해 롤업에 넣는다.

<figure class="fig" data-figure="clickhouse-mv">
  <figcaption>구체화 뷰가 블록마다 채우는 롤업</figcaption>
</figure>

worker 롤업의 백필 창이 없으므로 늦게 도착한 행도 자기 블록과 함께 반영된다. worker에는 모니터 평가만 남는다.

같은 분의 부분 집계가 블록마다 따로 들어가므로 롤업 테이블은 AggregatingMergeTree로 둔다. 같은 키의 행은 백그라운드 머지가 합친다. 머지 전에도 결과가 맞도록 조회할 때 `avgMerge`처럼 `-Merge` 함수로 다시 합친다.

### ReplicatedMergeTree

ReplicatedMergeTree는 MergeTree에 복제를 더한 엔진이다. 같은 테이블의 데이터를 담은 서버를 레플리카라 한다. 레플리카가 둘 이상이면 격리도 물리적으로 할 수 있다. 아래 그림처럼 INSERT는 한 레플리카로, 무거운 조회는 다른 레플리카로 보낸다.

<figure class="fig" data-figure="clickhouse-replicated">
  <figcaption>INSERT는 레플리카 1, 조회는 레플리카 2</figcaption>
</figure>

레플리카끼리 INSERT를 다시 실행하지 않고 조정 정보만 ClickHouse Keeper에 둔다.

**ClickHouse Keeper**: 레플리카끼리 복제 순서를 맞추는 조정 서비스. Raft로 합의하고 ZooKeeper와 호환된다.

아래 그림처럼 세 단계로 파트가 퍼진다.

1. INSERT를 받은 레플리카가 자기 디스크에 파트를 쓴다.
2. 그 파트가 생겼다는 항목을 Keeper의 복제 로그에 적는다.
3. 다른 레플리카가 로그를 읽고 파트가 있는 레플리카에서 HTTP로 내려받는다.

<figure class="fig" data-figure="clickhouse-replica" data-scene="1">
  <figcaption>Keeper 복제 로그를 거쳐 퍼지는 파트</figcaption>
</figure>

복제는 비동기라 INSERT는 기본으로 레플리카 하나에 쓰이면 응답한다.

<figure class="fig" data-figure="clickhouse-replica" data-scene="2">
  <figcaption>블록 해시로 건너뛰는 재전송</figcaption>
</figure>

Keeper는 블록마다 데이터 해시도 남긴다. 응답을 못 받은 수집기가 같은 블록을 다시 보내면 해시가 이미 있어 새 파트를 만들지 않는다. 해시는 최근 1만 블록이면서 한 시간 안의 것만 남는다.

그래서 스풀이 응답이 끊긴 INSERT를 같은 데이터로 재시도해도 안전하다. 복제 없이 이 중복만 거르려면 MergeTree에 `non_replicated_deduplication_window`를 0보다 크게 준다. 기본값 0에서는 거르지 않는다. 블록 경계나 행 순서가 달라지면 다른 해시라 걸러지지 않는다. 복제는 같은 데이터를 여러 벌 두는 것이라 쓰기 양을 나누지 못한다.

### Sharding

샤딩은 데이터를 여러 서버에 나눠 둔다. 데이터를 두지 않는 Distributed 테이블이 앞에서 쿼리를 나눠 보낸다. `trace_id` 해시로 나누면 트레이스 하나의 스팬(트레이스 안의 구간 하나)이 한 샤드에 모인다.

<figure class="fig" data-figure="clickhouse-shard">
  <figcaption>Distributed 테이블이 나눠 보내는 샤드</figcaption>
</figure>

샤드가 생기면 쿼리마다 네트워크 왕복과 가장 느린 샤드를 기다리는 비용이 붙는다. 샤딩이 필요해지는 신호는 이렇다.

- 보존 기간치 데이터가 한 대의 디스크를 넘는다.
- 머지가 INSERT를 따라가지 못해 파트 수가 꾸준히 오른다.
- 쿼리 제한을 걸고도 자주 쓰는 집계가 한 대의 코어로 목표 시간 안에 끝나지 않는다.

## Summary

시작은 단일 노드에 디스크 스풀, 묶음 INSERT, web 분리와 쿼리 제한을 두는 편이 안정적일 것으로 보인다. 재전송 중복이 문제가 되면 `non_replicated_deduplication_window`나 ReplicatedMergeTree의 블록 해시로 거른다. 샤딩은 위 신호가 보인 뒤에 해도 늦지 않을 것으로 보인다.

## References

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
- [ClickHouse — Permissions for queries (readonly)](https://clickhouse.com/docs/operations/settings/permissions-for-queries)
- [ClickHouse — max_threads](https://clickhouse.com/docs/reference/settings/session-settings/max-threads)
- [ClickHouse — Data replication](https://clickhouse.com/docs/engines/table-engines/mergetree-family/replication)
- [ClickHouse — replicated_deduplication_window](https://clickhouse.com/docs/reference/settings/merge-tree-settings/replicated-deduplication-window)
- [ClickHouse — ClickStack: Managing TTL](https://clickhouse.com/docs/clickstack/managing/ttl)
- [ClickHouse — ClickHouse Keeper](https://clickhouse.com/docs/guides/sre/keeper/clickhouse-keeper)
- [ClickHouse — Kafka table engine](https://clickhouse.com/docs/integrations/kafka/kafka-table-engine)
- [ClickHouse — Kafka Connect Sink](https://clickhouse.com/docs/integrations/kafka/clickhouse-kafka-connect-sink)
- [ClickHouse — Distributed table engine](https://clickhouse.com/docs/engines/table-engines/special/distributed)
