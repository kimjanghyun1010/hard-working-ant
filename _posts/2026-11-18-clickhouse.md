---
title: ClickHouse 구조와 운영
description: 컬럼 저장과 MergeTree 파트에서 시작해 정렬 키, 보존과 롤업, 쿼리 격리, 복제까지 관측 데이터 저장소로 ClickHouse를 쓸 때 부딪히는 구조를 따라간다.
date: 2026-11-18 12:00:00 +0900
series: 데이터베이스
tags: [clickhouse, mergetree, olap, observability, database]
scripts: [figures/clickhouse.js]
---

## 요약

- ClickHouse는 열마다 파일을 따로 둔다. 쿼리가 쓰는 열만 읽고 같은 종류의 값끼리 압축해서 집계와 스캔이 빠르다. 대신 행 하나를 고치거나 지우면 파트 전체를 다시 쓴다.
- INSERT 한 번은 디스크에 고치지 않는 파트 하나를 만들고, 백그라운드 머지가 파트를 합친다. 파티션의 활성 파트가 1,000개를 넘으면 INSERT가 느려지고 3,000개를 넘으면 거부된다. 그래서 1초에 한 번쯤, 수천에서 수십만 행씩 모아 넣는다.
- 기본 키는 8,192행 그래뉼마다 첫 행의 키 하나만 적는 희소 인덱스다. ORDER BY 앞쪽 열로 거르는 쿼리만 그래뉼을 크게 건너뛰므로, 카디널리티가 낮은 열을 앞에, 시각을 뒤에 둔다.
- 보존 기간은 TTL로 정하고, 일 단위 파티션이면 기한이 지난 파티션을 통째로 버린다. 롤업을 만드는 방식에 따라 늦게 도착한 행이 롤업에서 빠질 수 있다.
- 무거운 분석 쿼리 하나가 메모리, 스레드, 디스크 대역폭을 차지하면 수집이 굶는다. 조회 경로를 별도 프로세스로 떼고, 그 경로에만 실행 시간, 읽는 양, 메모리, 스레드 제한을 건다.
- 복제는 ClickHouse Keeper의 로그를 보고 다른 레플리카가 파트를 내려받는 방식이고, 같은 블록의 재전송은 해시로 걸러진다. 샤딩은 한 대의 디스크나 CPU가 모자랄 때 Distributed 테이블로 나눈다.

## 컬럼 저장

ClickHouse는 컬럼 지향(column-oriented) 데이터베이스다. 행 지향 DB는 한 행의 모든 열을 디스크에 붙여 두고, ClickHouse는 열마다 `.bin` 파일을 따로 둔다. 트레이스 스팬 테이블에 열이 30개 있어도, 서비스별 평균 지연을 구하는 아래 쿼리는 `time`, `service`, `duration` 세 열의 파일만 읽는다.

```sql
SELECT service, avg(duration) FROM spans
WHERE time > now() - INTERVAL 1 HOUR GROUP BY service
```

아래 그림처럼 같은 쿼리라도 행 지향 저장은 필요 없는 열이 섞인 블록을 전부 읽고, 컬럼 저장은 쓰는 열의 파일만 읽는다.

<figure class="fig" data-figure="clickhouse-columns">
  <figcaption>집계 쿼리 하나가 디스크에서 읽는 양</figcaption>
</figure>

읽는 양과 계산 시간을 줄이는 장치가 둘 더 있다.

- 압축: 한 파일에 같은 타입, 비슷한 분포의 값이 모여 있어 잘 압축된다. 기본 코덱은 100MiB보다 작은 파트에 LZ4, 큰 파트에 ZSTD(3)이다(공식 문서).
- 벡터 실행: 연산자가 값을 한 행씩이 아니라 수천 개씩 묶어 처리한다. CPU 캐시를 잘 쓰고, 한 명령으로 여러 값을 계산하는 SIMD 명령을 쓴다.

쿼리 하나도 데이터 범위를 나눠 여러 스레드로 읽는다. `max_threads` 기본값은 서버가 쓸 수 있는 CPU 코어 수다. **스캔 쿼리 하나가 서버의 코어를 전부 쓸 수 있다**는 뜻이고, 뒤의 쿼리 격리에서 이 점이 문제가 된다.

같은 구조가 행 하나를 고치는 일에는 불리하다. 행 하나의 값이 열 파일 30개에 흩어져 있고, 파일은 압축 블록 단위로 묶여 있어 그 자리만 덮어쓸 수 없다. `ALTER TABLE ... UPDATE`나 `ALTER TABLE ... DELETE`는 뮤테이션(mutation)이라는 백그라운드 작업으로 돌고, 영향받는 파트를 통째로 새로 쓴다.

경량 삭제(lightweight delete)인 `DELETE FROM`은 지운 행을 숨은 열 `_row_exists`에 표시만 하고, 쿼리가 이 표시로 행을 거른다. 다른 열 파일은 하드 링크로 그대로 두므로 뮤테이션보다 훨씬 가볍고, 실제로 지우는 일은 뒤의 머지가 한다. 관측 데이터는 고치지 않고 쌓다가 기한이 지나면 버리므로, 삭제는 행 단위가 아니라 TTL과 파티션 단위로 한다.

## 파트와 머지

MergeTree 테이블에 INSERT를 한 번 하면 디스크에 파트(part) 하나가 생긴다. 파트는 정렬 키 순서로 정렬된 행 묶음이고, 열 파일과 인덱스를 담은 디렉터리 하나다. 한 번 쓴 파트는 고치지 않고, 쿼리는 시작 시점에 있는 파트를 모두 읽는다.

파트가 늘면 쿼리가 열어야 할 파일도 는다. 백그라운드 머지가 같은 파티션의 작은 파트 몇 개를 골라 정렬 순서를 지키며 하나로 합치고, 다 합치면 옛 파트를 지운다. 머지도 CPU와 디스크를 쓰므로 따라갈 수 있는 속도에 한계가 있다.

INSERT가 머지보다 빨리 파트를 만들면 파트가 쌓인다. MergeTree는 파티션 하나의 활성 파트 수로 INSERT를 막는다(공식 기본값).

```text
parts_to_delay_insert    1000   넘으면 INSERT에 sleep을 넣어 느리게 한다
parts_to_throw_insert    3000   넘으면 Too many parts 에러로 거부한다
max_parts_in_total     100000   테이블 전체 파트 수 상한
```

아래 데모에서 같은 양의 행을 100행씩 초당 100번 넣는 방식과 1만 행씩 초당 1번 넣는 방식으로 보내고, 파티션의 파트 수를 비교한다.

<figure class="fig" data-figure="clickhouse-parts">
  <figcaption>INSERT 방식에 따른 활성 파트 수 (시간은 줄여 그렸다)</figcaption>
</figure>

두 방식이 보낸 행 수는 같다. 작게 자주 넣으면 INSERT마다 파트가 생겨 머지가 따라가지 못하고, 1,000개에서 지연이 걸린 뒤 3,000개에서 거부가 시작된다. 모아 넣으면 1초에 파트 하나라 머지가 금방 합쳐 열 개 안팎에 머문다.

공식 문서는 INSERT 한 번에 최소 1,000행, 되도록 1만~10만 행을 넣고, INSERT 쿼리를 초당 1번 안팎으로 유지하라고 권한다. INSERT 한 번에 파티션 키 값이 여러 개 섞이면 파티션마다 파트가 따로 생기므로, 파티션을 잘게 나눌수록 같은 INSERT가 파트를 더 많이 만든다.

클라이언트가 모으기 어려우면 서버가 모으게 할 수 있다. `async_insert = 1`이면 서버가 작은 INSERT를 메모리 버퍼에 받아 두었다가, 아래 조건 중 먼저 닿는 쪽에서 한 파트로 내린다(공식 기본값).

```text
async_insert_max_data_size      100MiB   버퍼 크기
async_insert_busy_timeout_ms    200ms    최대 대기, 들어오는 속도에 맞춰 50ms까지 줄어든다
async_insert_max_query_number   450      모인 INSERT 수
```

`wait_for_async_insert`는 기본 1이라 버퍼가 디스크에 내려간 뒤 응답한다. 0으로 두면 버퍼에 담는 순간 응답해서, 서버가 죽으면 버퍼의 데이터를 잃고 에러도 클라이언트에 오지 않는다.

### 사내 관측 백엔드의 스풀

사내 관측 백엔드(APM 트레이스, 메트릭, 로그를 받는 서비스)는 Go 바이너리 하나를 역할별로 띄운다.

- intake: 에이전트가 보내는 데이터를 받는다.
- web: UI와 조회 API다.
- worker: 모니터 평가와 롤업 계산을 돌린다.

intake는 받은 데이터를 ClickHouse에 바로 넣지 않고 로컬 디스크의 스풀(spool) 파일에 먼저 쓴 뒤 응답한다. 별도 루프가 스풀에서 한 묶음씩 읽어 ClickHouse에 INSERT하고, 성공하면 그 구간을 지운다. 아래 그림처럼 ClickHouse가 멈춰도 intake는 계속 받고, 돌아오면 쌓인 스풀을 다시 보낸다.

<figure class="fig" data-figure="clickhouse-spool">
  <figcaption>로컬 디스크 스풀을 거친 수집</figcaption>
</figure>

이 구조의 대가는 둘이다.

- 중복: ClickHouse가 INSERT를 반영했는데 응답이 끊기면 intake는 실패로 보고 같은 묶음을 다시 보낸다. 레플리카 없는 MergeTree는 `non_replicated_deduplication_window` 기본값이 0이라 같은 블록도 거르지 않는다.
- 단일 레플리카: 스풀 볼륨이 한 파드에만 붙는 ReadWriteOnce라 intake를 여러 개 띄워 나눠 받을 수 없다.

Kafka 같은 메시지 큐를 앞에 두면 둘 다 풀리지만 운영할 클러스터가 하나 는다. 사례에서는 중복 몇 건보다 수집이 끊기는 쪽이 더 큰 문제라서 디스크 스풀을 골랐다. 중복을 줄이려면 dedup 창을 켜고 묶음마다 `insert_deduplication_token`을 붙여, 같은 묶음의 재전송을 서버가 거르게 한다.

## 정렬 키와 파티션

MergeTree의 기본 키는 행마다 항목을 두는 B-트리가 아니다. 파트 안의 행은 ORDER BY 순서로 정렬되어 있고, 8,192행(`index_granularity` 기본값)마다 끊은 묶음을 그래뉼(granule)이라고 한다. 기본 키 인덱스 `primary.idx`는 그래뉼마다 첫 행의 키 값 하나(마크)만 적는다. 이런 희소 인덱스(sparse index)는 행이 수억 개여도 작아서 메모리에 다 올라간다.

쿼리가 오면 마크로 조건에 맞을 수 있는 그래뉼만 고르고, 열마다 있는 `.mrk` 파일에서 그 그래뉼의 파일 위치를 찾아 읽는다. 아래 그림은 `ORDER BY (service, time)` 테이블에서 조건에 따라 읽을 그래뉼이 줄어드는 과정이다.

<figure class="fig" data-figure="clickhouse-granules">
  <figcaption>희소 기본 키로 그래뉼 건너뛰기</figcaption>
</figure>

첫 열로 거르면 마크를 이진 탐색해 범위를 바로 찾는다. 둘째 열은 첫 열 값이 같은 구간 안에서만 정렬되어 있다. 앞 열의 카디널리티(값의 가짓수)가 낮으면 같은 값 구간이 길어 뒤 열로도 많이 건너뛰고, 높으면 구간이 짧아 거의 다 읽는다. 공식 가이드 예제에서 `(UserID, URL)` 순서 테이블은 URL 조건에 그래뉼 1,083개 중 1,076개를 골랐다.

그래서 ORDER BY에는 자주 거르는 열을 카디널리티가 낮은 것부터 둔다. 관측 데이터라면 서비스, 연산 이름, 시각 순서가 흔하다.

```sql
ORDER BY (service, name, time)
```

정렬 순서는 압축률도 바꾼다. 같은 값이 붙어 있을수록 잘 압축되어, 같은 가이드에서 낮은 카디널리티 열을 앞에 둔 순서가 UserID 열 파일을 11.24MiB에서 877KiB로 줄였다.

PARTITION BY는 쿼리 속도보다 데이터 관리 도구다. 파트는 파티션마다 따로 생기고 머지는 파티션을 넘지 않아서, 파티션을 잘게 나누면 파트 수가 파티션 수만큼 곱해진다. 공식 문서는 대개 월 단위면 충분하다고 하고, 고객 ID 같은 값으로 나누지 말고 ORDER BY 앞에 두라고 한다. 보존 기간이 짧은 관측 데이터는 하루씩 버리기 좋게 일 단위로 나누는 경우가 많고, 15일 보존이면 파티션이 15~16개라 부담이 작다.

기본 키에 없는 열은 데이터 스킵 인덱스(data skipping index)로 거른다. 그래뉼 묶음마다 요약을 저장해 두고, 조건에 맞을 수 없는 묶음을 건너뛴다.

- minmax: 묶음의 최솟값과 최댓값. 시각처럼 대체로 정렬된 열에 맞다.
- set(N): 묶음의 고유값을 N개까지 둔다. 값 가짓수가 적은 열에 맞다.
- bloom_filter: 값이 있을 수 있는지를 확률로 답한다(기본 오탐률 0.025). `Array` 열과 `has()`를 지원해서, 태그를 `Array(String)`에 담고 `has(tags, 'env:prod')`로 거를 때 쓴다.

사례의 저장소는 행 종류(스팬, 메트릭, 로그)마다 MergeTree 테이블을 하나씩 두고, 태그를 `Array(String)`에 담는다.

열 타입으로도 읽는 양이 준다.

- `LowCardinality(String)`: 고유값을 사전에 한 번만 두고 번호로 저장한다. 공식 문서 기준 고유값 1만 개 미만에서 효과가 좋고, 10만 개를 넘으면 오히려 느려질 수 있다. 서비스 이름, 상태 코드, 호스트 이름에 맞다.
- 코덱: 일정하게 커지는 타임스탬프는 `Delta`나 `DoubleDelta`, 게이지 같은 실수 메트릭은 `Gorilla`로 인코딩한 뒤 `ZSTD`로 압축한다. 효과는 데이터마다 달라서 `system.columns`의 압축 전후 크기로 확인한다.

```sql
time    DateTime64(9) CODEC(DoubleDelta, ZSTD),
value   Float64       CODEC(Gorilla, ZSTD),
service LowCardinality(String)
```

### 보존 기간과 롤업

TTL은 테이블이나 열에 기한을 건다. `TTL time + INTERVAL 15 DAY`면 15일이 지난 행이 지울 대상이 된다. TTL은 INSERT 때가 아니라 머지 때 처리되고, 기한이 지난 데이터가 있으면 `merge_with_ttl_timeout` 주기로 TTL 머지를 따로 돌린다. 그 사이에는 기한이 지난 행이 쿼리에 보일 수 있다.

일 단위 파티션에 `ttl_only_drop_parts = 1`을 주면 파트의 모든 행이 기한을 넘었을 때 파트를 통째로 지운다. 행을 골라 지우며 파트를 다시 쓰는 비용이 없어서 보존 기간 관리가 디렉터리 삭제로 끝난다.

대시보드가 같은 집계를 반복할 때마다 원본 15일치를 훑으면 느리다. 분이나 시간 단위로 미리 집계한 롤업 테이블을 두면 읽는 양이 크게 준다. ClickHouse의 방법은 구체화 뷰(materialized view)다. 원본 테이블에 블록이 들어올 때마다 그 블록에만 쿼리를 돌려 결과를 대상 테이블에 넣는 INSERT 트리거다.

```sql
CREATE MATERIALIZED VIEW spans_1m_mv TO spans_1m AS
SELECT service, toStartOfMinute(time) AS minute,
       countState() AS calls, quantileState(0.99)(duration) AS p99
FROM spans GROUP BY service, minute
```

대상 테이블은 AggregatingMergeTree다. 블록마다 만든 부분 집계 상태(`-State`)가 같은 키로 여러 행 쌓이고 머지가 그 상태를 합친다. 머지 전에도 맞는 값을 읽으려면 조회에서 `countMerge(calls)`처럼 `-Merge`로 합친다. 백분위수는 구간 값끼리 평균 내면 틀리므로 값이 아니라 상태를 저장하고, 합계만 필요하면 SummingMergeTree로도 된다.

늦게 도착한 행도 자기 블록과 함께 뷰를 지나므로 지난 분의 상태 행이 하나 더 생겨 합쳐진다. 대신 뷰는 INSERT에만 반응해서 원본을 고치거나 지운 것은 롤업에 반영되지 않고, 뷰 하나마다 INSERT 비용이 는다.

사례의 롤업은 뷰가 아니라 worker가 주기적으로 원본을 집계해 롤업 테이블에 쓴다. 매번 최근 몇 분(백필 창)을 다시 계산하므로, 아래 그림처럼 창보다 늦게 들어온 행은 롤업에서 빠진다.

<figure class="fig" data-figure="clickhouse-rollup">
  <figcaption>TTL로 버리는 파티션과 백필 창 밖의 늦은 행</figcaption>
</figure>

에이전트가 버퍼를 오래 들고 있거나 스풀이 밀리면 늦은 행이 생긴다. 창을 넓히면 매번 계산할 양이 늘어서, 롤업 화면에는 원본과 조금 다를 수 있다는 점을 밝혀 둔다.

들어오는 양은 샘플링으로도 준다. 사례의 에이전트는 트레이스 시작 지점에서 남길지를 정하는 헤드 샘플링(head sampling)을 해서 ClickHouse에 닿는 스팬을 줄인다. 요청 수, 에러, 지연(RED) 통계는 샘플링 전에 에이전트가 계산해 보내므로 샘플링 비율과 상관없이 정확하다.

## 쿼리 격리

ClickHouse는 쿼리 하나가 자원을 많이 쓰게 만들어졌다. 15일치 원본을 훑는 집계 하나가 `max_threads`만큼 코어를 쓰고, GROUP BY 해시 테이블로 수 GB를 잡고, 디스크 읽기 대역폭을 채울 수 있다. 같은 서버의 INSERT와 머지는 남은 자원으로 돈다. 머지가 늦어지면 파트가 쌓여 앞 절의 지연과 거부로 이어진다.

사례에서는 ClickHouse보다 앞단에서 먼저 터졌다. intake와 web이 한 프로세스였을 때 UI 필터 하나가 ClickHouse SQL을 만드는 쿼리 컴파일러를 끝없는 재귀에 빠뜨려 스택 오버플로를 일으켰다. Go의 스택 오버플로는 recover로 잡히지 않는 치명 오류라 프로세스가 통째로 죽었고, 같은 프로세스의 intake도 멈춰 약 14분 동안 수집이 끊겼다(사례 대략값).

고친 방향은 둘이다.

- web을 별도 프로세스로 띄운다. 조회 경로가 죽어도 intake는 계속 받는다.
- web 역할에만 ClickHouse 쿼리 제한을 건다. intake와 worker의 쿼리는 제한하지 않는다.

아래 데모에서 한 프로세스 구성과 분리 구성에 같은 무거운 쿼리를 보내고, 아래쪽 그래프의 수집 속도를 비교한다.

<figure class="fig" data-figure="clickhouse-isolation">
  <figcaption>무거운 UI 쿼리와 수집 (시간은 줄여 그렸다)</figcaption>
</figure>

한 프로세스 구성에서는 쿼리 하나의 실패가 수집 중단이 된다. 분리 구성에서는 같은 쿼리가 ClickHouse의 제한에 걸려 에러로 빨리 끝나고 수집 그래프는 흔들리지 않는다. **너무 큰 쿼리는 수집을 해치는 대신 빨리 실패한다.** UI 사용자는 결과 대신 에러를 받고 범위를 줄여 다시 조회한다.

web에 거는 제한은 이런 설정이다. 값은 예시이고 서비스마다 다르다.

```text
max_execution_time        30            초, 넘으면 쿼리 중단
max_bytes_to_read         20000000000   압축을 푼 바이트 기준 읽는 양
max_memory_usage          4000000000    서버 하나에서 쿼리 하나가 쓰는 메모리
max_threads               4             쿼리 하나의 스레드 수
max_local_read_bandwidth  200000000     로컬 디스크 읽기 바이트/초
```

제한은 설정 프로필(settings profile)로 묶어 web이 붙는 ClickHouse 사용자에 건다. 같은 프로필에 `readonly = 1`을 주면 조회 경로는 데이터를 바꾸지도 못한다. 몇 가지 한계가 있다.

- 읽는 양 같은 제한은 데이터 조각을 처리한 뒤 확인해서 순간적으로 조금 넘을 수 있다. Distributed 쿼리에서는 서버마다 따로 적용된다.
- 동시 쿼리 수는 서버 설정 `max_concurrent_queries`(기본 0, 무제한)로, 사용자별 시간당 쿼리 수나 읽는 양은 쿼터(quota)로 막는다.

제한은 쿼리를 끊을 뿐 자원을 나눠 주지는 않는다. 워크로드 스케줄링(workload scheduling)은 `CREATE RESOURCE`로 CPU와 디스크 IO를 자원으로 정의하고, `CREATE WORKLOAD`로 수집과 조회에 가중치와 우선순위를 준다. 쿼리는 `SETTINGS workload = 'web'`처럼 자기 워크로드를 고른다.

가장 강한 격리는 물리적으로 떼는 것이다. 레플리카가 둘 이상이면 INSERT는 한 레플리카로, 무거운 조회는 다른 레플리카로 보낸다. 조회 레플리카가 느려지면 복제가 밀릴 뿐 수집 응답은 늦지 않는다.

## 복제와 샤딩

ReplicatedMergeTree는 MergeTree에 복제를 더한 엔진이다. 레플리카끼리 INSERT를 다시 실행하지 않고, 조정 정보만 ClickHouse Keeper(Raft로 합의하는 ZooKeeper 호환 서비스)에 둔다. 아래 그림처럼 세 단계로 파트가 퍼진다.

1. INSERT를 받은 레플리카가 자기 디스크에 파트를 쓴다.
2. 그 파트가 생겼다는 항목을 Keeper의 복제 로그에 적는다.
3. 다른 레플리카가 로그를 읽어 복제 큐에 `GET_PART` 작업을 넣고, 파트를 가진 레플리카에서 HTTP로 내려받는다.

<figure class="fig" data-figure="clickhouse-replica">
  <figcaption>Keeper 복제 로그와 블록 해시</figcaption>
</figure>

머지와 뮤테이션도 같은 로그로 순서를 맞추고, 밀린 작업은 `system.replication_queue`에서 보인다. 복제는 비동기라 INSERT는 기본으로 레플리카 하나에 쓰이면 응답하고, 더 많은 레플리카를 기다리려면 `insert_quorum`을 준다. SELECT는 Keeper를 거치지 않는다.

Keeper는 블록마다 데이터 해시도 남긴다. 같은 블록이 다시 오면 해시가 이미 있어 건너뛴다. 해시는 최근 1만 블록(`replicated_deduplication_window`)이면서 가장 최근 기록에서 한 시간 안의 것만 남는다(공식 기본값). 그래서 응답이 끊긴 INSERT를 같은 데이터로 재시도하는 것은 안전하다. 블록 경계나 행 순서가 달라지면 다른 해시라 걸러지지 않는다.

복제는 같은 데이터를 여러 벌 두는 것이라 쓰기 양을 나누지 못한다. 샤딩은 데이터를 여러 서버에 나눠 두고, 데이터를 갖지 않는 Distributed 테이블이 앞에서 쿼리를 나눠 보낸다.

- INSERT: 샤딩 키 식의 값으로 행이 갈 샤드를 정한다. 기본으로 로컬 디스크에 먼저 쓰고 백그라운드로 샤드에 보낸다.
- SELECT: 샤드마다 레플리카 하나에 보내고, 각 샤드가 만든 부분 집계를 받은 서버가 마저 합친다.

샤딩 키는 쿼리가 자주 거르는 키와 맞춘다. `trace_id` 해시로 나누면 트레이스 하나의 스팬이 한 샤드에 모여 조인이 샤드 안에서 끝나고, `optimize_skip_unused_shards`를 켜면 조건에 샤딩 키가 있는 쿼리를 그 샤드에만 보낸다.

시작은 단일 노드로 한다. 컬럼 압축과 희소 인덱스 덕에 한 대가 다루는 양이 크고, 샤드가 생기면 쿼리마다 네트워크 왕복과 가장 느린 샤드를 기다리는 비용이 붙는다. 샤딩이 필요해지는 신호는 이렇다.

- 보존 기간치 데이터가 한 대의 디스크를 넘는다.
- 머지가 INSERT를 따라가지 못해 파트 수가 꾸준히 오른다.
- 쿼리 제한을 걸고도 자주 쓰는 집계가 한 대의 코어로 목표 시간 안에 끝나지 않는다.

레플리카 수는 이와 따로 정한다. 노드 하나를 잃어도 데이터가 남아야 하거나 조회와 수집을 다른 서버로 떼야 하면, 샤드가 하나여도 레플리카를 둘 둔다.

## 참고

- [ClickHouse — Why is ClickHouse so fast?](https://clickhouse.com/docs/concepts/why-clickhouse-is-so-fast)
- [ClickHouse — Compression in ClickHouse](https://clickhouse.com/docs/data-compression/compression-in-clickhouse)
- [ClickHouse — Lightweight DELETE](https://clickhouse.com/docs/guides/developer/lightweight-delete)
- [ClickHouse — MergeTree table engine](https://clickhouse.com/docs/engines/table-engines/mergetree-family/mergetree)
- [ClickHouse — MergeTree settings: parts_to_delay_insert, parts_to_throw_insert](https://clickhouse.com/docs/reference/settings/merge-tree-settings/parts-to)
- [ClickHouse — MergeTree settings: max_parts_in_total](https://clickhouse.com/docs/reference/settings/merge-tree-settings/max-parts)
- [ClickHouse — Bulk inserts](https://clickhouse.com/docs/optimize/bulk-inserts)
- [ClickHouse — Asynchronous inserts](https://clickhouse.com/docs/optimize/asynchronous-inserts)
- [ClickHouse — Deduplicating inserts on retries](https://clickhouse.com/docs/guides/developer/deduplicating-inserts-on-retries)
- [ClickHouse — A practical introduction to primary indexes](https://clickhouse.com/docs/guides/best-practices/sparse-primary-indexes)
- [ClickHouse — LowCardinality(T)](https://clickhouse.com/docs/sql-reference/data-types/lowcardinality)
- [ClickHouse — Incremental materialized view](https://clickhouse.com/docs/materialized-view/incremental-materialized-view)
- [ClickHouse — Restrictions on query complexity](https://clickhouse.com/docs/operations/settings/query-complexity)
- [ClickHouse — Settings profiles](https://clickhouse.com/docs/operations/settings/settings-profiles)
- [ClickHouse — max_threads](https://clickhouse.com/docs/reference/settings/session-settings/max-threads)
- [ClickHouse — max_concurrent_queries](https://clickhouse.com/docs/reference/settings/server-settings/settings/max-concurrent)
- [ClickHouse — Workload scheduling](https://clickhouse.com/docs/operations/workload-scheduling)
- [ClickHouse — Data replication](https://clickhouse.com/docs/engines/table-engines/mergetree-family/replication)
- [ClickHouse — replicated_deduplication_window](https://clickhouse.com/docs/reference/settings/merge-tree-settings/replicated-deduplication-window)
- [ClickHouse — system.replication_queue](https://clickhouse.com/docs/reference/system-tables/replication_queue)
- [ClickHouse — ClickStack: Managing TTL](https://clickhouse.com/docs/clickstack/managing/ttl)
- [ClickHouse — ClickHouse Keeper](https://clickhouse.com/docs/guides/sre/keeper/clickhouse-keeper)
- [ClickHouse — Distributed table engine](https://clickhouse.com/docs/engines/table-engines/special/distributed)
